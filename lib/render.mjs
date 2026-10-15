// Render approved moments frame by frame in headless Chromium, then encode:
//   clips/NN-template.mov  ProRes 4444 with alpha (for CapCut)
//   clips/NN-template.mp4  the moment composited over the footage
//   final.mp4              the whole video with every moment cut in
import { mkdir, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { run, readJSON } from './util.mjs';
import { renderCaptions } from './captions.mjs';

const SUB = 3; // subframes per frame for motion blur

export async function renderProject(dir, port, update, onlyIds = null) {
  const P = await readJSON(join(dir, 'project.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const moments = plan.moments.filter(m => m.approved && (!onlyIds || onlyIds.includes(m.id)));
  if (!moments.length) throw new Error('No approved moments to render');
  const clipsDir = join(dir, 'clips');
  await mkdir(clipsDir, { recursive: true });
  const fps = P.fps, H = Math.round(1080 * P.height / P.width);
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  const results = [];
  try {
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
  await composite(dir, P, plan, caps);
  return results;
}

// every rendered clip that exists for an approved moment goes over the source at its start time
export async function composite(dir, P, plan, captions = null) {
  const files = new Set(await readdir(join(dir, 'clips')).catch(() => []));
  const ms = plan.moments.filter(m => m.approved).map(m => ({ m, f: `${String(plan.moments.indexOf(m) + 1).padStart(2, '0')}-${m.template}.mov` })).filter(x => files.has(x.f));
  const args = ['-y', '-loglevel', 'error', '-i', join(dir, 'source.mp4')];
  let fc = '', last = '0:v', k = 1;
  if (captions) {
    // the captions layer goes on first, so graphics cover it (full screen) or leave its band free (halves)
    args.push('-framerate', String(P.fps), '-i', captions);
    fc += `[0:v][1:v]overlay=format=auto:eof_action=pass[vc];`; last = 'vc'; k = 2;
  }
  ms.forEach(({ m, f }, i) => {
    args.push('-itsoffset', m.start.toFixed(3), '-i', join(dir, 'clips', f));
    const out = i === ms.length - 1 ? 'vout' : `v${i}`;
    fc += `[${last}][${i + k}:v]overlay=format=auto:eof_action=pass:enable='between(t,${m.start.toFixed(3)},${(m.end + 0.05).toFixed(3)})'[${out}];`;
    last = out;
  });
  if (!ms.length) fc += `[${last}]null[vout];`;
  args.push('-filter_complex', fc.replace(/;$/, ''), '-map', '[vout]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', join(dir, 'final.mp4'));
  await run('ffmpeg', args);
}
