// Slideshows (TikTok photo mode) from the episodes: shared/slides.mjs is the look, this is the work.
// Ben, 2026-10-31: "mache den Slideshow-Baukasten, aber gucke dir bitte vorher gute Slideshow-Beispiele an".
// A slideshow lives in slides/<id>/: show.json, src_<k>.mp4 (the moment in 4K), stills/, out/NN.jpg (the slides).
// Building one: download each moment -> Whisper -> Claude writes the lines with their time spans
// (tools/slidewrite.py) -> the best stills of each span (tools/slidestills.py) -> screenshots of the slide pages.
// The finished JPGs are also in ~/Movies/Ben's BTA Editor/Slides/<title>/ (AirDrop to the phone from there).
import { mkdir, readdir, rm, stat, copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, PY, run, readJSON, writeJSON } from './util.mjs';
import { EXPORTS } from './exports.mjs';
import { candidates, keyOf } from './engine.mjs';
import { slideHTML } from '../shared/slides.mjs';

export const SLIDES = join(ROOT, 'slides');
const OUT = join(EXPORTS, 'Slides');
const IDEAS = join(SLIDES, 'ideas.json');
export const showDir = id => join(SLIDES, String(id).replace(/[^\w-]/g, ''));
const load = id => readJSON(join(showDir(id), 'show.json'));
const save = (id, s) => writeJSON(join(showDir(id), 'show.json'), s);

// ---------------- the list ----------------
export async function listShows() {
  await mkdir(SLIDES, { recursive: true });
  const out = [];
  for (const id of (await readdir(SLIDES)).filter(f => /^\d{14}-\w+$/.test(f)).sort().reverse()) {
    const s = await load(id);
    if (s) out.push({ id, title: s.title, format: s.format, status: s.status, step: s.step, progress: s.progress, error: s.error,
      count: s.slides?.length || 0, created: s.created, posted: s.posted || null, guests: [...new Set((s.sources || []).map(x => x.speaker))] });
  }
  return out;
}
export const getShow = load;

// ---------------- ideas (Claude reads the mined moments of every episode) ----------------
let ideaJob = null;
export const ideasStatus = async () => ({ running: !!ideaJob, error: ideaError, ...(await readJSON(IDEAS, { ideas: [] })) });
let ideaError = null;
export function suggestIdeas() {
  if (ideaJob) return ideaJob;
  ideaError = null;
  ideaJob = (async () => {
    const all = (await candidates()).filter(m => m.speaker && !/hartmann/i.test(m.speaker) && (m.score || 0) >= 7);
    all.sort((a, b) => (b.score || 0) - (a.score || 0));
    const moments = all.slice(0, 140).map(m => ({ key: m.key, video_id: m.video_id, hook_title: m.hook_title, speaker: m.speaker, speaker_role: m.speaker_role,
      episode_title: m.episode_title, score: m.score, hook_line: m.hook_line }));
    const done = (await listShows()).map(s => s.title);
    const out = JSON.parse(await run(PY, [join(ROOT, 'tools', 'slidewrite.py'), 'ideas'], { input: JSON.stringify({ moments, done }), timeout: 12 * 60 * 1000 }));
    const by = Object.fromEntries(moments.map(m => [m.key, m]));
    const ideas = out.ideas.map((i, n) => ({ ...i, id: `${Date.now().toString(36)}${n}`, moments: i.keys.map(k => by[k]).filter(Boolean) }));
    await mkdir(SLIDES, { recursive: true });
    await writeJSON(IDEAS, { at: new Date().toISOString(), ideas });
  })().catch(e => { console.error('[slides ideas]', e.message); ideaError = e.message.slice(-400); }).finally(() => { ideaJob = null; });
  return ideaJob;
}

// ---------------- building ----------------
let chain = Promise.resolve(); // one slideshow at a time (Whisper and the 4K downloads are heavy)
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const rnd = () => Math.random().toString(36).slice(2, 6);

