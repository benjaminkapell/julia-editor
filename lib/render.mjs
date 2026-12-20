// Render approved moments frame by frame in headless Chromium, then encode:
//   clips/NN-template.mov  ProRes 4444 with alpha (for CapCut)
//   clips/NN-template.mp4  the moment composited over the footage
//   final.mp4              the whole video with every moment cut in
import { mkdir, rm, readdir, rename, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { run, readJSON, writeJSON, ROOT } from './util.mjs';
import { clipCues, sfxMix } from './sfx.mjs';
import { renderCaptions } from './captions.mjs';
import { brandOf } from './brands.mjs';

const SUB = 3; // subframes per frame for motion blur

export async function renderProject(dir, port, update, onlyIds = null) {
  const P = await readJSON(join(dir, 'project.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const moments = plan.moments.filter(m => m.approved && (!onlyIds || onlyIds.includes(m.id)));
  // no graphics is fine for a clip with captions (engine clips): then it's the captions over the footage
  if (!moments.length && onlyIds) throw new Error('No approved moments to render');
  const clipsDir = join(dir, 'clips');
  await mkdir(clipsDir, { recursive: true });
  const fps = P.fps, H = Math.round(1080 * P.height / P.width);
  const browser = moments.length ? await chromium.launch({ args: ['--force-color-profile=srgb'] }) : null;
  const results = [];
  if (browser) try {
    const page = await browser.newPage({ viewport: { width: 1080, height: H }, deviceScaleFactor: P.width / 1080 });
    page.on('pageerror', e => console.log('[scene]', e.message));
    let done = 0;
    const totalFrames = moments.reduce((a, m) => a + Math.round((m.end - m.start) * fps), 0);
    for (const [i, m] of moments.entries()) {
      const name = `${String(plan.moments.indexOf(m) + 1).padStart(2, '0')}-${m.template}`;
      const n = Math.max(1, Math.round((m.end - m.start) * fps));
      update({ step: `Rendering ${i + 1}/${moments.length}: ${m.template}` });
      if (m.template === 'pip') {
        const fd = join(dir, 'frames', m.id);
        await rm(fd, { recursive: true, force: true }); await mkdir(fd, { recursive: true });
        const f0 = Math.round(m.start * fps);
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', (f0 / fps).toFixed(4), '-i', join(dir, 'source.mp4'), '-frames:v', String(n + 2), '-q:v', '2', '-start_number', String(f0), join(fd, 'f_%06d.jpg')]);
      }
      await page.goto(`http://127.0.0.1:${port}/engine/scene.html?project=${P.id}&moment=${m.id}&style=${P.style}&render`);
      await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
      const fdir = join(dir, '.render', m.id);
      await rm(fdir, { recursive: true, force: true }); await mkdir(fdir, { recursive: true });
      const stage = await page.$('#stage');
      let k = 0;
      for (let f = 0; f < n; f++) {
        for (let s = 0; s < SUB; s++) {
          const t = Math.max(0, (f + ((s + 0.5) / SUB - 0.5) * 0.5) / fps); // 180° shutter, centred
          await page.evaluate(t => window.renderAt(t), t);
          await stage.screenshot({ path: join(fdir, `f_${String(k++).padStart(6, '0')}.png`), omitBackground: true });
        }
        done++;
        if (f % 10 === 0) update({ progress: done / totalFrames * 0.9 });
      }
      const mov = join(clipsDir, name + '.mov'), mp4 = join(clipsDir, name + '.mp4');
      const blur = `format=rgba,premultiply=inplace=1,tmix=frames=${SUB},select='not(mod(n+1\\,${SUB}))',unpremultiply=inplace=1,setpts=N/${fps}/TB`;
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps * SUB), '-i', join(fdir, 'f_%06d.png'), '-vf', `${blur},scale=${P.width}:${P.height}`, '-r', String(fps),
        '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', mov]);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', m.start.toFixed(3), '-t', (n / fps).toFixed(3), '-i', join(dir, 'source.mp4'), '-i', mov,
        '-filter_complex', '[0:v][1:v]overlay=format=auto:shortest=1,format=yuv420p[v]', '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-c:a', 'aac', '-movflags', '+faststart', mp4]);
      await rm(fdir, { recursive: true, force: true });
      results.push({ id: m.id, name, start: m.start, end: m.end, mov: `clips/${name}.mov`, mp4: `clips/${name}.mp4` });
    }
  } finally { await browser.close(); }

  // captions (raw clips): their own layer between the footage and the graphics
  update({ step: 'Drawing the captions', progress: 0.9 });
  const caps = await renderCaptions(dir, P, port, f => update({ progress: 0.9 + f * 0.03 }));
  update({ step: 'Cutting everything into the final video', progress: 0.93 });
  // the same sounds the preview played (sfx-cues.json), worked out now if the plan changed since
  const sfx = P.sfx?.on ? (await clipCues(dir, P, plan, port)).cues : null;
  if (sfx) await writeJSON(join(dir, 'sfx.json'), sfx);
  const quality = await composite(dir, P, plan, caps, sfx);
  update({ quality });
  return results;
}

