// node scripts/sfxcheck.mjs [slug ...] — load library graphics with their sample content and check their sound cues
// (lib/sfx.mjs, assets/sfx/GUIDE.md): valid names, inside 0.3 s … d - 0.4 s, at most 3 (5 for clicks), 0.25 s apart.
// Prints one line per graphic; page errors count as failures. No slug: every library graphic.
import { chromium } from 'playwright';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SFX, ROLES } from '../lib/sfx.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIB = join(ROOT, 'library');
const slugs = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(LIB).filter(s => existsSync(join(LIB, s, 'meta.json')) && existsSync(join(LIB, s, 'scene.js')));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 0.25 });
let bad = 0;
for (const slug of slugs) {
  const meta = JSON.parse(readFileSync(join(LIB, slug, 'meta.json'), 'utf8'));
  const d = Math.min(meta.max || 3, Math.max(meta.min || 1.5, ((meta.min || 1.5) + (meta.max || 3)) / 2));
  const errors = [];
  const onErr = e => errors.push(e.message || e.text?.() || String(e));
  p.on('pageerror', onErr);
  try {
    await p.goto(`http://127.0.0.1:${process.env.BROLL_PORT || 4898}/engine/scene.html?render&aspect=${1920 / 1080}&v=${Date.now()}`);
    await p.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
    await p.evaluate(([slug, c, d]) => window.loadMoment({ id: 'check-' + slug, start: 0, end: d, template: slug, content: c, type: '', place: 'full' }, 'black'), [slug, meta.sample || {}, d]);
    for (const t of [0.5, d / 2, d - 0.1]) await p.evaluate(t => window.renderAt(t), t);
    const cues = await p.evaluate(() => window.soundCues());
    if (!Array.isArray(cues)) errors.push('sounds is not an array');
    else {
      const ticks = cues.filter(c => ['click', 'click-soft', 'tick'].includes(ROLES[c.s] ? c.s : SFX[c.s]?.role)).length;
      if (cues.length > (ticks ? 5 : 3)) errors.push(`${cues.length} cues (max ${ticks ? 5 : 3})`);
      cues.forEach((c, i) => {
        if (!SFX[c.s] && !ROLES[c.s]) errors.push(`unknown sound "${c.s}"`);
        if (!(c.t >= 0.3 && c.t <= d - 0.3)) errors.push(`"${c.s}" at ${Number(c.t).toFixed(2)} s is outside 0.3 … ${(d - 0.3).toFixed(2)} s`);
        if (i && c.t - cues[i - 1].t < 0.25) errors.push(`"${c.s}" only ${(c.t - cues[i - 1].t).toFixed(2)} s after the one before`);
      });
    }
    console.log(`${errors.length ? '✗' : '✓'} ${slug} (${d.toFixed(1)} s): ${(cues || []).map(c => `${c.s}@${Number(c.t).toFixed(2)}`).join(' ') || 'entrance only'}${errors.length ? '  — ' + errors.join('; ') : ''}`);
  } catch (e) { errors.push(e.message); console.log(`✗ ${slug}: ${e.message.split('\n')[0]}`); }
  p.off('pageerror', onErr);
  if (errors.length) bad++;
}
await b.close();
console.log(`${slugs.length - bad}/${slugs.length} ok`);
process.exit(bad ? 1 : 0);
