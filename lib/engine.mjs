// The engine: which BTA moment to turn into today's TikTok clip.
// Candidates are the mined moments of every episode (tools/clipalert/mine.py) plus the moments the latest
// search-term run found (Clip Alert, lib/clipalert.mjs). Trending search terms rank first. Moments Ben made
// or skipped never come back. The morning job (scripts/morning.mjs, launchd 07:00) refreshes the archive
// and prepares the top 3 clips (no Claude-heavy graphics; those come on click).
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PY, run, readJSON, writeJSON } from './util.mjs';
import { getRun, listRuns } from './clipalert.mjs';

const DATA = join(ROOT, 'clip-alerts');
const STATE = join(DATA, 'engine.json'); // { used: {key: {project, at}}, skipped: {key: at} }
export const PICKS = 3;

const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD, local
export const keyOf = m => `${m.video_id}@${Math.round(m.start_seconds)}`;
const state = async () => ({ used: {}, skipped: {}, ...(await readJSON(STATE, {})) });

export async function candidates() {
  const st = await state();
  const eps = await readJSON(join(DATA, 'transcripts', 'episodes.json'), []);
  const rank = Object.fromEntries(eps.map(e => [e.id, e.rank]));
  const all = [];
  for (const f of (await readdir(join(DATA, 'mined')).catch(() => [])).filter(f => f.endsWith('.json'))) {
    const r = await readJSON(join(DATA, 'mined', f));
    for (const m of r?.moments || []) all.push({ ...m, source: 'archive' });
  }
  // search terms are what people search TODAY: a run only counts on the day it ran, and only moments in the current
  // shape (hook title, speaker); older runs had neither, which gave clips without hook title and name tag
  const latest = (await listRuns())[0];
  if (latest && latest.started?.slice(0, 10) === today()) for (const t of (await getRun(latest.id))?.terms || []) {
    for (const m of t.moments || []) if (m.hook_title && m.speaker) all.push({ ...m, source: 'search', term: t.term });
  }
  const out = [];
  for (const m of all) {
    m.key = keyOf(m);
    m.rankScore = m.score + (m.source === 'search' ? 1.5 : 0) + ((rank[m.video_id] || 99) <= 5 ? 0.3 : 0);
    m.used = st.used[m.key] || null;
    m.skipped = !!st.skipped[m.key];
    // the same moment found twice (archive + search): keep the stronger entry
    const twin = out.find(o => o.video_id === m.video_id && Math.abs(o.start_seconds - m.start_seconds) < 20);
    if (twin) { if (m.rankScore > twin.rankScore) out.splice(out.indexOf(twin), 1, m); continue; }
    out.push(m);
  }
  return out.sort((a, b) => b.rankScore - a.rankScore);
}

// today's picks: what the morning job prepared today (still shown once made), topped up with the
// best open moments, one per episode
export async function todaysPicks(list, n = PICKS) {
  const st = await state();
  const picks = [], seen = new Set();
  if (st.morning?.date === today()) for (const key of st.morning.keys) {
    const m = list.find(x => x.key === key);
    if (m && !m.skipped && picks.length < n) { picks.push(m); seen.add(m.video_id); }
  }
  for (const m of list) {
    if (m.used || m.skipped || seen.has(m.video_id)) continue;
    picks.push(m); seen.add(m.video_id);
    if (picks.length === n) break;
  }
  return picks;
}

export async function markUsed(key, project) {
  const st = await state();
  st.used[key] = { project, at: new Date().toISOString() };
  await writeJSON(STATE, st);
}
export async function markMorning(keys) {
  const st = await state();
  st.morning = { date: today(), keys };
  await writeJSON(STATE, st);
}
export async function markSkipped(key, skip = true) {
  const st = await state();
  if (skip) st.skipped[key] = new Date().toISOString(); else delete st.skipped[key];
  await writeJSON(STATE, st);
}

export async function archiveStatus() {
  const eps = await readJSON(join(DATA, 'transcripts', 'episodes.json'), []);
  const files = new Set(await readdir(join(DATA, 'transcripts')).catch(() => []));
  const mined = new Set((await readdir(join(DATA, 'mined')).catch(() => [])).map(f => f.replace('.json', '')));
  return { episodes: eps.length, transcribed: eps.filter(e => files.has(`${e.id}.de.vtt`)).length, mined: eps.filter(e => mined.has(e.id)).length };
}

// ---- refreshing the archive (tools/clipalert/daily.py), progress for the page ----
let job = { running: false };
export const refreshStatus = () => ({ running: job.running, phase: job.phase, log: (job.log || []).slice(-6), error: job.error || null, mine: job.mine, whisper: job.whisper });

export function refreshArchive(mineLimit = 6) {
  if (job.running) return job.promise;
  job = { running: true, phase: 'episodes', log: [], error: null, mine: { total: 0, done: 0 }, whisper: { total: 0, done: 0 } };
  const j = job;
  let buf = '';
  const onLine = piece => {
    buf += piece;
    let ev; try { ev = JSON.parse(buf); } catch { if (buf.length > 20000) buf = ''; return; }
    buf = '';
    if (ev.event === 'phase') j.phase = ev.phase;
    else if (ev.event === 'mine') j.mine.total = ev.total;
    else if (ev.event === 'mine_done') j.mine.done++;
    else if (ev.event === 'whisper') j.whisper.total = ev.total;
    else if (ev.event === 'whisper_done') j.whisper.done++;
    else if (ev.event === 'log') j.log.push(ev.text);
    else if (ev.event === 'error') j.error = ev.text;
  };
  j.promise = run(PY, [join(ROOT, 'tools', 'clipalert', 'daily.py'), String(mineLimit)], { cwd: ROOT, onLine, timeout: 3 * 60 * 60 * 1000 })
    .catch(e => { j.error = j.error || e.message.slice(-400); })
    .finally(() => { j.running = false; });
  return j.promise;
}