// every rendered clip that exists for an approved moment goes over the source at its start time.
// The final video keeps the clip's export as it was: the sound is copied bit for bit from the upload,
// the picture is re-encoded at about the original's bitrate (x264 CRF 10, ~53 dB PSNR where there is
// no graphic, visually identical), with the same size, frame rate, colour tags, length and metadata.
const FINAL_X264 = ['-c:v', 'libx264', '-crf', '10', '-preset', 'slow', '-profile:v', 'high', '-pix_fmt', 'yuv420p'];
const probeJSON = async f => JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,color_range,color_space,color_transfer,color_primaries,sample_rate,channels:format=duration', '-of', 'json', f]));

export async function composite(dir, P, plan, captions = null, sfx = null) {
  const files = new Set(await readdir(join(dir, 'clips')).catch(() => []));
  const ms = plan.moments.filter(m => m.approved).map(m => ({ m, f: `${String(plan.moments.indexOf(m) + 1).padStart(2, '0')}-${m.template}.mov` })).filter(x => files.has(x.f));
  // the upload's sound; an engine clip's source.mp4 is a copy of it, so a deleted upload (a disk cleaner) falls back to that
  const src = join(dir, 'source.mp4'), up = await stat(join(dir, P.upload || 'source.mp4')).then(() => join(dir, P.upload || 'source.mp4'), () => src);
  const sp = await probeJSON(src), sv = sp.streams.find(s => s.codec_type === 'video');
  const ua = (await probeJSON(up).catch(() => ({ streams: [] }))).streams.find(s => s.codec_type === 'audio');
  // sound straight from the upload; only formats an .mp4 can't hold get encoded
  const audioCopy = ua && ['aac', 'mp3', 'alac', 'ac3', 'eac3', 'opus'].includes(ua.codec_name);
  const args = ['-y', '-loglevel', 'error', '-i', src, '-i', up];
  let fc = '', last = '0:v', k = 2;
  // photos (the photo template) go under the captions like footage; every other graphic goes over them
  const below = x => x.m.template === 'photo' || x.m.template === 'footage'; // real pictures: the captions stay on top
  const under = ms.filter(below), over = ms.filter(x => !below(x));
  under.forEach(({ m, f }, i) => {
    args.push('-itsoffset', m.start.toFixed(3), '-i', join(dir, 'clips', f));
    fc += `[${last}][${k}:v]overlay=format=auto:eof_action=pass:enable='between(t,${m.start.toFixed(3)},${(m.end + 0.05).toFixed(3)})'[p${i}];`;
    last = `p${i}`; k++;
  });
  if (captions) {
    // the captions layer goes on next, so graphics cover it (full screen) or leave its band free (halves)
    args.push('-framerate', String(P.fps), '-i', captions);
    fc += `[${last}][${k}:v]overlay=format=auto:eof_action=pass[vc];`; last = 'vc'; k++;
  }
  // engine clips get the BTA logo and Lucas's outro after the graphics (brand(), below)
  const br = P.engine && brandOf(P)?.outro !== false ? await brandAssets() : null; // another brand: no BTA logo/outro (lib/brands.mjs)
  // testimonials (Julia, 2026-12-20): the Digital Founders Camp logo, white and see-through, top right for the whole clip
  const wm = !br && P.engine?.testimonial ? WATERMARK : null;
  if (wm && !(await stat(wm).catch(() => null))) throw new Error('The Digital Founders Camp watermark is missing (assets/brand/dfc-watermark.png). Put it back, then render again.');
  over.forEach(({ m, f }, i) => {
    args.push('-itsoffset', m.start.toFixed(3), '-i', join(dir, 'clips', f));
    const out = i === over.length - 1 ? (br || wm ? 'vgfx' : 'vout') : `v${i}`;
    fc += `[${last}][${i + k}:v]overlay=format=auto:eof_action=pass:enable='between(t,${m.start.toFixed(3)},${(m.end + 0.05).toFixed(3)})'[${out}];`;
    last = out;
  });
  if (!over.length) fc += `[${last}]null[${br || wm ? 'vgfx' : 'vout'}];`;
  k += over.length;
  if (wm) {
    // not over full-screen graphics (like the BTA logo)
    const hide = plan.moments.filter(m => m.approved && m.type === 'cutaway' && m.template !== 'photo').map(m => `between(t,${m.start.toFixed(3)},${m.end.toFixed(3)})`).join('+') || '0';
    args.push('-loop', '1', '-framerate', String(P.fps), '-i', wm);
    fc += `[${k}:v]scale=${P.width}:${P.height}[wm];[vgfx][wm]overlay=format=auto:shortest=0:enable='not(${hide})'[vout];`;
  }
  let length = Number(sp.format.duration);
  if (br) {
    // the logo top right (not over full-screen graphics or the outro); the outro slides in 0.5 s before the clip ends
    // and runs on after it (the footage holds its last frame underneath until the outro covers it)
    const at = Math.max(0, length - OUTRO_OVERLAP), hide = plan.moments.filter(m => m.approved && m.type === 'cutaway' && m.template !== 'photo') // the logo stays on photos
      .map(m => `between(t,${m.start.toFixed(3)},${m.end.toFixed(3)})`).concat(`gte(t,${at.toFixed(3)})`).join('+');
    const li = k, oi = li + 1;
    args.push('-loop', '1', '-framerate', String(P.fps), '-i', br.logo, '-itsoffset', at.toFixed(3), '-i', br.outro);
    fc += `[vgfx][${li}:v]overlay=format=auto:shortest=0:enable='not(${hide})'[vlogo];`
      + `[vlogo]tpad=stop_mode=clone:stop_duration=${(br.outroLength - OUTRO_OVERLAP + 0.2).toFixed(3)}[vpad];`
      + `[vpad][${oi}:v]overlay=format=auto:eof_action=pass[vout];`;
    length = at + br.outroLength;
  }
  const colour = [['-color_range', sv.color_range || 'tv'], ['-colorspace', sv.color_space || 'bt709'], ['-color_trc', sv.color_transfer || 'bt709'], ['-color_primaries', sv.color_primaries || 'bt709']]
    .filter(([, v]) => v && v !== 'unknown').flat();
  const tmp = join(dir, 'final.tmp.mp4');
  // sound effects (lib/sfx.mjs) are mixed under the voice: then the sound is encoded (320 kbps), not copied
  const mix = sfx?.length && ua ? sfxMix(sfx, '1:a', k + (br ? 2 : 0) + (wm ? 1 : 0)) : null;
  if (mix) { args.push(...mix.args); fc += mix.filter + ';'; }
  const copyAudio = audioCopy && !mix;
  args.push('-filter_complex', fc.replace(/;$/, ''), '-map', '[vout]', '-map', mix ? '[aout]' : '1:a?', '-map_metadata', '1',
    ...FINAL_X264, ...colour, '-r', sv.r_frame_rate, '-t', length.toFixed(3),
    ...(copyAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '320k']), '-movflags', '+faststart', tmp);
  try { await run('ffmpeg', args); await rename(tmp, join(dir, 'final.mp4')); }
  finally { await rm(tmp, { force: true }); }
  return qualityCheck(dir, P, plan, sp, ua, copyAudio, br ? length : null);
}

