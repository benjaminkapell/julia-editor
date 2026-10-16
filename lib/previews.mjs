// Preview clips for every moment and its suggested alternatives, rendered in the background so
// Ben can click through them in the review page. Small and quick: 540 px wide, no motion blur,
// composited over the clip with sound, in the moment's own placement (half or full).
// Files are named by a hash of what they show (template, placement, content incl. picked images,
// timing, look), so edits and swaps never show a stale clip.
import { createHash } from 'node:crypto';
import { mkdir, rm, readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { run, readJSON, ROOT } from './util.mjs';
import { altMoment } from '../shared/templates.mjs';

// previews are background work: Chromium and ffmpeg run at utility priority (lib/background.sh), so
// rendering them never takes the fast cores from the player Ben is scrubbing at the same time
const BG = join(ROOT, 'lib', 'background.sh');
const BG_LAUNCH = { args: ['--force-color-profile=srgb'], executablePath: BG, env: { ...process.env, BROLL_CHROMIUM: chromium.executablePath() } };
const ffmpeg = args => run(BG, ['ffmpeg', ...args]);

export const previewKey = (m, style) => createHash('sha1').update(JSON.stringify([m.template, m.place, m.content, m.start, m.end, style])).digest('hex').slice(0, 16);

// everything the review page can show: the main pick, then each alternative
async function wanted(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const out = [];
  for (const m of plan.moments) {
    const main = { ...m, alternatives: undefined };
    out.push({ id: m.id, slot: 'main', m: main, key: previewKey(main, P.style) });
    (m.alternatives || []).forEach((a, i) => {
      const am = altMoment(m, a, P.duration);
      if (am) out.push({ id: m.id, slot: i, m: am, key: previewKey(am, P.style) });
    });
  }
  return { P, out };
}

export async function previewStatus(dir) {
  const { P, out } = await wanted(dir);
  const have = new Set(await readdir(join(dir, 'previews')).catch(() => []));
  const moments = {};
  for (const w of out) {
    const r = moments[w.id] = moments[w.id] || { main: null, alts: [] };
    const url = have.has(w.key + '.mp4') ? { mp4: `/projects/${P.id}/previews/${w.key}.mp4`, jpg: `/projects/${P.id}/previews/${w.key}.jpg` } : null;
    if (w.slot === 'main') r.main = url; else r.alts[w.slot] = url;
  }
  return { running: running.has(P.id), pending: out.filter(w => !have.has(w.key + '.mp4') && !failed.has(w.key)).length, moments };
}

// one worker per project; kicking a running worker just makes it look again when it's done
const running = new Map();
const failed = new Set();
export function kickPreviews(dir, id, port) {
  const st = running.get(id);
  if (st) { st.again = true; return; }
  const me = { again: false };
  running.set(id, me);
  (async () => {
    let browser;
    try {
      do {
        me.again = false;
        for (;;) {
          const { P, out } = await wanted(dir);
          if (!P || P.status === 'rendering') break; // the full render has the machine; the next save kicks us again
          const have = new Set(await readdir(join(dir, 'previews')).catch(() => []));
          // alternatives first: those are what Ben browses; main picks already preview live
          const todo = [...out.filter(w => w.slot !== 'main'), ...out.filter(w => w.slot === 'main')].filter(w => !have.has(w.key + '.mp4') && !failed.has(w.key));
          if (!todo.length) {
            // drop clips nothing points at any more
            const keep = new Set(out.flatMap(w => [w.key + '.mp4', w.key + '.jpg']));
            for (const f of have) if (!keep.has(f)) await rm(join(dir, 'previews', f), { force: true });
            break;
          }
          browser = browser || await chromium.launch(BG_LAUNCH);
          await renderOne(browser, dir, P, todo[0], port).catch(e => { failed.add(todo[0].key); console.log('[preview]', todo[0].m.template, e.message.slice(0, 300)); });
        }
      } while (me.again);
    } finally {
      await browser?.close().catch(() => {});
      running.delete(id);
    }
  })();
}

async function renderOne(browser, dir, P, w, port) {
  const m = w.m, fps = Math.min(30, P.fps || 30);
  const n = Math.max(1, Math.round((m.end - m.start) * fps));
  const H = Math.round(1080 * P.height / P.width);
  const pdir = join(dir, 'previews'), tmp = join(dir, '.preview', w.key);
  await mkdir(pdir, { recursive: true });
  await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
  if (m.template === 'pip') {
    // the split screen reads the footage frame by frame (same files the full render uses)
    const fd = join(dir, 'frames', m.id), f0 = Math.round(m.start * P.fps), need = Math.round((m.end - m.start) * P.fps) + 2;
    const have = await readdir(fd).catch(() => []);
    if (!have.includes(`f_${String(f0).padStart(6, '0')}.jpg`) || have.length < need) {
      await rm(fd, { recursive: true, force: true }); await mkdir(fd, { recursive: true });
      await ffmpeg(['-y', '-loglevel', 'error', '-ss', (f0 / P.fps).toFixed(4), '-i', join(dir, 'source.mp4'), '-frames:v', String(need), '-q:v', '3', '-start_number', String(f0), join(fd, 'f_%06d.jpg')]);
    }
  }
  const page = await browser.newPage({ viewport: { width: 1080, height: H }, deviceScaleFactor: 0.5 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(`http://127.0.0.1:${port}/engine/scene.html?project=${P.id}&render&v=${Date.now()}`);
    await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
    await page.evaluate(([m, s]) => window.loadMoment(m, s), [m, P.style]);
    const stage = await page.$('#stage');
    for (let f = 0; f < n; f++) {
      await page.evaluate(t => window.renderAt(t), f / fps);
      await stage.screenshot({ path: join(tmp, `f_${String(f).padStart(5, '0')}.png`), omitBackground: true });
    }
  } finally { await page.close(); }
  if (errors.length) console.log('[preview]', m.template, errors[0].slice(0, 200));
  const out = join(tmp, 'out.mp4');
  await ffmpeg(['-y', '-loglevel', 'error', '-ss', m.start.toFixed(3), '-t', (n / fps).toFixed(3), '-i', join(dir, 'source.mp4'), '-framerate', String(fps), '-i', join(tmp, 'f_%05d.png'),
    '-filter_complex', `[0:v]scale=540:-2,fps=${fps}[b];[1:v]scale=540:-2[g];[b][g]overlay=format=auto:shortest=1,format=yuv420p[v]`, '-map', '[v]', '-map', '0:a?',
    '-c:v', 'libx264', '-crf', '24', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
  await ffmpeg(['-y', '-loglevel', 'error', '-ss', ((n * 0.6) / fps).toFixed(3), '-i', out, '-frames:v', '1', '-q:v', '4', join(tmp, 'poster.jpg')]);
  await rename(join(tmp, 'poster.jpg'), join(pdir, w.key + '.jpg'));
  await rename(out, join(pdir, w.key + '.mp4'));
  await rm(tmp, { recursive: true, force: true });
}
