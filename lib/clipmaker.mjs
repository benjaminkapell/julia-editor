// Engine clips: one moment of a YouTube episode -> a 9:16 project, ready to edit, without an upload.
//  1. download only that section (plus a few seconds either side) from YouTube
//  2. Whisper with word timestamps; the hook sentence fixes the exact start, the clip ends on a sentence
//  3. tools/emphasis.py picks the words to zoom in on and the cold open; tools/reframe.py cuts pauses and fillers,
//     puts the cold open first and frames every shot (a smooth virtual camera on the face in close-ups, the stacked
//     split in the wide shot) with jump-cut zoom levels, a slow creep and pushes/snap zooms landing on those words
//     -> upload.mp4 (zooms baked in, for the app) and base.mp4 (no zooms, for CapCut, which gets them as keyframes)
//  4. the normal analysis (faces, layout, captions) with a starter plan: hook title + the guest's name tag.
//     Motion graphics (Claude-heavy) only come when Ben clicks "Add motion graphics" (replan).
import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { run, PY, ROOT, readJSON, writeJSON, projDir } from './util.mjs';
import { analyze, makeReview } from './analyze.mjs';
import { RECUT_KEYS, tracker } from './progress.mjs';
import { sanitizeMoment, TEMPLATES } from '../shared/templates.mjs';
import { resolvePlanImages, imageFromUpload } from './images.mjs';
import { DEFAULT_STYLE } from '../shared/styles.mjs';
import { keywordFor } from './keywords.mjs';
import { brandOf, brandEnv } from './brands.mjs';

export const MARGIN = 6; // s of extra footage either side; the hook decides the real start
// YouTube section downloads start later than asked: 5-11 s late (Maxi Arnold 2026-11-07, Halil Altıntop 2026-11-15:
// three sections all exactly 10 s late), and the hand-picked start was missing. More lead before the hook; locate
// finds the real start in the transcript anyway
export const LEAD = 16;
const REFRAME = join(ROOT, 'tools', 'reframe.py');

// what the pause cut takes out besides pauses (Ben, 2026-10-23: a switch to compare, the Beate Wagner clips):
//   filler   only "äh"/"ähm" (every clip before 2026-10-23)
//   repeats  also obvious repetitions ("ich ich ich" -> "ich")
//   all      also broken-off sentence starts and meaningless "also", "ne?", "so", "ja" (Claude, with guard rails)
export const CUT_MODES = ['filler', 'repeats', 'all'];
// tools/disfluency.py marks the words, reframe.py plan cuts them (--drop), wordcheck.py lists them as removed
async function stumbles(dir, P, a, b) {
  const out = join(dir, 'disfluency.json'), mode = CUT_MODES.includes(P.cutMode) ? P.cutMode : 'filler';
  await rm(out, { force: true });
  if (mode === 'filler') return [];
  try {
    await run(PY, [join(ROOT, 'tools', 'disfluency.py'), join(dir, 'raw-transcript.json'), String(a), String(b), mode, out], { timeout: 10 * 60 * 1000, env: brandEnv(P) });
    return ['--drop', out];
  } catch (e) { console.log('[disfluency]', e.message.slice(0, 200)); return []; }
}

const CARD_POS = 'lowest'; // hook title, name card, end cards: chest | low | lowest (engine/templates/overlays.js lowered)

export function newClipProject(moment) {
  const id = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const P = {
    id, name: moment.name || moment.hook_title || moment.episode_title, style: moment.style || brandOf(moment)?.style || DEFAULT_STYLE, // (testimonials: dfc)
    ...(brandOf(moment) ? { brand: moment.brand } : {}), // another brand's clip (lib/brands.mjs): no BTA logo, outro or DM card
    guest: moment.speaker && !/hartmann/i.test(moment.speaker) ? moment.speaker : '', topic: moment.episode_title,
    captionsMode: moment.burned ? 'burned' : 'add', engine: moment, created: new Date().toISOString(), status: 'uploaded', step: 'Waiting', progress: 0,
    sfx: { on: moment.sfx !== false }, // subtle sound effects on the graphics (lib/sfx.mjs), Ben 2026-10-21; a moment can switch them off (testimonials)
    ...(moment.zoom ? { zoom: moment.zoom } : {}), // the zoom profile for tools/reframe.py (none | normal | strong); none given = strong
    cutMode: 'repeats', // the stumbles the cut takes out (CUT_MODES), Ben 2026-10-23 (P.cut is the hook's located start/end)
  };
  return { id, P };
}

