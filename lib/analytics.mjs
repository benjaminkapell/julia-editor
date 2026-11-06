// Analytics: why some of our TikToks work and others don't (Ben, 2026-11-06: "Wieso performen manche Videos von uns
// super gut und wieso performen manche von uns super schlecht?" — once a week, the report in the editor).
// Public numbers only (no TikTok Studio), and only the posts made with the editor (since EDITOR_START).
//   every morning: a snapshot of every recent post's numbers (history.json), so each post gets a curve over time
//   every Monday (or on the button): each post's first seconds (tools/analytics.py: the frames a viewer sees, the
//   first words), what the editor knows about it (hook, graphics, B-roll, guest), the numbers grouped by those
//   features (computed here, not by Claude), then Claude writes the patterns, every claim with the posts it rests on.
// State: clip-alerts/analytics/ (history.json, media/<post id>/, reports/<date>.json).
import { mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PROJECTS, PY, run, readJSON, writeJSON } from './util.mjs';
import { SLIDES } from './slides.mjs';
import { sources, match } from './comments.mjs';

const HANDLE = 'behindtheathletes';
export const DIR = join(ROOT, 'clip-alerts', 'analytics');
const MEDIA = join(DIR, 'media'), REPORTS = join(DIR, 'reports'), HISTORY = join(DIR, 'history.json');
const EDITOR_START = Date.parse('2026-10-22T00:00:00+02:00') / 1000; // the first clip from the editor on TikTok
const BASELINE_FROM = Date.parse('2026-01-01T00:00:00+01:00') / 1000; // "before the editor": this year until then
const YOUNG_H = 24; // younger posts are shown but don't count as evidence: their numbers are still moving
const DIARIES = join(ROOT, 'experiments', 'diary', 'stories');

const py = (args, timeout = 10) => run(PY, args, { timeout: timeout * 60 * 1000 }).then(o => JSON.parse(o.trim().split('\n').at(-1)));
const mid = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const median = a => mid(a) == null ? null : Math.round(mid(a)); // views: whole numbers
const pct = (a, b) => b ? +(100 * a / b).toFixed(2) : 0;
const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

let job = null, state = { running: false, step: '', error: null, done: 0, total: 0 };

// ---------------- the numbers over time ----------------
// one row a day per post: [iso time, views, likes, comments, shares, saves]
async function remember(posts) {
  await mkdir(DIR, { recursive: true });
  const h = await readJSON(HISTORY, {}), now = new Date().toISOString(), day = now.slice(0, 10);
  for (const p of posts) {
    const rows = (h[p.id] ||= []);
    const row = [now, p.views, p.likes, p.comments, p.shares, p.saves];
    if (rows.length && rows.at(-1)[0].slice(0, 10) === day) rows[rows.length - 1] = row; else rows.push(row);
  }
  await writeJSON(HISTORY, h);
  return h;
}
// the morning job: the latest posts' numbers (about half a minute)
export async function dailySnapshot() {
  try { await remember(await py([join(ROOT, 'tools', 'comments.py'), 'posts', HANDLE, '40'], 5)); }
  catch (e) { console.error('[analytics snapshot]', e.message.slice(0, 300)); }
}
// views at about 48 h, the same moment for every post (only for posts the snapshots caught that early)
function viewsAt(rows, created, hours) {
  const near = (rows || []).map(r => ({ h: (Date.parse(r[0]) / 1000 - created) / 3600, v: r[1] })).filter(r => Math.abs(r.h - hours) <= 12);
  return near.sort((a, b) => Math.abs(a.h - hours) - Math.abs(b.h - hours))[0]?.v ?? null;
}

