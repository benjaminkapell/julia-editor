// node scripts/libshot.mjs <slug> [aspect]
// Renders a library graphic with its sample content: 8 moments x (3 BTA looks + the bottom half of a
// stacked clip for full-screen graphics) -> library/<slug>/check.png, plus thumb.jpg (Julia look, 60 %).
// Prints page errors so the generator can fix them.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [slug, aspect = String(16 / 9)] = process.argv.slice(2);
const dir = join(ROOT, 'library', slug);
if (!existsSync(join(dir, 'meta.json')) || !existsSync(join(dir, 'scene.js'))) { console.error('need meta.json and scene.js in ' + dir); process.exit(1); }
const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
const d = Math.min(meta.max || 3, Math.max(meta.min || 1.5, ((meta.min || 1.5) + (meta.max || 3)) / 2));
const tmp = join('/tmp', 'libshot-' + slug); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
const times = [0.08, 0.2, 0.33, 0.45, 0.6, 0.75, 0.88, 0.97].map(f => +(f * d).toFixed(3));
const looks = ['julia']; // Julia Editor: her look only
const rows = meta.type === 'overlay' ? looks.map(l => [l, 'full']) : [...looks.map(l => [l, 'full']), ['julia', 'bottom']];
const errors = [];
const b = await chromium.launch();
const H = Math.round(1080 * Number(aspect));
const p = await b.newPage({ viewport: { width: 1080, height: H }, deviceScaleFactor: 0.5 });
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
let n = 0;
try {
  for (const [look, place] of rows) {
    await p.goto(`http://127.0.0.1:${process.env.BROLL_PORT || 4988}/engine/scene.html?render&aspect=${aspect}&v=${Date.now()}`);
    await p.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
    await p.evaluate(([slug, c, s, d, place]) => window.loadMoment({ id: 'check-' + slug, start: 0, end: d, template: slug, content: c, type: place === 'full' ? '' : 'half', place }, s), [slug, meta.sample || {}, look, d, place]);
    // the page background shows through overlays: a mid-grey "footage" stand-in makes them readable in the sheet
    if (meta.type === 'overlay' || place !== 'full') await p.evaluate(() => {
      // a photo stand-in for footage (sample still), so legibility over real video can be judged
      const s = document.createElement('style');
      s.textContent = 'html,body{background:#7d8794 url(/library/_assets/still2.jpg) center/cover no-repeat !important;min-height:100vh}';
      document.head.appendChild(s);
    });
    // a magenta dashed box: TikTok's For You safe zone (shared/safe.mjs), keep text inside it
    await p.evaluate(() => { const l = document.createElement('div'); l.id = 'safe'; Object.assign(l.style, { position: 'fixed', left: '6.94%', width: '76.39%', top: '13.02%', height: '61.98%', border: '4px dashed #ff00ff', zIndex: 99999, pointerEvents: 'none' }); document.body.appendChild(l); });
    for (const t of times) {
      await p.evaluate(t => window.renderAt(t), t);
      await p.screenshot({ path: join(tmp, `s_${String(n++).padStart(3, '0')}.png`) });
    }
    if (look === 'julia' && place === 'full') {
      await p.evaluate(() => document.getElementById('safe')?.remove());
      await p.evaluate(t => window.renderAt(t), d * 0.6);
      await p.screenshot({ path: join(dir, 'thumb.png') });
    }
  }
} catch (e) { errors.push(String(e.message || e)); }
await b.close();
if (n) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 's_%03d.png'), '-vf', `scale=270:-2,tile=8x${rows.length}:padding=4:color=0xff00ff`, '-frames:v', '1', join(dir, 'check.png')]);
  if (existsSync(join(dir, 'thumb.png'))) { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'thumb.png'), '-vf', 'scale=360:-2', '-q:v', '4', join(dir, 'thumb.jpg')]); rmSync(join(dir, 'thumb.png')); }
}
console.log(`check: ${join(dir, 'check.png')}  (rows: ${rows.map(r => r.join('/')).join(', ')}; columns: t = ${times.join(', ')} s of ${d.toFixed(2)} s)`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors');
