// Ben's BTA Editor: local server. `node server.mjs` -> http://localhost:4898
// Started as a copy of BTA Studio (benjaminkapell/bta-studio) on 2026-10-20; runs only on Ben's Mac.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
const spawnDetached = (cmd, args) => { try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch (e) { console.log('[spawn]', e.message); } };
import { createReadStream, createWriteStream } from 'node:fs';
import { stat, mkdir, readdir, rm, cp } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ROOT, PROJECTS, run, readJSON, writeJSON, projDir } from './lib/util.mjs';
import { analyze, makeReview } from './lib/analyze.mjs';
import { planVideo, redoMoment, suggestAlternatives, fillContent } from './lib/plan.mjs';
import { kickPreviews, previewStatus } from './lib/previews.mjs';
import { kickBespoke, bespokeStatus } from './lib/bespoke.mjs';
import { getSettings, setSettings } from './lib/settings.mjs';
import { tracker, rates, computeProgress, RECUT_KEYS } from './lib/progress.mjs';
import { getCaptions, saveCaptions, markKeywords } from './lib/captions.mjs';
import { hookEnd, titleGaps } from './shared/captions.mjs';
import { analyzeLayout } from './shared/layout.mjs';
import { doctor } from './lib/system.mjs';
import { renderProject } from './lib/render.mjs';
import { clipCues, SFX, LEVELS } from './lib/sfx.mjs';
const cueJobs = new Map(); // project id -> the sound cues being worked out
import { clipStatus, startClipRun, getTerms, setTerms, listRuns, getRun, saveRun, COST_PER_TERM } from './lib/clipalert.mjs';
import { trendStatus, startTrendRun, listTrendRuns, getTrendRun, trendMoment } from './lib/trends.mjs';
import { shortsStatus, startShorts, IMPORTS } from './lib/shorts.mjs';
import { PICKS, candidates, markUsed, markSkipped, markMorning, addToToday, addEpisode, episodeStatus, archiveStatus, refreshArchive, refreshStatus, keyOf, suggestNow, currentSuggestion, suggestBusy, clearSuggestion, postedAwarePicks, weekState, weekSuggestions, setWeek, weekPick } from './lib/engine.mjs';
import { findBroll, footageOf, keepFootage } from './lib/broll.mjs';
import { newClipProject, prepareClip, recutClip, CUT_MODES, keepStarter, writeQuestion, frameForPlan, framed, queueFraming, framingInfo, ENGINE_NOTE } from './lib/clipmaker.mjs';
import { writePost, makeCover, insightFiles } from './lib/posting.mjs';
import { capcutReady, capcutRunning, quitCapcut, exportToCapcut, planHash } from './lib/capcut.mjs';
import { exportFinal } from './lib/exports.mjs';
import { sanitizeMoment, registerLibrary, TEMPLATES } from './shared/templates.mjs';
import { listLibrary, enqueue, jobs, LIB } from './lib/generate.mjs';
import { STYLES, DEFAULT_STYLE } from './shared/styles.mjs';
import { searchImages, fetchImage, imageFromLink, imageFromUpload } from './lib/images.mjs';
import { tmpdir } from 'node:os';
import { BRANDS } from './lib/brands.mjs';
import { commentsStatus, refreshComments, getPost, updateComment, setKeyword } from './lib/comments.mjs';
import { analyticsStatus, runAnalytics, getReport, mediaFile, dailySnapshot, weeklyDue } from './lib/analytics.mjs';
import { listShows, getShow, ideasStatus, suggestIdeas, createShow, pageHTML, editSlide, moveSlide, deleteSlide, updateShow, retryShow, deleteShow, resumeShows, setPort, showDir, restill } from './lib/slides.mjs';

const PORT = Number(process.env.PORT || 4898);
setPort(PORT);
// library graphics are templates too (drafts included, so a moment can use one before it's kept)
const refreshLibrary = async () => registerLibrary(await listLibrary({ includeDrafts: true }));
await refreshLibrary();
await mkdir(PROJECTS, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.wav': 'audio/wav' };
const STATIC = ['/public/', '/engine/', '/shared/', '/assets/', '/node_modules/three/', '/node_modules/gsap/', '/node_modules/d3-geo/', '/node_modules/d3-array/', '/node_modules/internmap/', '/node_modules/topojson-client/', '/projects/', '/library/', '/slides/'];

// made for this video: after planning, every moment gets its own new graphic (lib/bespoke.mjs)
// automatic runs (after planning, resuming after a restart) only when the setting is on; a click on ✦ always runs
const made = async (dir, id, opts = {}) => {
  if (!opts.manual && !(await getSettings()).madeForClip) return [];
  return kickBespoke(dir, { ...opts, onDone: async () => { await refreshLibrary(); } }).catch(e => { console.error('[made]', e); return []; });
};

// one job at a time per project; status lives in project.json so the page can poll it
const busy = new Map(), reviewing = new Set();
const suggesting = new Set();
async function patch(dir, v) { const p = await readJSON(join(dir, 'project.json')); Object.assign(p, v); await writeJSON(join(dir, 'project.json'), p); return p; }
function job(id, kind, fn) {
  if (busy.get(id)) throw Object.assign(new Error('Already working on this project'), { code: 409 });
  const dir = projDir(id);
  busy.set(id, kind);
  let chain = Promise.resolve();
  const update = v => (chain = chain.then(() => patch(dir, v)));
  (async () => {
    let ok = false;
    try { await fn(dir, update); ok = true; }
    catch (e) { console.error(e); await chain; await patch(dir, { status: 'error', error: e.message.slice(0, 600) }); }
    finally { await chain; busy.delete(id); }
    // a clip that is (newly) cut or planned gets its posting kit
    if (ok && ['prepare', 'analyze', 'plan', 'recut'].includes(kind)) autoPost(dir, id);
  })();
}

// posting kit (lib/posting.mjs): written on its own after a clip is prepared, planned or cut again, unless Ben
// already edited the caption or comment by hand (then only "Write again" writes it new)
const posting = new Set();
async function autoPost(dir, id) {
  const old = await readJSON(join(dir, 'post.json'), null);
  if (old?.edited || posting.has(id)) return;
  if ((await readJSON(join(dir, 'project.json'), {})).brand) return; // the posting kit speaks as BTA: not for another brand yet
  posting.add(id);
  try { await makeCover(dir, PORT, await writePost(dir, { terms: old?.terms || '' })); }
  catch (e) { console.log('[post]', e.message.slice(0, 300)); }
  finally { posting.delete(id); }
}

// an engine clip from scratch (also "Try again" after a failed download): prepare, then the graphics plan if asked
async function prepareEngine(d, update, id, plan, bespoke = false) {
  await prepareClip(d, update);
  if (!plan) return;
  await refreshLibrary();
  await update({ status: 'planning', step: 'Claude is planning the motion graphics', progress: 0.7 });
  const tr = tracker(update, () => readJSON(join(d, 'project.json')));
  await tr.reset(['plan', 'images']);
  let planned = true;
  try {
    await planVideo(d, update, ENGINE_NOTE, tr);
    await keepStarter(d);
  } catch (e) {
    // the clip itself is fine: it keeps the hook title and name tag, and the button can plan again
    console.error('[engine plan]', e.message);
    planned = false;
  }
  // real footage from YouTube in every clip (Ben, 2026-11-01; lib/broll.mjs): nothing certain in 1080p = none
  await update({ status: 'planning', step: 'Finding real B-roll on YouTube', progress: 0.85 });
  const yt = await findBroll(d, update).catch(e => (console.error('[broll]', e.message), 0));
  await update({ status: 'ready', step: planned ? 'Ready to edit' : 'Ready to edit (the graphics plan didn’t work: click ✦ Add motion graphics)', progress: 1, ytBroll: { found: yt, at: new Date().toISOString() } });
  kickPreviews(d, id, PORT);
  // the morning's top clip: new graphics made just for it (Ben, 2026-10-20; 5-8 min each, the others on click)
  if (planned && bespoke) made(d, id, { manual: true });
}
// a clip from a moment: its own project, prepared in the background (lib/clipmaker.mjs).
// plan: Claude's graphics plan right after preparing (the morning job; ~10 min with facts and images).
// The made-for-this-clip graphics stay on click ("✦ Make graphics for this clip").
// queue: a batch (morning job, new episode, today) runs up to PARALLEL clips at once (Ben, 2026-11-05: "i want them
// to be running in parallel"; one after another took an hour for three); a click starts right away.
const PARALLEL = 3;
let prepRunning = 0;
const prepWaiting = [];
const prepSlot = go => new Promise(done => {
  const start = () => { prepRunning++; go().finally(() => { prepRunning--; prepWaiting.shift()?.(); done(); }); };
  if (prepRunning < PARALLEL) start(); else prepWaiting.push(start);
});
async function makeClip(m, { queue = false, plan = false, bespoke = false, raw = null, brollNote = '' } = {}) {
  const { id, P } = newClipProject(m);
  const dir = projDir(id);
  await mkdir(dir, { recursive: true });
  if (raw) await cp(raw, join(dir, 'raw.mp4')); // a clip the team already cut (lib/shorts.mjs): no download
  await writeJSON(join(dir, 'project.json'), { ...P, autoPlan: plan, ...(brollNote ? { brollNote } : {}) });
  if (!m.brand) await markUsed(m.key, id); // another brand's clip isn't a BTA moment
  const go = () => new Promise(done => job(id, 'prepare', async (d, update) => { try { await prepareEngine(d, update, id, plan, bespoke); } finally { done(); } }));
  if (queue) prepSlot(go); else go();
  return id;
}
// each mined episode's guest: whoever speaks in most of its moments, Mark aside
async function episodeGuests() {
  const dir = join(ROOT, 'clip-alerts', 'mined'), out = {};
  for (const f of (await readdir(dir).catch(() => [])).filter(f => f.endsWith('.json'))) {
    const n = {};
    for (const m of (await readJSON(join(dir, f), null))?.moments || []) if (m.speaker && !/hartmann/i.test(m.speaker)) n[m.speaker] = (n[m.speaker] || 0) + 1;
    const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    if (top) out[f.replace('.json', '')] = top[0];
  }
  return out;
}
// every morning (scripts/morning.mjs): new episodes in, then today's picks prepared and their graphics planned
let mornings = null;
async function morning() {
  if (mornings) return mornings;
  mornings = (async () => {
    // a search-term run rebuilds the same index: wait for it (at most 30 min)
    for (let i = 0; i < 360 && clipStatus().running; i++) await new Promise(r => setTimeout(r, 5000));
    await refreshArchive(6);
    const all = await candidates();
    let picks = (await postedAwarePicks(all)).filter(m => !m.used);
    // the guest of the week comes first (lib/engine.mjs weekPick), the rest stay the engine's picks
    const wk = await weekPick(all);
    if (wk) picks = [wk.moment, ...picks.filter(m => m.key !== wk.moment.key && m.video_id !== wk.moment.video_id)].slice(0, PICKS);
    await markMorning(picks.map(m => m.key));
    for (const [i, m] of picks.entries()) {
      const id = await makeClip(m, { queue: true, plan: true, bespoke: i === 0 });
      if (wk && m.key === wk.moment.key) await patch(projDir(id), { week: wk.week });
    }
    // the comments under the latest TikTok posts, with drafted replies (Ben, 2026-11-01: fetched automatically)
    // then the posts' numbers for their curves, and on Mondays the weekly analysis (lib/analytics.mjs)
    refreshComments().then(dailySnapshot).then(async () => { if (await weeklyDue()) runAnalytics(); });
  })().catch(e => console.error('[morning]', e)).finally(() => { mornings = null; });
  return mornings;
}

const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const body = async req => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; };

