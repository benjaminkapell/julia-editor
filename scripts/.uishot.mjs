import { chromium } from 'playwright';
const [url, out, scroll = '0', w = '1380', hgt = '900'] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +hgt } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto(url); await p.waitForTimeout(2500);
if (+scroll) { await p.evaluate(y => window.scrollTo(0, y), +scroll); await p.waitForTimeout(600); }
await p.screenshot({ path: out });
console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'no errors');
await b.close();