export async function prepareClip(dir, update) {
  const P = await readJSON(join(dir, 'project.json'));
  const m = P.engine;
  const from = Math.max(0, m.start_seconds - MARGIN - LEAD), to = m.end_seconds + MARGIN;
  // preparing again: everything made from the old timeline goes (captions.json is only created when it's missing,
  // emphasis.json would survive a failed Claude call, the old render would still show and look current)
  for (const f of ['edit.json', 'captions.json', 'emphasis.json', 'final.mp4', 'keep.json']) await rm(join(dir, f), { force: true });
  await rm(join(dir, 'clips'), { recursive: true, force: true });
  await update({ status: 'analyzing', step: 'Downloading the moment from YouTube', progress: 0.02, error: null,
    rendered: null, renderedHash: null, quality: null, capcut: null });
  // the progress bar: the engine's own three steps first, then the analysis (which resets only its own steps)
  const tr = tracker(update, () => readJSON(join(dir, 'project.json')));
  await tr.reset(['download', 'moment', 'cut', 'prepare', 'transcribe', 'frames', 'text', 'sheets', 'plan', 'images']);
  await tr.start('download');
  const raw = join(dir, 'raw.mp4');
  // a clip the team already cut (lib/shorts.mjs: a long video of clips with black pauses between them): raw.mp4 is that
  // clip, nothing to download; the whole file is the clip and keeps the team's order (no cold open moved to the front)
  if (m.local) {
    await update({ step: 'Transcribing the clip (Whisper, on this Mac)', progress: 0.06 });
    if (!await stat(raw).catch(() => null)) throw new Error('The clip file is missing. Upload the long video again.');
  }
  // preparing a clip again reuses the section it already has (no second download)
  const have = await stat(raw).catch(() => null);
  // YouTube sometimes hands out only the sound of a section (Arne Friedrich, 2026-10-24: raw.mp4 without a picture);
  // such a download is never kept or reused, otherwise "Try again" would fail on it forever
  const hasVideo = async () => /video/.test(await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', raw]).catch(() => ''));
  const reuse = have && await hasVideo() && (!P.raw || (P.raw.from === +from.toFixed(2) && P.raw.to === +to.toFixed(2)));
  const dl = format => run(PY, ['-m', 'yt_dlp', '--js-runtimes', 'node', '-q', '--no-warnings', '-f', format, '--merge-output-format', 'mp4',
    '--download-sections', `*${from.toFixed(2)}-${to.toFixed(2)}`, '--force-keyframes-at-cuts',
    '--downloader-args', 'ffmpeg_o:-c:v libx264 -crf 17 -preset veryfast -c:a aac -b:a 192k',
    '-o', raw, `https://www.youtube.com/watch?v=${m.video_id}`], { timeout: 10 * 60 * 1000 });
  // YouTube sometimes refuses one stream (HTTP 403, e.g. the m4a audio of the Jakob Johnson episode): try any format
  if (!reuse && !m.local) {
    await rm(raw, { force: true }); // yt-dlp would skip a file that is already there
    // a network hiccup (Wi-Fi just back, DNS): try again after 30 s and 90 s; a YouTube block won't go away, so no retry
    for (let attempt = 0; ; attempt++) {
      try {
        // 4K when the episode has it (Ben, 2026-10-24: the 9:16 crop of a 1080p frame is only ~608 px wide, so every
        // clip was upscaled 1.8x, up to ~3x in the zooms; from 2160p the crop is ~1215 px: no upscaling), else 1080p
        await dl('bv*[height<=2160][height>=1440]+ba/b[height<=2160][height>=1440]')
          .catch(() => dl('bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]'))
          .catch(() => dl('bv*[height<=1080]+ba/b[height<=1080]'));
        if (!await hasVideo()) { await rm(raw, { force: true }); await dl('bv*[height<=1080]+ba/b[height<=1080]'); }
        if (!await hasVideo()) { await rm(raw, { force: true }); throw new Error('YouTube sent only the sound of this moment, no picture. Click Try again in a few minutes.'); }
        break;
      }
      catch (e) {
        const net = /Failed to resolve|nodename nor servname|Network is unreachable|timed out|Connection (reset|refused)|Temporary failure/i.test(e.message);
        if (!net || attempt >= 2) throw e;
        await update({ step: `No internet; trying the download again in ${attempt ? 90 : 30} s` });
        await new Promise(r => setTimeout(r, (attempt ? 90 : 30) * 1000));
        await update({ step: 'Downloading the moment from YouTube' });
      }
    }
    await update({ raw: { from: +from.toFixed(2), to: +to.toFixed(2) } });
  }

  await tr.done('download');
  await tr.start('moment');
  await update({ step: 'Transcribing the moment (Whisper, on this Mac)', progress: 0.06 });
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vn', '-ac', '1', '-ar', '16000', join(dir, 'raw.wav')]);
  // names are Whisper's weak spot: prime it with the guest, the episode and the moment's (name-checked) title and caption
  const hint = (brandOf(P) ? brandOf(P).hint : `Behind The Athletes Podcast mit Mark Hartmann${P.guest ? ` und ${P.guest}` : ''}. ${m.episode_title}. ${[m.hook_title, m.caption].filter(Boolean).join(' ')}`).slice(0, 600);
  await run(PY, [join(ROOT, 'tools', 'transcribe.py'), join(dir, 'raw.wav'), join(dir, 'raw-transcript.json'), hint]);
  // a moment picked by hand to its punchline keeps its own end (exact_end), the engine's own ones are kept short
  const cut = m.local ? { start: 0, end: +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw])).trim(), match: 1 }
    : JSON.parse(await run(PY, [REFRAME, 'locate', join(dir, 'raw-transcript.json'), m.hook_line, String(m.end_seconds - m.start_seconds), ...(m.exact_end ? ['--exact'] : [])]));

  // the words the zooms land on (Claude picks the punchline, a number, a name; falls back to numbers and names)
  await update({ step: 'Choosing the moments to zoom in on', progress: 0.08, cut });
  await run(PY, [join(ROOT, 'tools', 'emphasis.py'), join(dir, 'raw-transcript.json'), String(cut.start), String(cut.end), join(dir, 'emphasis.json')], { timeout: 180000, env: brandEnv(P) }).catch(e => console.log('[emphasis]', e.message));
  if (m.local) {
    const em = await readJSON(join(dir, 'emphasis.json'));
    if (em?.cold_open) await writeJSON(join(dir, 'emphasis.json'), { ...em, cold_open: null });
  }
  // the new timeline (pauses out, cold open first) and the clip's transcript on it, so the analysis doesn't transcribe again
  await tr.done('moment');
  await tr.start('cut');
  await update({ step: 'Cutting the pauses, the cold open, the camera and the zooms', progress: 0.1 });
  const drop = await stumbles(dir, P, cut.start, cut.end);
  await cutClip(dir, P, cut.start, cut.end, drop, update);
  await rm(join(dir, 'raw.wav'), { force: true });
  await tr.done('cut');
  await update({ upload: 'upload.mp4' });
  await analyze(dir, update);
  const edit = await readJSON(join(dir, 'edit.json'));
  const P2 = await readJSON(join(dir, 'project.json'));
  await update({ layout: engineLayout(P2.layout, edit) });
}

