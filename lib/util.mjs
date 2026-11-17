import { spawn } from 'node:child_process';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PROJECTS = join(ROOT, 'projects');
export const PY = join(ROOT, '.venv', 'bin', 'python');

// run a command, resolve with stdout; reject with stderr tail
// onLine gets stdout lines, onErr gets stderr lines (split on \r too, for progress bars)
export function run(cmd, args, { cwd, input, onLine, onErr, timeout = 0, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.HOME}/.local/bin:${process.env.PATH}` } });
    let out = '', err = '';
    let timer = timeout ? setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} timed out`)); }, timeout) : null;
    p.stdout.on('data', d => { out += d; if (onLine) d.toString().split('\n').forEach(l => l && onLine(l)); });
    p.stderr.on('data', d => { err += d; if (onErr) d.toString().split(/[\r\n]/).forEach(l => l && onErr(l)); });
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-800)}`)); });
    if (input !== undefined) { p.stdin.write(input); }
    p.stdin.end();
  });
}

export const readJSON = async (p, fallback = null) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } };
// write-then-rename so a reader never sees half a file
let n = 0;
export const writeJSON = async (p, v) => { const tmp = `${p}.${process.pid}.${n++}.tmp`; await writeFile(tmp, JSON.stringify(v, null, 1)); await rename(tmp, p); };
export const projDir = id => join(PROJECTS, id.replace(/[^\w-]/g, ''));