async function serveFile(req, res, file) {
  let st; try { st = await stat(file); } catch { return send(res, 404, { error: 'not found' }); }
  if (st.isDirectory()) return send(res, 404, { error: 'not found' });
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? +range[1] : 0, end = range[2] ? +range[2] : st.size - 1;
    res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // api, projects, id, ...
  const method = req.method;
  if (parts[1] === 'styles') return send(res, 200, STYLES);
  if (parts[1] === 'settings') return send(res, 200, method === 'PUT' ? await setSettings(await body(req)) : await getSettings());
  // setup check and updates (lib/system.mjs): teammates never need the Terminal
  if (parts[1] === 'doctor') return send(res, 200, await doctor(url.searchParams.has('fresh')));
  if (parts[1] === 'templates') { await refreshLibrary(); return send(res, 200, TEMPLATES); }
  if (parts[1] === 'library') {
    const slug = parts[2]?.replace(/[^\w-]/g, '');
    if (!slug && method === 'GET') return send(res, 200, await listLibrary({ includeDrafts: true, all: url.searchParams.has('all') }));
    if (slug === 'jobs') return send(res, 200, [...jobs.values()]);
    if (slug === 'generate' && method === 'POST') {
      const b = await body(req);
      const name = String(b.name || 'New graphic').slice(0, 40);
      const s2 = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) + '-' + Date.now().toString(36).slice(-4);
      const job = enqueue(s2, { name, type: b.type === 'overlay' ? 'overlay' : 'cutaway', kind: b.kind || 'custom', concept: String(b.description || ''), fields: {}, sample: {}, status: 'ready' },
        { query: b.description || name, onLog: l => console.log('[library]', l) }, 2);
      return send(res, 200, job);
    }
    const dir = join(LIB, slug || '_');
    if (slug && parts[3] === 'keep' && method === 'POST') {
      const m = await readJSON(join(dir, 'meta.json')); if (!m) return send(res, 404, { error: 'no graphic' });
      if (m.project) {
        // made for one clip: the library gets its own copy under a proper name; the clip keeps using its version
        if (m.kept && (await readJSON(join(LIB, m.kept, 'meta.json')))) return send(res, 200, { ...m, slug: m.kept });
        const base = String(m.name || slug).replace(/·.*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'graphic';
        let s2 = base; for (let i = 2; (await readJSON(join(LIB, s2, 'meta.json'))); i++) s2 = `${base}-${i}`;
        await cp(dir, join(LIB, s2), { recursive: true, filter: f => !/review-|\.review-|check\.png$/.test(f) });
        const k = { ...m, slug: s2, name: String(m.name || s2).replace(/\s*·\s*made for this clip$/i, ''), status: 'ready', tags: (m.tags || []).filter(t => t !== 'made-for-video'), credit: { ...(m.credit || {}), notes: [m.credit?.notes, `Made for one BTA clip (${m.project}), kept by Ben.`].filter(Boolean).join(' ') } };
        for (const f of ['project', 'madeFor', 'from', 'kept']) delete k[f];
        await writeJSON(join(LIB, s2, 'meta.json'), k);
        m.kept = s2; await writeJSON(join(dir, 'meta.json'), m);
        await refreshLibrary(); return send(res, 200, k);
      }
      m.status = 'ready'; await writeJSON(join(dir, 'meta.json'), m); await refreshLibrary(); return send(res, 200, m);
    }
    // the Review page: Ben drops a new graphic, or asks for a redo with a note
    if (slug && parts[3] === 'drop' && method === 'POST') { const m = await readJSON(join(dir, 'meta.json')); if (!m) return send(res, 404, { error: 'no graphic' }); m.status = 'dropped'; await writeJSON(join(dir, 'meta.json'), m); await refreshLibrary(); return send(res, 200, m); }
    if (slug && parts[3] === 'redo' && method === 'POST') {
      const m = await readJSON(join(dir, 'meta.json')); if (!m) return send(res, 404, { error: 'no graphic' });
      const note = String((await body(req)).note || '').slice(0, 1500);
      const b = (await readJSON(join(LIB, 'briefs.json'), [])).find(x => x.slug === slug) || { type: m.type, kind: m.kind, concept: m.use };
      const brief = { ...b, name: m.name, use: m.use, tags: m.tags, fields: m.fields, sample: m.sample, min: m.min, max: m.max, inspiration: m.credit?.inspiration || [], status: 'review' };
      const job = enqueue(slug, brief, { onLog: l => console.log('[library]', l), extra: `\nREDO: Ben reviewed the first version (scene.js in your folder) played over the real clip and wants changes. Keep what works, change what he asks:\n"${note || 'Make it better: smoother, clearer, more premium.'}"\n` }, 2);
      return send(res, 200, job);
    }
    if (slug && method === 'DELETE') { if (slug === 'split-flap' || slug === 'word-cube') return send(res, 400, { error: 'reference graphic' }); await rm(dir, { recursive: true, force: true }); await refreshLibrary(); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: 'unknown library route' });
  }

  // a frame from a test clip (testclips/<id>.mp4), for review clips of graphics that freeze the footage
  if (parts[1] === 'clipstill') {
    const clip = String(url.searchParams.get('clip') || '').replace(/[^\w-]/g, ''), t = Math.max(0, Number(url.searchParams.get('t')) || 0);
    const f = join(tmpdir(), `bta-clipstill-${clip}-${t.toFixed(2)}.jpg`);
    try { await stat(f); } catch { await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', join(ROOT, 'testclips', clip + '.mp4'), '-frames:v', '1', '-q:v', '2', f]).catch(() => {}); }
    return serveFile(req, res, f);
  }
  // the phone (public/m/): rendered clips with their posting kit, newest first
  if (parts[1] === 'mobile' && parts[2] === 'clips' && method === 'GET') {
    const out = [];
    for (const id of (await readdir(PROJECTS)).filter(f => !f.startsWith('.'))) {
      const P = await readJSON(join(PROJECTS, id, 'project.json'));
      if (!P?.rendered || P.archived || !(await stat(join(projDir(id), 'final.mp4')).catch(() => null))) continue;
      const post = await readJSON(join(PROJECTS, id, 'post.json'), {});
      out.push({ id, name: P.name, guest: P.guest || P.engine?.speaker || '', duration: P.duration, rendered: P.rendered, posted: !!P.posted,
        video: `/projects/${id}/final.mp4?v=${encodeURIComponent(P.rendered)}`, poster: `/api/projects/${id}/still?t=1`,
        caption: post.caption || '', hashtags: post.hashtags || [], comment: post.comment || '' });
    }
    return send(res, 200, out.sort((a, b) => b.rendered.localeCompare(a.rendered)).slice(0, 40));
  }
  // comments under BTA's TikTok posts with drafted replies (lib/comments.mjs)
  if (parts[1] === 'comments') {
    try {
      if (!parts[2]) { if (method === 'POST') refreshComments(); return send(res, 200, await commentsStatus()); }
      if (parts[2] === 'keywords' && parts[3] && method === 'PUT') return send(res, 200, await setKeyword(decodeURIComponent(parts[3]).slice(0, 40), !!(await body(req)).setup));
      if (!parts[3] && method === 'GET') { const d = await getPost(parts[2]); return d ? send(res, 200, d) : send(res, 404, { error: 'No such post' }); }
      if (parts[3] && method === 'PUT') return send(res, 200, await updateComment(parts[2], parts[3], await body(req)));
    } catch (e) { return send(res, e.code || 500, { error: e.message.slice(0, 500) }); }
    return send(res, 404, { error: 'unknown comments route' });
  }
  // the weekly analysis of the posted TikToks (lib/analytics.mjs)
  if (parts[1] === 'analytics') {
    if (!parts[2]) { if (method === 'POST') runAnalytics(); return send(res, 200, await analyticsStatus()); }
    if (parts[2] === 'report' && method === 'GET') { const r = await getReport(parts[3]); return r ? send(res, 200, r) : send(res, 404, { error: 'No report yet' }); }
    if (parts[2] === 'media' && parts[3] && method === 'GET') {
      const f = mediaFile(parts[3].replace(/\.jpg$/, ''));
      return (await stat(f).catch(() => null)) ? serveFile(req, res, f) : send(res, 404, { error: 'No picture' });
    }
    return send(res, 404, { error: 'unknown analytics route' });
  }
  // slideshows for TikTok photo mode (lib/slides.mjs, shared/slides.mjs)
  if (parts[1] === 'slides') {
    try {
      const id = parts[2];
      if (!id && method === 'GET') return send(res, 200, await listShows());
      if (id === 'ideas') {
        if (method === 'POST') suggestIdeas();
        return send(res, 200, await ideasStatus());
      }
      if (!id && method === 'POST') return send(res, 200, await createShow(await body(req)));
      const s = await getShow(id);
      if (!s) return send(res, 404, { error: 'No such slideshow' });
      if (parts[3] === 'html') return send(res, 200, pageHTML(s, Math.max(0, Math.min(s.slides.length - 1, +parts[4] || 0))), 'text/html; charset=utf-8');
      if (!parts[3] && method === 'GET') return send(res, 200, s);
      if (!parts[3] && method === 'PUT') return send(res, 200, await updateShow(id, await body(req)));
      if (!parts[3] && method === 'DELETE') { await deleteShow(id); return send(res, 200, { ok: true }); }
      if (parts[3] === 'edit' && method === 'POST') return send(res, 200, await editSlide(id, await body(req)));
      if (parts[3] === 'move' && method === 'POST') { const b = await body(req); return send(res, 200, await moveSlide(id, +b.from, +b.to)); }
      if (parts[3] === 'slide' && method === 'DELETE') return send(res, 200, await deleteSlide(id, +parts[4]));
      if (parts[3] === 'retry' && method === 'POST') return send(res, 200, await retryShow(id));
      if (parts[3] === 'stills' && method === 'POST') return send(res, 200, await restill(id));
      if (parts[3] === 'reveal' && method === 'POST') { await run('open', [s.exported || showDir(id)]).catch(() => run('open', [showDir(id)])); return send(res, 200, { ok: true }); }
    } catch (e) { return send(res, e.code || 500, { error: e.message.slice(0, 500) }); }
    return send(res, 404, { error: 'unknown slides route' });
  }
  if (parts[1] === 'open' && method === 'POST') {
    // source links open in the default browser (the app window can't open new windows)
    const u = String((await body(req)).url || '');
    if (!/^https?:\/\//.test(u)) return send(res, 400, { error: 'not a web link' });
    await run('open', [u]); return send(res, 200, { ok: true });
  }
  // the engine (lib/engine.mjs): today's picks, the moment backlog, making a clip from a moment
  if (parts[1] === 'engine') {
    try {
      // guest of the week: the current one and the engine's suggestions; Ben picks (POST {guest, video_id}) or ends it
      if (parts[2] === 'week') {
        if (method === 'POST') { const b = await body(req); await setWeek(b.guest ? String(b.guest).slice(0, 80) : null, String(b.video_id || '').slice(0, 20)); }
        const all = await candidates();
        const cur = await weekState(), pick = cur ? await weekPick(all) : null;
        return send(res, 200, { current: cur ? { ...cur, next: pick?.moment?.hook_title || null, part: pick?.week.part || null } : null, suggestions: await weekSuggestions(all) });
      }
      if (!parts[2] && method === 'GET') {
        const list = await candidates();
        const status = async m => m.used ? { ...m, project: await readJSON(join(projDir(m.used.project), 'project.json'), null).then(p => p && { id: p.id, status: p.status, step: p.step, progress: p.progress, rendered: !!p.rendered }) } : m;
        return send(res, 200, {
          picks: await Promise.all((await postedAwarePicks(list)).map(status)),
          made: await Promise.all(list.filter(m => m.used).sort((a, b) => b.used.at.localeCompare(a.used.at)).slice(0, 12).map(status)),
          moments: list.filter(m => !m.used && !m.skipped).slice(0, 80),
          skipped: list.filter(m => m.skipped).length,
          archive: await archiveStatus(), refresh: refreshStatus(),
          suggestion: await currentSuggestion(), suggesting: suggestBusy(),
        });
      }
      // a new episode by link (Today tab "+ New episode"): into the archive, then its 3 best moments become today's clips
      if (parts[2] === 'episode') {
        if (method === 'POST') {
          const { link } = await body(req);
          if (!String(link || '').match(/youtu\.?be|^[\w-]{11}$/)) return send(res, 400, { error: 'Paste a YouTube link to the episode' });
          addEpisode(String(link).trim(), async ms => {
            const top = ms.slice(0, PICKS);
            await addToToday(top.map(m => m.key));
            for (const [i, m] of top.entries()) await makeClip(m, { queue: true, plan: true, bespoke: i === 0 });
            return top.map(m => m.hook_title);
          });
        }
        return send(res, 200, episodeStatus());
      }
      // clips of chosen moments added to today and prepared like the morning's (cut, hook, graphics plan)
      if (parts[2] === 'today' && method === 'POST') {
        const { keys = [] } = await body(req);
        const all = await candidates(), ms = keys.map(k => all.find(c => c.key === k)).filter(Boolean);
        if (!ms.length) return send(res, 404, { error: 'None of these moments is in the list' });
        await addToToday(ms.map(m => m.key));
        (async () => { for (const [i, m] of ms.entries()) if (!m.used) await makeClip(m, { queue: true, plan: true, bespoke: i === 0 }); })().catch(e => console.error('[today]', e));
        return send(res, 200, { added: ms.map(m => m.key) });
      }
      if (parts[2] === 'make' && method === 'POST') {
        const { key, run } = await body(req);
        // a moment from a trend measurement (Trends tab): with its trend, also when the archive has it too (the hook names the trend)
        let m = String(run || '').startsWith('trends:') ? await trendMoment(run.slice(7), key) : null;
        if (m) { const done = (await readJSON(join(ROOT, 'clip-alerts', 'engine.json'), {})).used?.[key]; if (done) m.used = done; }
        m = m || (await candidates()).find(c => c.key === key);
        // a moment from an older search run (the run picker): take it from that run
        if (!m && run && !String(run).startsWith('trends:')) {
          for (const t of (await getRun(run))?.terms || []) {
            const x = (t.moments || []).find(x => keyOf(x) === key);
            if (x) { m = { ...x, source: 'search', term: t.term, key }; break; }
          }
        }
        if (!m) return send(res, 404, { error: 'That moment isn’t in the list any more' });
        if (m.used) return send(res, 200, { id: m.used.project });
        return send(res, 200, { id: await makeClip(m) });
      }
      // "New clip now": a suggestion, then Approve (build it, graphics plan from the library) or Reject (never again, next one)
      if (parts[2] === 'suggest' && method === 'POST') return send(res, 200, { suggestion: await suggestNow() });
      if (parts[2] === 'approve' && method === 'POST') {
        const { key } = await body(req);
        const m = (await candidates()).find(c => c.key === key);
        if (!m) return send(res, 404, { error: 'That moment isn’t in the list any more' });
        await clearSuggestion();
        return send(res, 200, { id: m.used ? m.used.project : await makeClip(m, { plan: true }) });
      }
      if (parts[2] === 'reject' && method === 'POST') {
        await markSkipped(String((await body(req)).key || ''));
        await clearSuggestion();
        return send(res, 200, { suggestion: await suggestNow().catch(e => (console.log('[suggest]', e.message), null)) });
      }
      if (parts[2] === 'skip' && method === 'POST') { const b = await body(req); await markSkipped(String(b.key || ''), b.undo !== true); return send(res, 200, { ok: true }); }
      if (parts[2] === 'refresh' && method === 'POST') {
        // the search run and the archive refresh rebuild the same index (clips.db, episodes.json): one at a time
        if (clipStatus().running) return send(res, 409, { error: 'A search-term run is going on. Update the archive when it’s done.' });
        refreshArchive(Number((await body(req)).mine) || 6); return send(res, 200, refreshStatus());
      }
      if (parts[2] === 'morning' && method === 'POST') { morning(); return send(res, 200, { ok: true }); }
    } catch (e) { return send(res, e.code || 500, { error: e.message }); }
    return send(res, 404, { error: 'not found' });
  }
  // a finished video of another brand (lib/brands.mjs; Ben, 2026-11-17: Julia Derndinger's Mallorca videos): the whole
  // file is the clip (no download, no cold open); pause cut, camera, captions, hook title, name tag like an engine clip
  if (parts[1] === 'local' && method === 'POST') {
    const brand = url.searchParams.get('brand') || '', b = BRANDS[brand];
    if (!b) return send(res, 400, { error: `Unknown brand "${brand}"` });
    await mkdir(IMPORTS, { recursive: true });
    const name = (url.searchParams.get('name') || 'video.mov').replace(/[^\w. ()-]/g, '_');
    const up = join(IMPORTS, `local-${Date.now()}${extname(name).toLowerCase() || '.mov'}`), raw = up + '.mp4';
    await pipeline(req, createWriteStream(up));
    try {
      // phone footage (HEVC .mov) -> the same x264 the YouTube sections get, so every tool reads it the same way
      await run('ffmpeg', ['-y', '-v', 'error', '-i', up, '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', raw]);
      const dur = +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw])).trim();
      const m = { key: `local:${brand}:${name}`, local: true, brand, source: 'local', name: name.replace(/\.\w+$/, ''),
        episode_title: name.replace(/\.\w+$/, ''), start_seconds: 0, end_seconds: dur, speaker: b.speaker, speaker_role: b.role, hook_title: '', hook_line: '' };
      return send(res, 200, { id: await makeClip(m, { raw }) });
    } finally { await rm(up, { force: true }); setTimeout(() => rm(raw, { force: true }).catch(() => {}), 60000); }
  }
  // a long video of clips the team already cut, black pauses between them (lib/shorts.mjs): one project per clip;
  // the same clips again (without burned-in captions) only swap the video in those projects
  if (parts[1] === 'shorts') {
    if (method === 'GET') return send(res, 200, shortsStatus());
    if (method === 'POST') {
      await mkdir(IMPORTS, { recursive: true });
      const file = join(IMPORTS, `upload-${Date.now()}.mp4`);
      await pipeline(req, createWriteStream(file));
      const name = (url.searchParams.get('name') || 'video.mp4').replace(/[^\w. ()-]/g, '_');
      try {
        return send(res, 200, startShorts(file, name, { burned: url.searchParams.get('captions') === 'burned',
          make: (m, raw) => makeClip(m, { queue: true, plan: true, raw }),
          // after the clip's current job (it may still be planning): the new video, then cut again with the plan kept
          // a clean export of clips that had their captions burned in: the project adds its own captions from now on
          swap: async (id, raw, burned) => {
            while (busy.get(id)) await new Promise(r => setTimeout(r, 5000));
            const d = projDir(id), mode = burned ? 'burned' : 'add';
            await cp(raw, join(d, 'raw.mp4'));
            // captions made for the other kind (off, no keywords) go: the analysis makes them new for this one
            if ((await readJSON(join(d, 'project.json'))).captionsMode !== mode) await rm(join(d, 'captions.json'), { force: true });
            await patch(d, { swapped: new Date().toISOString(), captionsMode: mode });
            job(id, 'recut', (d, update) => recutClip(d, update));
          },
        }));
      } catch (e) { await rm(file, { force: true }); throw e; }
    }
  }
  // Trends tab (lib/trends.mjs): what is trending in sport, and the BTA moments that ride it
  if (parts[1] === 'trends') {
    try {
      // the moments already made into a clip open that clip instead
      const used = async r => {
        const st = await readJSON(join(ROOT, 'clip-alerts', 'engine.json'), {});
        for (const t of [...(r?.trends || []), ...(r?.peers?.patterns || [])]) for (const m of t.moments || []) m.used = st.used?.[`${m.video_id}@${Math.round(m.start_seconds)}`]?.project || null;
        return r;
      };
      if (!parts[2] && method === 'GET') {
        const runs = await listTrendRuns();
        return send(res, 200, { ...trendStatus(), runs, latest: runs[0] ? await used(await getTrendRun(runs[0].id)) : null });
      }
      if (parts[2] === 'run' && method === 'POST') return send(res, 200, startTrendRun());
      if (parts[2] === 'runs' && parts[3] && method === 'GET') { const r = await getTrendRun(parts[3]); return r ? send(res, 200, await used(r)) : send(res, 404, { error: 'Measurement not found' }); }
    } catch (e) { return send(res, e.code || 500, { error: e.message }); }
    return send(res, 404, { error: 'not found' });
  }
  // Clip Alert tab (lib/clipalert.mjs): search terms -> BTA moments -> message to Lucas
  if (parts[1] === 'clipalert') {
    try {
      if (!parts[2] && method === 'GET') return send(res, 200, { ...clipStatus(), terms: await getTerms(), runs: await listRuns(), costPerTerm: COST_PER_TERM });
      if (parts[2] === 'terms' && method === 'PUT') return send(res, 200, { terms: await setTerms((await body(req)).terms) });
      if (parts[2] === 'run' && method === 'POST') {
        if (refreshStatus().running) return send(res, 409, { error: 'The archive is being updated (new episodes). Run the search terms in a few minutes.' });
        return send(res, 200, await startClipRun());
      }
      if (parts[2] === 'runs' && parts[3] && !parts[4] && method === 'GET') { const r = await getRun(parts[3]); return r ? send(res, 200, r) : send(res, 404, { error: 'Run not found' }); }
      if (parts[2] === 'runs' && parts[4] === 'save' && method === 'POST') return send(res, 200, await saveRun(parts[3]));
    } catch (e) { return send(res, e.code || 500, { error: e.message }); }
    return send(res, 404, { error: 'not found' });
  }
  // copy text through the Mac (the app's web view doesn't always let the page use the clipboard)
  if (parts[1] === 'clipboard' && method === 'POST') {
    const b = await body(req);
    await run('pbcopy', [], { input: String(b.text || '').slice(0, 10000) });
    return send(res, 200, { ok: true });
  }
  if (parts[1] === 'projects' && parts.length === 2 && method === 'GET') {
    const ids = (await readdir(PROJECTS)).filter(f => !f.startsWith('.'));
    const list = (await Promise.all(ids.map(id => readJSON(join(PROJECTS, id, 'project.json'))))).filter(Boolean).sort((a, b) => b.created.localeCompare(a.created));
    // the person a clip belongs to (the Clips board's filter, Ben 2026-10-25): its guest, or for a moment Mark speaks
    // in, the episode's guest
    const guests = await episodeGuests();
    for (const P of list) P.person = P.guest || guests[P.engine?.video_id] || '';
    // for the Clips board: is there a final video, is it from the current plan, is something running right now
    await Promise.all(list.map(async P => {
      const d = projDir(P.id);
      P.final = await stat(join(d, 'final.mp4')).then(() => true, () => false);
      P.stale = !!P.rendered && P.renderedHash !== planHash(await readJSON(join(d, 'plan.json'), { moments: [] }), P.style);
      P.busy = busy.get(P.id) || null;
    }));
    return send(res, 200, list);
  }
  if (parts[1] === 'upload' && method === 'POST') {
    const name = (url.searchParams.get('name') || 'video.mp4').replace(/[^\w. -]/g, '_');
    const style = STYLES[url.searchParams.get('style')] ? url.searchParams.get('style') : DEFAULT_STYLE;
    const guest = (url.searchParams.get('guest') || '').trim().slice(0, 80), topic = (url.searchParams.get('topic') || '').trim().slice(0, 200);
    const captionsMode = url.searchParams.get('captions') === 'add' ? 'add' : 'burned'; // raw clip: BTA Studio adds the captions
    const id = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
    const dir = projDir(id); await mkdir(dir, { recursive: true });
    const upload = 'upload' + (extname(name).toLowerCase() || '.mp4');
    await pipeline(req, createWriteStream(join(dir, upload)));
    await writeJSON(join(dir, 'project.json'), { id, name, style, guest, topic, captionsMode, upload, created: new Date().toISOString(), status: 'uploaded', step: 'Uploaded', progress: 0 });
    await refreshLibrary(); // plan with every graphic that's ready now
    job(id, 'analyze', async (d, update) => { await analyze(d, update); kickPreviews(d, id, PORT); made(d, id); });
    return send(res, 200, { id });
  }

  const id = parts[2], dir = id && projDir(id);
  if (!id) return send(res, 404, { error: 'no project' });
  const P = await readJSON(join(dir, 'project.json'));
  if (!P) return send(res, 404, { error: 'unknown project' });
  const sub = parts[3];

  if (!sub && method === 'GET') {
    const [plan, transcript] = await Promise.all([readJSON(join(dir, 'plan.json'), { moments: [] }), readJSON(join(dir, 'transcript.json'), null)]);
    const clips = (await readdir(join(dir, 'clips')).catch(() => [])).filter(f => /\.(mp4|mov)$/.test(f)).sort();
    const final = await stat(join(dir, 'final.mp4')).then(s => s.mtimeMs).catch(() => null);
    // projects from before the scrub-friendly review copy get one in the background
    const review = await stat(join(dir, 'review.mp4')).then(() => true).catch(() => false);
    if (!review && P.duration && !busy.get(id) && !reviewing.has(id)) { reviewing.add(id); makeReview(dir).catch(e => console.log('[review]', e.message)).finally(() => reviewing.delete(id)); }
    const post = await readJSON(join(dir, 'post.json'), null);
    return send(res, 200, { ...P, busy: busy.get(id) || null, plan, transcript, clips, final, review, post, postBusy: posting.has(id), insights: await insightFiles(dir) });
  }
  if (!sub && method === 'DELETE') { if (busy.get(id)) return send(res, 409, { error: 'busy' }); await rm(dir, { recursive: true, force: true }); return send(res, 200, { ok: true }); }
  if (sub === 'info') {
    // on-screen text at 1 sample per second is plenty for keeping overlays clear of it
    const text = (await readJSON(join(dir, 'text.json'), [])).filter((r, i) => i % (P.faceFps || 4) === 0);
    return send(res, 200, { ...P, faces: await readJSON(join(dir, 'faces.json'), []), text });
  }
  // sound effects on/off (lib/sfx.mjs): mixed in at the next render
  if (sub === 'framing' && method === 'GET') return send(res, 200, await framingInfo(dir, P.engine && !busy.get(id) ? v => patch(dir, v) : null));
  if (sub === 'sfx' && method === 'PUT') {
    const b = await body(req), sfx = { ...(P.sfx || {}) };
    if ('on' in b) sfx.on = !!b.on;
    if (b.level && LEVELS[b.level]) sfx.level = b.level; // how many sounds: few / normal / many
    return send(res, 200, await patch(dir, { sfx }));
  }
  // the clip's sound moments for the editor preview (lib/sfx.mjs), worked out once per plan and level (sfx-cues.json)
  if (sub === 'sfx' && method === 'GET') {
    if (!P.sfx?.on) return send(res, 200, { on: false, cues: [], level: P.sfx?.level || 'few' });
    const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
    if (!cueJobs.has(id)) cueJobs.set(id, clipCues(dir, P, plan, PORT).finally(() => cueJobs.delete(id)));
    const { cues, mood, heard } = await cueJobs.get(id);
    const sounds = Object.fromEntries([...new Set(cues.map(c => c.s))].map(s => [s, SFX[s]]));
    return send(res, 200, { on: true, cues, sounds, level: P.sfx.level || 'few', mood, heard });
  }
  if (sub === 'details' && method === 'PUT') { const b = await body(req); return send(res, 200, await patch(dir, { guest: String(b.guest ?? P.guest ?? '').slice(0, 80), topic: String(b.topic ?? P.topic ?? '').slice(0, 200) })); }
  if (sub === 'images') {
    // athlete / logo / photo for an image field: search candidates, pick one, paste a link, or upload
    const kind = url.searchParams.get('kind') || 'photo';
    try {
      if (parts[4] === 'search') return send(res, 200, await searchImages(url.searchParams.get('q') || '', kind, { web: url.searchParams.has('web') }));
      if (parts[4] === 'pick' && method === 'POST') { const b = await body(req); return send(res, 200, { ...(await fetchImage(dir, b.cand, { kind: b.kind || kind })), kind: b.kind || kind, q: b.q || '', pick: b.pick ?? null, ...(b.cand?.web ? { web: true } : {}) }); }
      if (parts[4] === 'link' && method === 'POST') { const b = await body(req); return send(res, 200, { ...(await imageFromLink(dir, String(b.url || ''), b.kind || kind)), kind: b.kind || kind, q: b.q || '' }); }
      if (parts[4] === 'upload' && method === 'POST') {
        const name = (url.searchParams.get('name') || 'image.jpg').replace(/[^\w. -]/g, '_');
        const tmp = join(tmpdir(), `bta-img-${Date.now()}-${name}`);
        await pipeline(req, createWriteStream(tmp));
        try { return send(res, 200, { ...(await imageFromUpload(dir, tmp, name, kind)), kind, q: url.searchParams.get('q') || '' }); } finally { await rm(tmp, { force: true }); }
      }
    } catch (e) { return send(res, 400, { error: e.message }); }
    return send(res, 404, { error: 'unknown image route' });
  }
  if (sub === 'moment') {
    const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
    const m = plan.moments.find(x => x.id === parts[4]);
    return m ? send(res, 200, m) : send(res, 404, { error: 'no moment' });
  }
  if (sub === 'still') {
    const t = Math.max(0, Math.min(P.duration - 0.05, Number(url.searchParams.get('t')) || 0));
    const f = join(dir, 'stills', `s_${t.toFixed(2)}.jpg`);
    try { await stat(f); } catch {
      await mkdir(join(dir, 'stills'), { recursive: true });
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', join(dir, 'source.mp4'), '-frames:v', '1', '-q:v', '2', f]);
    }
    return serveFile(req, res, f);
  }
  if (sub === 'plan' && method === 'PUT') {
    await refreshLibrary();
    const b = await body(req);
    // a page that loaded before the alternatives arrived doesn't know them: keep the stored ones
    const stored = new Map(((await readJSON(join(dir, 'plan.json'), { moments: [] })).moments || []).map(m => [m.id, m]));
    const ms = (b.moments || []).map(m => sanitizeMoment({ ...m, broll: m.broll ?? stored.get(m.id)?.broll, ...(Array.isArray(m.alternatives) ? {} : { alternatives: stored.get(m.id)?.alternatives }) }, P.duration)).filter(Boolean).sort((a, x) => a.start - x.start);
    await writeJSON(join(dir, 'plan.json'), { moments: ms, edited: new Date().toISOString() });
    if (b.style && STYLES[b.style]) await patch(dir, { style: b.style });
    kickPreviews(dir, id, PORT);
    if (P.engine) queueFraming(dir, v => patch(dir, v)); // the preview follows the half-screen graphics (lib/clipmaker.mjs)
    return send(res, 200, { moments: ms });
  }
  if (sub === 'analyze' && method === 'POST') {
    await refreshLibrary();
    if (P.engine) { job(id, 'prepare', (d, update) => prepareEngine(d, update, id, !!P.autoPlan)); return send(res, 200, { ok: true }); }
    job(id, 'analyze', async (d, update) => { await update({ error: null }); await analyze(d, update); kickPreviews(d, id, PORT); made(d, id); });
    return send(res, 200, { ok: true });
  }
  if (sub === 'replan' && method === 'POST') {
    await refreshLibrary();
    const b = await body(req);
    job(id, 'plan', async (d, update) => { await update({ status: 'planning', step: 'Claude is re-planning the B-roll', progress: 0.7, error: null }); const tr = tracker(update, () => readJSON(join(d, 'project.json'))); await tr.reset(['plan', 'images']); const yt = await footageOf(d); await planVideo(d, update, P.engine ? `${ENGINE_NOTE}${b.note ? `\n${b.note}` : ''}` : b.note || '', tr); if (P.engine) await keepStarter(d); await keepFootage(d, yt); if (P.engine && !yt.length) { await update({ step: 'Finding real B-roll on YouTube', progress: 0.85 }); await findBroll(d, update).catch(e => console.error('[broll]', e.message)); } await update({ status: 'ready', step: 'Plan ready', progress: 1 }); kickPreviews(d, id, PORT); made(d, id, { force: true }); });
    return send(res, 200, { ok: true });
  }
  if (sub === 'captions') {
    // captions for raw clips (lib/captions.mjs): the words, keywords, look, and whether the clip needs them
    if (parts[4] === 'keywords' && method === 'POST') return send(res, 200, await markKeywords(dir));
    if (method === 'PUT') {
      const b = await body(req);
      if (['add', 'burned'].includes(b.mode) && b.mode !== (P.captionsMode || 'burned')) {
        // switching the clip's kind: the reserved caption band (and with it the half regions) follows
        const faces = await readJSON(join(dir, 'faces.json'), []), text = await readJSON(join(dir, 'text.json'), []);
        await patch(dir, { captionsMode: b.mode, layout: { ...analyzeLayout(faces, text, b.mode === 'add') } });
        b.on = b.mode === 'add';
      }
      const c = await saveCaptions(dir, b).catch(e => e);
      if (c instanceof Error) return send(res, c.code || 500, { error: c.message });
      if (b.mode === 'add' && c.keywords === 'todo') markKeywords(dir).catch(() => {});
      return send(res, 200, { ...c, mode: (await readJSON(join(dir, 'project.json'))).captionsMode || 'burned', from: hookEnd(await readJSON(join(dir, 'plan.json'), {})), gaps: titleGaps(await readJSON(join(dir, 'plan.json'), {})) });
    }
    // from: captions wait for a hook title under the face (shared/captions.mjs hookEnd)
    return send(res, 200, { ...(await getCaptions(dir)), mode: P.captionsMode || 'burned', from: hookEnd(await readJSON(join(dir, 'plan.json'), {})), gaps: titleGaps(await readJSON(join(dir, 'plan.json'), {})) });
  }
  if (sub === 'progress') {
    // the bar: from upload to the last made-for-this graphic (lib/progress.mjs)
    return send(res, 200, computeProgress(P, await rates(), await bespokeStatus(dir), jobs, (await getSettings()).madeForClip));
  }
  if (sub === 'previews') {
    // what's rendered so far; also restarts the worker if something is missing (e.g. after a restart)
    const st = await previewStatus(dir);
    if (st.pending && !st.running && !busy.get(id)) kickPreviews(dir, id, PORT);
    return send(res, 200, { ...st, bespoke: await bespokeStatus(dir) });
  }
  if (sub === 'alternatives' && method === 'POST') {
    // Claude suggests alternatives for moments that have none (or for the ids given)
    if (suggesting.has(id)) return send(res, 409, { error: 'Claude is already suggesting alternatives' });
    await refreshLibrary();
    const b = await body(req);
    const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
    const target = plan.moments.filter(m => b.ids ? b.ids.includes(m.id) : !m.alternatives?.length);
    if (!target.length) return send(res, 200, { alternatives: {} });
    suggesting.add(id);
    try {
      const alts = await suggestAlternatives(dir, target);
      const now = await readJSON(join(dir, 'plan.json'), { moments: [] }); // Ben may have edited meanwhile
      for (const m of now.moments) if (alts[m.id] && m.template === target.find(t => t.id === m.id)?.template) m.alternatives = alts[m.id];
      await writeJSON(join(dir, 'plan.json'), now);
      kickPreviews(dir, id, PORT);
      return send(res, 200, { alternatives: alts });
    } catch (e) { return send(res, 500, { error: e.message }); }
    finally { suggesting.delete(id); }
  }
  if (sub === 'fill' && method === 'POST') {
    // Ben picked a graphic by hand: Claude writes its text (and image searches, sourced facts) for this moment
    await refreshLibrary();
    const b = await body(req);
    if (!TEMPLATES[b.template]) return send(res, 400, { error: 'unknown graphic' });
    try { return send(res, 200, await fillContent(dir, b.moment, b.template)); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (sub === 'made' && method === 'POST') {
    // every moment of this clip gets its own graphic (older projects; new uploads do this by themselves)
    const started = await made(dir, id, { manual: true });
    return send(res, 200, { started: started.length });
  }
  if (sub === 'custom' && method === 'POST') {
    // ✦ button: a new made-for-this-moment graphic (again), with Ben's note
    const b = await body(req);
    const started = await made(dir, id, { ids: [String(b.moment?.id || '')], note: String(b.note || '').slice(0, 600), force: true, manual: true });
    return started.length ? send(res, 200, { ok: true }) : send(res, 400, { error: 'This moment can’t get its own graphic (split screen, or no library graphic to start from)' });
  }
  if (sub === 'redo' && method === 'POST') {
    await refreshLibrary();
    const b = await body(req);
    if (busy.get(id)) return send(res, 409, { error: 'busy' });
    busy.set(id, 'redo');
    try { return send(res, 200, await redoMoment(dir, b.moment, b.note)); }
    catch (e) { return send(res, 500, { error: e.message }); }
    finally { busy.delete(id); }
  }
  // the voice enhancer switch (Ben, 2026-11-05): the guest's voice made clearer (lib/clipmaker.mjs enhanceVoice), by
  // cutting again with or without it; the graphics move along as with the cut switch
  if (sub === 'voice' && method === 'PUT') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine can be cut again' });
    if (busy.get(id)) return send(res, 409, { error: 'The clip is busy, try again in a moment' });
    const { on } = await body(req);
    const track = Object.fromEntries(Object.entries(P.track || {}).filter(([k]) => !RECUT_KEYS.includes(k)));
    await patch(dir, { voiceEnhance: !!on, status: 'analyzing', step: 'Cutting again', progress: 0.02, recutting: true, track });
    job(id, 'recut', (d, update) => recutClip(d, update));
    return send(res, 200, { ok: true, voiceEnhance: !!on });
  }
  // the cut switch (Ben, 2026-10-23): what goes besides pauses ("äh" only, repetitions, all stumbles); cut again from the
  // download on disk, the graphics move with their sentences (recutClip)
  if (sub === 'cut' && method === 'PUT') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine can be cut again' });
    const { mode } = await body(req);
    if (!CUT_MODES.includes(mode)) return send(res, 400, { error: 'Unknown cut' });
    if (busy.get(id)) return send(res, 409, { error: 'The clip is busy, try again in a moment' });
    // working right away, so the page that reloads after the click already shows the progress bar
    const track = Object.fromEntries(Object.entries(P.track || {}).filter(([k]) => !RECUT_KEYS.includes(k)));
    await patch(dir, { cutMode: mode, status: 'analyzing', step: 'Cutting again', progress: 0.02, recutting: true, track });
    job(id, 'recut', (d, update) => recutClip(d, update));
    return send(res, 200, { ok: true, cutMode: mode });
  }
  // engine clips: prepare again with the current framing and zooms (the plan goes back to the starter plan)
  // the calls to action (comment question + DM keyword card) for a clip made before them (2026-11-01)
  if (sub === 'cta' && method === 'POST') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine get the calls to action' });
    if (busy.get(id)) return send(res, 409, { error: 'Already working on this project' });
    await refreshLibrary();
    await writeQuestion(dir); await keepStarter(dir);
    kickPreviews(dir, id, PORT);
    return send(res, 200, await readJSON(join(dir, 'plan.json')));
  }
  // the same moment made again from scratch with today's engine (Ben, 2026-11-01: Beate Wagner): a new project,
  // the old clip stays. brollNote: Ben's wish for the YouTube B-roll (lib/broll.mjs)
  if (sub === 'remake' && method === 'POST') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine can be made again' });
    const { brollNote = '', bespoke = true } = await body(req);
    const { used, ...m } = P.engine;
    return send(res, 200, { id: await makeClip(m, { plan: true, bespoke, brollNote: String(brollNote).slice(0, 500) }) });
  }
  // real footage from YouTube (lib/broll.mjs): up to 2 scenes for a clip, or { redo: moment id } for another scene
  if (sub === 'broll' && method === 'POST') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine get YouTube B-roll' });
    const { redo = null, note = '' } = await body(req);
    job(id, 'broll', async (d, update) => {
      const back = { status: P.status === 'done' ? 'ready' : P.status || 'ready', progress: 1 };
      await update({ status: 'planning', step: redo ? 'Searching YouTube for another scene' : 'Finding real B-roll on YouTube', progress: 0.5, error: null });
      try {
        const n = await findBroll(d, update, { redo, note: String(note).slice(0, 500) });
        await update({ ...back, step: n ? `Real B-roll: ${redo ? 'new scene in' : `${n} scene${n > 1 ? 's' : ''} added`}` : 'No real B-roll in 1080p where the guest is clearly recognisable', ytBroll: { found: n, at: new Date().toISOString() } });
      } catch (e) { await update({ ...back, step: e.message.slice(0, 200) }); }
      kickPreviews(d, id, PORT);
    });
    return send(res, 200, { ok: true });
  }
  if (sub === 'reprepare' && method === 'POST') {
    if (!P.engine) return send(res, 400, { error: 'Only clips made by the engine can be prepared again' });
    job(id, 'prepare', (d, update) => prepareClip(d, update));
    return send(res, 200, { ok: true });
  }
  // "Open in CapCut" (lib/capcut.mjs): needs the graphics rendered from the current plan, and CapCut closed
  if (sub === 'capcut' && method === 'POST') {
    const b = await body(req);
    const why = await capcutReady(dir);
    if (why === 'render') return send(res, 409, { needRender: true, error: 'The graphics need rendering first' });
    if (why) return send(res, 400, { error: why });
    if (await capcutRunning()) {
      if (!b.quit) return send(res, 409, { capcutOpen: true, error: 'CapCut is open' });
      if (!(await quitCapcut())) return send(res, 409, { capcutOpen: true, error: 'CapCut didn’t close. Quit it with ⌘Q, then try again.' });
    }
    try {
      const r = await exportToCapcut(dir);
      await patch(dir, { capcut: { name: r.name, at: new Date().toISOString() } });
      await run('open', ['-a', 'CapCut']).catch(() => {});
      return send(res, 200, r);
    } catch (e) { return send(res, 500, { error: 'The CapCut project couldn’t be written: ' + e.message.slice(-300) }); }
  }
  if (sub === 'render' && method === 'POST') {
    const b = await body(req);
    await refreshLibrary();
    // facts Claude added (not said in the clip) must be confirmed by Ben first
    const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
    const open = plan.moments.filter(m => m.approved && (!b.only || b.only.includes(m.id)) && m.facts?.length && !m.factsOk);
    if (open.length) return send(res, 400, { error: `Check the facts first: ${open.length} moment${open.length > 1 ? 's have' : ' has'} facts that weren't said in the clip (marked ⚠️).` });
    job(id, 'render', async (d, update) => {
      await update({ status: 'rendering', step: 'Starting the renderer', progress: 0, error: null });
      if (!b.only) { await rm(join(d, 'clips'), { recursive: true, force: true }); await rm(join(d, 'final.mp4'), { force: true }); }
      // fingerprint of the plan this render is made from (Open in CapCut checks it, lib/capcut.mjs)
      const renderedHash = planHash(await readJSON(join(d, 'plan.json'), { moments: [] }), (await readJSON(join(d, 'project.json')))?.style);
      if (P.engine) await framed(d, () => frameForPlan(d, update)); // close-ups make room for half-screen graphics
      await renderProject(d, PORT, update, b.only || null);
      const exported = await exportFinal(d).catch(e => { console.log('[export]', e.message); return null; }); // ~/Movies/Ben's BTA Editor
      await update({ status: 'done', step: 'Done', progress: 1, rendered: new Date().toISOString(), renderedHash, ...(exported && { exported }) });
      kickPreviews(d, id, PORT); // previews pause while a full render runs
    });
    return send(res, 200, { ok: true });
  }
  // the Clips board (Ben, 2026-10-24): posted on TikTok (by hand, with the link if he has it), or put away
  if (sub === 'posted' && method === 'PUT') {
    const b = await body(req);
    const posted = b.posted === false ? null : { at: P.posted?.at || new Date().toISOString(), url: String(b.url ?? P.posted?.url ?? '').trim().slice(0, 300) };
    return send(res, 200, await patch(dir, { posted }));
  }
  if (sub === 'archive' && method === 'PUT') {
    const b = await body(req);
    return send(res, 200, await patch(dir, { archived: b.archived ? new Date().toISOString() : null }));
  }
  // posting kit (lib/posting.mjs): Creator Search Insights screenshots, caption + hashtags + comment, cover
  if (sub === 'insights') {
    if (method === 'POST') {
      const name = `${Date.now()}-${(url.searchParams.get('name') || 'shot.png').replace(/[^\w.-]/g, '_')}`;
      await mkdir(join(dir, 'insights'), { recursive: true });
      await pipeline(req, createWriteStream(join(dir, 'insights', name)));
    }
    if (method === 'DELETE' && parts[4]) await rm(join(dir, 'insights', parts[4].replace(/[^\w.-]/g, '')), { force: true });
    return send(res, 200, { insights: await insightFiles(dir) });
  }
  if (sub === 'post') {
    try {
      if (method === 'POST') {
        if (posting.has(id)) return send(res, 409, { error: 'Claude is already writing the posting kit for this clip' });
        const b = await body(req); posting.add(id);
        try { return send(res, 200, await makeCover(dir, PORT, await writePost(dir, { terms: String(b.terms || '').slice(0, 2000) }))); } finally { posting.delete(id); }
      }
      if (method === 'PUT') {
        const b = await body(req), old = await readJSON(join(dir, 'post.json'), {});
        const post = { ...old, caption: String(b.caption ?? old.caption ?? ''), comment: String(b.comment ?? old.comment ?? ''), hashtags: Array.isArray(b.hashtags) ? b.hashtags.map(String) : old.hashtags || [],
          edited: old.edited || ['caption', 'comment'].some(k => b[k] !== undefined && b[k] !== old[k]),
          cover: { ...old.cover, ...(b.cover ? { title: String(b.cover.title ?? old.cover?.title ?? '').slice(0, 40), sub: String(b.cover.sub ?? old.cover?.sub ?? '').slice(0, 30), t: Number(b.cover.t ?? old.cover?.t ?? 1) } : {}) } };
        await writeJSON(join(dir, 'post.json'), post);
        return send(res, 200, b.cover ? await makeCover(dir, PORT, post) : post);
      }
    } catch (e) { return send(res, 500, { error: e.message.slice(0, 400) }); }
  }
  if (sub === 'reveal' && method === 'POST') {
    const b = await body(req);
    // the finished video: its copy outside the project, so deleting it in Finder can't touch the project (lib/exports.mjs)
    if (!b.path || b.path === 'final.mp4') {
      const exported = await exportFinal(dir).catch(e => { console.log('[export]', e.message); return null; });
      if (exported) { if (exported !== P.exported) await patch(dir, { exported }); await run('open', ['-R', exported]); return send(res, 200, { ok: true, path: exported }); }
    }
    const target = normalize(join(dir, b.path || 'final.mp4'));
    if (!target.startsWith(dir)) return send(res, 400, { error: 'bad path' });
    await run('open', ['-R', target]).catch(() => run('open', [dir]));
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'unknown route' });
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (url.pathname === '/' || url.pathname === '/index.html') return serveFile(req, res, join(ROOT, 'public', 'index.html'));
    // the editor on Ben's iPhone (public/m/, reached through Tailscale)
    if (url.pathname === '/m' || url.pathname === '/m/') return serveFile(req, res, join(ROOT, 'public', 'm', 'index.html'));
    if (STATIC.some(p => url.pathname.startsWith(p))) {
      const f = normalize(join(ROOT, decodeURIComponent(url.pathname)));
      if (!f.startsWith(ROOT)) return send(res, 403, { error: 'forbidden' });
      return serveFile(req, res, f);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); send(res, e.code === 409 ? 409 : 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Ben's BTA Editor on http://localhost:${PORT}`));
// Playwright listens for SIGTERM (to close its browsers), which takes away Node's own exit on it: a plain `kill` left
// the server running (2026-11-05). Exit on it again.
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));

