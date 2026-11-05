// Posting kit: what helps a BTA clip get found on TikTok once it's out (from the B-roll Studio's lib/posting.mjs,
// for BTA: German, the guest's name as the strongest search lever, BTA's voice as "wir"). TikTok reads what is said,
// the text on screen, the caption + hashtags and the cover; the file's own metadata is dropped on upload.
//  writePost(): runs on its own after a clip is prepared and after every plan. Claude (haiku) names a few search
//    seeds, TikTok's own German search suggestions for them (what people actually type, most popular first) come
//    back, and Claude (sonnet) picks the phrase to aim for and writes the caption, hashtags, a comment to pin and
//    the cover title. The Clip Alert search terms, the clip's trending term and Creator Search Insights
//    screenshots / pasted terms are extra input; none of it is required.
//  makeCover(): a 1080 x 1920 cover: a frame of the clip with the guest big, the title on the look's band,
//    kept inside the 3:4 middle that TikTok's profile grid shows and away from the face.
// State lives in projects/<id>/post.json, screenshots in projects/<id>/insights/, the cover in cover.png.
import { join } from 'node:path';
import { readdir, rm, rename } from 'node:fs/promises';
import { chromium } from 'playwright';
import { run, readJSON, writeJSON } from './util.mjs';
import { getTerms } from './clipalert.mjs';
import { STYLES, FONTS, DEFAULT_STYLE } from '../shared/styles.mjs';
import { keywordFor } from './keywords.mjs';

export const insightFiles = async dir => (await readdir(join(dir, 'insights')).catch(() => [])).filter(f => /\.(png|jpe?g|webp|heic)$/i.test(f)).sort();

const BROWSER_UA = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/141 Safari/537.36';
// without these TikTok answers half in English ("soccer referee salary" for "gehalt fußballprofi")
const DE = '&app_language=de-DE&region=DE&priority_region=DE';
const SUGGEST = process.env.BTA_SUGGEST_URL || 'https://www.tiktok.com/api/search/general/sug/'; // env: to test a broken endpoint

