// node scripts/wordmark.mjs -> assets/brand/bta-wordmark-{light,dark}.png
// The stacked "Behind / The / Athletes" wordmark (Inter ExtraBold, tight, left-aligned) with the
// B, T and A initials in BTA green, rendered once so graphics can use it as ctx.assets.logo.
import { chromium } from 'playwright';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = readFileSync(join(ROOT, 'assets', 'fonts', 'Inter.ttf')).toString('base64');
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 4 });
for (const [name, ink] of [['light', '#FFFFFF'], ['dark', '#000000']]) {
  await p.setContent(`<style>@font-face{font-family:I;src:url(data:font/ttf;base64,${font});font-weight:100 900}
  html,body{margin:0;background:transparent}#w{display:inline-block;padding:2px 4px 6px 2px;font:800 64px/0.9 I;letter-spacing:-0.045em;color:${ink};font-variation-settings:"opsz" 32}
  b{color:#51A051;font-weight:800}</style><div id="w"><b>B</b>ehind<br><b>T</b>he<br><b>A</b>thletes</div>`);
  await p.evaluate(() => document.fonts.ready);
  await (await p.$('#w')).screenshot({ path: join(ROOT, 'assets', 'brand', `bta-wordmark-${name}.png`), omitBackground: true });
}
await b.close();
