// WebKit (the Mac app's engine) tests of the review page: smooth clock + scrubbing
import { webkit } from 'playwright';
const [pid, out] = process.argv.slice(2);
const b = await webkit.launch();
const p = await b.newPage({ viewport: { width: 1380, height: 900 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://localhost:4858/#/p/${pid}`); await p.waitForTimeout(3000);
// clock test: record every time message while playing across moments
const r = await p.evaluate(async () => {
  const v = document.querySelector('.screen video'), f = document.querySelector('.screen iframe');
  const log = [], raw = [];
  const orig = f.contentWindow.postMessage.bind(f.contentWindow);
  f.contentWindow.postMessage = (m, o) => { if (m.type === 'time') log.push([m.id, m.t]); return orig(m, o); };
  v.currentTime = 17.5; await new Promise(r => v.addEventListener('seeked', r, { once: true }));
  v.muted = true; await v.play();
  const t0 = performance.now();
  await new Promise(res => { const s = () => { raw.push(v.currentTime); performance.now() - t0 < 4000 ? requestAnimationFrame(s) : res(); }; s(); });
  v.pause();
  let back = 0, rawBack = 0, maxBack = 0;
  for (let i = 1; i < log.length; i++) if (log[i][0] && log[i][0] === log[i - 1][0] && log[i][1] < log[i - 1][1] - 1e-6) { back++; maxBack = Math.max(maxBack, log[i - 1][1] - log[i][1]); }
  for (let i = 1; i < raw.length; i++) if (raw[i] < raw[i - 1] - 1e-6) rawBack++;
  return { msgs: log.length, ids: [...new Set(log.map(x => x[0]).filter(Boolean))].length, back, maxBack, rawBack, rawSamples: raw.length, end: v.currentTime };
});
console.log('clock:', JSON.stringify(r));
// scrub test: drag across the whole bar in 40 steps, screenshot the screen every 5 steps
const bar = await p.$('.scrub'); const bb = await bar.boundingBox();
await p.mouse.move(bb.x + 2, bb.y + bb.height / 2); await p.mouse.down();
for (let i = 0; i <= 40; i++) {
  await p.mouse.move(bb.x + 2 + (bb.width - 4) * i / 40, bb.y + bb.height / 2);
  await p.waitForTimeout(120);
  if (i % 5 === 0) await (await p.$('.screen')).screenshot({ path: `${out}/scrub_${String(i).padStart(2, '0')}.png` });
}
await p.mouse.up(); await p.waitForTimeout(800);
const st = await p.evaluate(() => ({ t: document.querySelector('.screen video').currentTime, time: document.querySelector('.time').textContent }));
console.log('after scrub:', JSON.stringify(st));
console.log(errs.length ? 'PAGE ERRORS: ' + errs.join(' | ') : 'no page errors');
await b.close();
