// What a BTA clip looks like, from the face track and the on-screen text:
//  - stacked split (guest on top, host below) or a single camera
//  - where the burned-in captions sit (they change every few words, centred)
//  - the wordmark and the subscribe pill (static / brand text, overlays keep clear)
//  - the two half-screen regions a "half" graphic may use (fractions of the frame height)
const WORDMARK = /^(behind|the|athletes|bta)$/i;
const PROMO = /thebtapod|subscribe|abonnieren|jetzt live|youtube|spotify/i;

const pct = (arr, p) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))]; };

// own = BTA Studio adds the captions (raw clip): their band is reserved where our captions go
export function analyzeLayout(faces, text, own = false) {
  // stacked: a face in each half for a good share of the clip
  let both = 0, n = 0;
  for (const f of faces) {
    const fs = (f.faces || []).filter(b => b.h > 0.04);
    if (!fs.length) continue;
    n++;
    if (fs.some(b => b.y + b.h / 2 < 0.5) && fs.some(b => b.y + b.h / 2 > 0.5)) both++;
  }
  const stacked = n > 0 && both / n > 0.3;

  // captions: centred text that is new compared with the sample before (static scene text like a
  // jersey name never counts); the band is the cluster around the most common height
  const ys = [];
  let wordmark = null;
  const promo = [];
  let prevTexts = new Set();
  for (const r of text) {
    const now = new Set();
    for (const b of r.boxes || []) {
      const t = b.text.trim();
      if (b.x > 0.5 && b.y < 0.25 && WORDMARK.test(t.replace(/[^\w]/g, ''))) {
        const x1 = Math.max(wordmark ? wordmark.x + wordmark.w : 0, b.x + b.w), y1 = Math.max(wordmark ? wordmark.y + wordmark.h : 0, b.y + b.h);
        wordmark = { x: Math.min(wordmark?.x ?? 1, b.x), y: Math.min(wordmark?.y ?? 1, b.y) };
        wordmark.w = x1 - wordmark.x; wordmark.h = y1 - wordmark.y;
        continue;
      }
      if (PROMO.test(t)) { if (promo[promo.length - 1] !== r.t) promo.push(r.t); continue; }
      now.add(t);
      if (Math.abs(b.x + b.w / 2 - 0.5) < 0.22 && b.w < 0.95 && b.h > 0.015 && !prevTexts.has(t)) ys.push(b);
    }
    prevTexts = now;
  }
  let caption = null;
  if (own) caption = stacked ? { top: 0.452, bottom: 0.548 } : { top: 0.675, bottom: 0.775 }; // on the seam / under the speaker, above TikTok's overlay
  else if (ys.length >= 3) {
    const bins = new Map();
    for (const b of ys) { const k = Math.round((b.y + b.h / 2) * 50); bins.set(k, (bins.get(k) || 0) + 1); }
    const mode = [...bins.entries()].sort((a, b) => b[1] - a[1])[0][0] / 50;
    const band = ys.filter(b => Math.abs(b.y + b.h / 2 - mode) < 0.06);
    caption = { top: +(pct(band.map(b => b.y), 0.05) - 0.012).toFixed(3), bottom: +(pct(band.map(b => b.y + b.h), 0.95) + 0.012).toFixed(3) };
  }

  // the halves
  const seam = 0.5;
  let top = { y0: 0, y1: seam }, bottom = { y0: seam, y1: 1 };
  if (stacked) {
    // split at the seam, minus the caption band where it sits on the seam
    if (caption) {
      if (caption.top < seam + 0.12) top.y1 = Math.min(seam, caption.top - 0.008);
      if (caption.bottom > seam - 0.12) bottom.y0 = Math.max(seam, caption.bottom + 0.008);
      // too thin to be useful: give the half back and let the captions be covered there
      if (top.y1 - top.y0 < 0.3) top = { y0: 0, y1: seam };
      if (bottom.y1 - bottom.y0 < 0.3) bottom = { y0: seam, y1: 1 };
    }
  } else {
    // one camera: the speaker's face is in the upper part. "bottom" = the biggest free band under the
    // face (below or above the captions); "top" = above the face if there's room, else the same as bottom
    const fb = pct(faces.flatMap(f => (f.faces || []).filter(b => b.h > 0.04).map(b => b.y + b.h)), 0.8) ?? 0.45;
    const ft = pct(faces.flatMap(f => (f.faces || []).filter(b => b.h > 0.04).map(b => b.y)), 0.2) ?? 0.15;
    const below = Math.max(fb + 0.03, 0.4);
    const cands = caption ? [{ y0: Math.max(below, caption.bottom + 0.008), y1: 1 }, { y0: below, y1: caption.top - 0.008 }] : [{ y0: below, y1: 1 }];
    const best = cands.filter(c => c.y1 - c.y0 >= 0.25).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0))[0];
    bottom = best || { y0: Math.max(fb + 0.02, seam), y1: 1 };
    top = ft - 0.03 >= 0.25 ? { y0: 0, y1: ft - 0.03 } : { ...bottom };
  }
  if (wordmark) wordmark = Object.fromEntries(Object.entries(wordmark).map(([k, v]) => [k, +v.toFixed(3)]));
  const r3 = o => ({ y0: +o.y0.toFixed(3), y1: +o.y1.toFixed(3) });
  // subscribe-pill time spans, merged
  const promoSpans = [];
  for (const t of promo) { const l = promoSpans[promoSpans.length - 1]; if (l && t - l[1] <= 1.5) l[1] = t; else promoSpans.push([t, t]); }
  return { stacked, seam, caption, wordmark, regions: { top: r3(top), bottom: r3(bottom) }, promo: promoSpans };
}

// unique on-screen texts with their time spans (for the planner: the hook box, captions, scene text)
export function textTimeline(text, maxItems = 80) {
  const spans = [];
  for (const r of text) {
    const line = (r.boxes || []).filter(b => !(b.x > 0.5 && b.y < 0.25 && WORDMARK.test(b.text.replace(/[^\w]/g, '')))).sort((a, b) => a.y - b.y || a.x - b.x)
      .map(b => `${b.text} [y=${b.y.toFixed(2)}]`).join(' / ');
    const last = spans[spans.length - 1];
    if (last && last.text === line) last.e = r.t; else if (line) spans.push({ s: r.t, e: r.t, text: line });
  }
  return spans.slice(0, maxItems).map(s => `${s.s.toFixed(0)}-${s.e.toFixed(0)}s: ${s.text}`).join('\n');
}

// regions in a stage of height H, for the scene engine
export const regionPx = (layout, place, H) => {
  const r = layout?.regions?.[place];
  if (!r || place === 'full') return { top: 0, h: H };
  return { top: Math.round(r.y0 * H), h: Math.round((r.y1 - r.y0) * H) };
};
