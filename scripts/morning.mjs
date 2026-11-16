// Every morning (launchd com.bens-bta-editor.morning, 07:00): wait for the internet, start the editor's server if it
// isn't running, then the morning job: new episodes into the archive, today's 3 clips prepared (morning() in server.mjs).
// launchd starts this the moment the Mac wakes up, before Wi-Fi is back (2026-10-21: all three downloads failed with
// "Failed to resolve www.youtube.com"), so it first waits until YouTube answers, up to 15 minutes.
// Install: scripts/install-morning.sh
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { openSync } from 'node:fs';
import { readFile, readdir, rm } from 'node:fs/promises';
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

// paused clips (clip-alerts/resume.json; Ben, 2026-11-16: "pausieren und für den morgigen Run weitermachen", the Mac
// was overloaded): once the morning's clips are done, each is prepared again ("Try again"), so no more run at once than usual
const RESUME = join(ROOT, 'clip-alerts', 'resume.json');
const resume = JSON.parse(await readFile(RESUME, 'utf8').catch(() => 'null'));
if (resume?.projects?.length) {
  const json = f => readFile(f, 'utf8').then(JSON.parse, () => null);
  const today = new Date().toLocaleDateString('sv-SE');
  const busy = async () => {
    for (const id of await readdir(join(ROOT, 'projects')).catch(() => [])) {
      const P = await json(join(ROOT, 'projects', id, 'project.json'));
      if (P && !P.archived && ['analyzing', 'planning', 'rendering', 'uploaded'].includes(P.status)) return true;
    }
    return false;
  };
  // the morning job first refreshes the archive, then marks today's picks and starts them: wait for that, then for idle
  for (let i = 0; i < 240; i++) { // at most 4 hours
    const started = (await json(join(ROOT, 'clip-alerts', 'engine.json')))?.morning?.date === today;
    if ((started || i >= 60) && !(await busy())) break;
    await new Promise(r => setTimeout(r, 60 * 1000));
  }
  for (const id of resume.projects) {
    const r = await fetch(`${URL}/api/projects/${id}/analyze`, { method: 'POST' }).catch(e => ({ ok: false, statusText: e.message }));
    log(r.ok ? `resumed ${id}` : `couldn't resume ${id}: ${r.statusText}`);
  }
  await rm(RESUME, { force: true });
}
