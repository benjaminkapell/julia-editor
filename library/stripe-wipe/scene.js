// Stripe wipe: a train of slanted colour bands punches across the frame and leaves the word
// standing on the page; a second pass drags the page, and the word, out the other side.
// Every band carries its own recoloured copy of the word, so the type survives the wipe in slices.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0.5;
  const n = parseInt(hex.slice(1), 16);
  return [16, 8, 0].reduce((a, sh, i) => {
    const c = ((n >> sh) & 255) / 255;
    return a + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// css-style cubic-bezier, solved by bisection (closed form per t, so deterministic)
const bezier = (x1, y1, x2, y2) => {
  const B = (u, a, b) => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u;
  return p => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (B(m, x1, x2) < p) lo = m; else hi = m; }
    return B((lo + hi) / 2, y1, y2);
  };
};
const sweepIn = bezier(0.5, 0, 0.16, 1);  // punches through the middle, brakes off-frame
const sweepOut = bezier(0.7, 0, 0.26, 1);
const ANG = 24 * Math.PI / 180;            // lean of every stripe edge, from vertical

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const text = String(ctx.content.text || '').trim().slice(0, 14) || 'NEXT UP';
  const fam = S.display.font, wgt = S.display.weight, ls = S.display.ls ?? -0.03, k = S.display.scale || 1;

  // type: one line, or two stacked lines when that lets it run much bigger
  const maxW = 900;
  let lines = [text], size = fitSize(lines, fam, wgt, maxW, 300 * k, ls);
  const splits = [...text.matchAll(/ +/g)].map(m => [text.slice(0, m.index), text.slice(m.index + m[0].length)]);
  const two = splits.map(L => ({ L, s: fitSize(L, fam, wgt, maxW, 330 * k, ls) })).sort((a, b) => b.s - a.s)[0];
  if (two && two.s > size * 1.25 && two.s * 1.9 < H * 0.5) { lines = two.L; size = two.s; }
  size = Math.min(size, H * 0.4 / lines.length);
  const lh = size * (/[a-z]/.test(text) ? 1.0 : 0.9);
  // centre the ink, not the line boxes
  mctx.font = `${wgt} ${size}px "${fam}"`;
  const M = lines.map(l => mctx.measureText(l));
  const cy = H * 0.5;
  const b0 = cy - ((lines.length - 1) * lh + M[M.length - 1].actualBoundingBoxDescent - M[0].actualBoundingBoxAscent) / 2;
  const tops = M.map((m, i) => b0 + i * lh - ((size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent));

  // the bands, bottom to top: the page (bg) lands last and leaves first.
  // in: accent leads, out: the page leads, so accent always touches the footage.
  const spec = [
    { col: S.accent, din: 0, dout: 0.16 },
    { col: S.accent2, din: 0.05, dout: 0.115 },
    { col: S.ink, din: 0.095, dout: 0.07 },
    { col: S.bg, din: 0.15, dout: 0.03 },
  ];
  const layers = spec.filter((s, i) => i === 0 || s.col.toLowerCase() !== spec[i - 1].col.toLowerCase());
  // one stripe breaks from the pack, brakes and parks behind the word: the type splits colour across it
  const bar = { col: S.accent, bar: true };
  layers.push(bar);
  const inkOn = fill => {
    if (fill.toLowerCase() === S.accent.toLowerCase()) return S.onBand;
    if (fill.toLowerCase() === S.bg.toLowerCase()) return S.ink;
    const opts = [S.bg, S.ink, S.onBand];
    return opts.find(c => contrast(c, fill) >= 4.5) || opts.sort((a, b) => contrast(b, fill) - contrast(a, fill))[0];
  };

  const box = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden' });
  for (const [i, L] of layers.entries()) {
    L.div = el('div', box, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', background: L.col, zIndex: i + 1 });
    L.word = el('div', L.div, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${cy}px` });
    lines.forEach((ln, j) => {
      // css letter-spacing trails the last glyph: nudge by half of it so the ink is centred
      el('div', L.word, { position: 'absolute', left: ls * size / 2 + 'px', top: tops[j] + 'px', width: W + 'px', textAlign: 'center', whiteSpace: 'pre',
        fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: size + 'px', letterSpacing: ls + 'em', color: inkOn(L.col) }).textContent = ln;
    });
  }

  // timing scales gently with the moment length
  const q = clamp((d - 1) / 1);
  const sp = lerp(0.85, 1.1, q), Din = lerp(0.28, 0.38, q), Dout = lerp(0.26, 0.36, q);
  const tIn = 0.02, tOut = d - 0.012 - Dout - 0.16 * sp;
  for (const L of layers) if (!L.bar) { L.a = tIn + L.din * sp; L.b = tOut + L.dout * sp; }
  const page = layers[layers.length - 2];
  bar.a = tIn + 0.11 * sp; bar.b = tOut - 0.04;

  const hs = (H / 2) * Math.tan(ANG), pad = 140;
  const x0 = -hs - pad, x1 = W + hs + pad;
  const barW = W * 0.25, barX = W * 0.54;
  const A = 240, B = W * 1.05;
  // the word rides in with the first stripe and brakes to rest, then the page yanks it out.
  // every band carries a copy on the same path, so the slices always line up into one word
  const wordX = t => -A * (1 - ease.outQuart(seg(t, tIn + 0.04, tIn + 0.04 + Din * 2.2))) + B * ease.inCubic(seg(t, page.b, page.b + Dout * 1.1));
  const edges = (L, t) => {
    if (!L.bar) return [lerp(x0, x1, sweepOut(seg(t, L.b, L.b + Dout))), lerp(x0, x1, sweepIn(seg(t, L.a, L.a + Din)))];
    // lands on a spring (a small overshoot), creeps while parked, cocks back, then is yanked off
    const land = dt => lerp(x0 - barW, barX, spring(dt, 2.3, 0.72));
    const drift = 22 * ease.outCubic(seg(t, bar.a + 0.25, bar.b)) - 26 * ease.inOutCubic(seg(t, bar.b - 0.13, bar.b));
    const yank = dt => (W + 2 * hs + barW) * ease.inQuart(seg(dt, 0, Dout * 0.8));
    return [land(t - bar.a - 0.045) - barW / 2 + drift + yank(t - bar.b - 0.03), land(t - bar.a) + barW / 2 + drift + yank(t - bar.b)];
  };

  return {
    sounds: [], // lib/sfx.mjs
    frame(t) {
      box.style.display = t < 0 || t > d ? 'none' : '';
      // motion smear from velocity: lean into the move, stretch a touch; a slow push while it holds
      const x = wordX(t), v = (wordX(t + 1 / 240) - wordX(t - 1 / 240)) * 120;
      const lean = clamp(-v * 0.004, -16, 16), sx = 1 + Math.min(0.22, Math.abs(v) * 0.00003);
      const push = 0.97 + 0.03 * ease.outCubic(seg(t, page.a, page.b + 0.1));
      const wt = `translateX(${x.toFixed(1)}px) skewX(${lean.toFixed(2)}deg) scale(${(push * sx).toFixed(4)}, ${push.toFixed(4)})`;
      for (const L of layers) {
        const [f, e] = edges(L, t);
        if (e - f < 1) { L.div.style.display = 'none'; continue; }
        L.div.style.display = '';
        L.div.style.clipPath = `polygon(${(f + hs).toFixed(1)}px 0, ${(e + hs).toFixed(1)}px 0, ${(e - hs).toFixed(1)}px ${H}px, ${(f - hs).toFixed(1)}px ${H}px)`;
        L.word.style.transform = wt;
      }
    },
  };
}
