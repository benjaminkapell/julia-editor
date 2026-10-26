// Trends tab (Ben, 2026-10-26: "measure current trends and create clips from them"). Step 1, public sources:
// tools/clipalert/trends.py reads Google's search trends and the sports news, Claude names the sports trends and
// links them to BTA episodes, the Clip Alert search finds the moments. Results: clip-alerts/trends/<stamp>.json.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PY, run, readJSON } from './util.mjs';

const DIR = join(ROOT, 'clip-alerts', 'trends');
let state = { running: false };

export async function listTrendRuns() {
  const files = (await readdir(DIR).catch(() => [])).filter(f => f.endsWith('.json')).sort().reverse();
  const out = [];
  for (const f of files.slice(0, 30)) {
    const r = await readJSON(join(DIR, f));
    if (r) out.push({ id: r.id, started: r.started, trends: r.trends.length, withClip: r.trends.filter(t => t.moments?.length).length });
  }
  return out;
}
export const getTrendRun = id => readJSON(join(DIR, String(id).replace(/[^\w-]/g, '') + '.json'));
// a moment from a trend run, in the engine's shape (Make clip)
export async function trendMoment(id, key) {
  const r = await getTrendRun(id);
  // a news trend, or a pattern that goes viral for comparable accounts (step 2): the hook writer gets it either way
  for (const t of [...(r?.trends || []), ...(r?.peers?.patterns || []).map(p => ({ ...p, why_now: `Goes viral on TikTok right now: ${p.what}` }))]) {
    const m = (t.moments || []).find(x => `${x.video_id}@${Math.round(x.start_seconds)}` === key);
    if (m) return { ...m, source: 'search', term: t.name, trend: t.name, trend_story: t.why_now, key };
  }
  return null;
}

// progress in the shape the page's progress bar draws (progressHTML in public/app.js)
export function trendStatus() {
  if (!state.running && !state.error) return { running: false, run: state.run || null };
  const s = state, elapsed = (Date.now() - s.started) / 1000;
  const order = ['signals', 'peers', 'trends', 'match'], at = order.indexOf(s.phase);
  const st = i => (s.done || at > i ? 'done' : at === i ? 'active' : 'todo');
  const termFrac = s.terms.total ? s.terms.done / s.terms.total : 0;
  const phases = [
    { label: 'Read Google Trends and the sports news', state: st(0), frac: at > 0 ? 1 : 0, detail: '' },
    { label: 'What goes viral for comparable accounts', state: st(1), frac: at > 1 ? 1 : 0, detail: '' },
    { label: 'Claude names the trends', state: st(2), frac: at > 2 ? 1 : 0, detail: '' },
    { label: 'Find the BTA moments', state: st(3), frac: termFrac, detail: s.terms.total ? `${s.terms.done} of ${s.terms.total} trends and patterns` : '' },
  ];
  const overall = s.done ? 1 : (at >= 1 ? 0.05 : 0.02) + (at >= 2 ? 0.25 : 0) + (at >= 3 ? 0.1 : 0) + 0.58 * termFrac;
  const left = at < 1 ? 170 : at < 3 ? 120 : Math.ceil((s.terms.total - s.terms.done) / 4) * 70;
  return { running: s.running, error: s.error, run: s.run, log: s.log.slice(-8),
    progress: { overall, phases, done: !!s.done, active: phases.find(p => p.state === 'active'), left, over: elapsed > 420 } };
}

export function startTrendRun() {
  if (state.running) throw Object.assign(new Error('Trends are already being measured'), { code: 409 });
  state = { running: true, started: Date.now(), phase: 'signals', terms: { total: 0, done: 0 }, log: [], error: null, run: null };
  const s = state;
  let buf = '';
  // util.run hands over stdout piece by piece, so a JSON line can arrive in two parts
  const onLine = piece => {
    buf += piece;
    let ev; try { ev = JSON.parse(buf); } catch { if (buf.length > 20000) buf = ''; return; }
    buf = '';
    if (ev.event === 'phase') { s.phase = ev.phase; if (ev.total != null) s.terms.total = ev.total; }
    else if (ev.event === 'term_done') s.terms.done++;
    else if (ev.event === 'log') s.log.push(ev.text);
    else if (ev.event === 'error') s.error = ev.text;
    else if (ev.event === 'done') { s.run = ev.run; s.done = true; }
  };
  const p = run(PY, [join(ROOT, 'tools', 'clipalert', 'trends.py')], { cwd: ROOT, onLine, timeout: 20 * 60 * 1000 })
    .catch(e => { console.error('[trends]', e.message); s.error = s.error || e.message.slice(-400); })
    .finally(() => { s.running = false; });
  s.promise = p;
  return trendStatus();
}
