// Setup check: is everything the editor needs on this Mac (ffmpeg, the Python tools, the renderer, Claude logged in)?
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
  add('ffmpeg', 'ffmpeg (video tools)', await ok(run('ffmpeg', ['-version'])), 'Run the setup in README.md again.');
  add('python', 'Whisper and Apple Vision (Python)', existsSync(PY) && await ok(run(PY, ['-c', 'import mlx_whisper, Vision, Quartz'])), 'Run the setup in README.md again.');
  add('clipalert', 'Clip Alert (YouTube captions)', existsSync(PY) && await ok(run(PY, ['-c', 'import yt_dlp, youtube_transcript_api'])), 'Run the setup in README.md again.');
  let chrome = false; try { chrome = existsSync(chromium.executablePath()); } catch {}
  add('chromium', 'Renderer (Chromium)', chrome, 'Run the setup in README.md again.');
  let claude = null;
  try { claude = JSON.parse(await run('claude', ['auth', 'status', '--json'], { timeout: 20000 })); } catch {}
  add('claude', 'Claude installed', !!claude, 'Install Claude Code, then log in.');
  if (claude) add('login', 'Claude logged in', claude.loggedIn === true, 'Open Terminal and run:  claude auth login  (log in with your own Claude account), then click “Check again”.');
  const r = { ok: checks.every(c => c.ok), checks, account: claude?.email || null };
  doctorCache = { at: Date.now(), r };
  return r;
}
