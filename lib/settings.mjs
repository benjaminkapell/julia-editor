// App settings for this Mac (settings.json in the app folder, not in git, so every teammate has their own).
// madeForClip: after planning, build a new graphic for every moment (lib/bespoke.mjs). Off by default:
// it costs a lot of Claude usage, so a fresh install only picks graphics from the library.
import { join } from 'node:path';
import { ROOT, readJSON, writeJSON } from './util.mjs';

const FILE = join(ROOT, 'settings.json');
const DEFAULTS = { madeForClip: false };
export const getSettings = async () => ({ ...DEFAULTS, ...(await readJSON(FILE, {})) });
export async function setSettings(v) {
  const s = await getSettings();
  if (typeof v.madeForClip === 'boolean') s.madeForClip = v.madeForClip;
  await writeJSON(FILE, s);
  return s;
}