// engine clips use the BTA stacked format for graphics: a half-screen graphic gets a true half (like the team's
// clips: 0–45 % / 55–100 %, captions on the seam between). Captions: on the seam in the split and while a half
// graphic runs, under the face in close-ups (engine/src/captions.js uses the first band that matches).
export function engineLayout(layout, edit, halves = []) {
  return {
    ...layout, stacked: true, seam: 0.5, caption: { top: 0.452, bottom: 0.548 },
    burnedBand: edit.band || null, // captions burned into the clip (tools/reframe.py --burned): the hook title stays above them
    // the BTA logo layer (assets/brand/logo-overlay.png: at 800,268 to 1004,433 of 1080x1920, below TikTok's top bar since
    // 2026-10-22): graphics keep clear of it
    wordmark: { x: 0.741, y: 0.14, w: 0.189, h: 0.086 },
    regions: { top: { y0: 0, y1: 0.452 }, bottom: { y0: 0.548, y1: 1 } },
    captionBands: [...halves.map(h => ({ s: h.s, e: h.e, y: 0.5 })), ...edit.shots.map(s => ({ s: s.s, e: s.e, y: s.kind === 'wide' ? 0.5 : 0.66 }))], // close-ups: clear of TikTok's caption block
  };
}

// one framing at a time per clip (the editor's background update and a render must not write the same files at once)
const framingChain = new Map(), framingState = new Map(), framingTimer = new Map();
export function framed(dir, fn) {
  const next = (framingChain.get(dir) || Promise.resolve()).catch(() => {}).then(fn);
  framingChain.set(dir, next);
  return next;
}
// the editor's preview shows what the render will show (Ben, 2026-10-22: a half-screen graphic covered half of Nils
// Petersen's face in the preview, which the render never does): after a plan change, the speaker is moved into the
// free half in the background (a second or two after the last change); the page polls framingInfo() and reloads
export function queueFraming(dir, patch) {
  clearTimeout(framingTimer.get(dir));
  framingState.set(dir, 'waiting');
  framingTimer.set(dir, setTimeout(() => {
    framingState.set(dir, 'updating');
    framed(dir, () => frameForPlan(dir, patch)).catch(e => console.log('[framing]', e.message))
      .finally(() => { if (framingState.get(dir) === 'updating') framingState.set(dir, 'idle'); });
  }, 1500));
}
const halvesOf = plan => plan.moments.filter(m => m.approved && m.type === 'half').map(m => ({ s: m.start, e: m.end, place: m.place === 'top' ? 'top' : 'bottom' }));
export async function framingInfo(dir, patch) {
  const edit = await readJSON(join(dir, 'edit.json'), {}), plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const want = JSON.stringify(halvesOf(plan)), have = edit.halvesKey || (edit.halves?.length ? null : '[]');
  // a clip opened whose footage doesn't match its graphics yet (older clips, a failed run): frame it now
  if (patch && edit.timeline && want !== have && (framingState.get(dir) || 'idle') === 'idle') queueFraming(dir, patch);
  return { state: framingState.get(dir) || 'idle', key: edit.halvesKey || '' };
}

// before every render: the footage follows the plan. While a half-screen graphic runs, close-ups are reframed into
// the free half (tools/reframe.py), so the graphic never covers the speaker. Skipped when the halves didn't change.
export async function frameForPlan(dir, update) {
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const halves = halvesOf(plan);
  const edit = await readJSON(join(dir, 'edit.json'));
  const key = JSON.stringify(halves);
  const P = await readJSON(join(dir, 'project.json'));
  await update({ layout: engineLayout(P.layout, edit, halves) });
  if (edit.halvesKey === key || (!halves.length && !edit.halvesKey)) return;
  await update({ step: 'Making room for the half-screen graphics' });
  edit.halves = halves; delete edit.halvesKey;
  await writeJSON(join(dir, 'edit.json'), edit);
  await run(PY, [REFRAME, 'render', join(dir, 'raw.mp4'), join(dir, 'edit.json'), join(dir, 'upload.mp4'), '--base', join(dir, 'base.mp4')]);
  await copyFile(join(dir, 'upload.mp4'), join(dir, 'source.mp4'));
  await makeReview(dir);
  // done: only now the key says these halves are in the footage (a failed render is redone next time)
  await writeJSON(join(dir, 'edit.json'), { ...(await readJSON(join(dir, 'edit.json'))), halvesKey: key });
  await faceCheck(dir, update);
}

