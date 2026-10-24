// One honest progress bar from upload to the last made-for-this graphic.
// Each phase reports a measured fraction where it can (ffmpeg's position, Whisper's frames, Vision's frames)
// and is time-estimated where it can't (Claude planning, image search). The estimates come from stats.json:
// how long each phase really took on this Mac (seconds per second of video, or per run), updated after
// every run, so the bar and the time left get more accurate with use.
// project.json "track": { [phase]: { start, end, frac, expect } }.
import { join } from 'node:path';
import { ROOT, readJSON, writeJSON } from './util.mjs';

export const PHASES = [
  // engine clips (lib/clipmaker.mjs) start with these three; uploads don't show them
  { key: 'download', label: 'Downloading the moment from YouTube', per: 'run', engine: true },
  { key: 'moment', label: 'Transcribing it, choosing the zooms and the cold open', per: 'run', engine: true },
  { key: 'cut', label: 'Cutting the pauses, framing 9:16, the camera moves', per: 'run', engine: true },
  { key: 'prepare', label: 'Preparing the video', per: 'video' },
  { key: 'transcribe', label: 'Transcribing (Whisper, on this Mac)', per: 'video' },
  { key: 'frames', label: 'Finding faces in every frame', per: 'video' },
  { key: 'text', label: 'Reading the captions', per: 'video' },
  { key: 'sheets', label: 'Making contact sheets', per: 'video' },
  { key: 'plan', label: 'Claude is planning the moments', per: 'run' },
  { key: 'images', label: 'Finding the pictures', per: 'run' },
  { key: 'made', label: 'Making graphics for this clip', per: 'graphic' },
  // cutting again (the cut switch, lib/clipmaker.mjs recutClip): these, then the analysis phases
  { key: 'stumbles', label: 'Finding the stumbles (Claude)', per: 'run', recut: true },
  { key: 'recut', label: 'Cutting again: pauses, framing 9:16, the camera moves', per: 'run', recut: true },
  { key: 'check', label: 'Checking that no spoken word was lost', per: 'run', recut: true },
];
export const RECUT_KEYS = ['stumbles', 'recut', 'check', 'prepare', 'transcribe', 'frames', 'text', 'sheets'];
// first guesses, measured on Ben's Mac (2026-10-14): seconds per second of video, per run or per graphic
const PRIOR = { download: 45, moment: 25, cut: 45, prepare: 0.13, transcribe: 0.1, frames: 0.05, text: 0.045, sheets: 0.02, plan: 100, images: 20, made: 300, stumbles: 60, recut: 80, check: 40 };
const BASE = { transcribe: 3, prepare: 1 }; // fixed start-up seconds (model load, probing)
const STATS = join(ROOT, 'stats.json');
export const MADE_CONCURRENCY = 3;

export async function rates() { return { ...PRIOR, ...(await readJSON(STATS, {})) }; }
async function learn(key, rate) {
  if (!(rate > 0) || !isFinite(rate)) return;
  const s = await readJSON(STATS, {});
  s[key] = +((s[key] || PRIOR[key]) * 0.6 + rate * 0.4).toFixed(4); // moving average from the first guess, recent runs count more
  await writeJSON(STATS, s);
}
export const learnMade = seconds => learn('made', seconds);

export function expectFor(key, R, duration) {
  const ph = PHASES.find(p => p.key === key);
  return (BASE[key] || 0) + (ph.per === 'video' ? R[key] * (duration || 60) : R[key]);
}

// used inside a job: track(dir-update, duration).start('transcribe') / .frac('transcribe', 0.4) / .done('transcribe')
export function tracker(update, getP) {
  const last = new Map();
  let track = {};
  const write = () => update({ track: { ...track } });
  return {
    async start(key) {
      const P = await getP(), R = await rates();
      track = { ...(P.track || {}), ...track };
      track[key] = { start: Date.now(), frac: 0, expect: expectFor(key, R, P.duration) };
      await write();
    },
    frac(key, f) {
      if (!track[key] || !(f >= 0)) return;
      track[key].frac = Math.max(track[key].frac || 0, Math.min(0.999, f));
      const now = Date.now();
      if (now - (last.get(key) || 0) > 600) { last.set(key, now); write(); }
    },
    async done(key) {
      if (!track[key]) return;
      const P = await getP(), t = track[key];
      t.end = Date.now(); t.frac = 1;
      await write();
      const secs = (t.end - t.start) / 1000, ph = PHASES.find(p => p.key === key);
      await learn(key, ph.per === 'video' ? Math.max(0, secs - (BASE[key] || 0)) / Math.max(1, P.duration || 60) : secs);
    },
    // a fresh run (upload or "Try again"): forget the old timings
    async reset(keys) { const P = await getP(); track = { ...(P.track || {}) }; for (const k of keys) delete track[k]; await write(); },
  };
}