// ---------------- what each post is ----------------
async function diaryGuests() {
  return (await readdir(DIARIES).catch(() => [])).filter(f => f.endsWith('.py')).map(f => plain(f.replace('.py', '')));
}
async function features(post, src, diaries) {
  const ctx = match(post, src);
  const f = { kind: ctx.kind === 'none' ? 'other' : ctx.kind, guest: ctx.guest || '', role: ctx.role || '', project: ctx.kind === 'clip' || ctx.kind === 'slides' ? ctx.id : null };
  // the diary clips (experiments/diary) aren't projects: their guest's name is the story's file name
  if (f.kind === 'episode' && f.guest && diaries.some(d => plain(f.guest).includes(d) || d.includes(plain(f.guest).split(' ').at(-1)))) f.kind = 'diary';
  if (f.kind === 'clip') {
    const d = join(PROJECTS, ctx.id), P = await readJSON(join(d, 'project.json'), {});
    const plan = await readJSON(join(d, 'plan.json'), { moments: [] }), em = await readJSON(join(d, 'emphasis.json'), {});
    const post2 = await readJSON(join(d, 'post.json'), {}), edit = await readJSON(join(d, 'edit.json'), {});
    const ms = (plan.moments || []).filter(m => m.approved), hook = ms.find(m => m.id === 'hooktitle')?.content || {};
    Object.assign(f, {
      name: P.name, hook: hook.text || '', hookKey: hook.key || '', coldOpen: em.cold_open?.text || '',
      graphics: ms.filter(m => !['hooktitle', 'nametag', 'ctaask', 'ctadm'].includes(m.id) && m.template !== 'footage').length,
      footage: ms.filter(m => m.template === 'footage').length,
      cutawaySeconds: +ms.filter(m => m.type === 'cutaway').reduce((t, m) => t + m.end - m.start, 0).toFixed(1),
      engineScore: P.engine?.rankScore ?? P.engine?.score ?? null, why: P.engine?.why || '', sourceWidth: edit.source?.w || null,
      seo: post2.phrase || '', topic: P.topic || '',
    });
  }
  if (f.kind === 'slides') {
    const s = await readJSON(join(SLIDES, ctx.id, 'show.json'), {});
    Object.assign(f, { name: s.title || '', hook: s.title || '', slides: (s.slides || []).length });
  }
  return f;
}
// the first seconds of a post: once per post, they don't change
async function firstSeconds(post, f) {
  const out = join(MEDIA, post.id), have = await readJSON(join(out, 'media.json'));
  if (have && (have.first8 !== undefined || have.photo)) return have;
  await mkdir(out, { recursive: true });
  let m = await py([join(ROOT, 'tools', 'analytics.py'), 'media', post.id, HANDLE, out], 8);
  if (m.photo && f.kind === 'slides' && f.project) {
    await py([join(ROOT, 'tools', 'analytics.py'), 'slides', join(SLIDES, f.project, 'out'), out], 2).catch(() => null);
    m = { photo: true };
  }
  await writeJSON(join(out, 'media.json'), m);
  return m;
}
const hasSheet = id => stat(join(MEDIA, id, 'first.jpg')).then(() => true, () => false);

// ---------------- the groups (computed, so the numbers in the report are exact) ----------------
const GROUPS = [
  ['Format', r => ({ clip: 'Clip', slides: 'Slideshow', diary: 'Diary', episode: 'Other clip', other: 'Other' }[r.kind] || r.kind)],
  ['Hook-Titel', r => r.kind !== 'clip' || !r.hook ? null : /\?\s*$/.test(r.hook) ? 'Frage (…?)' : 'Aussage'],
  ['Echtes B-Roll', r => r.kind !== 'clip' ? null : r.footage ? 'mit' : 'ohne'],
  ['Grafiken', r => r.kind !== 'clip' ? null : r.graphics <= 3 ? '0–3' : '4 und mehr'],
  ['Upload-Qualität', r => !r.media?.w ? null : r.media.w > r.media.h ? '4:3 / quer' : r.media.h >= 1920 ? '1080×1920' : `niedriger (${r.media.w}×${r.media.h})`],
  ['Gast schon in den 14 Tagen davor gepostet', r => r.guest ? (r.guestBefore ? 'ja' : 'nein') : null],
  ['Länge', r => !r.duration ? null : r.duration < 40 ? 'unter 40 s' : r.duration <= 60 ? '40–60 s' : 'über 60 s'],
  ['Uhrzeit', r => r.hour < 18 ? 'vor 18 Uhr' : 'ab 18 Uhr'],
];
function groupStats(rows) {
  const ok = rows.filter(r => !r.young);
  return GROUPS.map(([name, fn]) => {
    const by = new Map();
    for (const r of ok) { const k = fn(r); if (k != null) (by.get(k) || by.set(k, []).get(k)).push(r); }
    return { name, groups: [...by].map(([label, rs]) => ({ label, n: rs.length, medianViews: median(rs.map(r => r.views)), medianLikeRate: +(mid(rs.map(r => r.likeRate)) ?? 0).toFixed(2), ids: rs.map(r => r.id) })).sort((a, b) => b.medianViews - a.medianViews) };
  }).filter(g => g.groups.length > 1);
}

