// Every morning (launchd com.bens-bta-editor.morning, 07:00): wait for the internet, start the editor's server if it
// isn't running, then the morning job: new episodes into the archive, today's 3 clips prepared (morning() in server.mjs).
// launchd starts this the moment the Mac wakes up, before Wi-Fi is back (2026-10-21: all three downloads failed with
// "Failed to resolve www.youtube.com"), so it first waits until YouTube answers, up to 15 minutes.
// Install: scripts/install-morning.sh
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'http://127.0.0.1:4898';
const up = () => fetch(URL + '/api/engine').then(r => r.ok, () => false);
const log = m => console.log(new Date().toISOString(), m);

// online = the name resolves AND a real request gets an answer (a captive portal or half-up Wi-Fi fails the second)
const HOST = process.env.MORNING_CHECK_HOST || 'www.youtube.com';
const online = async () => {
  try {
    await lookup(HOST);
    const r = await fetch(`https://${HOST}/`, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    return r.status < 500;
  } catch { return false; }
};
const WAIT = Number(process.env.MORNING_WAIT_SECONDS || 15 * 60), EVERY = 15;
let waited = 0;
while (!(await online())) {
  if (waited >= WAIT) { log(`no internet after ${WAIT / 60} min; trying anyway (Try again works later)`); break; }
  if (!waited) log('waiting for the internet …');
  await new Promise(r => setTimeout(r, EVERY * 1000));
  waited += EVERY;
}
if (waited && waited < WAIT) log(`online after ${waited} s`);

if (!(await up())) {
  const log = openSync(join(ROOT, 'server.log'), 'a');
  spawn(process.execPath, ['server.mjs'], { cwd: ROOT, detached: true, stdio: ['ignore', log, log] }).unref();
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise(r => setTimeout(r, 1000));
}
if (process.env.MORNING_DRY) { log('dry run: not starting the morning job'); process.exit(0); }
const r = await fetch(URL + '/api/engine/morning', { method: 'POST' }).catch(e => ({ ok: false, statusText: e.message }));
log(r.ok ? 'morning job started' : `couldn't start: ${r.statusText}`);