// from an idea of the list, or from one moment (talk) / several (quotes) by key
export async function createShow({ ideaId, keys, format }) {
  let idea = null;
  if (ideaId) idea = (await readJSON(IDEAS, { ideas: [] })).ideas.find(i => i.id === ideaId);
  if (ideaId && !idea) throw Object.assign(new Error('This idea is gone. Suggest new ideas.'), { code: 404 });
  const ks = idea ? idea.keys : (keys || []);
  const fmt = idea ? idea.format : (format === 'quotes' ? 'quotes' : 'talk');
  const all = await candidates(), byKey = Object.fromEntries(all.map(m => [m.key, m]));
  const ms = ks.map(k => byKey[k] || idea?.moments?.find(m => m.key === k)).filter(Boolean);
  if (!ms.length) throw Object.assign(new Error('No moment found for this slideshow'), { code: 400 });
  const id = `${stamp()}-${rnd()}`, dir = showDir(id);
  await mkdir(join(dir, 'stills'), { recursive: true });
  // talk: 25 s before the moment too, for Mark's question; quotes: just around the moment
  const sources = (fmt === 'talk' ? ms.slice(0, 1) : ms.slice(0, 6)).map((m, k) => ({
    id: `s${k}`, key: m.key || keyOf(m), video_id: m.video_id, speaker: m.speaker, speaker_role: m.speaker_role || '', episode_title: m.episode_title,
    from: +Math.max(0, m.start_seconds - (fmt === 'talk' ? 25 : 4)).toFixed(2), to: +(m.end_seconds + (fmt === 'talk' ? 6 : 4)).toFixed(2),
  }));
  const show = { id, created: new Date().toISOString(), format: fmt, title: idea?.title?.replace(/\*/g, '') || ms[0].hook_title || 'Slideshow',
    idea: idea ? { title: idea.title, why: idea.why } : { title: ms[0].hook_title, why: '' }, sources, slides: [], status: 'queued', step: 'Waiting', progress: 0 };
  await save(id, show);
  const go = () => build(id).catch(async e => { console.error('[slides]', e); const s = await load(id); if (s) await save(id, { ...s, status: 'error', error: e.message.slice(-500) }); });
  chain = chain.then(go, go);
  return show;
}

const dl = (src, out, format) => run(PY, ['-m', 'yt_dlp', '--js-runtimes', 'node', '-q', '--no-warnings', '-f', format, '--merge-output-format', 'mp4',
  '--download-sections', `*${src.from.toFixed(2)}-${src.to.toFixed(2)}`, '--force-keyframes-at-cuts',
  '--downloader-args', 'ffmpeg_o:-c:v libx264 -crf 14 -preset veryfast -c:a aac -b:a 160k',
  '-o', out, `https://www.youtube.com/watch?v=${src.video_id}`], { timeout: 10 * 60 * 1000 });
const hasVideo = async f => /video/.test(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f]).catch(() => ''));

