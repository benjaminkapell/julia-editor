// Claude (headless `claude -p`, Ben's own subscription) reads the transcript, the on-screen text,
// the layout and the contact sheets of a Behind The Athletes podcast clip and returns B-roll moments as JSON.
// It may look facts up on the web (WebSearch/WebFetch); every fact that was not said is listed per
// moment with its source, and Ben confirms it before anything renders.
import { join } from 'node:path';
import { run, readJSON, writeJSON } from './util.mjs';
import { TEMPLATES, TYPES, sanitizeMoment } from '../shared/templates.mjs';
import { STYLES, DEFAULT_STYLE } from '../shared/styles.mjs';
import { textTimeline } from '../shared/layout.mjs';
import { resolvePlanImages } from './images.mjs';
import { SHEET } from './analyze.mjs';
import { brandOf } from './brands.mjs';

// Another brand's clip (lib/brands.mjs; Julia Editor): Claude is told that brand's show, not Behind The Athletes.
// Until 2026-12-20 every graphics plan in Julia's app was briefed as a BTA sports podcast with Mark as host.
const BTA_SHOW = `"Behind The Athletes" (BTA), a German-language sports business podcast. Host: Mark A. Hartmann (entrepreneur, VC investor, former competitive tennis player). Guests are elite athletes, coaches and sports executives; the show turns what got them to the top into lessons for life and business. Core idea: the iceberg, "Wir zeigen die 95% hinter den 5% Erfolg". TikTok: Sport | Business | High Performance.`;
const showOf = P => brandOf(P)?.show || BTA_SHOW;
const teamOf = P => brandOf(P) ? `${brandOf(P).name}'s social team` : 'the Behind The Athletes social team';
const clipOf = P => brandOf(P) ? `short video by ${brandOf(P).name}` : 'Behind The Athletes podcast clip (German sports business podcast, host Mark Hartmann)';
const feelOf = P => brandOf(P) ? `${brandOf(P).name} (calm, clear, grown-up; the look "${STYLES[P.style]?.name || P.style}")` : 'BTA (premium, calm confidence, black/white/green)';

