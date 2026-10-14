// Review clips for new library graphics: each one played over the real BTA moment it was built for
// (the Short in testclips/<id>.mp4, from brief.moment), once in the listener's half and once full screen,
// BTA Black look, 540 px, with sound. Ben watches these on the Review page and keeps, redoes or drops.
import { mkdir, rm, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { run, ROOT, readJSON } from './util.mjs';

const LIB = join(ROOT, 'library');
const CLIPS = join(ROOT, 'testclips');
const FALLBACK = { short: 'pz0FE3sS9Mg', start: 8 }; // a stacked BTA clip, for graphics without a moment

// the graphic's sample content is the real moment's content, so the clip shows exactly what was planned
export async function renderReviewClips(slug, port) {
  const dir = join(LIB, slug);
  const meta = await readJSON(join(dir, 'meta.json'));
  if (!meta) throw new Error('no graphic ' + slug);
  const brief = (await readJSON(join(LIB, 'briefs.json'), [])).find(b => b.slug === slug) || {};
  let mo = meta.moment || brief.moment || FALLBACK;
  if (!existsSync(join(CLIPS, mo.short + '.mp4'))) mo = FALLBACK;
  const want = mo.end ? mo.end - mo.start : (meta.min + meta.max) / 2;
  const d = +Math.min(meta.max || 3.5, Math.max(meta.min || 1.5, want)).toFixed(2);
  const places = meta.type === 'overlay' ? ['full'] : [mo.place || 'bottom', 'full'];
  const fps = 30, n = Math.round(d * fps), lead = 0.6; // a little footage before and after the graphic
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  try {
    for (const place of places) {
      const tmp = join(dir, '.review-' + place);
      await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.5 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        await page.goto(`http://127.0.0.1:${port}/engine/scene.html?render&aspect=${16 / 9}&clip=${mo.short}&v=${Date.now()}`);
        await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
        await page.evaluate(([slug, c, d, place]) => window.loadMoment({ id: 'review-' + slug, start: 0, end: d, template: slug, content: c, type: place === 'full' ? '' : 'half', place }, 'black'), [slug, meta.sample || {}, d, place]);
        const stage = await page.$('#stage');
        for (let f = 0; f < n; f++) {
          await page.evaluate(t => window.renderAt(t), f / fps);
          await stage.screenshot({ path: join(tmp, `f_${String(f).padStart(5, '0')}.png`), omitBackground: true });
        }
      } finally { await page.close(); }
      if (errors.length) console.log('[review]', slug, errors[0].slice(0, 200));
      const out = join(tmp, 'out.mp4'), s0 = Math.max(0, mo.start - lead);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', s0.toFixed(3), '-t', (d + 2 * lead).toFixed(3), '-i', join(CLIPS, mo.short + '.mp4'), '-framerate', String(fps), '-i', join(tmp, 'f_%05d.png'),
        '-filter_complex', `[0:v]scale=540:960:force_original_aspect_ratio=increase,crop=540:960,fps=${fps}[b];[1:v]scale=540:-2,setpts=PTS+${(mo.start - s0).toFixed(3)}/TB[g];[b][g]overlay=format=auto:eof_action=pass,format=yuv420p[v]`,
        '-map', '[v]', '-map', '0:a?', '-t', (d + 2 * lead).toFixed(3), '-c:v', 'libx264', '-crf', '23', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
      await rename(out, join(dir, `review-${place === 'full' ? 'full' : 'half'}.mp4`));
      await rm(tmp, { recursive: true, force: true });
    }
  } finally { await browser.close(); }
  return { moment: mo, d };
}
