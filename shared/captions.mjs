// Captions from the transcript (for raw clips; clips with burned-in captions keep theirs).
// Shared by the review page (editor, list), the scene engine (preview + render) and the server.
// projects/<id>/captions.json: { on, preset, style: {overrides}, words: [{ w, s, e, k?: 1 keyword, br?: 1 new caption starts here }] }

export const CAPTION_PRESETS = {
  julia: {
    // Julia Derndinger's clips (lib/brands.mjs): the BTA style, with her look's red instead of BTA green
    name: 'Julia style', blurb: 'White, bold, black contour, the spoken word lights up red, a few words at a time',
    font: 'Figtree', weight: 800, size: 64, color: '#FFFFFF', hi: '#FF3B3B', key: '#EB0000', keyLook: 'box', effect: 'outline', upper: false, anim: 'pop',
    mode: 'word', maxWords: 3, maxChars: 20, lines: 1,
  },
  dfc: {
    // testimonials in the Digital Founders Camp's colours (shared/styles.mjs dfc): the spoken word lights up sun yellow,
    // key words on a forest-green box
    // Julia's own pick (2026-12-20, set by Ben in the app on Michael Sack's clip): ALL CAPS, a soft shadow instead of the
    // black contour, the spoken word in bright green (was sun yellow #E6D04D, outline, mixed case)
    name: 'DFC style', blurb: 'White, bold, ALL CAPS, soft shadow, the spoken word lights up green, key words on green',
    font: 'Figtree', weight: 800, size: 64, color: '#FFFFFF', hi: '#00F900', key: '#305B2F', keyLook: 'box', effect: 'shadow', upper: true, anim: 'pop',
    mode: 'word', maxWords: 3, maxChars: 20, lines: 1,
  },
  karaoke: {
    name: 'Karaoke line', blurb: 'A whole line stays, each word fills red as it is spoken',
    font: 'Figtree', weight: 800, size: 54, color: '#FFFFFF', hi: '#FF3B3B', key: '#EB0000', keyLook: 'bigger', effect: 'shadow', upper: false, anim: 'fade',
    mode: 'fill', maxWords: 7, maxChars: 30, lines: 1,
  },
  subtle: {
    name: 'Subtle subtitles', blurb: 'Calm, one or two lines on a soft box',
    font: 'Figtree', weight: 600, size: 42, color: '#FFFFFF', hi: '#FFFFFF', key: '#FF6B6B', keyLook: 'color', effect: 'box', upper: false, anim: 'fade',
    mode: 'none', maxWords: 14, maxChars: 64, lines: 2,
  },
};
export const CAPTION_FONTS = ['Figtree', 'Inter', 'Inter Tight', 'Bebas Neue', 'Anton', 'Oswald', 'Archivo Black'];
export const VARIABLE_FONTS = new Set(['Figtree', 'Inter', 'Inter Tight', 'Oswald']);
export const CAPTION_ANIMS = { pop: 'Pop', slide: 'Slide up', fade: 'Fade', typewriter: 'Word by word', none: 'None (cut)' };
export const CAPTION_EFFECTS = { shadow: 'Shadow', outline: 'Outline', box: 'Box', none: 'None' };
export const KEY_LOOKS = { box: 'Box', color: 'Colour', bigger: 'Colour + bigger', italic: 'Colour + italic' };

export const captionStyle = c => ({ ...CAPTION_PRESETS[c?.preset] || CAPTION_PRESETS.julia, ...(c?.style || {}) });