async function build(id) {
  const dir = showDir(id);
  let s = await load(id);
  const step = async (v) => { s = { ...(await load(id)), ...v }; await save(id, s); };
  const n = s.sources.length;
  await step({ status: 'building', step: 'Downloading the moments from YouTube (4K)', progress: 0.02, error: null });
  // 1. each moment in the best quality there is (stills for a 1080x1440 slide need more than 1080p)
  for (const [k, src] of s.sources.entries()) {
    const f = join(dir, `${src.id}.mp4`);
    if (!(await stat(f).catch(() => null)) || !(await hasVideo(f))) {
      await rm(f, { force: true });
      // YouTube's HLS formats (e.g. itag 616) often answer 403 to a section download: plain https formats first
      // and a 403 is often gone a little later: the whole chain once more after 20 s
      const chainDl = () => dl(src, f, 'bv*[height<=2160][height>=1440][protocol^=https]+ba/b[height<=2160][height>=1440][protocol^=https]')
        .catch(() => dl(src, f, 'bv*[height<=1080][ext=mp4][protocol^=https]+ba[ext=m4a]/b[height<=1080][protocol^=https]'))
        .catch(() => dl(src, f, 'bv*[height<=1080]+ba/b[height<=1080]'));
      await chainDl().catch(async () => { await rm(f, { force: true }); await new Promise(r => setTimeout(r, 20000)); return chainDl(); });
      if (!(await hasVideo(f))) throw new Error('YouTube sent no picture for this moment. Try again in a few minutes.');
    }
    const [w, h] = (await run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f])).trim().split(',').map(Number);
    src.w = w; src.h = h; src.file = `${src.id}.mp4`;
    await step({ sources: s.sources, progress: 0.02 + 0.2 * (k + 1) / n, step: `Downloading the moments from YouTube (4K): ${k + 1} of ${n}` });
  }
  // 2. what was said, word by word (Whisper on this Mac)
  const words = {};
  for (const [k, src] of s.sources.entries()) {
    await step({ step: `Transcribing (Whisper): ${k + 1} of ${n}`, progress: 0.22 + 0.25 * k / n });
    const wav = join(dir, `${src.id}.wav`), tj = join(dir, `${src.id}.json`);
    if (!(await readJSON(tj))) {
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, src.file), '-vn', '-ac', '1', '-ar', '16000', wav]);
      await run(PY, [join(ROOT, 'tools', 'transcribe.py'), wav, tj, `Behind The Athletes, Mark Hartmann, ${src.speaker}.`]);
      await rm(wav, { force: true });
    }
    const t = await readJSON(tj);
    words[src.id] = t?.words || []; src.language = t?.language || 'de';
  }
  // 3. Claude writes the slides
  await step({ step: 'Claude writes the slides', progress: 0.5 });
  const input = { format: s.format, idea: s.idea, sources: s.sources.map(x => ({ id: x.id, speaker: x.speaker, speaker_role: x.speaker_role, episode_title: x.episode_title, language: x.language, words: words[x.id] })) };
  const w = JSON.parse(await run(PY, [join(ROOT, 'tools', 'slidewrite.py'), 'write'], { input: JSON.stringify(input), timeout: 12 * 60 * 1000 }));
  const slides = s.format === 'talk'
    ? w.slides.map(sl => ({ panels: sl.panels.map(p => ({ ...p })) }))
    : [{ kind: 'cover', ...w.cover }, ...w.slides.map(q => ({ ...q }))];
  // the last slide: a quotes show ends on someone who isn't on the cover or the slide before it
  const firstGuest = s.format === 'talk' ? s.sources[0]
    : s.sources.find(x => x.id !== w.slides.at(-1)?.src && x.id !== w.cover?.src) || s.sources[0];
  slides.push({ kind: 'end', ...w.end, src: firstGuest.id, s: 0, e: firstGuest.to - firstGuest.from });
  await step({ title: w.title.replace(/\*/g, '') || s.title, caption: w.caption, hashtags: w.hashtags, keywords: w.keywords, step: 'Picking the best stills', progress: 0.68 });
  await pickStills(dir, s, slides);
  await step({ slides, step: 'Rendering the slides', progress: 0.85 });
  await renderShow(id);
  await step({ status: 'ready', step: 'Ready', progress: 1 });
}

