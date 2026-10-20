// Setup check and updates, so teammates never need the Terminal.
//  doctor(): is everything BTA Studio needs on this Mac (ffmpeg, the Python tools, the renderer, Claude logged in)?
//  updateStatus() / applyUpdate(): new versions from Ben's GitHub repo (git pull), then the server restarts
//  itself (exit 75; the Mac app starts it again).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { run, ROOT, PY } from './util.mjs';

const ok = p => p.then(() => true, () => false);
let doctorCache = null;

export async function doctor(fresh = false) {
  if (doctorCache && !fresh && Date.now() - doctorCache.at < 5 * 60 * 1000) return doctorCache.r;
  const checks = [];
  const add = (key, label, pass, fix) => checks.push({ key, label, ok: pass, fix: pass ? '' : fix });
  add('ffmpeg', 'ffmpeg (video tools)', await ok(run('ffmpeg', ['-version'])), 'Run the installer again (“BTA Studio installieren”).');
  add('python', 'Whisper and Apple Vision (Python)', existsSync(PY) && await ok(run(PY, ['-c', 'import mlx_whisper, Vision, Quartz'])), 'Run the installer again (“BTA Studio installieren”).');
  add('clipalert', 'Clip Alert (YouTube captions)', existsSync(PY) && await ok(run(PY, ['-c', 'import yt_dlp, youtube_transcript_api'])), 'Click “Update”, or run the installer again (“BTA Studio installieren”).');
  let chrome = false; try { chrome = existsSync(chromium.executablePath()); } catch {}
  add('chromium', 'Renderer (Chromium)', chrome, 'Run the installer again (“BTA Studio installieren”).');
  let claude = null;
  try { claude = JSON.parse(await run('claude', ['auth', 'status', '--json'], { timeout: 20000 })); } catch {}
  add('claude', 'Claude installed', !!claude, 'Run the installer again: it installs Claude Code.');
  if (claude) add('login', 'Claude logged in', claude.loggedIn === true, 'Open Terminal and run:  claude auth login  (log in with your own Claude account), then click “Check again”.');
  const r = { ok: checks.every(c => c.ok), checks, account: claude?.email || null };
  doctorCache = { at: Date.now(), r };
  return r;
}

const git = (args, timeout = 60000) => run('git', args, { cwd: ROOT, timeout });
let updCache = null;

// what's new on GitHub (fetched at most every 10 minutes)
export async function updateStatus(fresh = false) {
  if (updCache && !fresh && Date.now() - updCache.at < 10 * 60 * 1000) return updCache.r;
  let r;
  try {
    await git(['fetch', '--quiet', 'origin']);
    const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const behind = +(await git(['rev-list', '--count', `HEAD..origin/${branch}`])).trim();
    const log = behind ? (await git(['log', '--format=%s', `HEAD..origin/${branch}`, '-n', '8'])).trim().split('\n').filter(Boolean) : [];
    r = { ok: true, behind, changes: log, version: (await git(['log', '-1', '--format=%cs %h'])).trim() };
  } catch (e) { r = { ok: false, behind: 0, changes: [], error: e.message.slice(-300) }; }
  updCache = { at: Date.now(), r };
  return r;
}

export async function applyUpdate() {
  const before = (await git(['rev-parse', 'HEAD'])).trim();
  // a teammate's own changes (e.g. a kept graphic) are set aside and put back on top
  await git(['-c', 'rebase.autoStash=true', 'pull', '--rebase', '--autostash', '--quiet'], 5 * 60 * 1000);
  const changed = (await git(['diff', '--name-only', before, 'HEAD'])).split('\n');
  if (changed.some(f => /^package(-lock)?\.json$/.test(f))) { await run('npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT, timeout: 10 * 60 * 1000 }); await run('npx', ['playwright', 'install', 'chromium'], { cwd: ROOT, timeout: 10 * 60 * 1000 }); }
  if (changed.includes('requirements.txt')) await run(join(ROOT, '.venv', 'bin', 'pip'), ['install', '-q', '-r', 'requirements.txt'], { cwd: ROOT, timeout: 10 * 60 * 1000 });
  updCache = null; doctorCache = null;
  return { updated: before !== (await git(['rev-parse', 'HEAD'])).trim(), appChanged: changed.some(f => f.startsWith('mac/')) };
}
