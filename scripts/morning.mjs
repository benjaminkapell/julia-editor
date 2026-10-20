// Every morning (launchd com.bens-bta-editor.morning, 07:00): start the editor's server if it isn't running,
// then the morning job: new episodes into the archive, today's 3 clips prepared (see morning() in server.mjs).
// Install: scripts/install-morning.sh
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'http://127.0.0.1:4898';
const up = () => fetch(URL + '/api/engine').then(r => r.ok, () => false);

if (!(await up())) {
  const log = openSync(join(ROOT, 'server.log'), 'a');
  spawn(process.execPath, ['server.mjs'], { cwd: ROOT, detached: true, stdio: ['ignore', log, log] }).unref();
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise(r => setTimeout(r, 1000));
}
const r = await fetch(URL + '/api/engine/morning', { method: 'POST' }).catch(e => ({ ok: false, statusText: e.message }));
console.log(new Date().toISOString(), r.ok ? 'morning job started' : `couldn't start: ${r.statusText}`);