// 4. stills: per slot the best frames of its time span (who it should show, close-up or medium shot). Sets each
// slot's options and picked still; edited text and framing stay.
async function pickStills(dir, s, slides) {
  const slots = [];
  slides.forEach((sl, i) => {
    if (sl.panels) sl.panels.forEach((p, j) => slots.push({ obj: p, id: `p${i}_${j}`, src: p.src, s: p.s - 0.3, e: p.e + 0.3, who: p.who, frame: 'close' }));
    else if (sl.kind === 'end') {
      // the last slide's picture comes from when the guest speaks (the whole moment has Mark's close-ups and
      // two-shots too: Berrer's last slide showed Mark, 2026-10-31)
      const spoken = slides.flatMap(x => x.panels || [x]).filter(p => p !== sl && p.src === sl.src && p.s != null && p.who !== 'host' && p.text);
      const a = spoken.length ? Math.min(...spoken.map(p => p.s)) - 3 : 0, b = spoken.length ? Math.max(...spoken.map(p => p.e)) + 3 : sl.e;
      slots.push({ obj: sl, id: `s${i}`, src: sl.src, s: a, e: b, who: 'guest', frame: 'wide' });
    } else slots.push({ obj: sl, id: `s${i}`, src: sl.src, s: sl.s - 0.4, e: sl.e + 0.4, who: 'guest', frame: sl.kind ? 'wide' : 'close' });
  });
  for (const src of s.sources) {
    const mine = slots.filter(x => x.src === src.id);
    if (!mine.length) continue;
    const wins = mine.map(x => { let a = Math.max(0, x.s), b = Math.min(src.to - src.from, x.e); if (b - a < 1.5) { const c = (a + b) / 2; a = Math.max(0, c - 0.75); b = c + 0.75; } return { id: x.id, s: a, e: b, who: x.who, n: 5, frame: x.frame }; });
    const r = JSON.parse(await run(PY, [join(ROOT, 'tools', 'slidestills.py'), join(dir, src.file), join(dir, 'stills')], { input: JSON.stringify(wins), timeout: 10 * 60 * 1000 }));
    for (const x of mine) x.obj.options = (r.windows[x.id] || []).map(o => ({ ...o, src: src.id }));
  }
  // no two slides with the same picture: each slot takes its best still that isn't within 1.5 s of one already used;
  // and the camera changes between two pictures in a row when a still of the other camera is nearly as good (the
  // studio has a close and a medium camera per person: four close-ups in a row look like one picture)
  const used = [];
  const cam = o => (o.face?.h > 0.24 ? 'close' : 'medium');
  for (const x of slots) {
    const opts = x.obj.options || [];
    const free = opts.map((o, k) => ({ o, k })).filter(({ o }) => !used.some(u => u.src === o.src && Math.abs(u.t - o.t) < 1.5));
    const prev = used.at(-1);
    const other = prev && free.find(({ o }) => cam(o) !== cam(prev) && o.score >= (free[0]?.o.score || 0) - 0.08);
    let k = (other || free[0])?.k ?? 0;
    x.obj.still = k;
    if (opts[k]) used.push(opts[k]);
  }
}

// the stills of a finished slideshow picked again (after a fix in tools/slidestills.py), its text kept
export async function restill(id) {
  const s = await load(id), dir = showDir(id);
  if (!s || s.status !== 'ready') throw Object.assign(new Error('Only a finished slideshow'), { code: 409 });
  await pickStills(dir, s, s.slides);
  await save(id, { ...(await load(id)), slides: s.slides });
  await renderShow(id);
  return load(id);
}

// ---------------- rendering ----------------
let port = 4898;
export const setPort = p => { port = p; };
// the show in the shape shared/slides.mjs draws: every still with its URL, size and face
export function forRender(s) {
  const src = Object.fromEntries((s.sources || []).map(x => [x.id, x]));
  const st = (o) => { const opt = o.options?.[o.still ?? 0]; if (!opt) return null; const x = src[opt.src] || {}; return { src: `/slides/${s.id}/stills/${opt.file}`, w: x.w, h: x.h, face: opt.face, tile: opt.tile, crop: o.crop }; };
  return { format: s.format, slides: (s.slides || []).map(sl => sl.panels ? { ...sl, panels: sl.panels.map(p => ({ ...p, still: st(p) })) } : { ...sl, still: st(sl) }) };
}
export const pageHTML = (s, i) => slideHTML(forRender(s), i);

