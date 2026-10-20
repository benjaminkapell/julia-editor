// Clip Alert tab: TikTok search terms -> the best BTA podcast moments to cut as clips.
// The pipeline is Python (tools/clipalert/run.py, JSON progress lines on stdout); this starts it,
// keeps its progress for the page, and lists past runs. Data lives in clip-alerts/ (gitignored).
import { readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { ROOT, PY, run, readJSON, writeJSON } from './util.mjs';

const DATA = join(ROOT, 'clip-alerts');
const RUNS = join(DATA, 'runs');
const TERMS = join(DATA, 'terms.json');
// placeholders until the terms come from TikTok Creator Search Insights
const DEFAULT_TERMS = ['Gehalt Fußballprofi', 'Jogi Löw', 'Handball Profi Verdienst', 'Karriere nach dem Fußball'];
// claude-sonnet-5-5 at API prices per search term (keyword call ~1.5k in, selection ~25k in / ~4k out).
// It runs on the Claude plan via `claude -p`, so this is only shown as a guide.
export const COST_PER_TERM = (26_500 * 2 + 4_500 * 10) / 1e6;
const SECONDS_PER_BATCH = 75; // four terms run at once; one batch takes about this long

let state = { running: false };

export const getTerms = async () => (await readJSON(TERMS)) || DEFAULT_TERMS;
export async function setTerms(list) {
  const terms = [...new Set((Array.isArray(list) ? list : []).map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean))].slice(0, 20);
  await mkdir(DATA, { recursive: true });
  await writeJSON(TERMS, terms);
  return terms;
}

export async function listRuns() {
  const files = (await readdir(RUNS).catch(() => [])).filter(f => f.endsWith('.json')).sort().reverse();
  const out = [];
  for (const f of files) {
    const r = await readJSON(join(RUNS, f));
    if (r) out.push({ id: r.id, started: r.started, terms: r.terms.length, alerts: r.terms.filter(t => t.moments?.length).length });
  }
  return out;
}
export const getRun = id => readJSON(join(RUNS, String(id).replace(/[^\w-]/g, '') + '.json'));

// progress in the shape the page's progress bar already draws (see progressHTML in public/app.js)
export function clipStatus() {
  if (!state.running && !state.error) return { running: false, run: state.run || null };
  const s = state, elapsed = (Date.now() - s.started) / 1000;
  const capFrac = s.captions.total ? s.captions.done / s.captions.total : s.phase === 'episodes' ? 0 : 1;
  const termFrac = s.terms.total ? s.terms.done / s.terms.total : 0;
  const order = ['episodes', 'index', 'match'];
  const at = order.indexOf(s.phase);
  const st = i => (s.done || at > i ? 'done' : at === i ? 'active' : 'todo');
  const phases = [
    { label: 'Check for new episodes', state: st(0), frac: capFrac, detail: s.captions.total ? `${s.captions.done} of ${s.captions.total} new` : '' },
    { label: 'Build the search index', state: st(1), frac: at > 1 ? 1 : 0, detail: '' },
    { label: 'Claude finds the moments', state: st(2), frac: termFrac, detail: `${s.terms.done} of ${s.terms.total} search terms` },
  ];
  const overall = s.done ? 1 : 0.12 * capFrac + (at >= 1 ? 0.03 : 0) + (at >= 2 ? 0.05 : 0) + 0.8 * termFrac;
  const left = (s.captions.total - s.captions.done) * 2 + Math.ceil((s.terms.total - s.terms.done) / 4) * SECONDS_PER_BATCH;
  const expected = s.captions.total * 2 + Math.ceil(s.terms.total / 4) * SECONDS_PER_BATCH + 15;
  return {
    running: s.running, error: s.error, run: s.run, log: s.log.slice(-8),
    progress: { overall, phases, done: !!s.done, active: phases.find(p => p.state === 'active'), left, over: elapsed > expected * 1.5 },
  };
}

export async function startClipRun() {
  if (state.running) throw Object.assign(new Error('Clip Alert is already running'), { code: 409 });
  const terms = await getTerms();
  if (!terms.length) throw Object.assign(new Error('Add at least one search term'), { code: 400 });
  state = { running: true, started: Date.now(), phase: 'episodes', captions: { total: 0, done: 0 }, terms: { total: terms.length, done: 0 }, log: [], error: null, run: null };
  const s = state;
  let buf = '';
  // util.run hands over stdout piece by piece, so a JSON line can arrive in two parts
  const onLine = piece => {
    buf += piece;
    let ev; try { ev = JSON.parse(buf); } catch { if (buf.length > 20000) buf = ''; return; }
    buf = '';
    if (ev.event === 'phase') s.phase = ev.phase;
    else if (ev.event === 'captions') s.captions.total = ev.total;
    else if (ev.event === 'caption_done') s.captions.done++;
    else if (ev.event === 'term_done') s.terms.done++;
    else if (ev.event === 'log') s.log.push(ev.text);
    else if (ev.event === 'error') s.error = ev.text;
    else if (ev.event === 'done') { s.run = ev.run; s.done = true; }
  };
  run(PY, [join(ROOT, 'tools', 'clipalert', 'run.py'), '--episodes', '300'], { cwd: ROOT, input: JSON.stringify(terms), onLine, timeout: 30 * 60 * 1000 })
    .catch(e => { console.error('[clipalert]', e.message); s.error = s.error || e.message.slice(-400); })
    .finally(() => { s.running = false; });
  return clipStatus();
}

// all moments of one run as one Markdown file in ~/Downloads
const clock = t => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
export async function saveRun(id) {
  const r = await getRun(id);
  if (!r) throw Object.assign(new Error('Run not found'), { code: 404 });
  const parts = [`# BTA Clip Alert, ${r.started.replace('T', ' ').slice(0, 16)}`, `${r.episodes} episodes searched, ${r.terms.filter(t => t.moments?.length).length} of ${r.terms.length} search terms with a clip.`];
  for (const t of r.terms) {
    parts.push(`## „${t.term}“`);
    if (!t.moments?.length) { parts.push(t.error ? `Didn't work: ${t.error}` : 'Nothing relevant found.'); continue; }
    for (const m of t.moments) parts.push([
      `**${m.episode_title}** · ${clock(m.start_seconds)}–${clock(m.end_seconds)} · score ${m.score}/10`,
      `https://www.youtube.com/watch?v=${m.video_id}&t=${Math.floor(m.start_seconds)}s`,
      `Hook: „${m.hook_line}“`,
      `Caption: ${m.caption}`,
      m.hashtags.join(' '),
    ].join('\n'));
  }
  const dir = join(homedir(), 'Downloads');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `BTA Clip Alert ${r.id.replace('_', ' ').replace(/(\d\d)(\d\d)(\d\d)$/, '$1.$2')}.md`);
  await writeFile(file, parts.join('\n\n') + '\n');
  await run('open', ['-R', file]).catch(() => {});
  return { file };
}