// ---------------- Claude: the patterns ----------------
async function patterns(rows, groups, base, editor, prev) {
  const table = rows.map(r => ({
    id: r.id, posted: r.posted, ageHours: r.ageHours, young: r.young, views: r.views, views48h: r.views48, likes: r.likes, likeRate: r.likeRate,
    comments: r.comments, shares: r.shares, shareRate: r.shareRate, saves: r.saves, saveRate: r.saveRate, kind: r.kind, guest: r.guest, role: r.role,
    guestBefore: r.guestBefore, duration: r.duration, upload: r.media?.w ? `${r.media.w}x${r.media.h}` : r.media?.photo ? 'photo post' : '?',
    hook: r.hook, coldOpen: r.coldOpen, firstWords: r.media?.first8 || '', caption: r.desc.slice(0, 220), graphics: r.graphics, footage: r.footage,
    engineScore: r.engineScore, firstSecondsImage: r.sheet ? `media/${r.id}/first.jpg` : null, topComments: r.topComments,
  }));
  const prompt = `Du analysierst die TikToks von Behind The Athletes (@${HANDLE}), einem deutschen Sport-Podcast (Clips aus Gesprächen mit Profisportlern). Ben will wissen: Warum performen manche Videos super gut und manche super schlecht? Nichts Erfundenes: nur Muster, die die Daten unten zeigen.

DATEN (alle Posts seit dem Editor, öffentliche Zahlen, Stand ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC):
${JSON.stringify(table)}

GRUPPEN (exakt berechnet, nur Posts älter als ${YOUNG_H} h):
${JSON.stringify(groups.map(g => ({ feature: g.name, groups: g.groups.map(({ ids, ...x }) => x) })))}

VERGLEICH: vor dem Editor (${base.n} Posts seit Januar) Median ${base.median} Views, ${base.share10k} % über 10.000. Seit dem Editor (${editor.n} Posts) Median ${editor.median}, ${editor.share10k} % über 10.000.
${prev ? `LETZTE WOCHE (${prev.at.slice(0, 10)}) hast du diese Muster gefunden: ${JSON.stringify((prev.ai?.patterns || []).map(p => ({ title: p.title, strength: p.strength })))}` : 'Es ist der erste Bericht.'}

So gehst du vor:
1. Sieh dir zu jedem Post das Bild der ersten Sekunden an (firstSecondsImage, eine Datei in diesem Ordner: vier Bilder bei 0,1 / 1 / 2 / 3,5 s). Achte auf: wie groß das Gesicht ist, Blick, Bildformat (schwarze Balken?), ob der Hook-Titel lesbar ist.
2. Lies firstWords (was in den ersten 8 s gesagt wird), hook, caption und topComments.
3. Suche Muster, die gute von schlechten Posts trennen. Für jedes Muster: welche Posts belegen es, welche widersprechen.

Regeln:
- Jede Behauptung stützt sich auf Posts aus den Daten (ihre ids in "evidence"); Zahlen nur aus den Daten oder den Gruppen, nichts schätzen.
- Posts mit young=true sind nie Beleg (ihre Zahlen laufen noch).
- strength: "klar" = mindestens 3 Posts zeigen es und keiner widerspricht; "Hinweis" = 2-3 Posts oder es gibt ein Gegenbeispiel; "prüfen" = ein Verdacht, der sich mit diesen Daten nicht trennen lässt (z. B. weil zwei Ursachen zusammenfallen).
- Nenne auch, was NICHTS erklärt (z. B. Länge, Uhrzeit), wenn die Daten das zeigen.
- Schreib einfaches Deutsch, kurze Sätze, keine Fachbegriffe ohne Erklärung. Zitate aus firstWords dürfen rein.
- Empfehlungen: konkret für die Auswahl der Momente, den Hook, das Bild am Anfang, den Upload, die Reihenfolge der Gäste. Keine Empfehlung ohne Muster dahinter.
${prev ? '- "changes": was sich gegenüber letzter Woche bestätigt, abgeschwächt oder neu gezeigt hat.' : '- "changes": leer lassen.'}

Antworte NUR mit JSON:
{"headline":"ein Satz: die wichtigste Erkenntnis","summary":["3-5 Sätze"],"patterns":[{"title":"kurz","effect":"good|bad","strength":"klar|Hinweis|prüfen","explain":"2-4 Sätze mit Zahlen und Zitaten","evidence":["post id"],"against":["post id"]}],"noEffect":[{"title":"kurz","explain":"1-2 Sätze"}],"recommendations":[{"text":"was tun","why":"welches Muster"}],"changes":["…"],"next":["was nächste Woche zu beobachten oder zu testen ist"],"caution":"1-2 Sätze: wie belastbar das ist (Anzahl Posts)"}`;
  const args = ['-p', '--output-format', 'json', '--allowedTools', 'Read', '--add-dir', DIR];
  const env = JSON.parse(await run('claude', args, { cwd: DIR, input: prompt, timeout: 25 * 60 * 1000 }));
  if (env.is_error) throw new Error(env.result || 'Claude returned an error');
  const txt = env.result || '', a = txt.indexOf('{'), b = txt.lastIndexOf('}');
  const ai = JSON.parse(txt.slice(a, b + 1));
  // only posts that exist count as evidence
  const ids = new Set(rows.map(r => r.id)), young = new Set(rows.filter(r => r.young).map(r => r.id));
  for (const p of ai.patterns || []) {
    p.evidence = (p.evidence || []).map(String).filter(i => ids.has(i) && !young.has(i));
    p.against = (p.against || []).map(String).filter(i => ids.has(i) && !young.has(i));
  }
  ai.patterns = (ai.patterns || []).filter(p => p.evidence.length);
  return ai;
}