let browser = null, rendering = Promise.resolve();
// all slides, or only those in `only`; then the copy in ~/Movies
export function renderShow(id, only = null) {
  const job = rendering.then(async () => {
    const s = await load(id), dir = showDir(id);
    await mkdir(join(dir, 'out'), { recursive: true });
    browser = browser?.isConnected() ? browser : await chromium.launch({ args: ['--force-color-profile=srgb'] });
    const page = await browser.newPage({ viewport: { width: 1080, height: 1440 } });
    try {
      for (let i = 0; i < s.slides.length; i++) {
        if (only && !only.includes(i)) continue;
        await page.goto(`http://127.0.0.1:${port}/api/slides/${id}/html/${i}`);
        await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))); });
        await page.screenshot({ path: join(dir, 'out', `${String(i + 1).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 93 });
      }
    } finally { await page.close(); }
    // slides that were deleted: their old JPGs go
    for (const f of await readdir(join(dir, 'out'))) if (+f.slice(0, 2) > s.slides.length) await rm(join(dir, 'out', f), { force: true });
    await save(id, { ...(await load(id)), rendered: new Date().toISOString(), exported: await exportShow(id) });
  });
  rendering = job.catch(() => {});
  return job;
}

const folderName = s => (String(s.title || s.id).replace(/[/\\:]/g, '-').replace(/[^\p{L}\p{N} ·.,'()&!?+-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) || s.id) + ` (${s.id.slice(-4)})`;
async function exportShow(id) {
  const s = await load(id), dir = showDir(id), target = join(OUT, folderName(s));
  if (s.exported && s.exported !== target) await rm(s.exported, { recursive: true, force: true }); // renamed since
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  for (const f of (await readdir(join(dir, 'out'))).filter(f => f.endsWith('.jpg')).sort()) await copyFile(join(dir, 'out', f), join(target, f));
  const tags = (s.hashtags || []).map(t => '#' + String(t).replace(/^#/, '')).join(' ');
  await writeFile(join(target, 'caption.txt'), `${s.caption || ''}\n\n${tags}\n\nKeywords (TikTok Studio): ${(s.keywords || []).join(', ')}\n`);
  return target;
}

// ---------------- editing ----------------
// b: {slide, panel?, text?, sub?, who?, still?, crop?} -> that slide drawn again
export async function editSlide(id, b) {
  const s = await load(id);
  const sl = s?.slides?.[b.slide];
  if (!sl) throw Object.assign(new Error('No such slide'), { code: 404 });
  const o = b.panel != null ? sl.panels?.[b.panel] : sl;
  if (!o) throw Object.assign(new Error('No such panel'), { code: 404 });
  for (const k of ['text', 'sub', 'who']) if (typeof b[k] === 'string') o[k] = b[k].slice(0, 300);
  if (Number.isInteger(b.still) && o.options?.[b.still]) o.still = b.still;
  if (b.crop && typeof b.crop === 'object') o.crop = { zoom: Math.max(0.6, Math.min(2.5, Number(b.crop.zoom) || 1)) };
  await save(id, s);
  await renderShow(id, [b.slide]);
  return load(id);
}
export async function moveSlide(id, from, to) {
  const s = await load(id);
  if (!s.slides[from] || to < 0 || to >= s.slides.length) throw Object.assign(new Error('Can’t move there'), { code: 400 });
  const [x] = s.slides.splice(from, 1); s.slides.splice(to, 0, x);
  await save(id, s); await renderShow(id); return load(id);
}
export async function deleteSlide(id, i) {
  const s = await load(id);
  if (s.slides.length <= 2) throw Object.assign(new Error('A slideshow needs at least 2 slides'), { code: 400 });
  s.slides.splice(i, 1); await save(id, s); await renderShow(id); return load(id);
}
export async function updateShow(id, b) {
  const s = await load(id);
  if (typeof b.caption === 'string') s.caption = b.caption.slice(0, 2200);
  if (Array.isArray(b.hashtags)) s.hashtags = b.hashtags.map(String).slice(0, 12);
  if (Array.isArray(b.keywords)) s.keywords = b.keywords.map(String).slice(0, 10);
  if (typeof b.title === 'string' && b.title.trim()) s.title = b.title.trim().slice(0, 100);
  if (b.posted !== undefined) s.posted = b.posted ? { at: new Date().toISOString() } : null;
  await save(id, s);
  if (s.status === 'ready') await save(id, { ...s, exported: await exportShow(id) });
  return load(id);
}
export async function retryShow(id) {
  const s = await load(id);
  if (!s || s.status === 'building' || s.status === 'queued') throw Object.assign(new Error('Already working on it'), { code: 409 });
  await save(id, { ...s, status: 'queued', step: 'Waiting', error: null });
  const go = () => build(id).catch(async e => { console.error('[slides]', e); const x = await load(id); if (x) await save(id, { ...x, status: 'error', error: e.message.slice(-500) }); });
  chain = chain.then(go, go);
  return load(id);
}
export async function deleteShow(id) {
  const s = await load(id);
  if (s?.exported) await rm(s.exported, { recursive: true, force: true });
  await rm(showDir(id), { recursive: true, force: true });
}
// slideshows that were building when the app closed
export async function resumeShows() {
  for (const x of await listShows()) if (x.status === 'building' || x.status === 'queued') {
    const s = await load(x.id); await save(x.id, { ...s, status: 'error', error: 'The app was closed while this was being built. Click Try again.' });
  }
}