// the bar: overall fraction, seconds left, the active phase and a list of phases with their state
export function computeProgress(P, R, bespoke, jobs, madeOn) {
  const track = P.track || {}, now = Date.now();
  const working = ['uploaded', 'analyzing', 'planning'].includes(P.status);
  const analysisDone = !working && P.status !== 'error';
  const madeEntries = Object.values(bespoke || {});
  const showMade = madeEntries.length > 0 || (madeOn && working);
  // cutting again shows only its own phases; "äh only" asks no Claude, so no stumbles phase
  const keys = P.recutting ? RECUT_KEYS.filter(k => k !== 'stumbles' || (P.cutMode && P.cutMode !== 'filler'))
    : PHASES.filter(p => (!p.engine || P.engine) && !p.recut).map(p => p.key).filter(k => k !== 'made' || showMade);
  const out = [];
  for (const key of keys) {
    const ph = PHASES.find(p => p.key === key), t = track[key];
    if (key === 'made') { out.push(madePhase(ph, madeEntries, jobs, R, analysisDone)); continue; }
    const expect = t?.expect || expectFor(key, R, P.duration);
    let state = 'todo', frac = 0, left = expect, over = false;
    if (t?.end || (analysisDone && !t)) { state = 'done'; frac = 1; left = 0; }
    else if (t?.start) {
      state = 'active';
      const el = (now - t.start) / 1000;
      if (t.frac > 0.02) { frac = t.frac; left = Math.max(0, el / t.frac * (1 - t.frac)); } // measured: extrapolate from real speed
      else { frac = el < expect ? 0.9 * el / expect : 0.9 + 0.09 * (1 - Math.exp(-(el - expect) / expect)); left = Math.max(expect * 0.1, expect - el); over = el > expect * 1.15; }
    }
    out.push({ key, label: ph.label, state, frac, weight: expect, left, over });
  }
  const total = out.reduce((a, p) => a + p.weight, 0) || 1;
  const overall = out.reduce((a, p) => a + p.weight * p.frac, 0) / total;
  const active = out.find(p => p.state === 'active') || out.find(p => p.state === 'todo');
  const left = out.reduce((a, p) => a + (p.state === 'done' ? 0 : p.left), 0);
  const allDone = out.every(p => p.state === 'done');
  return { overall: allDone ? 1 : Math.min(0.995, overall), left: allDone ? 0 : Math.round(left), over: !!active?.over, active: allDone ? null : active, phases: out, done: allDone };
}

// made for this clip: graphics done + how far the running ones are; 3 build at a time
function madePhase(ph, entries, jobs, R, analysisDone) {
  const per = R.made, n = entries.length;
  if (!n) return { key: 'made', label: ph.label, state: 'todo', frac: 0, weight: per * 2, left: per * 2, detail: 'after planning' };
  let done = 0, sum = 0, work = 0;
  const now = Date.now();
  for (const e of entries) {
    if (e.status !== 'building') { done++; sum += 1; continue; }
    const j = jobs.get(e.slug);
    if (j?.status === 'building' && j.started) {
      const el = (now - j.started) / 1000, f = el < per ? 0.92 * el / per : 0.92 + 0.07 * (1 - Math.exp(-(el - per) / per));
      sum += f; work += Math.max(per * 0.05, per - el);
    } else work += per;
  }
  const state = done === n ? 'done' : analysisDone ? 'active' : 'todo';
  const weight = Math.ceil(n / MADE_CONCURRENCY) * per;
  return { key: 'made', label: ph.label, state, frac: sum / n, weight, left: state === 'done' ? 0 : work / Math.min(MADE_CONCURRENCY, Math.max(1, n - done)), detail: `${done} of ${n} ready`, ready: done, count: n };
}
