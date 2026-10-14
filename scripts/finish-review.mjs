// node scripts/finish-review.mjs <slug ...>
// The last step of a library build, on its own: checks a graphic renders without page errors and renders
// the review clips Ben watches on the Review page. For builds whose runner stopped early, or to redo clips.
// Waits while Claude is still writing a graphic (status "building").
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { run, ROOT, readJSON, writeJSON } from '../lib/util.mjs';
import { renderReviewClips } from '../lib/reviewclips.mjs';

const PORT = Number(process.env.BROLL_PORT || 4959);
process.env.BROLL_PORT = String(PORT);
const slugs = process.argv.slice(2);
await Promise.all(slugs.map(async slug => {
  const file = join(ROOT, 'library', slug, 'meta.json');
  let m = await readJSON(file);
  for (let i = 0; m?.status === 'building' && i < 360; i++) { await new Promise(r => setTimeout(r, 10000)); m = await readJSON(file); }
  if (!m || m.status !== 'review') return console.log(`${slug}: ${m?.status || 'missing'}, skipped`);
  const chk = existsSync(join(ROOT, 'library', slug, 'scene.js')) ? await run('node', [join(ROOT, 'scripts', 'libshot.mjs'), slug]).catch(e => 'ERRORS: ' + e.message) : 'ERRORS: no scene.js';
  if (/ERRORS:/.test(chk)) { m.status = 'failed'; m.error = chk.split('ERRORS:')[1].trim().slice(0, 500); await writeJSON(file, m); return console.log(`${slug}: FAILED ${m.error}`); }
  m.built = m.built || new Date().toISOString(); await writeJSON(file, m);
  await renderReviewClips(slug, PORT);
  console.log(`${slug}: ready for review`);
}));
