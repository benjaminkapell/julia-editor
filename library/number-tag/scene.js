// Stat tag: a compact broadcast card. The green edge strikes first, the card springs open from it,
// the number rolls up digit by digit like a stadium counter, the label rises beside it; it wipes out behind the edge.
import { el, stage } from '/engine/src/util.js';
import { faceTools, textWidth, shadow, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');
// where the baseline and cap height sit for a font, so type can be optically centred on the card
const metrics = (font, sample = 'H') => {
  mc.font = font;
  const m = mc.measureText(sample);
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
};
// baseline offset of a line box `L` tall
const baseIn = (m, L) => (L - (m.asc + m.desc)) / 2 + m.asc;

// a long label reads better as two short lines stacked next to the number
function splitLabel(text, w) {
  if (text.length <= 12) return [text];
  let best = [text], bw = w(text);
  for (let i = 1; i < text.length - 1; i++) {
    let a, b;
    if (text[i] === ' ') { a = text.slice(0, i); b = text.slice(i + 1); }
    else if (text[i - 1] === '-') { a = text.slice(0, i); b = text.slice(i); }
    else continue;
    const m = Math.max(w(a), w(b));
    if (m < bw) { bw = m; best = [a, b]; }
  }
  return best;
}

export default function create(ctx) {
  const S = ctx.style, C = ctx.content, W = stage.W, H = stage.H, d = ctx.d;
  const u = clamp(H / 1150, 0.55, 1);
  const value = String(C.value ?? '').trim().toUpperCase() || '250';
  const label = String(C.label ?? '').trim().toUpperCase();

  // --- type
  const nf = S.cond.font, nw = S.cond.weight, nls = S.cond.ls;
  const lf = S.body.font, lw = 700, lls = 0.02;
  let fs = 236 * u, ls = Math.max(44, 58 * u);
  const numW = s => textWidth(value, s, nf, nw) + (value.length - 1) * nls * s;
  const labW = (t, s) => textWidth(t, s, lf, lw) + (t.length - 1) * lls * s;
  let lines = label ? splitLabel(label, t => labW(t, 100)) : [];
  // card: edge | pad | number | gap | rule | gap | label | pad
  const edge = Math.round(14 * u);
  const dims = () => {
    const padX = fs * 0.2, gap = fs * 0.17;
    const nW = numW(fs), lW = lines.length ? Math.max(...lines.map(t => labW(t, ls))) : 0;
    const w = edge + padX + nW + (lines.length ? gap * 2 + 3 + lW : 0) + padX * 1.15;
    return { padX, gap, nW, lW, w };
  };
  let D = dims();
  const maxW = 940;
  if (D.w > maxW) {
    // shrink the number first, then the label down to its readable floor
    const k = maxW / D.w;
    fs *= Math.max(0.55, k); ls = Math.max(44, ls * k); D = dims();
    if (D.w > maxW) { fs *= (maxW - (D.w - D.nW)) / D.nW; D = dims(); }
  }
  const nm = metrics(`${nw} ${fs}px "${nf}"`, '0');
  const lm = metrics(`${lw} ${ls}px "${lf}"`, 'H');
  const capN = nm.cap;
  const padY = fs * 0.24;
  const labH = lines.length ? lm.cap + (lines.length - 1) * ls * 1.12 : 0;
  const cardH = Math.round(Math.max(capN, labH) + padY * 2);
  const cardW = Math.round(D.w);

  // --- where it sits: free space clear of the face, inside TikTok's safe height
  const z = faceTools(ctx).zone(cardH + 60);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const cy = clamp(z.y, H * 0.08 + cardH / 2, safe - 30 - cardH / 2);
  const x0 = Math.round(W / 2 - cardW / 2), y0 = Math.round(cy - cardH / 2);

  // --- DOM
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', pointerEvents: 'none' });
  const tag = el('div', root, { position: 'absolute', left: x0 + 'px', top: y0 + 'px', width: cardW + 'px', height: cardH + 'px', transformOrigin: `0 50%`, willChange: 'transform' });
  const clip = el('div', tag, { position: 'absolute', inset: '0' });
  const card = el('div', clip, { position: 'absolute', inset: '0', background: S.bg, boxShadow: shadow, borderRadius: `0 ${6 * u}px ${6 * u}px 0` });
  const bar = el('div', tag, { position: 'absolute', left: '0', top: '0', width: edge + 'px', height: cardH + 'px', background: S.accent, transformOrigin: '0 50%', zIndex: 3 });

  // number: digits are vertical strips that roll up into place; other characters (",", ".", "€", "×") rise in
  const L = fs * 1.2, mask = 'linear-gradient(transparent 0, #000 16%, #000 84%, transparent 100%)';
  const capMid = baseIn(nm, L) - capN / 2;           // cap centre inside a line box
  const colTop = cardH / 2 - L / 2 + (L / 2 - capMid);
  const numBox = el('div', clip, { position: 'absolute', left: edge + D.padX + 'px', top: colTop + 'px', height: L + 'px', display: 'flex', fontFamily: `"${nf}"`, fontWeight: nw, fontSize: fs + 'px', color: S.ink, lineHeight: L + 'px', zIndex: 2 });
  const cols = [];
  const nDig = [...value].filter(c => /\d/.test(c)).length;
  let di = 0;
  for (const ch of value) {
    const isD = /\d/.test(ch);
    const cw = (isD ? textWidth('0', fs, nf, nw) : textWidth(ch, fs, nf, nw)) + nls * fs;
    const box = el('div', numBox, { position: 'relative', width: cw + 'px', height: L + 'px', overflow: 'hidden', WebkitMaskImage: mask, maskImage: mask });
    const inner = el('div', box, { position: 'absolute', left: '0', top: '0', width: cw + 'px', textAlign: 'center', whiteSpace: 'pre', willChange: 'transform' });
    if (isD) {
      // lower-order digits spin further, like a real counter
      const turns = Math.min(2, nDig - 1 - di) + 1;
      const strip = [' '];
      for (let k = 0; k < turns * 10; k++) strip.push(String(k % 10));
      for (let k = 0; k <= +ch; k++) strip.push(String(k));
      strip.forEach(s => { el('div', inner, { height: L + 'px' }).textContent = s; });
      cols.push({ inner, isD, end: strip.length - 1, i: di++ });
    } else {
      el('div', inner, { height: L + 'px' }).textContent = ch;
      cols.push({ inner, isD, i: -1 });
    }
  }

  // rule + label
  const lx = edge + D.padX + D.nW + D.gap;
  const rule = lines.length ? el('div', clip, { position: 'absolute', left: lx + 'px', top: (cardH - capN * 0.92) / 2 + 'px', width: '3px', height: capN * 0.92 + 'px', background: S.muted, opacity: 0.55, transformOrigin: '50% 100%' }) : null;
  const LL = ls * 1.3, lCapMid = baseIn(lm, LL) - lm.cap / 2;
  const labTop = cardH / 2 - labH / 2 + lm.cap / 2 - lCapMid;
  const labs = lines.map((t, i) => {
    const box = el('div', clip, { position: 'absolute', left: lx + 3 + D.gap + 'px', top: labTop + i * ls * 1.12 + 'px', height: LL + 'px', overflow: 'hidden' });
    const inner = el('div', box, { fontFamily: `"${lf}"`, fontWeight: lw, fontSize: ls + 'px', letterSpacing: lls + 'em', lineHeight: LL + 'px', color: S.ink, whiteSpace: 'pre', willChange: 'transform' });
    inner.textContent = t;
    return inner;
  });

  // --- timing: the number must have landed with ≥ 0.6 s to read before the wipe
  const k = clamp((d - 0.2 - 0.65) / 0.95, 0.55, 1);
  const T = x => x * k;
  const rollAt = i => T(0.2 + i * 0.08);
  const rollDur = 0.62 * Math.max(0.75, k);
  const landed = rollAt(Math.max(0, nDig - 1)) + rollDur * 0.8;

  return {
    sounds: [{ t: landed, s: 'tick' }], // lib/sfx.mjs
    frame(t) {
      root.style.display = t < 0 || t > d ? 'none' : '';
      // entrance: edge strikes, card springs open out of it
      const barIn = ease.outQuart(seg(t, 0, T(0.18)));
      const open = ease.outQuint(seg(t, T(0.1), T(0.46)));
      const sp = spring(t - T(0.06), 2.6, 0.55);
      // a small punch when the last digit lands
      const dt = t - landed, punch = dt > 0 ? Math.exp(-dt * 10) * Math.sin(dt * 2 * Math.PI * 3.2) * 0.022 : 0;
      tag.style.transform = `translateY(${(1 - sp) * 26 * u}px) scale(${0.9 + 0.1 * sp + punch})`;

      // exit: the edge sweeps across and takes the card with it, then folds away
      const wipe = ease.inOutCubic(seg(t, d - 0.2, d - 0.04));
      const fold = ease.inCubic(seg(t, d - 0.09, d));
      const right = lerp(cardW - edge, 0, open), left = wipe * (cardW - edge);
      clip.style.clipPath = `inset(-80px ${right - 80 * open}px -80px ${left - 80 * (1 - clamp(wipe * 8))}px)`;
      bar.style.transform = `translateX(${left}px) scaleY(${barIn * (1 - fold)}) scaleX(${1 + 0.8 * Math.sin(Math.PI * wipe)})`;
      bar.style.display = barIn * (1 - fold) <= 0.001 ? 'none' : '';

      // number
      for (const c of cols) {
        if (c.isD) {
          const p = spring(t - rollAt(c.i), 1.15 / rollDur, 0.86);
          c.inner.style.transform = `translateY(${-p * c.end * L}px)`;
        } else {
          const q = ease.outQuart(seg(t, landed - 0.18, landed + 0.12));
          c.inner.style.transform = `translateY(${(1 - q) * L * 0.8}px)`;
        }
      }
      // rule and label
      if (rule) rule.style.transform = `scaleY(${ease.outQuart(seg(t, T(0.3), T(0.55)))})`;
      labs.forEach((n, i) => {
        const q = ease.outQuart(seg(t, T(0.36 + i * 0.07), T(0.36 + i * 0.07) + 0.36));
        n.style.transform = `translateY(${(1 - q) * LL}px)`;
      });
    },
  };
}
