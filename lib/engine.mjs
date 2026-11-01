// The engine: which BTA moment to turn into today's TikTok clip.
// Candidates are the mined moments of every episode (tools/clipalert/mine.py) plus the moments the latest
// search-term run found (Clip Alert, lib/clipalert.mjs). Trending search terms rank first. Moments Ben made
// or skipped never come back. The morning job (scripts/morning.mjs, launchd 07:00) refreshes the archive
// and prepares the top 3 clips (no Claude-heavy graphics; those come on click).
import { readdir, stat } from 'node:fs/promises';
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
  if (st.morning?.date === today()) n = Math.max(n, st.morning.keys.length); // clips added to today (a new episode) count too
  const picks = [], seen = new Set();
  if (st.morning?.date === today()) for (const key of st.morning.keys) {
    const m = list.find(x => x.key === key);
    if (m && !m.skipped && picks.length < n) { picks.push(m); seen.add(m.video_id); }
  }
  for (const m of list) {
    if (picks.length >= n) break; // today's own clips can already fill the list (a new episode added three)
    if (m.used || m.skipped || seen.has(m.video_id)) continue;
    picks.push(m); seen.add(m.video_id);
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
// more clips for today, after the morning's (Ben, 2026-10-22: a brand-new episode, three clips from it)
export async function addToToday(keys) {
  const st = await state();
  const have = st.morning?.date === today() ? st.morning.keys : [];
  st.morning = { date: today(), keys: [...have, ...keys.filter(k => !have.includes(k))] };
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

// ---- one episode by link (tools/clipalert/addepisode.py, the Today tab's "+ New episode"), progress for the page ----
let epJob = { running: false };
export const episodeStatus = () => ({ running: epJob.running, link: epJob.link || null, phase: epJob.phase || null, log: (epJob.log || []).slice(-5),
  error: epJob.error || null, done: epJob.done || null, clips: epJob.clips || null });
// then: the episode's best moments (onMined gets them, best first) become today's clips
export function addEpisode(link, onMined) {
  if (epJob.running) return epJob.promise;
  epJob = { running: true, link, phase: 'details', log: [], error: null };
  const j = epJob;
  let buf = '';
  const onLine = piece => {
    buf += piece;
    let ev; try { ev = JSON.parse(buf); } catch { if (buf.length > 20000) buf = ''; return; }
    buf = '';
    if (ev.event === 'phase') j.phase = ev.phase;
    else if (ev.event === 'log') j.log.push(ev.text);
    else if (ev.event === 'error') j.error = ev.text;
    else if (ev.event === 'done') j.done = { id: ev.id, title: ev.title, moments: ev.moments };
  };
  j.promise = run(PY, [join(ROOT, 'tools', 'clipalert', 'addepisode.py'), link], { cwd: ROOT, onLine, timeout: 90 * 60 * 1000 })
    .then(async () => {
      if (!j.done) return;
      const ms = (await candidates()).filter(m => m.video_id === j.done.id && !m.used && !m.skipped).sort((a, b) => b.score - a.score);
      j.phase = 'clips';
      j.clips = await onMined(ms);
    })
    .catch(e => { j.error = j.error || e.message.slice(-400); })
    .finally(() => { j.running = false; });
  return j.promise;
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

// ---- "New clip now" (Ben, 2026-10-20): one suggestion at a time, Approve builds it, Reject never shows it again ----
const TOOLS = join(ROOT, 'tools', 'clipalert');
let suggesting = null;

export async function currentSuggestion() {
  const st = await state();
  const s = st.suggestion;
  if (!s) return null;
  const m = (await candidates()).find(c => c.key === s.key);
  return m && !m.used && !m.skipped ? { ...m, why_viral: s.why_viral, shorts: s.shorts, at: s.at } : null;
}

export async function suggestNow() {
  if (suggesting) return suggesting;
  suggesting = (async () => {
    const list = await candidates();
    const open = list.filter(m => !m.used && !m.skipped).slice(0, 12);
    if (!open.length) throw Object.assign(new Error('No open moments left. Update the archive or add search terms.'), { code: 404 });
    // the YouTube Shorts check first: what Lucas clearly already posted is out
    const { fresh, checks } = await dropPosted(open);
    const pool = fresh.length ? fresh : open;
    const recent = list.filter(m => m.used).sort((a, b) => b.used.at.localeCompare(a.used.at)).slice(0, 5)
      .map(m => ({ hook_title: m.hook_title, episode_title: m.episode_title, speaker: m.speaker }));
    const pick = JSON.parse(await run(PY, [join(TOOLS, 'viral.py')], { cwd: TOOLS, input: JSON.stringify({ candidates: pool, recent }), timeout: 300000 }));
    const st = await state();
    st.suggestion = { key: pick.key, why_viral: pick.why_viral, shorts: checks[pick.key], at: new Date().toISOString(),
      skippedAsUsed: open.length - fresh.length };
    await writeJSON(STATE, st);
    return currentSuggestion();
  })().finally(() => { suggesting = null; });
  return suggesting;
}

export const suggestBusy = () => !!suggesting;

// moments Lucas already posted as a YouTube Short (tools/clipalert/shorts.py) are left out. Results are kept until
// the Shorts index changes (the Today page asks often; the index changes once a day)
const posted = { at: 0, checks: new Map() };
export async function dropPosted(moments) {
  if (!moments.length) return { fresh: [], checks: {} };
  const at = (await stat(join(DATA, 'shorts', 'index.json')).catch(() => null))?.mtimeMs || 0;
  if (at !== posted.at) { posted.at = at; posted.checks.clear(); }
  const todo = moments.filter(m => !posted.checks.has(m.key));
  if (todo.length) {
    const res = JSON.parse(await run(PY, [join(TOOLS, 'shorts.py'), 'checkmany'],
      { cwd: TOOLS, input: JSON.stringify(todo.map(m => ({ key: m.key, video_id: m.video_id, start: m.start_seconds, end: m.end_seconds }))) }));
    for (const [k, v] of Object.entries(res)) posted.checks.set(k, v);
  }
  const checks = Object.fromEntries(moments.map(m => [m.key, posted.checks.get(m.key)]));
  return { fresh: moments.filter(m => !checks[m.key]?.hits?.some(h => h.verdict === 'used')), checks };
}

export async function clearSuggestion() {
  const st = await state();
  delete st.suggestion;
  await writeJSON(STATE, st);
}

// today's picks with what Lucas already posted as a Short left out (the best 15 open moments are checked);
// the Today page and the morning job use the same list
export async function postedAwarePicks(list) {
  const open = list.filter(m => !m.used && !m.skipped);
  const { fresh } = await dropPosted(open.slice(0, 15)).catch(() => ({ fresh: open.slice(0, 15) }));
  return todaysPicks([...list.filter(m => m.used || m.skipped), ...fresh, ...open.slice(15)]);
}

// ---- guest of the week (research 2026-11-01: Hotel Matze plays one guest for a week, BTA's Beate Wagner week gave
// 4 clips of 6.9-22.6K views; Ben: "Ich entscheide pro Woche"). The engine suggests guests with the most strong open
// moments, Ben picks one; for 7 days the morning's first clip is that guest's next best moment ("Teil n").
const WEEK_MS = 7 * 864e5;
export async function weekState() {
  const st = await state();
  return st.week && Date.now() - Date.parse(st.week.set) < WEEK_MS ? st.week : null;
}
export async function weekSuggestions(list) {
  const st = await state();
  const recent = new Set((st.weeks || []).filter(w => Date.now() - Date.parse(w.set) < 6 * WEEK_MS).map(w => `${w.video_id}|${w.guest}`));
  const by = new Map();
  for (const m of list) {
    if (m.used || m.skipped || !m.speaker || /hartmann/i.test(m.speaker) || (m.score || 0) < 7) continue;
    const k = `${m.video_id}|${m.speaker}`;
    if (recent.has(k)) continue;
    if (!by.has(k)) by.set(k, { guest: m.speaker, role: m.speaker_role || '', video_id: m.video_id, episode_title: m.episode_title, moments: [] });
    by.get(k).moments.push(m);
  }
  return [...by.values()].map(g => {
    const top = g.moments.sort((a, b) => b.score - a.score).slice(0, 5);
    return { ...g, open: g.moments.length, strength: +(top.reduce((a, m) => a + m.score, 0) / 5).toFixed(1), best: top.slice(0, 3).map(m => m.hook_title || m.hook_line?.slice(0, 60)), moments: undefined };
  }).filter(g => g.open >= 3).sort((a, b) => b.strength - a.strength || b.open - a.open).slice(0, 4);
}
export async function setWeek(guest, video_id) {
  const st = await state();
  st.week = guest ? { guest, video_id, set: new Date().toISOString() } : null;
  if (guest) st.weeks = [...(st.weeks || []), st.week].slice(-30);
  await writeJSON(STATE, st);
  return st.week;
}
// the week guest's next moment for today, and which part of the week it is
export async function weekPick(list) {
  const w = await weekState();
  if (!w) return null;
  const mine = list.filter(m => m.video_id === w.video_id && m.speaker === w.guest);
  const done = mine.filter(m => m.used && Date.parse(m.used.at) >= Date.parse(w.set)).length;
  const next = mine.filter(m => !m.used && !m.skipped).sort((a, b) => b.rankScore - a.rankScore)[0];
  return next ? { moment: next, week: { guest: w.guest, part: done + 1 } } : null;
}
