// node scripts/icon.mjs -> mac/icon-1024.png + public/icon.png (the BTA Studio app icon)
// macOS grid: an 824 px squircle centred on a 1024 canvas; black tile, the stacked wordmark, a green motion bar.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = readFileSync(join(ROOT, 'assets', 'fonts', 'Inter.ttf')).toString('base64');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
await p.setContent(`<style>@font-face{font-family:I;src:url(data:font/ttf;base64,${font});font-weight:100 900}
html,body{margin:0;background:transparent}
#t{position:absolute;left:100px;top:100px;width:824px;height:824px;border-radius:185px;background:linear-gradient(180deg,#151515,#000);box-shadow:0 12px 28px rgba(0,0,0,.28);overflow:hidden}
#w{position:absolute;left:150px;top:205px;font:800 156px/0.9 I;letter-spacing:-0.05em;color:#fff}
#w b{color:#51A051;font-weight:800}
.bar{position:absolute;height:34px;border-radius:17px;background:#51A051}
</style><div id="t"><div id="w"><b>B</b>ehind<br><b>T</b>he<br><b>A</b>thletes</div>
<div class="bar" style="left:150px;top:648px;width:300px"></div><div class="bar" style="left:478px;top:648px;width:120px;opacity:.55"></div><div class="bar" style="left:626px;top:648px;width:48px;opacity:.3"></div></div>`);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: join(ROOT, 'mac', 'icon-1024.png'), omitBackground: true });
await b.close();
