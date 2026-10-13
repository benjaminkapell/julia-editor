// node scripts/seekcheck.mjs [slug ...] -> for every library graphic: is the picture at time t the same
// however you got there (fresh load, played forward, jumped back)? Graphics that keep state between
// frames fail this and stutter when Ben scrubs. Prints the SSIM per graphic (1 = identical).
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.BROLL_PORT || 4858;
const only = process.argv.slice(2);
const slugs = readdirSync(join(ROOT, 'library')).filter(s => existsSync(join(ROOT, 'library', s, 'scene.js')) && (!only.length || only.includes(s)));
const tmp = mkdtempSync(join(tmpdir(), 'seekcheck-'));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.4 });
// ffmpeg prints the SSIM summary on stderr
const ssim = (a, c) => Number(spawnSync('ffmpeg', ['-i', a, '-i', c, '-lavfi', 'ssim', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/All:([\d.]+)/)?.[1] ?? 'NaN');
const results = [];
for (const slug of slugs) {
  const meta = JSON.parse(readFileSync(join(ROOT, 'library', slug, 'meta.json'), 'utf8'));
  const d = Math.min(meta.max || 3, Math.max(meta.min || 1.5, ((meta.min || 1.5) + (meta.max || 3)) / 2));
  const scores = [];
  for (const place of meta.type === 'overlay' ? ['full'] : ['full', 'bottom']) {
    const mom = { id: 'seek-' + slug, start: 0, end: d, template: slug, content: meta.sample || {}, type: place === 'full' ? '' : 'half', place };
    for (const f of [0.35, 0.6]) {
      const t = +(f * d).toFixed(3);
      await p.goto(`http://127.0.0.1:${PORT}/engine/scene.html?render&aspect=${16 / 9}&v=${Date.now()}`);
      await p.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
      await p.evaluate(([m]) => window.loadMoment(m, 'black'), [mom]);
      await p.evaluate(t => window.renderAt(t), t);
      const A = join(tmp, `${slug}-${place}-${f}-a.png`); await p.screenshot({ path: A });
      // same graphic, played forward from 0, jumped past t, then back to t
      await p.goto(`http://127.0.0.1:${PORT}/engine/scene.html?render&aspect=${16 / 9}&v=${Date.now()}`);
      await p.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
      await p.evaluate(([m]) => window.loadMoment(m, 'black'), [mom]);
      for (let x = 0; x < t; x += 1 / 30) await p.evaluate(x => window.renderAt(x), x);
      await p.evaluate(x => window.renderAt(x), d * 0.92);
      await p.evaluate(x => window.renderAt(x), d * 0.1);
      await p.evaluate(t => window.renderAt(t), t);
      const B = join(tmp, `${slug}-${place}-${f}-b.png`); await p.screenshot({ path: B });
      scores.push(ssim(A, B));
    }
  }
  const min = Math.min(...scores);
  results.push([slug, min]);
  console.log(`${min >= 0.985 ? 'ok  ' : 'FAIL'} ${slug.padEnd(18)} ${min.toFixed(4)}`);
}
await b.close();
const bad = results.filter(r => !(r[1] >= 0.985));
console.log(`\n${results.length - bad.length}/${results.length} deterministic${bad.length ? '; failing: ' + bad.map(r => r[0]).join(', ') : ''}`);
