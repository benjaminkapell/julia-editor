// Writes new library graphics with headless Claude (`claude -p`, Ben's subscription).
// Claude writes library/<slug>/scene.js, renders checks with scripts/libshot.mjs, looks at them, fixes, repeats.
import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { run, ROOT, readJSON, writeJSON } from './util.mjs';
import { renderReviewClips } from './reviewclips.mjs';

export const LIB = join(ROOT, 'library');
const PROMPTS = join(process.env.HOME, 'awesome-opus5-5-videos', 'data', 'videos.json');

// ---------- the library index ----------
export async function listLibrary({ includeDrafts = false, all = false } = {}) {
  const out = [];
  for (const slug of await readdir(LIB).catch(() => [])) {
    if (slug.startsWith('_') || slug.startsWith('.')) continue;
    const m = await readJSON(join(LIB, slug, 'meta.json'));
    if (!m || (!all && !existsSync(join(LIB, slug, 'scene.js')))) continue;
    if (all || m.status === 'ready' || (includeDrafts && m.status === 'draft')) {
      const th = await stat(join(LIB, slug, 'thumb.jpg')).then(s => s.mtimeMs).catch(() => null);
      const clip = async f => { const t = await stat(join(LIB, slug, f)).then(s => s.mtimeMs).catch(() => null); return t ? `/library/${slug}/${f}?v=${Math.round(t)}` : null; };
      // overlays that place themselves with kit.js zone() follow Ben's Top / Middle / Bottom choice
      const positionable = m.type === 'overlay' && /\bzone\(/.test(await readFile(join(LIB, slug, 'scene.js'), 'utf8').catch(() => ''));
      out.push({ ...m, slug, positionable, thumb: th ? `/library/${slug}/thumb.jpg?v=${Math.round(th)}` : null, ...(all ? { reviewHalf: await clip('review-half.mp4'), reviewFull: await clip('review-full.mp4') } : {}) });
    }
  }
  return out.sort((a, b) => (a.kind || '').localeCompare(b.kind || '') || a.name.localeCompare(b.name));
}

// ---------- inspiration from the prompt library ----------
let promptCache = null;
async function prompts() {
  if (!promptCache) promptCache = JSON.parse(await readFile(PROMPTS, 'utf8').catch(() => '[]')).filter(v => (v.prompt || '').length > 160);
  return promptCache;
}
async function inspiration(slugs = [], query = '', k = 4) {
  const all = await prompts();
  let picked = slugs.map(s => all.find(v => v.slug === s)).filter(Boolean);
  if (query && picked.length < k) {
    const words = query.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const scored = all.map(v => ({ v, s: words.reduce((a, w) => a + (v.prompt.toLowerCase().includes(w) ? 1 : 0), 0) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    for (const { v } of scored) { if (picked.length >= k) break; if (!picked.includes(v)) picked.push(v); }
  }
  return picked.slice(0, k).map(v => `--- ${v.slug} (${v.category}; ${(v.tech_tags || []).join(', ')}) by @${v.author}\n${v.prompt.replace(/\s+/g, ' ').slice(0, 1600)}`).join('\n\n');
}

// ---------- one generation ----------
function promptFor(slug, brief, insp, extra = '') {
  return `You are a senior motion designer and creative coder. Build ONE motion graphic for the BTA Studio library: short (1-4 s) B-roll that gets cut into vertical TikTok clips of "Behind The Athletes", a German sports business podcast (elite athletes, coaches, sports executives; host Mark Hartmann; brand black / white / BTA green).

Project root: ${ROOT}
Your folder: ${join(LIB, slug)} (write ONLY there: meta.json and scene.js).

READ FIRST, carefully:
- ${join(LIB, 'CONTRACT.md')}: the rules and API. Follow it exactly.
- ${join(LIB, 'split-flap', 'scene.js')} and ${join(LIB, 'word-cube', 'scene.js')}: reference graphics (2D and three.js). This is the quality and code style to match or beat.
- ${join(ROOT, 'engine', 'src')}: util.js, text.js, paint.js, kit.js (helpers you can import).
- GSAP 3 with all plugins (SplitText, DrawSVG, MorphSVG, MotionPath, CustomEase) is available: see "GSAP" in the contract. Use it where it makes the motion smoother.

THE BRIEF
${JSON.stringify(brief, null, 1)}
${brief.moment ? `
THE REAL MOMENT: this graphic exists because of a real BTA clip ("${brief.moment.title || ''}"). At ${brief.moment.start}s the guest says: "${brief.moment.quote || ''}". None of the existing graphics fit it well. Design for exactly this kind of moment, and make meta.json's "sample" this moment's real content (German, real names and numbers from the clip); Ben reviews the graphic played over that very clip.
` : ''}${brief.port ? `
OPEN-SOURCE STARTING POINT: this graphic adapts a HyperFrames block (Apache-2.0, by HeyGen): ${brief.port}. Read it first. Take its motion design, pacing and craft, then rebuild it from scratch in this contract (scene.js + ctx, BTA looks, full AND half size, safe zone, deterministic). Don't copy its colours, fonts or text. Put "Adapted from HyperFrames block <name> (Apache-2.0, HeyGen)" into meta.json credit.notes.
` : ''}${extra}
INSPIRATION from a library of AI motion-graphics prompts. Borrow techniques, pacing and craft ideas, not their content or brands:
${insp || '(none)'}

STEPS
1. ${join(LIB, slug, 'meta.json')} exists. Keep slug, type and kind. Refine name/use/tags/fields/sample/min/max if it helps, and keep "credit".
2. Write scene.js.
3. Run: node ${join(ROOT, 'scripts', 'libshot.mjs')} ${slug}   (takes ~20 s)
   Then open ${join(LIB, slug, 'check.png')} with Read (rows = BTA Black, Court Green, BTA White full screen; for cutaways a 4th row = the bottom half of a stacked clip; 8 moments left to right).
4. Fix every page error, then look critically: is the focal point clear, type big and readable, layout centred and balanced in 9:16 AND in the half row, motion phases visible across the 8 moments, entrance and exit working, all three looks good, image fallbacks sensible? Does it look like a premium sports-broadcast graphic, not generic AI output? Fix and re-check. Use at most 5 check rounds.
5. Finally set "status" in meta.json to "${brief.status || 'ready'}". If you truly cannot make it work, set "failed" and add "error".
Reply with exactly one line: DONE ${slug}, or FAILED ${slug}: <reason>.`;
}

export async function generate(slug, brief, { extra = '', query = '', onLog = () => {} } = {}) {
  const dir = join(LIB, slug);
  await mkdir(dir, { recursive: true });
  const meta = {
    slug, name: brief.name || slug, type: brief.type || 'cutaway', kind: brief.kind || 'text', tags: brief.tags || [],
    use: brief.use || '', min: brief.min || 1.5, max: brief.max || 3.5, fields: brief.fields || {}, sample: brief.sample || {},
    credit: { inspiration: brief.inspiration || [], notes: '' }, status: 'building', ...(brief.moment ? { moment: brief.moment } : {}), ...(brief.project ? { project: brief.project } : {}),
  };
  await writeJSON(join(dir, 'meta.json'), meta);
  const insp = await inspiration(brief.inspiration || [], query || `${brief.name} ${brief.concept || ''}`);
  const prompt = promptFor(slug, { ...brief, slug }, insp, extra);
  const allowed = ['Read', 'Glob', 'Grep', `Write(/${dir}/**)`, `Edit(/${dir}/**)`, `Bash(node ${join(ROOT, 'scripts', 'libshot.mjs')}:*)`].join(',');
  const t0 = Date.now();
  onLog(`start ${slug}`);
  let result = '';
  try {
    const out = await run('claude', ['-p', '--output-format', 'json', '--allowedTools', allowed, '--add-dir', ROOT], { cwd: ROOT, input: prompt, timeout: 30 * 60 * 1000 });
    const env = JSON.parse(out); result = env.result || '';
  } catch (e) { result = 'FAILED ' + slug + ': ' + e.message.slice(0, 300); }
  const m = await readJSON(join(dir, 'meta.json'), meta);
  // trust the files, not just the reply: a graphic is only usable if it rendered without errors
  let ok = existsSync(join(dir, 'scene.js')) && m.status !== 'failed' && m.status !== 'building';
  if (ok) {
    const chk = await run('node', [join(ROOT, 'scripts', 'libshot.mjs'), slug]).catch(e => 'ERRORS: ' + e.message);
    if (/ERRORS:/.test(chk)) { ok = false; m.error = chk.split('ERRORS:')[1].trim().slice(0, 500); }
  }
  if (!ok) { m.status = 'failed'; m.error = m.error || result.slice(0, 400); }
  if (brief.project) Object.assign(m, { project: brief.project }); // made-for-this-video drafts stay with their project
  m.built = new Date().toISOString(); m.buildSeconds = Math.round((Date.now() - t0) / 1000);
  await writeJSON(join(dir, 'meta.json'), m);
  onLog(`${ok ? 'done' : 'FAILED'} ${slug} in ${m.buildSeconds}s ${ok ? '' : m.error}`);
  // new graphics wait for Ben on the Review page: render the clips he watches there
  if (ok && m.status === 'review') await renderReviewClips(slug, process.env.BROLL_PORT || process.env.PORT || 4898).catch(e => onLog(`review clips ${slug}: ${e.message.slice(0, 200)}`));
  return m;
}

// ---------- a simple queue (shared by the seed build and the custom button) ----------
const queue = []; let active = 0;
export const jobs = new Map();
export function enqueue(slug, brief, opts = {}, concurrency = 2) {
  const job = { id: slug, slug, status: 'queued', queued: Date.now() };
  jobs.set(slug, job);
  queue.push(async () => {
    job.status = 'building'; job.started = Date.now();
    try { const m = await generate(slug, brief, opts); job.status = m.status === 'failed' ? 'failed' : 'done'; job.error = m.error; }
    catch (e) { job.status = 'failed'; job.error = e.message; }
    job.finished = Date.now();
  });
  pump(concurrency);
  return job;
}
function pump(concurrency) {
  while (active < concurrency && queue.length) {
    const fn = queue.shift(); active++;
    fn().finally(() => { active--; pump(concurrency); });
  }
}