// the proof that the speaker's face is free (tools/facecheck.py, Ben 2026-10-22): a face completely in the free half
// while a half-screen graphic runs, a face in the picture otherwise; the editor shows it (P.facecheck)
async function faceCheck(dir, update) {
  try {
    const r = JSON.parse(await run(PY, [join(ROOT, 'tools', 'facecheck.py'), join(dir, 'upload.mp4'), join(dir, 'plan.json')], { timeout: 5 * 60 * 1000 }));
    await update({ facecheck: { ...r, checked_at: new Date().toISOString() } });
    if (r.problems.length) console.log('[facecheck]', dir, r.problems.map(p => `${p.s}-${p.e}s ${p.what}`).join(' | '));
  } catch (e) { console.log('[facecheck]', e.message.slice(0, 200)); }
}

// Claude's plan for engine clips (added to every re-plan): bigger graphics, the BTA way
export const ENGINE_NOTE = `This clip was cut by the engine from a full episode for TikTok: pauses are cut out, it opens cold with its strongest line (the first 2-3 s) and then tells the story; it switches between close-ups of the speaker and the stacked split (guest top, Mark below). TikTok lives off pace: follow the density rule, every graphic either a HALF-SCREEN graphic in the BOTTOM half (the app moves the speaker into the top half while it runs) or a FULL-SCREEN cutaway for the biggest beats. No overlays (Ben: only the hook title sits on top of the picture). The hook title (first 3 s), the guest's name card, a comment question in the middle and a DM card in the last 5 s are already planned; don't plan anything over them.`

// the scroll-stopping hook (tools/clipalert/hooktext.py, Ben 2026-10-21/22): written once per clip from what is said in
// it, tested on the viewer it's for (a layman or a fan), the three best with their key words (P.hook.options).
// The miner's hook_title is the fallback.
export async function writeHook(dir) {
  await writeQuestion(dir);
  const P = await readJSON(join(dir, 'project.json'));
  if (!P.engine || P.hook) return;
  const tr = await readJSON(join(dir, 'transcript.json'), { text: '' });
  const m = P.engine;
  if (!tr.text) return;
  try {
    // a clip made for a trend (Trends tab): the hooks name the story so a viewer sees why it comes today
    const trend = m.trend ? { trend: `${m.trend}: ${m.trend_story || ''}`.trim(), trend_hook: m.trend_hook || '' } : {};
    // the spoken cold open: the hook adds what it doesn't say (Ben 2026-11-05)
    const cold = (await readJSON(join(dir, 'edit.json'), {}))?.cold_open?.text || '';
    const input = [{ key: 'clip', text: tr.text, guest: P.guest || '', role: m.speaker_role || '', episode_title: m.episode_title || '', old: m.hook_title || '', cold_open: cold, ...trend }];
    const h = JSON.parse(await run(PY, [join(ROOT, 'tools', 'clipalert', 'hooktext.py')], { input: JSON.stringify(input), timeout: 8 * 60 * 1000, env: brandEnv(P) })).clip;
    // the three best hooks after the viewer test (Ben picks in the editor); the first one goes on the clip
    if (h?.hook) await writeJSON(join(dir, 'project.json'), { ...(await readJSON(join(dir, 'project.json'))),
      hook: { text: h.hook, key: h.key_word || '', alts: h.alts || [], options: (h.hooks || []).map(o => ({ text: o.text, key: o.key || '' })), audience: h.audience || '' } });
  } catch (e) { console.log('[hook]', e.message.slice(0, 300)); }
}

// The question in the middle of the clip that gets people to comment (tools/clipalert/ctaquestion.py; Ben, 2026-11-01:
// "Call to Action, der wirklich Engagement pusht"). Written once per clip from what is said in it: P.cta.question.
export async function writeQuestion(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  if (!P.engine || P.cta?.answers?.length) return; // (older ones without answers are written again)
  if (P.engine.testimonial) return; // testimonials end on the DFC card, no comment question (Ben, 2026-11-21)
  const tr = await readJSON(join(dir, 'transcript.json'), { text: '' });
  if (!tr.text) return;
  try {
    const q = JSON.parse(await run(PY, [join(ROOT, 'tools', 'clipalert', 'ctaquestion.py')], { input: JSON.stringify({ text: tr.text, guest: P.guest || '', role: P.engine.speaker_role || '', hook: P.hook?.text || P.engine.hook_title || '' }), timeout: 4 * 60 * 1000, env: brandEnv(P) }));
    const key = (q.key || '').trim().split(/\s+/).length <= 3 ? q.key : '';
    if (q.question) await writeJSON(join(dir, 'project.json'), { ...(await readJSON(join(dir, 'project.json'))), cta: { question: q.question, key, answers: (q.answers || []).slice(0, 2) } });
  } catch (e) { console.log('[cta question]', e.message.slice(0, 300)); }
}

