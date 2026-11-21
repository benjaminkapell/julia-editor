// Captions for raw clips: projects/<id>/captions.json, made from the transcript (shared/captions.mjs).
// Claude marks the keywords (numbers, names, the words that carry the point); Ben edits text, timing,
// keywords and the look on the review page. The render pass draws the captions layer frame by frame.
import { mkdir, rm, link, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { run, readJSON, writeJSON } from './util.mjs';
import { brandOf } from './brands.mjs';
import { CAPTION_PRESETS, cleanStyle, cleanWords, captionGroups, captionStyle, joinPieces } from '../shared/captions.mjs';

// which cut the caption timings belong to (engine clips: the timeline in edit.json; null for uploads, which never change)
export async function cutStamp(dir) {
  const e = await readJSON(join(dir, 'edit.json'), null);
  return e?.timeline ? createHash('sha1').update(JSON.stringify(e.timeline)).digest('hex').slice(0, 12) : null;
}

export async function getCaptions(dir) {
  const have = await readJSON(join(dir, 'captions.json'));
  // captions from before the stamp (2026-10-24) belong to the cut they were made with: stamp them with it once
  if (have && have.cut === undefined) { have.cut = await cutStamp(dir); await writeJSON(join(dir, 'captions.json'), have); }
  if (have) return have;
  const P = await readJSON(join(dir, 'project.json'), {});
  const tr = await readJSON(join(dir, 'transcript.json'), { words: [] });
  const c = { on: P.captionsMode === 'add', preset: P.engine?.captions || brandOf(P)?.captions || 'julia', style: {}, words: cleanWords(joinPieces(tr.words || [])), keywords: 'todo', cut: await cutStamp(dir) };
  if (tr.words?.length) await writeJSON(join(dir, 'captions.json'), c);
  return c;
}

export async function saveCaptions(dir, b) {
  const c = await getCaptions(dir);
  if (typeof b.on === 'boolean') c.on = b.on;
  if (CAPTION_PRESETS[b.preset]) { if (b.preset !== c.preset) c.style = {}; c.preset = b.preset; }
  if (b.style) c.style = cleanStyle(b.style);
  if (Array.isArray(b.words)) {
    // words timed for an older cut never overwrite the new ones (Ben 2026-10-24: a page left open while the clip was cut
    // again saved its captions back, and they ran up to 5 s ahead of the video)
    const now = await cutStamp(dir);
    if (now && b.cut !== now) throw Object.assign(new Error('This clip was cut again since the page was opened. Reload it (⌘R), then edit the captions.'), { code: 409 });
    c.words = cleanWords(b.words); c.cut = now;
  }
  await writeJSON(join(dir, 'captions.json'), c);
  return c;
}

// Claude marks the words worth highlighting: numbers, amounts, names, clubs, the one word that carries the point
export async function markKeywords(dir) {
  const c = await getCaptions(dir);
  if (!c.words.length) return c;
  const P = await readJSON(join(dir, 'project.json'), {});
  const list = c.words.map((w, i) => `${i}:${w.w}`).join(' ');
  const prompt = `These are the spoken words of ${brandOf(P) ? `a German short-form clip by ${brandOf(P).name} (${brandOf(P).role})` : `a German sports-business podcast clip (Behind The Athletes${P.guest ? `, guest ${P.guest}` : ''})`}, numbered. They become TikTok captions. Pick the KEYWORDS to highlight: numbers and amounts (all words of "2,5 Millionen"), names of people, clubs, brands and places, and per sentence at most one word that carries the point (e.g. "abgelehnt", "Druck", "Weltrekord"). Never filler words. About 1 word in 8, never two keywords in a row unless they form one name or number.
Words: ${list}
Reply with ONLY JSON: {"keys":[indices]}`;
  const out = await run('claude', ['-p', '--output-format', 'json', '--model', 'sonnet'], { input: prompt, timeout: 3 * 60 * 1000 });
  const txt = JSON.parse(out).result || '';
  const keys = new Set((JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)).keys || []).map(Number));
  const fresh = await getCaptions(dir); // Ben may have edited meanwhile: only the keyword flags change
  if (fresh.words.length === c.words.length) fresh.words.forEach((w, i) => { if (keys.has(i)) w.k = 1; else delete w.k; });
  fresh.keywords = 'done';
  await writeJSON(join(dir, 'captions.json'), fresh);
  return fresh;
}

// the captions layer as a PNG sequence over the whole clip (transparent). Frames where nothing moves
// reuse the previous file (a hard link), so only changes and animations are really drawn.
export async function renderCaptions(dir, P, port, onFrac = () => {}) {
  const c = await getCaptions(dir);
  if (!c.on || !captionGroups(c.words, captionStyle(c)).length) return null;
  const out = join(dir, '.captions');
  await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
  const fps = P.fps, n = Math.ceil(P.duration * fps), H = Math.round(1080 * P.height / P.width);
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: H }, deviceScaleFactor: P.width / 1080 });
    page.on('pageerror', e => console.log('[captions]', e.message));
    await page.goto(`http://127.0.0.1:${port}/engine/scene.html?project=${P.id}&render&captions`);
    await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
    const layer = await page.$('#captions');
    let prevSig = undefined, prevFile = null;
    for (let f = 0; f < n; f++) {
      const file = join(out, `f_${String(f).padStart(6, '0')}.png`);
      const sig = await page.evaluate(t => window.captionsAt(t), f / fps);
      if (sig !== null && sig === prevSig && prevFile) await link(prevFile, file).catch(() => copyFile(prevFile, file));
      else { await layer.screenshot({ path: file, omitBackground: true }); prevFile = file; }
      prevSig = sig;
      if (f % 15 === 0) onFrac(f / n);
    }
  } finally { await browser.close(); }
  return join(out, 'f_%06d.png');
}
