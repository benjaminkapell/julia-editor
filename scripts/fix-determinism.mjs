// node scripts/fix-determinism.mjs <slug ...>
// Graphics that show a different picture at time t depending on how you got there (they keep state
// between frames) stutter when Ben scrubs the timeline. Headless Claude makes frame(t) a pure function
// of t, keeping the look and motion. Verified with scripts/seekcheck.mjs; restored if it doesn't pass
// or no longer renders cleanly. Log: library/determinism.log
import { copyFile, appendFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { run, ROOT } from '../lib/util.mjs';

const LIB = join(ROOT, 'library');
const log = async s => { const line = `[${new Date().toLocaleTimeString('de-DE')}] ${s}`; console.log(line); await appendFile(join(LIB, 'determinism.log'), line + '\n'); };
const seek = slug => run('node', [join(ROOT, 'scripts', 'seekcheck.mjs'), slug]).catch(e => e.message);
const shot = slug => run('node', [join(ROOT, 'scripts', 'libshot.mjs'), slug]).catch(e => 'ERRORS: ' + e.message);

async function fix(slug) {
  const dir = join(LIB, slug);
  await copyFile(join(dir, 'scene.js'), join(dir, 'scene.orig.js'));
  const before = (await seek(slug)).trim().split('\n')[0];
  const prompt = `You are a senior creative coder. A library graphic in ${dir} breaks a rule of ${join(LIB, 'CONTRACT.md')}: "frame(t) must produce the same image for the same t, in any order".
The check \`node ${join(ROOT, 'scripts', 'seekcheck.mjs')} ${slug}\` renders time t fresh, and again after playing forward from 0, jumping past t and back. It reports SSIM: ${before} (must be ≥ 0.985).

Read the CONTRACT and ${join(dir, 'scene.js')}. Find what carries state from one frame to the next (values accumulated or cached across frame() calls, lazily created elements whose appearance depends on call order, canvas contents drawn incrementally, three.js objects mutated relative to their last pose, springs integrated step by step, "last" or "prev" variables, etc.) and rewrite so every frame(t) computes everything from t alone (clear and redraw canvases each frame, set absolute transforms, closed-form motion). Keep the look, the timing and the motion exactly the same. Edit only scene.js.
Verify: run the seekcheck command above until it says ok, and run \`node ${join(ROOT, 'scripts', 'libshot.mjs')} ${slug}\` (no page errors; open ${join(dir, 'check.png')} to confirm it still looks the same). At most 5 rounds.
Reply with one line: FIXED ${slug}: <what carried state>, or FAILED ${slug}: <reason>.`;
  const allowed = ['Read', 'Glob', 'Grep', `Edit(/${dir}/scene.js)`, `Write(/${dir}/scene.js)`, `Bash(node ${join(ROOT, 'scripts', 'seekcheck.mjs')}:*)`, `Bash(node ${join(ROOT, 'scripts', 'libshot.mjs')}:*)`].join(',');
  let reply = '';
  try { reply = JSON.parse(await run('claude', ['-p', '--output-format', 'json', '--allowedTools', allowed, '--add-dir', ROOT], { cwd: ROOT, input: prompt, timeout: 25 * 60 * 1000 })).result || ''; }
  catch (e) { reply = 'FAILED ' + slug + ': ' + e.message.slice(0, 200); }
  const after = (await seek(slug)).trim().split('\n')[0], chk = await shot(slug);
  if (!/^ok/.test(after) || /ERRORS:/.test(chk)) {
    await copyFile(join(dir, 'scene.orig.js'), join(dir, 'scene.js')); await shot(slug);
    await log(`restored ${slug}: ${after} | ${reply.trim().slice(0, 200)}`);
  } else await log(`${after} | ${reply.trim().split('\n').pop().slice(0, 250)}`);
  await rm(join(dir, 'scene.orig.js'), { force: true });
}

const todo = process.argv.slice(2);
const conc = Number(process.env.CONCURRENCY || 3);
await log(`fixing ${todo.length} graphics, ${conc} at a time`);
await Promise.all(Array.from({ length: conc }, async () => { while (todo.length) await fix(todo.shift()); }));
await log('finished');
