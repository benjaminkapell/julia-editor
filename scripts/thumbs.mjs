// node scripts/thumbs.mjs [slug ...] — the library's preview pictures (library/<slug>/thumb.jpg) in Julia's look,
// one frame at 60 % of the graphic over a sample still (Julia Editor, 2026-11-18: the BTA previews were black and green).
// Without slugs: every graphic the library shows (library/hidden.json stays out).
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), LIB = join(ROOT, 'library');
const hidden = new Set(JSON.parse(readFileSync(join(LIB, 'hidden.json'), 'utf8')).hidden);
const slugs = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(LIB).filter(s => !s.startsWith('_') && !s.startsWith('.') && !s.startsWith('made-') && !hidden.has(s) && existsSync(join(LIB, s, 'scene.js')));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.5 });
let ok = 0;
for (const slug of slugs) {
  const meta = JSON.parse(readFileSync(join(LIB, slug, 'meta.json'), 'utf8'));
  const d = Math.min(meta.max || 3, Math.max(meta.min || 1.5, ((meta.min || 1.5) + (meta.max || 3)) / 2));
  const errs = [];
  p.removeAllListeners('pageerror'); p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto(`http://127.0.0.1:${process.env.PORT || 4988}/engine/scene.html?render&aspect=${1920 / 1080}&v=${Date.now()}`);
    await p.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
    await p.evaluate(([slug, c, d]) => window.loadMoment({ id: 'thumb-' + slug, start: 0, end: d, template: slug, content: c, type: '', place: 'full' }, 'julia'), [slug, meta.sample || {}, d]);
    if (meta.type === 'overlay') await p.evaluate(() => { const s = document.createElement('style'); s.textContent = 'html,body{background:#7d8794 url(/library/_assets/still2.jpg) center/cover no-repeat !important;min-height:100vh}'; document.head.appendChild(s); });
    await p.evaluate(t => window.renderAt(t), d * 0.6);
    const png = join(LIB, slug, 'thumb.png');
    await p.screenshot({ path: png });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=360:-2', '-q:v', '4', join(LIB, slug, 'thumb.jpg')]);
    rmSync(png);
    ok++;
    console.log(`${slug}${errs.length ? '  ERRORS: ' + [...new Set(errs)].join(' | ') : ''}`);
  } catch (e) { console.log(`${slug}  FAILED: ${e.message.split('\n')[0]}`); }
}
await b.close();
console.log(`${ok}/${slugs.length} previews in Julia's look`);
