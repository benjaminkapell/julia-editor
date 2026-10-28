// Finished clips outside the project folders (Ben, 2026-10-28): "Show in Finder" used to open the project's working
// folder with final.mp4 selected, and deleting the files there deleted the whole project (clip 3 of the Burkhardt
// shorts). Every render is now also in ~/Movies/Ben's BTA Editor under the clip's name, as a hard link: it takes no
// extra space, and deleting it there leaves the project whole.
import { link, mkdir, rm, stat, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { readJSON } from './util.mjs';

export const EXPORTS = join(homedir(), 'Movies', "Ben's BTA Editor");

// "Thorsten Burkhardt · Shorts 3/5" -> "Thorsten Burkhardt · Shorts 3-5.mp4"
const fileName = P => (String(P.name || P.topic || P.id).replace(/[/\\:]/g, '-').replace(/[^\p{L}\p{N} ·.,'()&!?+-]/gu, '')
  .replace(/\s+/g, ' ').trim().slice(0, 120) || P.id) + '.mp4';

// the clip's final.mp4 in the exports folder, again after every render (a render writes a new file); its path, or null
export async function exportFinal(dir) {
  const P = await readJSON(join(dir, 'project.json')), final = join(dir, 'final.mp4');
  const f = await stat(final).catch(() => null);
  if (!P || !f) return null;
  await mkdir(EXPORTS, { recursive: true });
  let target = join(EXPORTS, fileName(P));
  const there = await stat(target).catch(() => null);
  // another clip's video under the same name: this one gets its id too
  if (there && there.ino !== f.ino && P.exported !== target) target = target.replace(/\.mp4$/, ` (${P.id.slice(-4)}).mp4`);
  if (P.exported && P.exported !== target) await rm(P.exported, { force: true }); // renamed since: no second copy
  if ((await stat(target).catch(() => null))?.ino === f.ino) return target;
  await rm(target, { force: true });
  await link(final, target).catch(() => copyFile(final, target)); // another disk: a copy
  return target;
}