// Ben's BTA Editor: the BTA logo (assets/brand/logo-overlay.png, a 1080x1920 layer with the white wordmark top right)
// and Lucas's outro (assets/outro.mov, ProRes 4444 with alpha, 4.5 s; slides in over the end). A missing file stops the
// render and the CapCut export (Ben, 2026-11-10: "das BTA-Outro am Ende auf jeden Fall da"; from 2026-10-24 on every
// clip went out without it because assets/outro.mov was gone and this skipped it without a word)
export const OUTRO_OVERLAP = 0.5;
export const WATERMARK = join(ROOT, 'assets', 'brand', 'dfc-watermark.png'); // 1080x1920 layer, made from Julia's logo file (white logo, 78 % opacity)
export async function brandAssets() {
  const logo = join(ROOT, 'assets', 'brand', 'logo-overlay.png'), outro = join(ROOT, 'assets', 'outro.mov');
  const ok = f => readdir(join(f, '..')).then(l => l.includes(f.split('/').pop()), () => false);
  if (!(await ok(outro))) throw new Error('The BTA outro is missing (assets/outro.mov). Copy BTA_Outro_alpha.mov from Lucas’s Drive folder “TikTok” there as outro.mov, then render again.');
  if (!(await ok(logo))) throw new Error('The BTA logo is missing (assets/brand/logo-overlay.png). Put it back, then render again.');
  const op = await probeJSON(outro);
  return { logo, outro, outroLength: Number(op.format.duration) };
}

