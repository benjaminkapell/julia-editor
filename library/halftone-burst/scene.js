// Halftone burst: a comic-pop hit. A jagged burst floods the frame, the word slams down from the lens with a heavy
// squash, sunburst rays explode behind it and a shockwave rolls through a slowly turning halftone field.
// One canvas; the exit dissolves the whole panel into halftone dots from the centre out.
import { el, stage, rand } from '/engine/src/util.js';
import { ease, seg, lerp, clamp } from '/engine/src/kit.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
// impact response: 1 at contact, rings out
const ring = (dt, hz, decay) => (dt < 0 ? 0 : Math.exp(-dt * decay) * Math.cos(TAU * hz * dt));
// one swell that peaks at tau and dies away, no wobble
const bump = (dt, tau) => (dt <= 0 ? 0 : (dt / tau) * Math.exp(1 - dt / tau));
const lum = col => {
  let h = String(col).replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return 0.5;
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => (v /= 255) <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const cx = W / 2, cy = H / 2, half = Math.hypot(W, H) / 2, u = half / 1101;
  const dpr = window.devicePixelRatio || 1;
  const canvas = el('canvas', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');

  // comic print palette from the look: light face, darkest ink for outlines, accent burst, accent2 extrusion
  const byLum = [S.ink, S.bg, S.onBand].sort((a, b) => lum(a) - lum(b));
  const dark = byLum[0], light = lum(S.ink) > lum(S.bg) ? S.ink : S.bg;
  const base = S.bg, burst = S.accent, deep = S.accent2;

  // --- the word, fitted to ~920 px including outline and extrusion
  const word = (String(ctx.content.text || '').trim() || 'BOOM').toUpperCase().slice(0, 12);
  const fam = S.display.font, wgt = S.display.weight, k = S.display.scale || 1;
  const heavy = wgt >= 700 || /black/i.test(fam);
  const lsEm = heavy ? 0.012 : 0.03;
  const mg = document.createElement('canvas').getContext('2d');
  const font = s => `${wgt} ${s}px "${fam}"`;
  mg.font = font(100);
  const w100 = mg.measureText(word).width + (word.length - 1) * lsEm * 100;
  const owK = heavy ? 0.05 : 0.036, depK = 0.085;
  const fs = Math.min(360 * k, H * 0.3 * k, 880 / (w100 / 100 + 2 * owK + depK * 0.6));
  mg.font = font(fs);
  const capH = mg.measureText('H').actualBoundingBoxAscent || fs * 0.72;
  const xs = [];
  for (let i = 0; i <= word.length; i++) xs.push(mg.measureText(word.slice(0, i)).width + i * lsEm * fs);
  const tw = xs[word.length] - lsEm * fs;
  const seed = [...word].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  // hand-lettered: each glyph sits a touch off the line
  const glyphs = [...word].map((ch, i) => ({ ch, x: (xs[i] + xs[i + 1] - lsEm * fs) / 2 - tw / 2,
    y: (rand(seed + i * 13) - 0.5) * 0.05 * fs, r: (rand(seed + i * 7 + 3) - 0.5) * 5 * DEG })).filter(L => L.ch !== ' ');
  const ow = fs * owK, D = fs * depK, ex = 0.6, ey = 0.8, by = capH / 2;

  // Lichtenstein shading: a column of dots that swell toward the baseline, used as a fill pattern inside the letters
  const SR = clamp(2 * dpr, 1.5, 4);
  const tile = document.createElement('canvas');
  tile.width = Math.max(4, Math.round(fs * 0.075 * SR)); tile.height = Math.ceil(capH * 2.6 * SR);
  const tc = tile.width / SR, tg = tile.getContext('2d');
  tg.scale(SR, SR); tg.fillStyle = deep; tg.beginPath();
  for (let row = 0; row * tc / 2 < capH * 2.6; row++) {
    const y = row * tc / 2, yb = y - capH * 2;               // relative to the baseline
    const v = clamp((yb + capH * 0.62) / (capH * 0.66));
    const r = tc * 0.33 * Math.pow(v, 1.15);
    if (r < 0.4) continue;
    for (const x of row % 2 ? [0, tc] : [tc / 2]) { tg.moveTo(x + r, y); tg.arc(x, y, r, 0, TAU); }
  }
  tg.fill();
  const shade = g.createPattern(tile, 'repeat');
  shade.setTransform(new DOMMatrix().translate(0, by - capH * 2).scale(1 / SR));

  // --- jagged comic burst used for the entrance flood
  const NS = 15;
  const spikes = Array.from({ length: NS }, (_, i) => 0.9 + 0.22 * rand(seed + i * 31));
  const starPath = (R, a0) => {
    g.beginPath();
    for (let i = 0; i < NS * 2; i++) {
      const a = a0 + (i * Math.PI) / NS, r = i % 2 ? R * 0.6 : R * spikes[i >> 1];
      i ? g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
  };
  const Rmax = (half / 0.6) * 1.06;

  // --- rotating halftone field: dots grow toward the frame edges, a shockwave ring swells them on impact
  const cell = 34 * u;
  const NG = Math.ceil(half / cell) + 2;
  function dots(t, dt, col) {
    const a = 0.35 - t * 7 * DEG, ca = Math.cos(a), sa = Math.sin(a);
    const waveR = half * 0.12 + dt * half * 3.0, waveW = half * 0.1, amp = dt > 0 ? cell * 0.42 * Math.exp(-dt * 2.6) : 0;
    g.fillStyle = col; g.beginPath();
    for (let i = -NG; i <= NG; i++) for (let j = -NG; j <= NG; j++) {
      const gx = i * cell, gy = j * cell;
      const x = cx + gx * ca - gy * sa, y = cy + gx * sa + gy * ca;
      if (x < -cell || x > W + cell || y < -cell || y > H + cell) continue;
      // frame-shaped falloff: dense along every edge of the vertical frame, clean in the middle
      const en = Math.hypot((x - cx) / (W / 2), (y - cy) / (H / 2)) / Math.SQRT2;
      let r = cell * 0.76 * Math.pow(clamp((en - 0.2) / 0.8), 1.2);
      if (amp) { const q = (Math.hypot(x - cx, y - cy) - waveR) / waveW; r += amp * Math.exp(-q * q); }
      if (r < 0.6) continue;
      g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU);
    }
    g.fill();
  }
  const NR = 14;
  const rayW = Array.from({ length: NR }, (_, i) => 0.4 + 0.18 * rand(seed + i * 17 + 5));
  function rays(t, len, col) {
    if (len < 2) return;
    const a0 = -1.2 + t * 12 * DEG, per = TAU / NR;
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < NR; i++) {
      const a = a0 + i * per;
      g.moveTo(cx, cy); g.arc(cx, cy, len * (0.92 + 0.08 * rayW[i]), a, a + per * rayW[i]); g.closePath();
    }
    g.fill();
  }

  // --- the word: extrusion stack, ink outline, light face, dot shading
  function pass(X, Y, sx, sy, rot, op) {
    g.save(); g.translate(X, Y); g.rotate(rot); g.scale(sx, sy);
    for (const L of glyphs) { g.save(); g.translate(L.x, L.y); g.rotate(L.r); op(L.ch); g.restore(); }
    g.restore();
  }
  function drawWord(X, Y, sx, sy, rot, depth) {
    g.save();
    g.font = font(fs); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = ow * 2;
    const n = clamp(Math.ceil(depth / 2.2), 1, 26);
    g.strokeStyle = dark;
    for (let s = n; s >= 0; s--) pass(X + depth * ex * s / n, Y + depth * ey * s / n, sx, sy, rot, ch => g.strokeText(ch, 0, by));
    g.fillStyle = deep;
    for (let s = n; s >= 1; s--) pass(X + depth * ex * s / n, Y + depth * ey * s / n, sx, sy, rot, ch => g.fillText(ch, 0, by));
    pass(X, Y, sx, sy, rot, ch => g.strokeText(ch, 0, by));
    g.fillStyle = light; pass(X, Y, sx, sy, rot, ch => g.fillText(ch, 0, by));
    g.fillStyle = shade; pass(X, Y, sx, sy, rot, ch => g.fillText(ch, 0, by));
    g.restore();
  }

  // --- the exit: everything collapses into a halftone screen that empties from the centre
  const mc = half / 17, rowH = mc * 0.866;
  function dissolve(p) {
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = '#000'; g.beginPath();
    for (let j = -1; j * rowH < H + mc; j++) for (let i = -1; i * mc < W + mc; i++) {
      const x = i * mc + (j % 2 ? mc / 2 : 0), y = j * rowH;
      const en = Math.hypot((x - cx) / (W / 2), (y - cy) / (H / 2)) / Math.SQRT2;
      const e = clamp((p - 0.3 * en) / 0.7);
      const r = mc * 0.62 * (1 - e * e);
      if (r < 0.5) continue;
      g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU);
    }
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  const f = clamp((d - 1) / 1.4);
  const tIn = 0.24;                       // burst flood
  const tI = lerp(0.26, 0.32, f);          // impact
  const tA = tI - 0.17;                   // word leaves the lens
  const outDur = lerp(0.28, 0.42, f);

  return {
    sounds: [{ t: Math.max(0.3, tI), s: 'impact' }], // lib/sfx.mjs
    frame(t) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      if (t <= 0 || t >= d) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dt = t - tI;

      // entrance: an accent burst leads, the panel burst follows inside it
      const pA = ease.outCubic(seg(t, 0, tIn * 0.8)), pB = ease.outQuart(seg(t, tIn * 0.25, tIn));
      const spin = -0.4 + t * 0.6;
      g.lineJoin = 'round'; g.lineWidth = 12 * u; g.strokeStyle = dark;
      if (pB < 1 && pA > 0) { starPath(Rmax * pA, spin + 0.21); g.fillStyle = burst; g.fill(); g.stroke(); }
      g.save();
      if (pB < 1) { starPath(Rmax * pB, spin); g.clip(); }

      const pout = seg(t, d - outDur, d);
      const push = (1 + 0.04 * ease.inOutCubic(seg(t, tI, d - outDur))) * (1 + 0.12 * ease.inCubic(pout));
      const shake = dt > 0 ? 26 * u * Math.exp(-dt * 13) : 0;
      g.translate(cx + shake * Math.sin(dt * 71), cy + shake * Math.cos(dt * 59 + 1));
      g.scale(push, push); g.translate(-cx, -cy);

      // one-frame impact flash: the print inverts
      const flash = dt >= 0 && dt < 0.04;
      g.fillStyle = flash ? burst : base; g.fillRect(-W, -H, W * 3, H * 3);
      g.save();
      const pulse = 1 + 0.14 * bump(dt, 0.08);
      g.translate(cx, cy); g.scale(pulse, pulse); g.translate(-cx, -cy);
      dots(t, dt, flash ? base : burst);
      const len = half * 1.35 * ease.outExpo(seg(t, tI - 0.02, tI + 0.24));
      rays(t, len, flash ? base : burst);
      g.restore();

      // the word: launches huge from the lens, slams down, squashes and rings out with a slight tilt
      if (t >= tA) {
        const p = seg(t, tA, tI), fall = p * p;
        const s = lerp(2.7, 1, fall);
        const q = ring(dt, 2.7, 6.5);
        const drift = 1 + 0.035 * ease.outCubic(seg(t, tI, d));
        const sx = s * (1 + 0.3 * q) * drift, sy = s * (1 - 0.32 * q) * drift;
        const rot = dt < 0 ? lerp(-17, -6, fall) * DEG : (-4 - 2.5 * q) * DEG;
        const depth = D * s * (1 + 0.5 * (s - 1)) * (1 - 0.45 * Math.max(0, q));
        drawWord(cx - depth * ex / 2, cy - depth * ey / 2 + (dt < 0 ? (1 - fall) * 120 * u : 0), sx, sy, rot, depth);
      }
      g.restore();
      if (pB < 1) { starPath(Rmax * pB, spin); g.lineWidth = 12 * u; g.strokeStyle = dark; g.stroke(); }
      if (pout > 0) dissolve(pout);
    },
  };
}
