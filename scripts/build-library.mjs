// node scripts/build-library.mjs [slug ...]  -> builds every brief in library/briefs.json that isn't ready yet
// (or waiting for review, or dropped). Briefs with "status": "review" land on the Review page first.
// Runs in the background; progress goes to library/build.log. Needs the server on :4848 (starts one if missing).
import { readFile, appendFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import net from 'node:net';
import { LIB, enqueue, jobs } from '../lib/generate.mjs';
import { ROOT, readJSON } from '../lib/util.mjs';

const log = async s => { const line = `[${new Date().toISOString().slice(11, 19)}] ${s}`; console.log(line); await appendFile(join(LIB, 'build.log'), line + '\n'); };
// its own server on :4949, so the build keeps going when the app (and its :4848 server) is closed
const PORT = 4979;
process.env.BROLL_PORT = String(PORT); // libshot (run by Claude) inherits this
const up = () => new Promise(r => { const s = net.connect(PORT, '127.0.0.1', () => { s.end(); r(true); }); s.on('error', () => r(false)); });
if (!(await up())) {
  spawn(process.execPath, ['server.mjs'], { cwd: ROOT, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(PORT) } }).unref();
  for (let i = 0; i < 50 && !(await up()); i++) await new Promise(r => setTimeout(r, 200));
}
const only = process.argv.slice(2);
const briefs = JSON.parse(await readFile(join(LIB, 'briefs.json'), 'utf8')).filter(b => !only.length || only.includes(b.slug));
const todo = [];
for (const b of briefs) { const m = await readJSON(join(LIB, b.slug, 'meta.json')); if (!['ready', 'review', 'dropped'].includes(m?.status)) todo.push(b); }
const conc = Number(process.env.CONCURRENCY || 3);
await log(`building ${todo.length} graphics, ${conc} at a time`);
for (const b of todo) enqueue(b.slug, b, { onLog: log }, conc);
while ([...jobs.values()].some(j => j.status === 'queued' || j.status === 'building')) await new Promise(r => setTimeout(r, 3000));
const all = [...jobs.values()];
await log(`finished: ${all.filter(j => j.status === 'done').length} ok, ${all.filter(j => j.status === 'failed').length} failed (${all.filter(j => j.status === 'failed').map(j => j.slug).join(', ')})`);