// TikTok's search box suggestions for a few seeds (no login needed); order = TikTok's own ranking.
// Unofficial: when it breaks, the kit is written without them.
async function tiktokSuggestions(seeds) {
  const lists = await Promise.all(seeds.map(async q => {
    const r = await fetch(`${SUGGEST}?keyword=${encodeURIComponent(q)}&aid=1988${DE}`, { headers: { 'user-agent': BROWSER_UA }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    return { seed: q, sug: (j?.sug_list || []).map(x => String(x.content || '').trim()).filter(Boolean).slice(0, 8) };
  }));
  return lists.filter(l => l.sug.length);
}

// a cover line cut to its length at a word, never in the middle of "Nr. 1" or after a little word (Ben 2026-11-05: the
// cover read „Was verdient die deutsche Nr.“)
const fitWords = (t, n) => {
  t = t.trim();
  if (t.length <= n) return t;
  let w = t.slice(0, n + 1).split(/\s+/).slice(0, -1);
  while (w.length > 1 && /^(nr\.?|no\.?|platz|top|rang|der|die|das|den|dem|im|in|am|und|mit|für|von|zu|so|wie|€|\$)$/i.test(w.at(-1))) w.pop();
  return w.join(' ');
};
const askJSON = async (model, prompt, opts = {}) => {
  const env = JSON.parse(await run('claude', ['-p', '--output-format', 'json', '--model', model, ...(opts.args || [])], { cwd: opts.cwd, input: prompt, timeout: opts.timeout || 2 * 60 * 1000 }));
  if (env.is_error) throw new Error(env.result || 'Claude returned an error');
  const r = env.result || '', a = r.indexOf('{');
  if (a < 0) throw new Error('Claude did not return JSON');
  return JSON.parse(r.slice(a, r.lastIndexOf('}') + 1));
};

// people search BTA clips by the guest's name: every seed list starts there
async function searchSeeds(said, who) {
  const prompt = `Ein kurzer TikTok-Clip aus dem Podcast „Behind The Athletes“. Was würden Leute in die TikTok-Suche tippen, um so einen Clip zu finden? Gib 6 kurze Seeds (2–3 Wörter, kleingeschrieben, deutsch; englisch nur, wenn der Clip es hergibt), von breit nach speziell. Der Name des Gasts ist der stärkste Suchbegriff: mindestens 3 Seeds enthalten ihn (oder seinen Nachnamen bzw. die bekannte Person, um die es geht), die anderen das Thema (Gehalt, Karriere, Training, Mindset, Verein, Transfer …), z. B. "jogi löw", "jogi löw interview", "gehalt fußballprofi".
${who}
Gesagt: "${said.slice(0, 1500)}"
OUTPUT: nur JSON: {"seeds":["..."]}`;
  try { return ((await askJSON('haiku', prompt)).seeds || []).map(x => String(x).toLowerCase().trim()).filter(Boolean).slice(0, 8); }
  catch (e) { console.log('[post] seeds', e.message.slice(0, 200)); return []; }
}

export async function writePost(dir, { terms = '' } = {}) {
  const P = await readJSON(join(dir, 'project.json'));
  const tr = await readJSON(join(dir, 'transcript.json'), { words: [] });
  const shots = (await insightFiles(dir)).map(f => join(dir, 'insights', f));
  const said = (tr.words || []).map(w => w.w).join(' ');
  const E = P.engine || {};
  const guest = P.guest || E.speaker || '';
  const who = [guest && `Gast: ${guest}${E.speaker_role ? ` (${E.speaker_role})` : ''}`, (E.episode_title || P.topic) && `Folge: ${E.episode_title || P.topic}`].filter(Boolean).join('\n');
  const hook = P.hook?.text || '';
  // the Clip Alert's search terms (from Creator Search Insights) and the term this clip was found for
  const alertTerms = [...new Set([E.term, ...(await getTerms().catch(() => []))].filter(Boolean))];
  const suggestions = await tiktokSuggestions(await searchSeeds(said, who));
  const pasted = terms.trim();
  // the calls to action in the clip (lib/clipmaker.mjs starterMoments) come back in the caption, and the week series
  const kw = guest ? await keywordFor(guest) : '';
  const question = P.cta?.question || '';
  const weekLine = P.week?.part ? `Teil ${P.week.part} unserer Woche mit ${P.week.guest}` : '';
  const prompt = `Du hilfst dem Podcast „Behind The Athletes“ (BTA, Sport-Business-Podcast von Mark A. Hartmann: wir zeigen die 95 % hinter den 5 % Erfolg), dass dieser neue TikTok-Clip in der TikTok-Suche gefunden wird. TikTok rankt Suchergebnisse nach dem, was gesagt wird, dem Text im Bild, Caption + Hashtags und dem Cover.

DER CLIP (${Math.round(P.duration || 0)} s, Deutsch):
${who}
Gesagt: "${said}"
${hook ? `Text im Bild am Anfang (Hook-Titel): ${hook}\n` : ''}
${suggestions.length ? `TIKTOK-SUCHVORSCHLÄGE (was TikToks Suchfeld beim Tippen vorschlägt; echte Suchen, die beliebtesten zuerst. Achtung: enthält Account-Namen und Memes, die ignorierst du):
${suggestions.map(l => `- "${l.seed}" → ${l.sug.map(x => `"${x}"`).join(', ')}`).join('\n')}
` : ''}${alertTerms.length || shots.length || pasted ? `CREATOR SEARCH INSIGHTS (was Leute gerade suchen; „Content gap“ = oft gesucht, wenige Videos: die besten Ziele, wenn sie zum Clip passen):
${alertTerms.length ? `Begriffe aus BTAs Clip-Alert-Liste (nur nehmen, wenn einer wirklich zum Clip passt): ${alertTerms.join(', ')}\n` : ''}${shots.length ? `Öffne jeden Screenshot mit dem Read-Tool:\n${shots.join('\n')}\n` : ''}${pasted ? `Eingefügte Begriffe: ${pasted}\n` : ''}` : ''}${suggestions.length ? '' : 'Wähle die Phrase, die Leute am wahrscheinlichsten in die TikTok-Suche tippen, um diesen Clip zu finden.\n'}
SCHREIBE (auf Deutsch, in BTAs Stimme als „wir“: klar, hochwertig, neugierig machend, kein Clickbait-Geschrei):
- "phrase": die EINE Suchphrase, kleingeschrieben, genau wie getippt (aus den Vorschlägen/Insights, wenn eine passt), und wahr zum Clip. Der Name des Gasts ist der stärkste Hebel. Content gap bevorzugen, sonst den beliebtesten passenden Vorschlag. Dazu "alternates": 2 weitere Phrasen.
- "caption": Zeile 1 beginnt fast wortgleich mit der Phrase (Groß-/Kleinschreibung natürlich, wie in einem Satz). Dann der Gast mit vollem Namen und Rolle („Rolle Name über Thema“) und 1–3 Kernpunkte, scanbar; jeder Name, nach dem man suchen könnte, ausgeschrieben. Wenn Mark (der Host) im Clip fragt oder etwas sagt, nenn ihn beim Namen („Mark fragt …“), er ist das Gesicht von BTA.${weekLine ? ` Erwähne kurz: „${weekLine}“.` : ''} Dann ${question ? `genau diese Frage (sie steht auch im Video): „${question}“` : 'eine Frage, bei der man Stellung beziehen kann (zustimmen/widersprechen, eigene Erfahrung, ein Ranking), keine reine Ankündigung der Folge'}.${kw ? ` Letzte Zeile wörtlich: „Ganze Folge mit ${guest}: schreib uns ${kw} per DM.“` : ''} Max. 600 Zeichen. Emojis nur, wo sie das Scannen erleichtern.
- "hashtags": 4–6, kleingeschrieben, ohne "#", spezifisch: Gastname, Sportart, Verein/Liga, Thema. Kein #fyp, #viral, #foryou.
- "comment": ein Kommentar, den wir unter dem Clip anpinnen und der Antworten auslöst: eine zweite, andere Meinungsfrage zur Aussage (nicht dieselbe wie in der Caption), gern zugespitzt, damit Leute widersprechen (ohne Link).
- "cover": {"title": die Phrase als knackiger Cover-Titel (max. 30 Zeichen), "sub": kurze Zeile, z. B. der Gastname, oder leer}.
- "why": ein kurzer Satz, warum diese Phrase; sag ehrlich, ob sie so in den Vorschlägen/Insights steht oder deine Schätzung ist.
In JSON-Strings keine geraden Anführungszeichen, stattdessen „…“.
OUTPUT: nur JSON: {"phrase":"","alternates":[],"caption":"","hashtags":[],"comment":"","cover":{"title":"","sub":""},"why":""}`;
  const j = await askJSON('sonnet', prompt, { cwd: dir, args: ['--allowedTools', 'Read', '--add-dir', dir], timeout: 6 * 60 * 1000 });
  const old = await readJSON(join(dir, 'post.json'), {});
  const post = {
    phrase: String(j.phrase || ''), alternates: (j.alternates || []).map(String).slice(0, 3), why: String(j.why || ''),
    caption: String(j.caption || ''), hashtags: (j.hashtags || []).map(h => String(h).replace(/^#/, '').trim().toLowerCase()).filter(h => h && !/^(fyp|foryou|foryoupage|viral|fy)$/.test(h)).slice(0, 8),
    comment: String(j.comment || ''), terms, suggestions: suggestions.flatMap(l => l.sug).filter((x, i, a) => a.indexOf(x) === i).slice(0, 12),
    cover: { title: fitWords(String(j.cover?.title || j.phrase || ''), 40), sub: fitWords(String(j.cover?.sub || ''), 30), t: old.cover?.t ?? await coverTime(dir, P) },
    made: new Date().toISOString(),
  };
  await writeJSON(join(dir, 'post.json'), post);
  return post;
}

// a calm frame in the first seconds with the guest's face big and centred (in a stacked wide shot the guest is
// on top: a face in the upper part counts more than one lower down). Not while a half or full-screen graphic is
// planned: there the clip frames the speaker into the free half and leaves the rest empty for the graphic.
async function coverTime(dir, P) {
  const faces = await readJSON(join(dir, 'faces.json'), []), fps = P.faceFps || 4;
  const busy = (await readJSON(join(dir, 'plan.json'), { moments: [] })).moments.filter(m => m.approved !== false && m.type && m.type !== 'overlay');
  let best = 1, score = -1;
  for (let i = Math.round(0.5 * fps); i < Math.min(faces.length, 8 * fps); i++) {
    const t = faces[i].t ?? i / fps;
    if (busy.some(m => t > m.start - 0.4 && t < m.end + 0.4)) continue;
    const f = [...(faces[i].faces || [])].sort((a, b) => b.h - a.h)[0];
    if (!f) continue;
    const s = f.h - Math.abs(f.x + f.w / 2 - 0.5) * 0.5 - Math.max(0, f.y + f.h / 2 - 0.6) * 0.3;
    if (s > score) { score = s; best = t; }
  }
  return +(+best).toFixed(2);
}

export async function makeCover(dir, port, post) {
  const P = await readJSON(join(dir, 'project.json'));
  const S = STYLES[P.style] || STYLES[DEFAULT_STYLE];
  const t = Math.max(0, Math.min((P.duration || 1) - 0.1, Number(post.cover?.t) || 0));
  const W = 1080, H = Math.round(W * (P.height || 1920) / (P.width || 1080));
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(3), '-i', join(dir, 'source.mp4'), '-frames:v', '1', '-q:v', '2', join(dir, 'cover-frame.jpg')]);
  // the title goes where the face isn't: under it when the face is high, above it otherwise; always inside the
  // 3:4 middle the profile grid shows (12.5 % off the top and the bottom)
  const faces = await readJSON(join(dir, 'faces.json'), []);
  const near = faces.reduce((a, f) => Math.abs((f.t ?? 0) - t) < Math.abs((a?.t ?? 1e9) - t) ? f : a, null);
  const f = [...(near?.faces || [])].sort((a, b) => b.h - a.h)[0];
  const below = (f ? f.y + f.h / 2 : 0.4) < 0.5;
  const title = String(post.cover?.title || '').toUpperCase(), sub = String(post.cover?.sub || '').toUpperCase();
  const fonts = Object.entries(FONTS).map(([n, x]) => `@font-face{font-family:"${n}";src:url(/assets/fonts/${x.file}) format("truetype");font-weight:${x.weight};}`).join('');
  const html = `<style>${fonts}
    body{margin:0;width:${W}px;height:${H}px;position:relative;overflow:hidden;background:#000}
    .bg{position:absolute;inset:0;background:url(/projects/${P.id}/cover-frame.jpg?v=${Date.now()}) center/cover}
    .shade{position:absolute;left:0;right:0;height:50%;${below ? 'bottom:0;background:linear-gradient(0deg,rgba(0,0,0,.45),rgba(0,0,0,0))' : 'top:0;background:linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,0))'}}
    .block{position:absolute;left:70px;right:70px;${below ? `bottom:${Math.round(H * 0.135)}px` : `top:${Math.round(H * 0.16)}px`};display:flex;flex-direction:column;align-items:flex-start;gap:10px}
    .l{font-family:"${S.cond.font}";font-weight:${S.cond.weight};color:${S.onBand};background:${S.band};padding:.06em .2em 0;line-height:1.02;letter-spacing:${S.cond.ls ?? 0.01}em;white-space:nowrap}
    .s{font-family:"${S.cond.font}";font-weight:${S.cond.weight};color:${S.ink};background:${S.bg};padding:.08em .3em 0;line-height:1.05;font-size:72px;margin-top:8px}
  </style><div class="bg"></div><div class="shade"></div><div class="block" id="b"></div>
  <script>
  window.layout = async () => {
    await document.fonts.load('${S.cond.weight} 100px "${S.cond.font}"');
    const words = ${JSON.stringify(title)}.split(/\\s+/).filter(Boolean), b = document.getElementById('b'), maxW = ${W - 140};
    const m = document.createElement('canvas').getContext('2d');
    const width = (s, fs) => { m.font = '${S.cond.weight} ' + fs + 'px "${S.cond.font}"'; return m.measureText(s).width + fs * 0.4; };
    let lines = [], fs = 210;
    for (; fs >= 90; fs -= 6) {
      lines = []; let cur = '';
      for (const w of words) { const n = cur ? cur + ' ' + w : w; if (!cur || width(n, fs) <= maxW) cur = n; else { lines.push(cur); cur = w; } }
      if (cur) lines.push(cur);
      if (lines.length <= 3 && lines.every(l => width(l, fs) <= maxW)) break;
    }
    for (const l of lines) { const d = document.createElement('div'); d.className = 'l'; d.style.fontSize = fs + 'px'; d.textContent = l; b.appendChild(d); }
    ${sub ? `const s = document.createElement('div'); s.className = 's'; s.textContent = ${JSON.stringify(sub)}; b.appendChild(s);` : ''}
  };
  </script>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    // same origin as the server, so the fonts and the frame load (setContent keeps the page's origin)
    await page.goto(`http://127.0.0.1:${port}/assets/fonts/`).catch(() => {});
    await page.setContent(html);
    await page.evaluate(() => window.layout());
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => { const i = new Image(); i.src = getComputedStyle(document.querySelector('.bg')).backgroundImage.slice(5, -2); return i.complete; }, null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, 'cover.tmp.png') });
    await rename(join(dir, 'cover.tmp.png'), join(dir, 'cover.png'));
  } finally { await browser.close(); await rm(join(dir, 'cover-frame.jpg'), { force: true }); }
  return { ...post, coverAt: Date.now() };
}
