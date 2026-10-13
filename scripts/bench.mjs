// node scripts/bench.mjs <projectId> [style] -> /tmp/broll-bench-<style>.png
// Renders every template with sample content at a few points in time, one row per template.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { TEMPLATES } from '../shared/templates.mjs';
const [id, style = 'clean'] = process.argv.slice(2);
const SAMPLE = {
  statement: { lines: ['Make something', 'people truly want'], accent: 'want' },
  number: { value: '€4.50', label: 'a day, max' },
  list: { lead: 'No', items: ['keys', 'coins', 'queues'], mark: 'cross' },
  cards: { stills: [1, 5, 9, 13], caption: 'A day in my life' },
  compare: { leftTitle: 'Before', leftText: 'Dragging bags all day', rightTitle: 'After', rightText: 'Hands free in the city' },
  endcard: { title: 'Follow for more', subtitle: '@benjaminkapell' },
  keyword: { text: 'talk to users' },
  highlight: { label: 'me, every day' },
  counter: { value: '10', label: 'rules' },
  title: { text: '10 rules for founders' },
  pip: { lines: ['Build fast,', 'then iterate faster.'], layout: 'top' },
};
const dir = '/tmp/broll-bench'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.25 });
p.on('pageerror', e => console.log('ERR', e.message));
let n = 0; const names = Object.keys(TEMPLATES);
for (const k of names) {
  await p.goto(`http://127.0.0.1:4848/engine/scene.html?project=${id}&moment=none&render`).catch(() => {});
  await p.waitForFunction(() => typeof window.loadMoment === 'function');
  const d = 2.4;
  await p.evaluate(([k, c, s, d]) => window.loadMoment({ id: 'bench' + k, start: 2, end: 2 + d, template: k, content: c, type: '' }, s), [k, SAMPLE[k], style, d]);
  for (const f of [0.12, 0.3, 0.6, 1.0, 1.5, 2.0, 2.3]) {
    await p.evaluate(t => window.renderAt(t), f * d / 2.4);
    await p.screenshot({ path: `${dir}/s_${String(n++).padStart(3, '0')}.png` });
  }
}
await b.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/s_%03d.png`, '-vf', `tile=7x${names.length}:padding=3:color=gray`, '-frames:v', '1', `/tmp/broll-bench-${style}.png`]);
console.log(`/tmp/broll-bench-${style}.png`);