// projects that were mid-job when the server stopped can't resume (only the app's own server checks)
if (PORT === 4898) await resumeShows();
// the phone reaches the editor through Tailscale, so the Mac stays awake while it runs, on power only (caffeinate -s;
// a closed lid still sleeps). Ben, 2026-11-01: "Ja, meistens" an und online.
if (PORT === 4898) spawnDetached('caffeinate', ['-s', '-w', String(process.pid)]);
if (PORT === 4898) for (const id of await readdir(PROJECTS)) {
  const p = await readJSON(join(PROJECTS, id, 'project.json'));
  // a clip still waiting for its turn (the queue lives in memory): it simply starts now
  if (p?.engine && p.status === 'uploaded' && p.step === 'Waiting') {
    console.log('[resume]', id, p.name);
    prepSlot(() => new Promise(done => job(id, 'prepare', async (d, update) => { try { await prepareEngine(d, update, id, !!p.autoPlan, false); } finally { done(); } })));
    continue;
  }
  if (p && ['analyzing', 'planning', 'rendering', 'uploaded'].includes(p.status)) await patch(join(PROJECTS, id), { status: 'error', error: 'The app was closed while this was running. Click "Try again".' });
  // made-for-this graphics that were still being built: start them again
  const bs = await readJSON(join(PROJECTS, id, 'bespoke.json'));
  const stale = Object.entries(bs || {}).filter(([, e]) => e.status === 'building').map(([mid]) => mid);
  if (stale.length) made(join(PROJECTS, id), id, { ids: stale, force: true });
}
