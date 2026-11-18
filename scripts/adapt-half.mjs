// node scripts/adapt-half.mjs [slug ...]
// The graphics carried over from B-roll Studio were designed for a full 9:16 frame. BTA clips mostly
// use half-screen placements (1080 x ~850), so headless Claude checks each one's half row and fixes the
// layout where it breaks (overflow, cropped type, tiny labels). Behaviour and look stay the same.
// If the fixed version doesn't render cleanly, the original scene.js is restored. Log: library/adapt.log
import { readFile, writeFile, copyFile, appendFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { run, ROOT, readJSON } from '../lib/util.mjs';

const LIB = join(ROOT, 'library');
const PORT = process.env.BROLL_PORT || '4989';
process.env.BROLL_PORT = PORT; // libshot (also when Claude runs it) renders against the build server
const log = async s => { const line = `[${new Date().toLocaleTimeString('de-DE')}] ${s}`; console.log(line); await appendFile(join(LIB, 'adapt.log'), line + '\n'); };
const shot = slug => run('node', [join(ROOT, 'scripts', 'libshot.mjs'), slug]).catch(e => 'ERRORS: ' + e.message);

const briefs = JSON.parse(await readFile(join(LIB, 'briefs.json'), 'utf8'));
const legacy = new Set(['split-flap', 'word-cube', ...briefs.filter(b => !['sport', 'field', 'business', 'mindset'].includes(b.kind)).map(b => b.slug)]);
const only = process.argv.slice(2);
const todo = [];
for (const slug of await readdir(LIB)) {
  const m = await readJSON(join(LIB, slug, 'meta.json'));
  // named slugs are always (re)checked, new graphics included; otherwise only unchecked legacy ones
  if (!m || m.type === 'overlay' || m.status !== 'ready') continue;
  if (only.length ? !only.includes(slug) : (!legacy.has(slug) || m.halfChecked)) continue;
  todo.push(slug);
}

async function adapt(slug) {
  const dir = join(LIB, slug);
  await copyFile(join(dir, 'scene.js'), join(dir, 'scene.orig.js'));
  await shot(slug);
  const prompt = `You are a senior motion designer and creative coder. A library graphic must now ALSO work in the half-screen size.

Folder: ${dir} (edit ONLY scene.js there).
Read ${join(LIB, 'CONTRACT.md')} (especially "Full and half"), ${join(dir, 'meta.json')} and ${join(dir, 'scene.js')}.
Then open ${join(dir, 'check.png')} with Read: rows 1-3 are the three looks full screen (1080x1920), row 4 is the BTA Black look in the bottom half of a stacked clip (1080 x ~850; stage.H is the half's height there).

TASK: if row 4 shows problems (type or objects cut off or overflowing the half, labels too small to read, the composition crammed or off-centre, important parts outside the frame), or any text or focal point sits below the magenta dashed TikTok line in any row (see "TikTok safe zone" in the contract: use ctx.region.safeH), fix the LAYOUT in scene.js so it works in both sizes: lay out from stage.W/stage.H, size type and objects from Math.min(stage.W, stage.H * 0.9) or similar, keep the focal point centred. Keep the idea, the motion, the timing and the looks exactly as they are. Don't touch meta.json.
After a change run: node ${join(ROOT, 'scripts', 'libshot.mjs')} ${slug}   and open check.png again. All four rows must look right and there must be no page errors. At most 4 rounds.
If row 4 already looks good, change nothing.
Reply with exactly one line: OK ${slug} (unchanged), FIXED ${slug}: <what you changed>, or FAILED ${slug}: <reason>.`;
  const allowed = ['Read', 'Glob', 'Grep', `Edit(/${dir}/scene.js)`, `Write(/${dir}/scene.js)`, `Bash(node ${join(ROOT, 'scripts', 'libshot.mjs')}:*)`].join(',');
  let reply = '';
  try { reply = JSON.parse(await run('claude', ['-p', '--output-format', 'json', '--allowedTools', allowed, '--add-dir', ROOT], { cwd: ROOT, input: prompt, timeout: 25 * 60 * 1000 })).result || ''; }
  catch (e) { reply = 'FAILED ' + slug + ': ' + e.message.slice(0, 200); }
  const chk = await shot(slug);
  if (/ERRORS:/.test(chk) || /^FAILED/m.test(reply)) {
    await copyFile(join(dir, 'scene.orig.js'), join(dir, 'scene.js')); await shot(slug);
    await log(`restored ${slug}: ${reply.trim().slice(0, 200)} ${/ERRORS:/.test(chk) ? chk.split('ERRORS:')[1].slice(0, 200) : ''}`);
  } else {
    const m = await readJSON(join(dir, 'meta.json'));
    m.halfChecked = true; await writeFile(join(dir, 'meta.json'), JSON.stringify(m, null, 1));
    await log(reply.trim().split('\n').pop().slice(0, 300));
  }
  await run('rm', ['-f', join(dir, 'scene.orig.js')]);
}

const conc = Number(process.env.CONCURRENCY || 2);
await log(`adapting ${todo.length} graphics for half-screen, ${conc} at a time`);
const queue = [...todo];
await Promise.all(Array.from({ length: conc }, async () => { while (queue.length) await adapt(queue.shift()); }));
await log('finished');