// ---------------- the run ----------------
export async function analyticsStatus() {
  const files = (await readdir(REPORTS).catch(() => [])).filter(f => f.endsWith('.json')).sort().reverse();
  return { ...state, reports: files.map(f => f.replace('.json', '')) };
}
export const getReport = async date => {
  const files = (await readdir(REPORTS).catch(() => [])).filter(f => f.endsWith('.json')).sort();
  const f = date ? `${String(date).replace(/[^\d-]/g, '')}.json` : files.at(-1);
  return f ? readJSON(join(REPORTS, f)) : null;
};
export const mediaFile = id => join(MEDIA, String(id).replace(/\D/g, ''), 'first.jpg');

// Monday's morning job, or a missed Monday caught up later in the week
export async function weeklyDue() {
  const last = (await analyticsStatus()).reports[0];
  const days = last ? (Date.now() - Date.parse(last)) / 86400000 : Infinity;
  return (new Date().getDay() === 1 && days >= 6) || days >= 13; // a Mac asleep all Monday: caught up a week later at most
}

export function runAnalytics() {
  if (job) return job;
  state = { running: true, step: 'Reading all posts of the account', error: null, done: 0, total: 0 };
  job = (async () => {
    await mkdir(REPORTS, { recursive: true });
    const all = await py([join(ROOT, 'tools', 'comments.py'), 'posts', HANDLE, '500'], 10);
    const hist = await remember(all);
    const now = Date.now() / 1000;
    const before = all.filter(p => p.created >= BASELINE_FROM && p.created < EDITOR_START);
    const posts = all.filter(p => p.created >= EDITOR_START).sort((a, b) => a.created - b.created);
    const src = await sources(), diaries = await diaryGuests();
    state.total = posts.length;
    const rows = [];
    for (const p of posts) {
      state.step = `First seconds of “${p.desc.slice(0, 40)}”`;
      const f = await features(p, src, diaries);
      const media = await firstSeconds(p, f).catch(e => (console.error('[analytics media]', p.id, e.message.slice(0, 200)), {}));
      const cm = await readJSON(join(ROOT, 'clip-alerts', 'comments', `${p.id}.json`), { comments: [] });
      const d = new Date(p.created * 1000);
      rows.push({
        ...p, ...f, media, sheet: await hasSheet(p.id), ageHours: Math.round((now - p.created) / 3600), young: now - p.created < YOUNG_H * 3600,
        posted: d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }),
        hour: parseInt(d.toLocaleString('de-DE', { hour: '2-digit', hour12: false, timeZone: 'Europe/Berlin' }), 10),
        duration: media.duration || null, likeRate: pct(p.likes, p.views), shareRate: pct(p.shares, p.views), saveRate: pct(p.saves, p.views),
        views48: viewsAt(hist[p.id], p.created, 48), history: (hist[p.id] || []).map(r => [r[0], r[1]]),
        topComments: (cm.comments || []).filter(c => c.text).sort((a, b) => (b.likes || 0) - (a.likes || 0)).slice(0, 6).map(c => c.text.slice(0, 160)),
      });
      state.done++;
    }
    // the same guest posted in the 14 days before (Beate Wagner: five clips in ten days, each one weaker)
    for (const r of rows) r.guestBefore = !!r.guest && rows.some(x => x !== r && x.guest === r.guest && x.created < r.created && r.created - x.created < 14 * 86400);
    const ok = rows.filter(r => !r.young);
    const summary = list => ({ n: list.length, median: median(list.map(p => p.views)), share10k: list.length ? Math.round(100 * list.filter(p => p.views >= 10000).length / list.length) : 0 });
    const base = summary(before), editor = summary(ok), groups = groupStats(rows);
    const prev = await getReport();
    state.step = 'Claude looks at every post and writes the patterns (5–15 min)';
    let ai = null, error = null;
    try { ai = await patterns(rows, groups, base, editor, prev); }
    catch (e) { error = `Claude couldn’t write the patterns: ${e.message.slice(0, 300)}`; console.error('[analytics]', error); }
    const at = new Date();
    const report = { at: at.toISOString(), handle: HANDLE, editorStart: new Date(EDITOR_START * 1000).toISOString(), youngHours: YOUNG_H, baseline: base, editor, groups, posts: rows, ai, error };
    await writeJSON(join(REPORTS, `${at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })}.json`), report);
    if (error) state.error = error;
  })().catch(e => { console.error('[analytics]', e.message); state.error = e.message.slice(-400); })
    .finally(() => { state.running = false; state.step = ''; job = null; });
  return job;
}