// the question's moment: a pause between sentences near the middle, so the captions it hides lose the least
// (the captions wait while a card is under the face, like for the hook title)
async function questionTime(dir, dur, busy) {
  const words = (await readJSON(join(dir, 'transcript.json'), { words: [] })).words || [];
  const len = 3.4, free = s => !busy.some(b => s < b.end + 0.3 && s + len > b.start - 0.3);
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const s = words[i - 1].e + 0.05, gap = words[i].s - words[i - 1].e, sentence = /[.!?…]$/.test(words[i - 1].w);
    if (s < dur * 0.35 || s > dur * 0.65 || !free(s)) continue;
    const score = gap + (sentence ? 0.4 : 0) - Math.abs(s - dur * 0.5) * 0.08;
    if (!best || score > best.score) best = { s, score };
  }
  const s = best?.s ?? (free(dur * 0.5) ? dur * 0.5 : null);
  return s == null ? null : { start: +s.toFixed(2), end: +(s + len).toFixed(2) };
}

// hook title for the first seconds + the guest's name tag the first time the guest is on screen.
// Hook look (Ben, 2026-10-21): white boxes, the key word in a green box, just under the face; captions wait for it.
export async function starterMoments(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  const m = P.engine, edit = await readJSON(join(dir, 'edit.json'), { shots: [] });
  const out = [];
  const hook = P.hook?.text ? P.hook : m.hook_title ? { text: m.hook_title, key: '' } : null;
  if (hook) out.push({ id: 'hooktitle', start: 0.15, end: 3.3, template: 'title', content: { text: hook.text, key: hook.key, look: 'boxes', pos: 'chest', names: [P.guest, brandOf(P) ? '' : 'Mark Hartmann'].filter(Boolean) }, reason: 'Hook title for the first seconds', approved: true, starter: true });
  if (P.guest) {
    // the first close-up of the guest with room for the tag (after the hook title and the cold open), and it ends before
    // the next camera cut, so the name never sits over Mark (jump cuts inside the same shot don't count); a wide shot
    // only if the clip has no such close-up
    const runs = [];
    for (const s of edit.shots) {
      const last = runs[runs.length - 1];
      if (last && last.shot === s.shot && !s.cold && !last.cold) last.e = s.e; else runs.push({ ...s });
    }
    const room = s => !s.cold && Math.min(s.e - 0.2, Math.max(3.6, s.s + 0.3) + 3) - Math.max(3.6, s.s + 0.3) >= 1.8;
    const shot = runs.find(s => s.who === 'guest' && room(s)) || runs.find(s => s.who === 'both' && room(s));
    if (shot) {
      const start = Math.max(3.6, shot.s + 0.3), end = Math.min(shot.e - 0.2, start + 3);
      // Julia Editor: the calm name card under the face (engine/templates/overlays.js nametag), not the BTA athlete intro
      // testimonials: the lines typed on the Import page stay whole (the card shrinks the role text to fit); the first
      // real import cut them to "RH Technik" / "Maschinen für die" (2026-12-20), and Julia wants the firm named right
      out.push({ id: 'nametag', start, end, template: 'nametag', type: 'overlay', reason: 'Names the speaker',
        content: { image: { q: P.guest, kind: 'person' }, name: P.guest, label: (m.speaker_role || '').split('\n').map(l => m.testimonial ? l.trim() : shortLabel(l)).filter(Boolean).join('\n') }, approved: true, starter: true });
    }
  }
  // the two calls to action (Ben, 2026-11-01: "Beides"): the comment question in the middle and, before the outro, the
  // guest's DM keyword for the full episode (the same keyword the comment replies use; TikTok's keyword reply sends
  // the link). Same look and place as the hook title; nothing else is planned over them.
  const dur = P.duration || 0;
  if (dur >= 15) {
    const dmOn = brandOf(P)?.dm !== false; // another brand has no BTA episode to send
    const kw = dmOn ? await keywordFor(P.guest || m.speaker || '') : '';
    const dm = { id: 'ctadm', start: +(dur - 5.2).toFixed(2), end: +(dur - 0.8).toFixed(2), template: 'cta', content: { kind: 'dm', label: '✈️ Ganze Folge', text: `Schreib uns ${kw} per DM`, key: kw, answers: [], foot: 'Wir schicken dir den Link zur ganzen Folge.' }, reason: 'DM keyword for the full episode', approved: true, starter: true };
    // the question avoids the graphics already planned and switched on (a clip Ben edited keeps them)
    const planned = ((await readJSON(join(dir, 'plan.json'), { moments: [] })).moments || []).filter(x => x.approved !== false && !x.starter && !['hooktitle', 'nametag', 'ctaask', 'ctadm'].includes(x.id));
    const q = P.cta?.question && dur >= 20 ? await questionTime(dir, dur, [...out, ...(dmOn ? [dm] : []), ...planned]) : null;
    // testimonials (Ben, 2026-11-21): the DFC invitation card in the last seconds, in the DM card's place (Julia's clips
    // have no DM card); the text can be changed in the editor like any card
    if (m.testimonial) out.push({ id: 'ctadm', start: +Math.max(dur * 0.6, dur - 3.6).toFixed(2), end: +(dur - 0.3).toFixed(2), template: 'cta',
      content: { kind: 'dm', label: '🎓 Digital Founders Camp', text: '5 Tage. 10 Founder. Mallorca.', key: 'Mallorca.', answers: [], foot: 'Mit Julia Derndinger · Infos: Link in Bio' }, // (start.digitalfounders.camp)
      reason: 'Invitation to the Digital Founders Camp', approved: true, starter: true });
    if (q) out.push({ id: 'ctaask', ...q, template: 'cta', content: { kind: 'ask', label: '💬 Kommentiere!', text: P.cta.question, key: P.cta.key || '', answers: P.cta.answers || [], foot: '' }, reason: 'A question for the comments', approved: true, starter: true });
    if (dmOn) out.push(dm);
  }
  // Julia, 2026-12-20: everything that appears on screen sits lower. Ben picked "lowest" from three stills: the card's
  // bottom edge on the line where TikTok's own caption block starts. For all videos in her editor.
  for (const x of out) if (['title', 'nametag', 'cta'].includes(x.template)) x.content.pos = CARD_POS;
  return out.map(x => ({ ...sanitizeMoment(x, P.duration), starter: true })).filter(x => x.template);
}

