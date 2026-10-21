// node scripts/render-one.mjs <project id> — render a project with the code on disk (lib/render.mjs), using the
// running server only for its files (handy when the server can't be restarted because it is busy)
import { join } from 'node:path';
import { readJSON, writeJSON, ROOT } from '../lib/util.mjs';
import { renderProject } from '../lib/render.mjs';

const id = process.argv[2], port = Number(process.env.PORT || 4898);
const dir = join(ROOT, 'projects', id);
const update = async v => { const P = await readJSON(join(dir, 'project.json')); await writeJSON(join(dir, 'project.json'), { ...P, ...v }); if (v.step) console.log(v.step); };
await update({ status: 'rendering', step: 'Starting the renderer', progress: 0, error: null });
await renderProject(dir, port, update);
await update({ status: 'done', step: 'Done', progress: 1, rendered: new Date().toISOString() });
