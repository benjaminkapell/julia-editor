import { webkit } from 'playwright';
const [pid, out] = process.argv.slice(2);
const b = await webkit.launch();
const p = await b.newPage({ viewport: { width: 1380, height: 1000 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto(`http://localhost:4898/#/p/${pid}`); await p.waitForTimeout(4000);
const get = async () => (await (await fetch(`http://localhost:4898/api/projects/${pid}`)).json()).plan.moments[0];
for (const k of ['versus', 'fine-ticket', 'stat-ring']) {
  const sel = p.locator('.moment').first().locator('.head select');
  await sel.selectOption(k);
  const t0 = Date.now();
  await p.waitForFunction(() => !document.body.innerText.includes('Claude is writing the text'), null, { timeout: 120000 });
  await p.waitForTimeout(1200);
  const m = await get();
  console.log(`picked ${k} -> saved ${m.template} (${m.place}) in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, JSON.stringify(m.content), '|', m.reason.slice(0, 120));
}
// edit a text field, twice (the second edit used to get lost after the first save)
const card = p.locator('.moment').first();
const f = card.locator('.body input.field').first();
await f.fill('Edit eins'); await p.waitForTimeout(1000);
await f.fill('Edit zwei'); await p.waitForTimeout(1200);
const m = await get();
console.log('after two edits:', JSON.stringify(m.content), '| alts:', (m.alternatives || []).map(a => a.template).join(', '));
await card.screenshot({ path: out + '/picked.png' });
console.log(errs.length ? 'PAGE ERRORS: ' + errs.join(' | ') : 'no page errors');
await b.close();
