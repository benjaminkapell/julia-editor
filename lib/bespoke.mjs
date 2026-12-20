// Made for this video: every planned moment gets a brand-new graphic of its own. The planner's pick and its
// alternatives are only the references: Claude reads their code, then designs a new graphic for exactly this
// moment (its content, the spoken words' timing, the footage, the half it plays in).
// State lives in projects/<id>/bespoke.json: { [momentId]: { slug, from, status, error, started, finished } }.
// The review page swaps a ready graphic in (the planner's pick moves to the alternatives), so Ben's open page
// never fights the server over plan.json. The graphics stay drafts of this project until Ben keeps one.
import { mkdir } from 'node:fs/promises';
import { brandOf } from './brands.mjs';
import { join } from 'node:path';
import { run, readJSON, writeJSON } from './util.mjs';
import { LIB, enqueue, jobs } from './generate.mjs';
import { TEMPLATES, BUILTIN } from '../shared/templates.mjs';
import { regionPx } from '../shared/layout.mjs';
import { STYLES } from '../shared/styles.mjs';
import { learnMade } from './progress.mjs';

const CONCURRENCY = 3;
const locks = new Map();
// one writer at a time per project (several builds finish close together)
async function edit(dir, fn) {
  const prev = locks.get(dir) || Promise.resolve();
  const next = prev.then(async () => { const s = await readJSON(join(dir, 'bespoke.json'), {}); fn(s); await writeJSON(join(dir, 'bespoke.json'), s); return s; });
  locks.set(dir, next.catch(() => {}));
  return next;
}
export const bespokeStatus = dir => readJSON(join(dir, 'bespoke.json'), {});

const isLibrary = slug => TEMPLATES[slug]?.library && !BUILTIN.has(slug);

