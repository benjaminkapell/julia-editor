// node scripts/recut.mjs <project id> — cut an engine clip again from its download (lib/clipmaker.mjs recutClip):
// the plan, the hook and the captions' text and keywords stay, the graphics move with their sentences.
import { join } from 'node:path';
import { readJSON, writeJSON, ROOT } from '../lib/util.mjs';
import { recutClip } from '../lib/clipmaker.mjs';

const id = process.argv[2];
if (!id) { console.error('usage: node scripts/recut.mjs <project id>'); process.exit(1); }
const dir = join(ROOT, 'projects', id);
const update = async v => { const P = await readJSON(join(dir, 'project.json')); await writeJSON(join(dir, 'project.json'), { ...P, ...v }); if (v.step) console.log(v.step); };
await recutClip(dir, update);