// what the user may override (and how to clean it)
export function cleanStyle(s = {}) {
  const o = {};
  if (CAPTION_FONTS.includes(s.font)) o.font = s.font;
  if ([400, 500, 600, 700, 800, 900].includes(+s.weight)) o.weight = +s.weight;
  if (+s.size >= 24 && +s.size <= 120) o.size = Math.round(+s.size);
  for (const k of ['color', 'hi', 'key']) if (/^#[0-9a-f]{6}$/i.test(s[k] || '')) o[k] = s[k].toUpperCase();
  if (KEY_LOOKS[s.keyLook]) o.keyLook = s.keyLook;
  if (CAPTION_EFFECTS[s.effect]) o.effect = s.effect;
  if (typeof s.upper === 'boolean') o.upper = s.upper;
  if (CAPTION_ANIMS[s.anim]) o.anim = s.anim;
  return o;
}

export function cleanWords(words = []) {
  return words.map(w => ({ w: String(w.w ?? '').trim().slice(0, 60), s: +(+w.s || 0).toFixed(3), e: +(+w.e || 0).toFixed(3), ...(w.k ? { k: 1 } : {}), ...(w.br ? { br: 1 } : {}) }))
    .filter(w => w.w && w.e >= w.s).sort((a, b) => a.s - b.s);
}

// Whisper splits compounds and numbers into pieces ("Arbeiter" "-Mentalität", "500" ".000", "1" ",6"):
// glue a piece that starts with - , . or ' onto the word before it
export function joinPieces(words = []) {
  const out = [];
  for (const w of words) {
    const t = String(w.w ?? '').trim();
    const prev = out[out.length - 1];
    if (prev && /^[-,.'’][\p{L}\p{N}]/u.test(t) && w.s - prev.e < 0.4) { prev.w += t; prev.e = w.e; continue; }
    out.push({ ...w, w: t });
  }
  return out;
}

// words -> captions on screen: [{ i0, i1 (inclusive), s, e }]. A new caption starts on a manual break,
// after a sentence ends, after a pause, or when the style's word / character budget is full.
// a hook title under the face (Ben, 2026-10-21) stands where the captions go: they start when it ends,
// like on the big clip pages. Returns that time (0 = captions from the start).
export function hookEnd(plan) {
  const m = (plan?.moments || []).find(m => m.approved && m.template === 'title' && m.content?.look && m.content.look !== 'classic' && (m.content.pos || 'chest') !== 'top');
  return m ? +m.end || 0 : 0;
}
// the other title cards under the face (the calls to action, Ben 2026-11-01: a comment question in the middle, the
// DM keyword before the outro): the captions pause while one is on screen, as they wait for the hook. [{s, e}]
export function titleGaps(plan) {
  const from = hookEnd(plan);
  return (plan?.moments || []).filter(m => m.approved && (m.template === 'cta' || m.template === 'nametag' || (m.template === 'title' && m.content?.look && m.content.look !== 'classic'
    && (m.content.pos || 'chest') !== 'top' && +m.start >= from))).map(m => ({ s: +m.start, e: +m.end }));
}
// caption groups outside those gaps: one that runs into a gap ends at it, one that runs out of it starts after it
export const outsideGaps = (groups, gaps = []) => !gaps.length ? groups : groups.flatMap(G => {
  let parts = [{ ...G }];
  for (const g of gaps) parts = parts.flatMap(P => P.e <= g.s || P.s >= g.e ? [P] : [{ ...P, e: g.s }, { ...P, s: g.e }].filter(x => x.e - x.s >= 0.15));
  return parts;
});
// caption groups from `from` on: earlier ones dropped, one running across `from` starts there
export const afterHook = (groups, from) => !from ? groups : groups.filter(G => G.e - Math.max(G.s, from) >= 0.15).map(G => ({ ...G, s: Math.max(G.s, from) }));

export function captionGroups(words, style) {
  const groups = [];
  let cur = null;
  for (let i = 0; i < words.length; i++) {
    const w = words[i], prev = words[i - 1];
    const chars = cur ? words.slice(cur.i0, i).reduce((a, x) => a + x.w.length + 1, 0) : 0;
    const split = !cur || w.br || (prev && w.s - prev.e > 0.6) || (prev && /[.!?…]["“”»]?$/.test(prev.w))
      || i - cur.i0 >= style.maxWords || chars + w.w.length > style.maxChars;
    if (split) { cur = { i0: i, i1: i }; groups.push(cur); } else cur.i1 = i;
  }
  for (let g = 0; g < groups.length; g++) {
    const G = groups[g], next = groups[g + 1];
    G.s = words[G.i0].s;
    // hold briefly after the last word, never over the next caption. TikTok pace (Ben, 2026-10-21): a caption that
    // stays while the speaker is silent looks wrong, so 0.25 s, and only pauses under 0.3 s are bridged (no flicker)
    const end = words[G.i1].e + 0.25;
    G.e = next ? Math.min(end, words[next.i0].s) : end;
    if (next && words[next.i0].s - words[G.i1].e < 0.3) G.e = words[next.i0].s;
    G.e = Math.max(G.e, G.s + 0.3);
  }
  return groups;
}

// the caption band at time t (engine clips: on the seam while a half-screen graphic runs or in the split, under the
// face in close-ups). Half-screen bands come first in the list, so they win. The band follows the picture: a caption
// that starts during a half-screen graphic and runs on into the close-up moves down with it, instead of sitting on the
// speaker's face (or, in CapCut, on the graphic).
export function bandAt(bands, t) {
  return bands.find(b => t >= b.s && t < b.e) || bands[bands.length - 1];
}

// a caption [s, e] cut where its band changes: [{s, e, y}]; slivers under 0.15 s join their neighbour
export function bandPieces(bands, s, e) {
  const cuts = [...new Set(bands.flatMap(b => [b.s, b.e]).filter(t => t > s + 0.15 && t < e - 0.15))].sort((x, y) => x - y);
  const edges = [s, ...cuts, e], out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const y = bandAt(bands, (edges[i] + edges[i + 1]) / 2).y;
    if (out.length && out[out.length - 1].y === y) out[out.length - 1].e = edges[i + 1];
    else out.push({ s: edges[i], e: edges[i + 1], y });
  }
  return out;
}