// Proof instead of a promise: compare the final video with the original where no graphic is on
// screen (PSNR per frame), and check size, frame rate, colours, length and sound.
async function qualityCheck(dir, P, plan, sp, ua, audioCopy, brandedLength = null) {
  const fin = join(dir, 'final.mp4'), stats = join(dir, '.psnr.txt');
  try {
    // engine clips: compare the band between the logo strip and the captions (the faces), where only footage is;
    // the logo and the clip's own captions are on almost every frame on purpose
    // testimonials: only the left 70 % of that band, clear of the DFC watermark top right (it read as a difference: 34.9 dB)
    const cut = P.engine?.testimonial && !brandedLength ? 'crop=iw*0.7:ih*0.22:0:ih*0.18,' : brandedLength || P.engine ? 'crop=iw:ih*0.22:0:ih*0.18,' : ''; // (another brand's clips too: their captions are on almost every frame)
    await run('ffmpeg', ['-v', 'error', '-i', fin, '-i', join(dir, 'source.mp4'), '-lavfi', `[0:v]${cut}null[a];[1:v]${cut}null[b];[a][b]psnr=stats_file=${stats}:shortest=1`, '-f', 'null', '-']);
    const busy = plan.moments.filter(m => m.approved).map(m => [m.start - 0.1, m.end + 0.1]);
    const fps = P.fps || 30;
    const vals = (await readFile(stats, 'utf8')).trim().split('\n').map(l => [+(l.match(/n:(\d+)/)?.[1] || 0), l.match(/psnr_avg:([\d.]+|inf)/)?.[1]])
      .filter(([n, v]) => v && !busy.some(([a, b]) => (n - 1) / fps > a && (n - 1) / fps < b)).map(([, v]) => v === 'inf' ? 99 : +v).sort((a, b) => a - b);
    const fp = await probeJSON(fin), fv = fp.streams.find(s => s.codec_type === 'video'), sv = sp.streams.find(s => s.codec_type === 'video');
    const same = k => (fv[k] || '') === (sv[k] || '');
    return {
      psnr: vals.length ? +vals[Math.floor(vals.length / 2)].toFixed(1) : null, // median, dB
      // engine clips are encoded twice on purpose (the 9:16 render, then this one): 42 dB is still invisible
      okAt: brandedLength || P.engine ? 42 : 45,
      psnrMin: vals.length ? +vals[0].toFixed(1) : null,
      frames: vals.length,
      size: same('width') && same('height'), fps: same('r_frame_rate'),
      colour: ['color_space', 'color_transfer', 'color_primaries', 'color_range'].every(same),
      length: Math.abs(Number(fp.format.duration) - (brandedLength ?? Number(sp.format.duration))) < 0.08,
      audio: !ua ? 'none' : audioCopy ? 'copied' : 'encoded',
      spec: `${fv.width}×${fv.height}, ${+(fv.r_frame_rate.split('/').reduce((x, y) => x / y)).toFixed(2)} fps, ${fv.color_primaries || 'unknown'}`,
    };
  } catch (e) { console.log('[quality]', e.message.slice(0, 200)); return null; }
  finally { await rm(stats, { force: true }); }
}