function transcriptText(tr) {
  if (!tr.words?.length) return '(no speech)';
  const lines = []; let cur = [];
  for (const w of tr.words) {
    cur.push(`${w.w}@${w.s.toFixed(2)}`);
    if (/[.!?]$/.test(w.w) || cur.length >= 14) { lines.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) lines.push(cur.join(' '));
  return lines.join('\n');
}
function faceText(faces, fps) {
  const out = [];
  for (let i = 0; i < faces.length; i += fps) {
    const fs = (faces[i].faces || []).filter(f => f.h > 0.04).sort((a, b) => a.y - b.y);
    out.push(fs.length ? `${(i / fps).toFixed(0)}s: ${fs.map(f => `face x=${(f.x + f.w / 2).toFixed(2)} y=${(f.y + f.h / 2).toFixed(2)} h=${f.h.toFixed(2)}`).join('; ')}` : `${(i / fps).toFixed(0)}s: no face`);
  }
  return out.join('\n');
}
const fieldType = d => d.type === 'lines' ? 'string[]' : d.type === 'times' ? 'number[]' : d.type === 'select' ? d.options.map(o => `"${o}"`).join('|')
  : d.type === 'image' ? `{"q":"search words","kind":"${d.kind || 'person|logo|photo'}"}` : 'string';
function templateText(P) {
  return Object.entries(TEMPLATES).filter(([, t]) => t.status !== 'draft' && !t.starterOnly && (!t.onlyWith || P?.[t.onlyWith])).map(([k, t]) =>
    `- "${k}" [${t.type === 'cutaway' ? 'cutaway/half' : t.type}${t.library ? ', library: ' + t.kind : ', basic'}, ${t.min}-${t.max}s]: ${t.use}\n  content: { ${Object.entries(t.fields).map(([f, d]) => `"${f}": ${fieldType(d)} /* ${d.label} */`).join(', ')} }`).join('\n');
}
function layoutText(L) {
  if (!L) return '(unknown)';
  const pc = v => `${Math.round(v * 100)}%`;
  return [
    L.stacked ? 'STACKED SPLIT: two cameras stacked. Top half = the guest, bottom half = host Mark Hartmann (as in almost every BTA clip). Seam at 50% height.' : 'SINGLE CAMERA: one shot of the speaker (no stacked split). Half graphics go into the free band under the face: use place "bottom" ("top" is the same band unless there is room above the head).',
    L.caption ? `Burned-in captions (word by word, centred) sit at ${pc(L.caption.top)}–${pc(L.caption.bottom)} of the height.` : 'No burned-in captions were found.',
    L.wordmark ? `The "Behind The Athletes" wordmark sits top right (${pc(L.wordmark.x)} from left, ${pc(L.wordmark.y)}–${pc(L.wordmark.y + L.wordmark.h)} height).` : '',
    L.promo?.length ? `A "@THEBTAPOD subscribe" pill shows at ${L.promo.map(([a, b]) => `${a}-${b}s`).join(', ')}.` : '',
    `Half-screen regions: "top" = ${pc(L.regions.top.y0)}–${pc(L.regions.top.y1)}, "bottom" = ${pc(L.regions.bottom.y0)}–${pc(L.regions.bottom.y1)} (they keep clear of the captions).`,
  ].filter(Boolean).join('\n');
}

async function context(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  const tr = await readJSON(join(dir, 'transcript.json'), { words: [] });
  const faces = await readJSON(join(dir, 'faces.json'), []);
  const text = await readJSON(join(dir, 'text.json'), []);
  const style = STYLES[P.style] || STYLES[DEFAULT_STYLE];
  const per = SHEET.cols * SHEET.rows;
  const sheets = (P.sheets || []).map((f, n) => `${join(dir, 'sheets', f)}  (seconds ${n * per * SHEET.every}–${(n + 1) * per * SHEET.every - 1})`).join('\n');
  return `THE SHOW: ${showOf(P)}
THIS CLIP: a ${P.duration.toFixed(1)} s vertical clip cut from a long episode, already edited (captions, hook box, wordmark burned in).
GUEST: ${P.guest || '(not given: work it out from the clip)'}${P.topic ? `\nTOPIC / EPISODE: ${P.topic}` : ''}
VIDEO: ${P.width}x${P.height}, spoken language: ${tr.language || 'unknown'}.
LOOK chosen for the graphics: ${style.name} (${style.blurb})

LAYOUT:
${layoutText(P.layout)}

TRANSCRIPT (each word is word@start-seconds):
${transcriptText(tr)}

ON-SCREEN TEXT already in the video (OCR per second, y = height from the top; includes the hook box, the captions and text in the scene):
${textTimeline(text) || '(none)'}

FACE TRACK (per second, 0..1 of the frame, origin top-left):
${faceText(faces, P.faceFps || 4)}

FRAMES: contact sheets, one frame per second, ${SHEET.cols} columns x ${SHEET.rows} rows, read left to right, top to bottom. Open every sheet with the Read tool before you plan:
${sheets}

B-ROLL TYPES:
${Object.entries(TYPES).map(([k, v]) => `- ${k}: ${v}`).join('\n')}

TEMPLATES ("cutaway/half" ones go full screen or into a half, set by "place"):
${templateText(P)}`;
}

function extractJSON(s) {
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Claude did not return JSON');
  return JSON.parse(s.slice(a, b + 1));
}
async function ask(dir, prompt) {
  const out = await run('claude', ['-p', '--output-format', 'json', '--allowedTools', 'Read,WebSearch,WebFetch', '--add-dir', dir], { cwd: dir, input: prompt, timeout: 14 * 60 * 1000 });
  const env = JSON.parse(out);
  if (env.is_error) throw new Error(env.result || 'Claude returned an error');
  try { return extractJSON(env.result || ''); }
  catch (e) {
    // usually a stray quote inside German text: one quick repair round, no tools
    const fix = await run('claude', ['-p', '--output-format', 'json'], { input: `This should be valid JSON but fails to parse (${e.message}). Return ONLY the corrected JSON, same content; inside strings replace any double quote with „ or “:\n\n${env.result}`, timeout: 4 * 60 * 1000 });
    return extractJSON(JSON.parse(fix).result || '');
  }
}

const RULES = `RULES
- Density: 4-6 moments for a 30-60 s clip (about one every 7-10 s; a 90 s clip at most 8). Fewer, stronger moments beat many. Moments never overlap; keep at least 0.4 s between them.
- start/end sit on word boundaries from the transcript. The graphic lands on the word it shows.
- The captions already show every spoken word, so a graphic must ADD something the viewer can't get from the captions: the number made visual (a stat, a fee, a time, a ranking), who/what is being talked about (the athlete, the club, the brand, the competition), a comparison, a timeline, the stakes, the lesson. Never just repeat the caption's words on screen.
- Placement: prefer "half" (place "bottom" when the guest in the top half is speaking, which is the usual case; "top" when the host below is speaking). Use full-screen "cutaway" (place "full") for at most 1-2 of the biggest beats. Overlays only where there is real free space; never over a face, the captions, the hook box or the wordmark. "split"/pip rarely.
- The first 1-3 s usually carry a hook box (see ON-SCREEN TEXT). Don't cover it. A "half" graphic in the bottom half that shows who the guest is (an image of them, their title) works well right after or under the hook.
- Prefer LIBRARY graphics (sports data, sports visuals, business & money, mindset) whenever one fits; basic templates are fallbacks. Don't use the same template twice in a row, and any template at most twice per clip.
- Language: on-screen text in the clip's spoken language (German clips get German graphics: "Mio.", "Mrd.", "€" after the number, decimal comma, e.g. "36.000 $", "2,5 Mio. €"). Short: phrases ≤ 20 characters.
- FACTS: you may add context that was NOT said (a title, a record, a stat, a year, a transfer fee, a club) when it makes the graphic clearly stronger. Check every such fact with WebSearch/WebFetch first and list it in the moment's "facts" as {"text": the fact as shown, "source": URL}. Never show an unverified fact; if you can't verify it, leave it out. Numbers and words that WERE said need no facts entry.
- IMAGES: image fields take a search, e.g. {"q":"Sebastian Vollmer","kind":"person"} (a person, cut out automatically), {"q":"New England Patriots","kind":"logo"} (crest / logo), {"q":"Allianz Arena","kind":"photo"}. Use real names that exist on Wikipedia. Only for people, clubs, brands and places that are actually mentioned or clearly shown.
- Only pick a graphic whose fields can be filled MEANINGFULLY at that moment: a comparison needs two things actually compared, a number graphic needs a number (said, or a sourced fact), a crest needs a club that is named, a quote needs a line worth quoting. Never force words into a graphic that doesn't fit them.
- Inside JSON strings never use the plain double quote character; use „…“ or ' for quotes.
- "cards" stills: choose seconds where the frame looks good on the contact sheets.
- "endcard" only if the clip ends on a sign-off or call to action.`;

const ALT_RULES = `ALTERNATIVES: for every moment also give exactly 3 "alternatives": other graphics that would ALSO work for that exact moment, so Ben can compare (he sees a rendered preview of each).
- Each uses a different template from the main pick and from each other, ideally from different families (e.g. one sports data, one sports visual, one business or mindset graphic, or an overlay instead of a half).
- Each has its own "place" (same placement rules), content written specifically for THAT graphic's fields, and its own "facts" (same fact rules: verified, with a source, or left out).
- The fit rule applies to alternatives too: if a graphic doesn't fit what is said, don't suggest it.`;
// engine clips (Ben's BTA Editor): TikTok pace. Ben, 2026-10-20: "TikTok lives off quickness", overlays-only is boring
const ENGINE_DENSITY = '- Density: TikTok pace. About one graphic every 4-5 s: 7-9 moments for a 30-45 s clip. ONLY two kinds (Ben, 2026-10-21): half-screen graphics in the BOTTOM half (place "bottom") and 1-2 full-screen cutaways (place "full") for the biggest beats. No overlays, no top half, no split. Never two at once; keep at least 0.4 s between them. Each must still add something (a name, a number, a comparison, the twist), never decoration.';
// test (Ben, 2026-10-22, after Lucas' Hanning edit): photos where a motion graphic would be too much (project broll: "photos")
const PHOTO_DENSITY = '- Density and choice (Ben, 2026-10-22, like Lucas\' BTA edits): calmer than before. About 5-7 moments for a 30-45 s clip, at least 3 s apart. MOTION GRAPHICS: at most 3, and only where they show what a photo cannot: a number or sum that was said, a comparison, a list, a process or timeline, a ranking. PHOTOS ("photo" template, full screen, place "full", 1.5-2.5 s): 3-4 of them, for everything that is a person, club, place, event, trophy or thing the speaker talks about, and also the guest himself in another setting (on the sideline, at a match, with a trophy: e.g. "Bob Hanning Füchse Berlin Seitenlinie") when he talks about himself, his career or his decisions. A graphic that would only illustrate (an icon, a card with a phrase, a poster of words) is too much: use a photo there or nothing. Never two photos less than 4 s apart. Graphics: half-screen in the BOTTOM half or full screen as before. No overlays.';
const rulesFor = P => !P?.engine ? RULES : RULES.replace(/- Density:[^\n]*\n/, (P.broll === 'photos' ? PHOTO_DENSITY : ENGINE_DENSITY) + '\n');
const ALT_JSON = `"alternatives":[{"template":"...","place":"bottom|top|full","content":{...},"facts":[{"text":"...","source":"https://..."}],"reason":"..."}]`;
const OUT = `{"start":0.0,"end":0.0,"template":"...","place":"bottom|top|full","content":{...},"facts":[{"text":"...","source":"https://..."}],"reason":"one short sentence why",${ALT_JSON}}`;

// image searches of a moment AND its alternatives (so their previews show real pictures)
const resolveAll = (dir, ms) => resolvePlanImages(dir, ms.flatMap(m => [m, ...(m.alternatives || [])]), k => TEMPLATES[k]?.fields);

export async function planVideo(dir, update, note = '', tr = null) {
  const P = await readJSON(join(dir, 'project.json'));
  const prompt = `You are a senior motion designer on ${teamOf(P)}, planning motion-graphics B-roll for one ${brandOf(P) ? 'clip' : 'podcast clip'} on TikTok. The goal: more retention and more shares, while it still feels like ${feelOf(P)}. Study the material, then return the plan.

${await context(dir)}

${rulesFor(P)}

${ALT_RULES}
${note ? `\nBEN'S NOTE (follow it): ${note}\n` : ''}
OUTPUT: only JSON, no prose: {"moments":[${OUT}]}`;
  await tr?.start('plan');
  const r = await ask(dir, prompt);
  await tr?.done('plan');
  let ms = (r.moments || []).map(m => sanitizeMoment(m, P.duration)).filter(Boolean).sort((a, b) => a.start - b.start);
  // trim overlaps
  for (let i = 1; i < ms.length; i++) if (ms[i].start < ms[i - 1].end + 0.1) ms[i - 1].end = Math.max(ms[i - 1].start + 0.5, ms[i].start - 0.1);
  update?.({ step: 'Finding the images' });
  await tr?.start('images');
  await resolveAll(dir, ms);
  await tr?.done('images');
  await writeJSON(join(dir, 'plan.json'), { moments: ms, planned: new Date().toISOString() });
  return ms;
}

export async function redoMoment(dir, moment, note) {
  const P = await readJSON(join(dir, 'project.json'));
  const prompt = `You are a senior motion designer on ${teamOf(P)}. Redo ONE B-roll moment in a podcast clip.

${await context(dir)}

${rulesFor(P)}

CURRENT MOMENT:
${JSON.stringify(moment)}

BEN'S NOTE: ${note || 'Make it better: a stronger idea, better timing or a better template.'}
Keep roughly the same place in the video unless the note says otherwise. You may change the template and the placement.

${ALT_RULES}
OUTPUT: only JSON: {"moment":${OUT}}`;
  const r = await ask(dir, prompt);
  const m = sanitizeMoment({ alternatives: [], ...(r.moment || r), id: moment.id }, P.duration);
  if (!m) throw new Error('Claude returned an unusable moment');
  await resolveAll(dir, [m]);
  return m;
}

// alternatives for moments that are already planned (older projects, or moments added by hand)
export async function suggestAlternatives(dir, moments) {
  const P = await readJSON(join(dir, 'project.json'));
  const prompt = `You are a senior motion designer on ${teamOf(P)}. Ben has a B-roll plan for one podcast clip. For each moment below, suggest alternatives he can switch to.

${await context(dir)}

${rulesFor(P)}

${ALT_RULES}
You only need the contact sheets if you suggest "cards" (photo stills).

THE MOMENTS (keep their ids; don't change the main picks):
${JSON.stringify(moments.map(m => ({ id: m.id, start: m.start, end: m.end, template: m.template, place: m.place, content: m.content })))}

OUTPUT: only JSON: {"moments":[{"id":"...",${ALT_JSON}}]}`;
  const r = await ask(dir, prompt);
  const out = {};
  for (const x of r.moments || []) {
    const m = moments.find(m => m.id === x.id);
    if (m) out[m.id] = sanitizeMoment({ ...m, alternatives: x.alternatives || [] }, P.duration).alternatives;
  }
  await resolvePlanImages(dir, Object.values(out).flat(), k => TEMPLATES[k]?.fields);
  return out;
}

// Ben picked a graphic by hand: Claude writes its content for this moment and says if it doesn't fit.
// Same fact rules as the plan: anything not said is looked up and listed with a source, or left out.
export async function fillContent(dir, moment, template) {
  const P = await readJSON(join(dir, 'project.json'));
  const tr = await readJSON(join(dir, 'transcript.json'), { words: [] });
  const T = TEMPLATES[template];
  const said = w => tr.words.filter(x => x.e > moment.start - w && x.s < moment.end + w).map(x => x.w).join(' ');
  const sample = Object.fromEntries(Object.entries(T.sample || {}).map(([k, v]) => [k, T.fields[k]?.type === 'image' ? { q: '(a real name to search)', kind: v?.kind } : v]));
  const prompt = `Fill in the content for one motion graphic in a ${clipOf(P)}${P.guest ? `, ${brandOf(P) ? 'speaker' : 'guest'} ${P.guest}` : ''}${P.topic ? `, topic: ${P.topic}` : ''}.

What is said during the moment: "${said(0.3)}"
A bit more context around it: "${said(6)}"
The graphic: "${template}": ${T.use}
Its fields: ${JSON.stringify(T.fields)}
An example of filled content (for the format only, not the words): ${JSON.stringify(sample)}
The content before (another graphic): ${JSON.stringify(moment.content)}

Rules: the content comes from what is said DURING the moment (the wider context is only there so you understand it). On-screen text in the speaker's language (German: "2,5 Mio. €", decimal comma). Very short (phrases ≤ 20 characters). The captions already show the spoken words, so add meaning rather than repeating them.
Facts: words and numbers that were said need nothing. Anything NOT said (a title, a record, a fee, a year) may only appear if you check it with WebSearch first; list each as {"text","source"} in "facts". If you can't verify it, leave it out. Don't look anything up if the graphic doesn't need it.
Image fields: a search for a real name, e.g. {"q":"Diego Demme","kind":"person"}, never a URL; empty q if nothing fits.
Inside JSON strings never use the plain double quote character.
Then judge honestly whether this graphic fits what is said here (a money graphic with no amount, a comparison with nothing compared, a crest with no club named are poor fits).
OUTPUT: only JSON: {"content":{...},"facts":[],"fit":"good"|"poor","why":"if poor: one short sentence for Ben, in English"}`;
  const out = await run('claude', ['-p', '--output-format', 'json', '--model', 'sonnet', '--allowedTools', 'WebSearch,WebFetch'], { cwd: dir, input: prompt, timeout: 4 * 60 * 1000 });
  const env = JSON.parse(out);
  if (env.is_error) throw new Error(env.result || 'Claude returned an error');
  const r = extractJSON(env.result || '');
  const m = sanitizeMoment({ ...moment, template, content: r.content || {}, facts: r.facts || [], factsOk: false, alternatives: undefined }, P.duration);
  m.reason = r.fit === 'poor' ? `⚠ Not a great fit: ${String(r.why || 'nothing in what is said here really matches this graphic.')}` : 'Picked by you';
  await resolveAll(dir, [m]);
  return m;
}