// the name tag holds 32 characters: a longer role is shortened at a comma or a word, never inside a word
// (Ben, 2026-10-27: "Spielerberater bei Gersh, Ex-Pro")
function shortLabel(role) {
  if (role.length <= 32) return role;
  const cut = role.slice(0, 33), at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(' & '));
  return (at > 12 ? role.slice(0, at) : cut.slice(0, cut.lastIndexOf(' '))).replace(/[\s,&-]+$/, '');
}

// Julia Editor (Ben, 2026-11-18): there is no photo of Julia on the web, and she wears something else every day, so the
// name tag shows her from this very clip: a frame in the longest pause of its first 20 s (mouth closed, looking up),
// cut out like any uploaded photo. Kept once made (selfphoto.json), so a new plan doesn't pick another frame.
async function selfPhoto(dir, P) {
  const have = await readJSON(join(dir, 'selfphoto.json'));
  if (have?.file) return have;
  const words = (await readJSON(join(dir, 'raw-transcript.json'), { words: [] })).words || [];
  const s0 = P.cut?.start || 0, e0 = Math.min(P.cut?.end ?? 1e9, s0 + 20);
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1].e, b = words[i].s;
    if (a < s0 || b > e0) continue;
    if (!best || b - a > best.b - best.a) best = { a, b };
  }
  let t = best && best.b - best.a > 0.15 ? (best.a + best.b) / 2 : s0 + 1;
  const jpg = join(dir, 'selfphoto.jpg');
  // Ben, 2026-11-30 (Michael Sack's card showed him mid-word): the best face of the whole clip instead (tools/portrait.py:
  // mouth closed, eyes open, sharp, a closed-mouth smile wins); the pause frame only if that fails
  try {
    const r = JSON.parse(await run(PY, [join(ROOT, 'tools', 'portrait.py'), join(dir, 'raw.mp4'), jpg, String(s0), String(P.cut?.end ?? '')].filter(Boolean), { timeout: 5 * 60 * 1000 }));
    t = r.at;
  } catch (e) {
    console.log('[self photo] portrait picker', e.message.slice(0, 200));
    await run('ffmpeg', ['-y', '-v', 'error', '-ss', t.toFixed(3), '-i', join(dir, 'raw.mp4'), '-frames:v', '1', '-q:v', '2', jpg]);
  }
  const img = { ...(await imageFromUpload(dir, jpg, `${(P.guest || 'speaker').replace(/\W+/g, '-').toLowerCase()}.jpg`, 'person')), kind: 'person', q: P.guest || '', at: +t.toFixed(2) };
  await writeJSON(join(dir, 'selfphoto.json'), img);
  return img;
}

export async function writeStarterPlan(dir) {
  await writeHook(dir);
  const moments = await starterMoments(dir);
  const P = await readJSON(join(dir, 'project.json'));
  const tag = moments.find(m => m.id === 'nametag');
  if (tag && brandOf(P)) tag.content.image = await selfPhoto(dir, P).catch(e => (console.log('[self photo]', e.message), tag.content.image));
  await resolvePlanImages(dir, moments, k => TEMPLATES[k]?.fields).catch(e => console.log('[starter images]', e.message)); // the guest's photo
  await writeJSON(join(dir, 'plan.json'), { moments, planned: new Date().toISOString(), starter: true });
}

