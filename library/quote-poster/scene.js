// Quote poster: two brush-painted quotation marks, the line rises word by word out of masks,
// then a thin rule draws across and the author slides in along it. Calm, editorial.
import { el, stage } from '/engine/src/util.js';
import { Stroke } from '/engine/src/paint.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');

// a brush that starts as a hairline flick and swells into a full round head
class Brush extends Stroke {
  widthAt(s) { return this.o.width * (0.07 + 0.93 * Math.pow(Math.sin(Math.min(1, s / 0.78) * Math.PI / 2), 1.5)); }
}
// centre line of one opening mark (a "6"), unit height: tail top-right, sweeping down into the ball
const MARK = [[0.62, 0], [0.4, 0.1], [0.21, 0.29], [0.14, 0.52], [0.2, 0.72], [0.34, 0.8], [0.45, 0.74]];

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const k = clamp((d - 2) / 2); // 0 at the shortest cut, 1 at the longest
  const fam = S.display.font, wgt = S.display.weight, ls = S.display.ls || 0;
  const strip = /^["“”„'‘’«»\s]+|["“”„'‘’«»\s]+$/g;
  const quote = String(ctx.content.quote || '').trim().replace(strip, '') || 'Make something people truly want.';
  const author = String(ctx.content.author || '').trim().replace(/^[—–-]+\s*/, '');
  const words = quote.split(/\s+/).filter(Boolean);

  // canvas ignores letter-spacing, so add it back
  const wOf = (s, size) => { mctx.font = `${wgt} ${size}px "${fam}"`; return mctx.measureText(s).width + s.length * ls * size; };
  const wrapAt = (size, maxW) => {
    const out = []; let line = [];
    for (const w of words) {
      if (line.length && wOf([...line, w].join(' '), size) > maxW) { out.push(line); line = [w]; } else line.push(w);
    }
    if (line.length) out.push(line);
    return out;
  };

  // --- layout: biggest size that fits 4 lines in the column and the block in the frame
  // in a half the block lives above TikTok's overlay: size and centre it in safeH
  const SH = (ctx.region && ctx.region.safeH) || H * 0.86, half = SH < H * 0.8;
  const LH = Math.min(H, SH / 0.86), maxB = half ? SH * 0.92 : H * 0.84;
  const x0 = 104, colW = W - x0 - 84, lh = 1.04;
  const aSize = Math.max(44, Math.min(52, H * 0.027));
  const markH = size => Math.min(half ? SH * 0.15 : H * 0.155, Math.max(half ? 80 : 170, size * 1.9));
  const gapM = size => size * 0.32;
  const tail = size => (author ? size * 0.5 + aSize * 2.1 : 0);
  const blockH = (size, n) => markH(size) + gapM(size) + n * size * lh + tail(size);
  let size = 186 * (S.display.scale || 1), lines = wrapAt(size, colW);
  for (let i = 0; i < 40; i++) {
    lines = wrapAt(size, colW);
    if (lines.length <= 4 && words.every(w => wOf(w, size) <= colW) && blockH(size, lines.length) <= maxB) break;
    size *= 0.95;
  }
  // balance the rag: the narrowest measure that still needs the same number of lines
  let lo = colW * 0.35, hi = colW;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (wrapAt(size, m).length <= lines.length) hi = m; else lo = m; }
  lines = wrapAt(size, hi + 1);

  const n = lines.length, mh = markH(size), pitch = size * lh;
  const top = half ? (SH - blockH(size, n)) / 2 : (H - blockH(size, n)) / 2 - H * 0.012;
  const textTop = top + mh + gapM(size);
  const ruleY = textTop + n * pitch + size * 0.5;
  const authorTop = ruleY + aSize * 0.75;

  const blk = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const svg = el('svg', blk, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 2 }, { viewBox: `0 0 ${W} ${H}` });
  const markX = x0 + mh * 0.04;
  const marks = [0, 0.8].map((off, i) => new Brush(svg, MARK.map(([u, v]) => [markX + (u + off) * mh, top + v * mh]),
    { width: mh * 0.44, color: S.accent, seed: i + 1 }));

  // every line is a mask; its words rise into place from below the edge
  const padT = size * 0.2, padB = size * 0.26, padX = size * 0.25, maskH = padT + size + padB;
  const font = { fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: size + 'px', letterSpacing: ls + 'em', whiteSpace: 'pre' };
  const spans = [];
  let dot = null;
  lines.forEach((line, li) => {
    const mask = el('div', blk, { position: 'absolute', left: x0 - padX + 'px', top: textTop + li * pitch - padT + 'px', width: colW + padX * 2 + 'px', height: maskH + 'px', overflow: 'hidden' });
    line.forEach((w, wi) => {
      const sp = el('span', mask, { ...font, position: 'absolute', left: padX + (wi ? wOf(line.slice(0, wi).join(' ') + ' ', size) : 0) + 'px', top: padT + 'px', color: S.ink, transformOrigin: '0 100%', willChange: 'transform' });
      // closing punctuation picks up the accent
      const last = li === n - 1 && wi === line.length - 1, m = last && w.match(/^(.*?)([.!?…]+)$/);
      if (m) { sp.textContent = m[1]; dot = el('span', sp, { color: S.accent, display: 'inline-block', transformOrigin: '30% 85%' }); dot.textContent = m[2]; } else sp.textContent = w;
      spans.push({ sp, li, wi, gi: spans.length });
    });
  });

  const ruleH = H > 1000 ? 4 : 3;
  const rule = author ? el('div', blk, { position: 'absolute', left: x0 + 'px', top: ruleY - ruleH / 2 + 'px', width: colW + 'px', height: ruleH + 'px', background: S.ink, transformOrigin: '0 50%' }) : null;
  const aMask = author ? el('div', blk, { position: 'absolute', left: x0 + 'px', top: authorTop - aSize * 0.3 + 'px', width: colW + 'px', height: aSize * 1.8 + 'px', overflow: 'hidden' }) : null;
  const aSpan = author ? el('span', aMask, { position: 'absolute', left: '0', top: aSize * 0.3 + 'px', fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: aSize + 'px', lineHeight: aSize * 1.2 + 'px', letterSpacing: '0.1em', textTransform: 'uppercase', whiteSpace: 'pre', color: S.ink }) : null;
  if (aSpan) aSpan.textContent = author;
  mctx.font = `${S.body.weight} ${aSize}px "${S.body.font}"`;
  const aW = author ? mctx.measureText(author.toUpperCase()).width + author.length * 0.1 * aSize : 0;
  if (aMask) aMask.style.width = Math.min(colW, aW + aSize) + 'px';

  // --- timing, compressed for short cuts
  const mDur = lerp(0.3, 0.42, k), m2 = lerp(0.08, 0.12, k);
  const tq = lerp(0.3, 0.46, k);
  const stagger = Math.min(0.075, lerp(0.3, 0.75, k) / Math.max(1, words.length - 1));
  const wDur = lerp(0.48, 0.66, k);
  const tRule = tq + stagger * (words.length - 1) * 0.75 + 0.2, rDur = lerp(0.32, 0.45, k);
  const tAuth = tRule + rDur * 0.55, aDur = lerp(0.42, 0.6, k);
  const te = d - lerp(0.48, 0.58, k); // content leaves just before the panel slides away
  const origin = [markX + mh * 0.8, top + mh * 0.5];

  return {
    sounds: author ? [{ t: tAuth + 0.05, s: 'pop-soft' }] : [], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, origin);
      // the poster drifts up a touch over the cut; the marks drift a little further for depth
      const drift = (1 - Math.cos(Math.PI * clamp(t / d))) / 2;
      blk.style.transform = `translateY(${lerp(14, -14, drift).toFixed(1)}px)`;
      svg.style.transform = `translateY(${lerp(8, -10, drift).toFixed(1)}px)`;

      const out = (a, dur = 0.28) => ease.inCubic(seg(t, te + a, te + a + dur));
      marks.forEach((M, i) => M.draw(ease.inOutCubic(seg(t, 0.1 + i * m2, 0.1 + i * m2 + mDur)), 1, out(i * 0.05)));

      for (const { sp, li, wi, gi } of spans) {
        const a = tq + gi * stagger;
        const e = ease.outQuint(seg(t, a, a + wDur)), x = out(0.02 + li * 0.035 + wi * 0.01, 0.26);
        const y = (1 - e) * maskH - x * maskH;
        sp.style.transform = `translateY(${y.toFixed(1)}px) rotate(${((1 - e) * 5).toFixed(2)}deg)`;
      }
      // the closing full stop lands last, with a little snap
      if (dot) { const tp = tq + (words.length - 1) * stagger + wDur * 0.35; dot.style.transform = `scale(${Math.max(0, ease.outBack(seg(t, tp, tp + 0.36), 2.6)).toFixed(3)})`; }

      if (author) {
        const p = ease.inOutQuart(seg(t, tRule, tRule + rDur)), r = out(0.06, 0.3);
        rule.style.transform = `translateX(${r * colW}px) scaleX(${Math.max(0, p - r)})`;
        // the name follows the rule: a left-to-right wipe while it glides into place
        const e = ease.outQuart(seg(t, tAuth, tAuth + aDur)), x = out(0.04 + n * 0.035, 0.24);
        aMask.style.clipPath = `inset(0 ${((1 - e) * 100).toFixed(2)}% 0 0)`;
        aSpan.style.transform = `translate(${(-(1 - e) * 90).toFixed(1)}px, ${(-x * aSize * 1.8).toFixed(1)}px)`;
      }
    },
  };
}