// moments to build for: everything except split screens, each once per planner pick
export async function kickBespoke(dir, { ids = null, note = '', force = false, onDone = () => {} } = {}) {
  const P = await readJSON(join(dir, 'project.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const state = await bespokeStatus(dir);
  const started = [];
  for (const m of plan.moments) {
    if (ids && !ids.includes(m.id)) continue;
    const own = TEMPLATES[m.template]?.project; // already made for this clip: only rebuilt on request (✦)
    if (m.template === 'pip' || m.template === 'photo' || m.template === 'footage' || (own && !force)) continue; // a photo is the calm choice: nothing to build
    const s = state[m.id];
    if (!force && s && s.from === m.template && s.status !== 'failed') continue;
    if (['queued', 'building'].includes(jobs.get(s?.slug)?.status)) continue; // really running in this process
    const base = own ? TEMPLATES[m.template].from : m.template;
    const refs = [...new Set([base, ...(m.alternatives || []).map(a => a.template)])].filter(isLibrary).slice(0, 3);
    if (!refs.length) continue;
    const slug = `made-${P.id.slice(-4)}-${String(m.id).replace(/[^\w]/g, '').slice(0, 6)}-${Date.now().toString(36).slice(-4)}`.toLowerCase();
    await edit(dir, s2 => { s2[m.id] = { slug, from: m.template, status: 'building', started: new Date().toISOString() }; });
    started.push(m.id);
    build(dir, P, { ...m, template: base }, refs, slug, note, onDone);
  }
  return started;
}

async function build(dir, P, m, refs, slug, note, onDone) {
  const T = TEMPLATES[m.template] || {};
  const transcript = await readJSON(join(dir, 'transcript.json'), { words: [] });
  const words = transcript.words || [];
  const at = (a, b) => words.filter(w => w.s >= a && w.s <= b);
  const timed = at(m.start - 0.3, m.end + 0.3).map(w => `${(w.s - m.start).toFixed(2)}s ${w.w}`).join(' · ');
  const context = at(m.start - 8, m.end + 4).map(w => w.w).join(' ');
  // three frames of the footage this graphic plays over, for Claude to look at
  const sdir = join(dir, 'bespoke', String(m.id).replace(/[^\w]/g, ''));
  await mkdir(sdir, { recursive: true });
  const frames = [];
  for (const [i, f] of [0.1, 0.5, 0.9].entries()) {
    const t = Math.min(P.duration - 0.05, m.start + f * (m.end - m.start)), out = join(sdir, `frame${i + 1}.jpg`);
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', join(dir, 'source.mp4'), '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '3', out]).then(() => frames.push(out)).catch(() => {});
  }
  const FULL_H = Math.round(1080 * P.height / P.width);
  const reg = regionPx(P.layout, m.place || 'full', FULL_H);
  const d = +(m.end - m.start).toFixed(2);
  const where = m.type === 'overlay' ? 'as an OVERLAY on the footage (transparent, clear of faces and captions)'
    : m.place && m.place !== 'full' ? `in the ${m.place} half of the frame (stage ${1080} x ${reg.h} px; the other half and the burned-in captions stay visible)` : `full screen (1080 x ${FULL_H} px)`;
  const images = Object.entries(T.fields || {}).filter(([, f]) => f.type === 'image').map(([k, f]) => `${k} (${f.kind || 'photo'}${m.content?.[k]?.file ? ', a picture is already picked' : ', no picture yet'})`);
  const brief = {
    name: `${T.label || m.template} · made for this clip`, type: T.type === 'overlay' ? 'overlay' : 'cutaway', kind: T.kind || 'custom', status: 'draft',
    min: Math.max(0.8, d - 0.6), max: d + 1, tags: ['made-for-video'],
    concept: `A brand-new motion graphic designed for exactly one moment of one ${brandOf(P)?.name || 'Behind The Athletes'} clip (see THIS MOMENT below).`,
    fields: T.fields || {}, sample: m.content || {}, inspiration: [], project: P.id, moment: undefined,
  };
  const extra = `
THIS IS A MADE-FOR-THIS-VIDEO GRAPHIC. Not a reusable template: design it for exactly this one moment.

THE CLIP: ${brandOf(P) ? `${brandOf(P).name}. ${brandOf(P).show}` : 'Behind The Athletes'}, ${P.guest ? `guest ${P.guest}, ` : ''}${P.topic ? `topic "${P.topic}", ` : ''}look ${STYLES[P.style]?.name || P.style}, ${P.width}x${P.height}.
Frames of the footage it plays over (open them with Read, match the mood and keep it readable over this footage): ${frames.join(', ') || '(none)'}

THIS MOMENT: ${d} s long (ctx.d = ${d}), placed ${where}.
What is said around it: "${context}"
Every spoken word during the graphic, with its time from the graphic's start (t = 0): ${timed || '(none)'}
TIME THE BEATS TO THESE WORDS: a number, name or key word lands on screen at the moment it is spoken (± 0.15 s), the main hold sits on the most important word, and the exit starts after the last word that matters.
The content the planner wrote for it: ${JSON.stringify(m.content || {})}
${m.facts?.length ? `Sourced facts on this moment (show them as the planner intended): ${JSON.stringify(m.facts.map(f => f.text))}\n` : ''}${images.length ? `Image fields (keep these field names and kinds so the picked pictures carry over; design a strong fallback for null): ${images.join(', ')}\n` : ''}${note ? `Ben's note: "${note}"\n` : ''}
REFERENCES (inspiration, not templates): the planner picked "${refs[0]}"${refs.length > 1 ? ` and also considered ${refs.slice(1).map(r => `"${r}"`).join(', ')}` : ''}. Read their meta.json and scene.js in ${LIB}/<slug>/. Take what makes them good (structure, craft, motion ideas, how they handle the half size) and build something NEW for this moment: its own composition and choreography, combining ideas where it helps. It must not look like a re-skin of one reference.

FIELDS: keep the reference's field names where they fit (they are in your meta.json already) so the moment's text and pictures carry over; add or drop fields only if this design needs it. "sample" must stay this moment's real content (it is already set). Write "use" as one general sentence (if Ben keeps this graphic, the planner uses it for similar moments). Set "min" ${Math.max(0.8, d - 0.6).toFixed(2)} and "max" ${(d + 1).toFixed(2)}.
`;
  const job = enqueue(slug, brief, { extra, query: `${T.label || ''} ${context}`.slice(0, 300), onLog: l => console.log('[made]', l) }, CONCURRENCY);
  // generate() resolves the job; wait for it here so bespoke.json follows
  for (;;) {
    await new Promise(r => setTimeout(r, 3000));
    if (job.status === 'done' || job.status === 'failed') break;
  }
  const metaFile = join(LIB, slug, 'meta.json');
  const meta = await readJSON(metaFile);
  if (job.status === 'done' && meta && meta.status !== 'failed') {
    // Claude rewrites meta.json: make sure it stays this project's draft
    Object.assign(meta, { status: 'draft', project: P.id, madeFor: m.id, from: m.template });
    await writeJSON(metaFile, meta);
  }
  await edit(dir, s => {
    const e = s[m.id];
    if (!e || e.slug !== slug) return; // superseded by a newer build
    Object.assign(e, job.status === 'done' && meta?.status !== 'failed' ? { status: 'ready' } : { status: 'failed', error: (job.error || meta?.error || 'build failed').slice(0, 300) }, { finished: new Date().toISOString() });
  });
  if (job.status === 'done' && job.started && job.finished) await learnMade((job.finished - job.started) / 1000); // keeps the progress bar's estimate honest
  await onDone(m.id, job.status);
}