// after Claude's full plan: the hook title and name tag stay; Claude's graphics that overlap them go
export async function keepStarter(dir) {
  const plan = await readJSON(join(dir, 'plan.json'));
  const P0 = await readJSON(join(dir, 'project.json'));
  const starters = await starterMoments(dir);
  // a hook title Ben edited stays as he left it
  for (const id of ['hooktitle', 'ctaask', 'ctadm']) {
    const had = plan.moments.find(m => m.id === id), st = starters.find(m => m.id === id);
    if (had && st && had.template === st.template) st.content = had.content; // (a card in an older look is made new)
  }
  // the name card keeps the photo from the clip itself (selfPhoto): rebuilt from its search query it went to the web and
  // found someone else of the same name (Michael Sack testimonial, 2026-11-21: a Wikimedia photo)
  const tagHad = plan.moments.find(m => m.id === 'nametag'), tagNew = starters.find(m => m.id === 'nametag');
  if (tagNew && P0 && brandOf(P0)) tagNew.content.image = tagHad?.content?.image?.src === 'upload' ? tagHad.content.image : await selfPhoto(dir, P0).catch(() => tagNew.content.image);
  const isStarter = m => m.starter || ['hooktitle', 'nametag', 'ctaask', 'ctadm'].includes(m.id);
  // Ben, 2026-10-21: in engine clips only the hook title sits on the picture; everything else is the bottom half or full
  // screen. Overlays/splits Claude planned anyway are dropped, a top half becomes the bottom half; the same for alternatives.
  const fits = x => x.type === 'half' || x.type === 'cutaway';
  const bottom = x => (x.type === 'half' ? { ...x, place: 'bottom' } : x);
  // a graphic that runs only a little into a call-to-action card is shortened, not dropped (Ben's approved
  // "market-chart" ran 0.3 s into the DM card of the 20-Millionen clip, 2026-11-01)
  const ctas = starters.filter(s => s.id === 'ctaask' || s.id === 'ctadm');
  const trim = m => {
    let { start, end } = m;
    for (const c of ctas) {
      if (start >= c.end || end <= c.start) continue;
      if (start < c.start) end = Math.min(end, c.start - 0.1); else start = Math.max(start, c.end + 0.1);
    }
    return end - start >= 1.2 ? { ...m, start: +start.toFixed(2), end: +end.toFixed(2) } : null;
  };
  const others = starters.filter(s => !ctas.includes(s));
  const clashOther = m => others.some(s => m.start < s.end && m.end > s.start);
  const theirs = plan.moments.filter(m => !isStarter(m) && !clashOther(m) && fits(m)).map(trim).filter(Boolean)
    .map(m => ({ ...bottom(m), alternatives: (m.alternatives || []).filter(fits).map(bottom) }));
  await resolvePlanImages(dir, starters, k => TEMPLATES[k]?.fields).catch(() => {});
  plan.moments = [...starters, ...theirs].sort((a, b) => a.start - b.start);
  await writeJSON(join(dir, 'plan.json'), plan);
}

// the cut (pauses, fillers, camera, zooms) and its proof. A word the check hears in a cut-out gap goes back in
// (keep.json, tools/reframe.py --keep) and the clip is cut again, twice at most (Ben's Burkhardt shorts, 2026-10-27:
// "Spieler" and "bei", short words right after a pause, were cut although the check caught them)
async function cutClip(dir, P, start, end, drop, update, beforeCheck) {
  const raw = join(dir, 'raw.mp4'), keep = join(dir, 'keep.json');
  const cut = async () => {
    const k = await stat(keep).catch(() => null) ? ['--keep', keep] : [];
    await run(PY, [REFRAME, 'plan', raw, join(dir, 'raw-transcript.json'), String(start), String(end), join(dir, 'edit.json'),
      '--emphasis', join(dir, 'emphasis.json'), '--transcript-out', join(dir, 'transcript.json'), '--zoom', P.zoom || 'strong', ...drop, ...k,
      ...(P.captionsMode === 'burned' ? ['--burned'] : []), ...(brandOf(P)?.logo === false ? ['--no-logo'] : [])]); // the clip has its captions burned in: zooms and halves keep them whole
    const audio = P.voiceEnhance ? await enhanceVoice(dir, update) : null;
    await run(PY, [REFRAME, 'render', raw, join(dir, 'edit.json'), join(dir, 'upload.mp4'), '--base', join(dir, 'base.mp4'), ...(audio ? ['--audio', audio] : [])]);
  };
  await cut();
  if (beforeCheck) await beforeCheck();
  await wordCheck(dir, update);
  for (let round = 0; round < 2; round++) {
    const lost = ((await readJSON(join(dir, 'project.json'))).wordcheck?.lost || []).filter(l => l.a != null);
    if (!lost.length) return;
    const k = await readJSON(keep, { keep: [] });
    k.keep.push(...lost.map(l => [l.a, l.b]));
    await writeJSON(keep, k);
    await update({ step: `Putting back ${lost.length === 1 ? 'a word' : `${lost.length} words`} the cut took out` });
    await cut();
    await wordCheck(dir, update);
  }
}

// the voice enhancer (Ben, 2026-11-05: a guest on a headphone microphone sounds robotic): tools/enhance.py in its own
// Python (.venv-enhance, Resemble Enhance) makes voice.wav, raw.mp4's sound with the guest's shots enhanced. A failure
// keeps the original sound rather than stopping the cut.
const ENHANCE_PY = join(ROOT, '.venv-enhance', 'bin', 'python');
async function enhanceVoice(dir, update) {
  try {
    await update({ step: 'Voice enhancer: clearer guest voice (on this Mac, about a minute)' });
    await run(ENHANCE_PY, [join(ROOT, 'tools', 'enhance.py'), join(dir, 'raw.mp4'), join(dir, 'edit.json'), join(dir, 'voice.wav')], { timeout: 15 * 60 * 1000 });
    return join(dir, 'voice.wav');
  } catch (e) {
    console.log('[enhance]', e.message.slice(0, 300));
    await update({ step: 'Voice enhancer failed: the original sound stays' });
    return null;
  }
}

// the proof that the cut kept every spoken word (tools/wordcheck.py): every piece the pause cut took out must be
// silence or a filler; the editor shows any word Whisper still hears in one (P.wordcheck)
async function wordCheck(dir, update) {
  try {
    const r = JSON.parse(await run(PY, [join(ROOT, 'tools', 'wordcheck.py'), join(dir, 'raw.mp4'), join(dir, 'edit.json'), join(dir, 'raw-transcript.json'), join(dir, 'disfluency.json')], { timeout: 5 * 60 * 1000 }));
    await update({ wordcheck: { ...r, checked: new Date().toISOString() } });
    if (r.lost.length) console.log('[wordcheck]', dir, r.lost.map(x => `${x.at}s ${x.text}`).join(' | '));
  } catch (e) { console.log('[wordcheck]', e.message.slice(0, 200)); }
}

// cutting again from the download already on disk (a better pause cut, Ben 2026-10-21) without losing the plan:
// every graphic moves with the sentence it belongs to (output time -> source frame on the old timeline -> output time
// on the new one); captions keep Ben's text and keywords when the words line up.
export async function recutClip(dir, update) {
  const P = await readJSON(join(dir, 'project.json'));
  const old = { edit: await readJSON(join(dir, 'edit.json')), plan: await readJSON(join(dir, 'plan.json'), { moments: [] }), captions: await readJSON(join(dir, 'captions.json')) };
  await update({ status: 'analyzing', step: 'Cutting again', progress: 0.05, recutting: true, error: null, rendered: null, renderedHash: null, quality: null, capcut: null });
  // after a framing still running in the background (2026-11-06: both wrote upload.mp4 at once and broke it)
  try { await framed(dir, () => recut(dir, P, old, update)); } finally { await update({ recutting: false }); }
}

async function recut(dir, P, old, update) {
  const raw = join(dir, 'raw.mp4'), fps = P.fps;
  const tr = tracker(update, () => readJSON(join(dir, 'project.json')));
  await tr.reset(RECUT_KEYS);
  let drop = [];
  if (P.cutMode && P.cutMode !== 'filler') {
    await tr.start('stumbles');
    await update({ step: P.cutMode === 'all' ? 'Finding the stumbles (Claude)' : 'Finding the repetitions' });
    drop = await stumbles(dir, P, old.edit.start, old.edit.end);
    await tr.done('stumbles');
  }
  await tr.start('recut');
  await update({ step: 'Cutting again' });
  await cutClip(dir, P, old.edit.start, old.edit.end, drop, update, async () => {
    await tr.done('recut');
    await tr.start('check');
    await update({ step: 'Checking that no spoken word was lost' });
  });
  await tr.done('check');
  const edit = await readJSON(join(dir, 'edit.json'));
  const toSrc = t => {
    const fr = t * fps, p = old.edit.timeline.find(p => fr >= p.o && fr < p.o + (p.b - p.a)) || old.edit.timeline[old.edit.timeline.length - 1];
    return { src: p.a + Math.min(fr - p.o, p.b - p.a), cold: p.cold };
  };
  const toOut = ({ src, cold }) => {
    const same = edit.timeline.filter(p => p.cold === cold);
    const p = same.find(p => src >= p.a && src < p.b) || same.find(p => p.a >= src) || same[same.length - 1];
    return (p.o + Math.max(0, Math.min(src - p.a, p.b - p.a))) / fps;
  };
  const moments = old.plan.moments.map(m => {
    const start = +toOut(toSrc(m.start)).toFixed(2);
    const end = +Math.min(edit.duration, Math.max(start + (m.end - m.start) * 0.8, toOut(toSrc(m.end)))).toFixed(2);
    return { ...m, start, end, was: m.end - m.start };
  }).sort((a, b) => a.start - b.start);
  // a graphic squeezed by the new end of the clip starts earlier (not over the one before it), keeping 80 % of its length
  moments.forEach((m, i) => {
    const prevEnd = i ? Math.max(...moments.slice(0, i).filter(x => x.type !== 'overlay' || m.type === 'overlay').map(x => x.end), 0) : 0;
    if (m.end - m.start < m.was * 0.8) m.start = +Math.max(prevEnd + 0.05, m.end - m.was * 0.8).toFixed(2);
    delete m.was;
  });
  // the analysis of the new video (frames, faces, text, sheets); it writes a starter plan, which the moved plan replaces
  for (const f of ['captions.json', 'final.mp4']) await rm(join(dir, f), { force: true });
  for (const d of ['clips', 'stills', 'previews']) await rm(join(dir, d), { recursive: true, force: true });
  await analyze(dir, update);
  // the moments themselves stay as they were (library graphics aren't known outside the server, so no sanitizeMoment here)
  await writeJSON(join(dir, 'plan.json'), { ...old.plan, moments, recut: new Date().toISOString() });
  await update({ layout: engineLayout((await readJSON(join(dir, 'project.json'))).layout, edit) }); // as after preparing (the analysis wrote its own)
  const cap = await readJSON(join(dir, 'captions.json'));
  if (cap && old.captions && cap.words.length === old.captions.words.length) {
    cap.words = cap.words.map((w, i) => ({ ...w, w: old.captions.words[i].w, ...(old.captions.words[i].k ? { k: 1 } : {}) }));
    cap.words.forEach((w, i) => { if (!old.captions.words[i].k) delete w.k; });
    Object.assign(cap, { on: old.captions.on, preset: old.captions.preset, style: old.captions.style, keywords: 'done' });
    await writeJSON(join(dir, 'captions.json'), cap);
  }
  await update({ status: 'ready', step: 'Ready to edit', progress: 1 });
}

export const hasBase = async dir => !!(await stat(join(dir, 'base.mp4')).catch(() => null));
