// Step flow: numbered tiles down a dashed track. A dot squeezes out of each tile, travels the connector
// and grows into the next tile where it lands; the last tile floods with the accent and gets a painted check.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Stroke, check } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const FALLBACK = ['Find a locker', 'Drop your bag', 'Explore the city'];

// two balanced lines for a label that won't fit on one
const halves = str => {
  const w = str.split(/\s+/);
  if (w.length < 2) return [str];
  let best = null;
  for (let k = 1; k < w.length; k++) {
    const l = [w.slice(0, k).join(' '), w.slice(k).join(' ')], m = Math.max(l[0].length, l[1].length);
    if (!best || m < best.m) best = { m, l };
  }
  return best.l;
};
// damped wobble that starts at dt = 0 and dies out (squash on release / landing)
const kick = (dt, hz = 4.2, decay = 8) => (dt <= 0 ? 0 : Math.exp(-dt * decay) * Math.sin(dt * hz * Math.PI * 2));
const sine = p => (1 - Math.cos(Math.PI * clamp(p))) / 2;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  let items = ctx.content.items;
  if (typeof items === 'string') items = items.split('\n');
  items = (items || []).map(v => String(v).trim()).filter(Boolean).slice(0, 4);
  if (items.length < 2) items = FALLBACK;
  const n = items.length, last = n - 1;
  const SH = Math.min(H, (ctx.region && ctx.region.safeH) || H); // keep clear of TikTok's bottom overlay
  const horiz = W / H > 1.2; // 16:9 stage: the flow runs left to right instead
  const DF = S.display.font, DW = S.display.weight, LS = S.display.ls, dsc = S.display.scale || 1;

  // ---- layout ----
  // wide stages (the half of a stacked clip, 16:9) scale from the short side; tall ones shrink only if the column won't fit
  const m = Math.min(W, H * 0.9), vs = { 2: [204, 520], 3: [186, 424], 4: [162, 346] }[n];
  const k = horiz ? 1 : Math.min(1, (H * 0.8) / (last * vs[1] + vs[0]));
  const pitch = horiz ? Math.min(m * 0.5, (W - 360) / (n - 1)) : vs[1] * k;
  const s = horiz ? Math.min(m * 0.24, pitch * 0.55) : vs[0] * k;
  const gap = s * (horiz ? 0.22 : 0.3), R = s * 0.27;
  const maxW = horiz ? pitch - 36 : W - 140 - s - gap, maxFs = (horiz ? m * 0.1 : 104 * k) * dsc, minOne = horiz ? 44 : Math.max(44, 72 * k);
  const oneLine = fitSize(items, DF, DW, maxW, maxFs, LS);
  const lines = items.map(t => (oneLine >= minOne || fitSize([t], DF, DW, maxW, maxFs, LS) >= minOne ? [t] : halves(t)));
  const fs = oneLine >= minOne ? oneLine : fitSize(lines.flat(), DF, DW, maxW, maxFs, LS);
  const lh = fs * 1.06, width = l => textWidth(l, fs, DF, DW) + l.length * LS * fs;
  const labW = Math.max(...lines.map(L => Math.max(...L.map(width))));
  const maxRows = Math.max(...lines.map(L => L.length));
  const cy = horiz ? SH / 2 - (s + gap + maxRows * lh) / 2 + s / 2 : H * 0.48;
  const pos = items.map((_, i) => horiz
    ? { x: W / 2 + (i - last / 2) * pitch, y: cy }
    : { x: (W - (s + gap + labW)) / 2 + s / 2, y: cy + (i - last / 2) * pitch });
  const dir = horiz ? [1, 0] : [0, 1];
  const along = (P, k) => [P.x + dir[0] * k, P.y + dir[1] * k];

  // ---- timing ----
  const t0 = 0.14, step = clamp((d - 0.22 - 0.4 - 0.6 - t0 - 0.3) / (n - 1), 0.3, 1), travel = Math.min(0.5, step * 0.6);
  const leave = i => t0 + 0.3 + i * step;               // dot squeezes out of tile i
  const pop = i => (i === 0 ? t0 : leave(i - 1) + travel); // dot lands and grows into tile i
  const tFill = pop(last) + 0.26, tLand = tFill + 0.36;

  // ---- build ----
  const cam = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: horiz ? `${W / 2}px ${cy}px` : `${pos[0].x}px ${cy}px` });
  const svg = el('svg', cam, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const dw = s * 0.048, dr = s * 0.095, cg = s * 0.16;
  const links = pos.slice(1).map((B, k) => {
    const A = pos[k];
    const line = el('line', svg, {}, { stroke: S.muted, 'stroke-width': dw, 'stroke-linecap': 'round', 'stroke-dasharray': `${dw * 1.2} ${dw * 3}` });
    const halo = el('ellipse', svg, {}, { fill: S.accent, opacity: 0.22 });
    const dot = el('ellipse', svg, {}, { fill: S.accent });
    return { from: along(A, s / 2), p0: along(A, s / 2 + cg), p1: along(B, -(s / 2 + cg)), line, halo, dot };
  });

  const tiles = items.map((_, i) => {
    const P = pos[i], isLast = i === last;
    const at = { position: 'absolute', left: P.x - s / 2 + 'px', top: P.y - s / 2 + 'px', width: s + 'px', height: s + 'px' };
    const ripple = isLast ? el('div', cam, { ...at, borderRadius: R + 'px', border: `${s * 0.035}px solid ${S.accent}`, boxSizing: 'border-box', zIndex: 8 }) : null;
    const box = el('div', cam, { ...at, overflow: 'hidden', background: S.ink, zIndex: 10, willChange: 'transform', boxShadow: `0 ${s * 0.07}px ${s * 0.18}px rgba(0,0,0,0.16)` });
    const flood = isLast ? el('div', box, { position: 'absolute', left: -s * 0.25 + 'px', top: -s * 0.25 + 'px', width: s * 1.5 + 'px', height: s * 1.5 + 'px', borderRadius: '50%', background: S.accent }) : null;
    const num = el('div', box, { position: 'absolute', left: '0', top: '0', width: s + 'px', height: s + 'px', display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: `"${DF}"`, fontWeight: DW, fontSize: s * 0.58 * dsc + 'px', letterSpacing: LS + 'em', lineHeight: '1', color: S.bg });
    num.textContent = String(i + 1);
    // the dot itself, swallowed as the tile grows around it
    const core = el('div', box, { ...at, left: '0', top: '0', borderRadius: '50%', background: S.accent });
    let tick = null;
    if (isLast) {
      const paint = el('svg', box, { position: 'absolute', left: '0', top: '0', width: s + 'px', height: s + 'px', overflow: 'visible' }, { viewBox: `0 0 ${s} ${s}` });
      tick = new Stroke(paint, check(s * 0.47, s * 0.54, s * 0.5), { width: s * 0.105, color: S.onBand, taperIn: 0.12, taperOut: 0.16, wobble: 0.05, seed: 3 });
    }
    // label: to the right of the tile (below it on 16:9), wiped on in reading order
    const L = lines[i], bh = L.length * lh, bw = horiz ? pitch - 36 : labW;
    const lx = horiz ? P.x - bw / 2 : P.x + s / 2 + gap, ly = horiz ? P.y + s / 2 + gap - 0.1 * fs : P.y - bh / 2;
    const clip = el('div', cam, { position: 'absolute', left: lx + 'px', top: ly + 'px', width: bw + 'px', height: bh + 'px', zIndex: 9 });
    const rows = L.map((txt, j) => {
      const r = el('div', clip, { position: 'absolute', left: '0', top: j * lh + 'px', width: horiz ? bw + 'px' : 'auto', textAlign: horiz ? 'center' : 'left', whiteSpace: 'pre',
        fontFamily: `"${DF}"`, fontWeight: DW, fontSize: fs + 'px', lineHeight: lh + 'px', letterSpacing: LS + 'em', color: S.ink });
      r.textContent = txt;
      return { r, w: width(txt) };
    });
    return { box, num, core, flood, tick, ripple, clip, rows, origin: i ? links[i - 1].p1 : [P.x, P.y], P };
  });

  return {
    sounds: Array.from({ length: last }, (_, i) => ({ t: pop(i + 1), s: 'click' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // camera: starts close on step 1, pulls back to frame the whole flow as it fills in, then keeps drifting
      const c = ease.inOutCubic(seg(t, t0 - 0.1, pop(last) + 0.5));
      const pan = (1 - c) * last * pitch * 0.25;
      const z = lerp(1.07, 1, c) * (1 - 0.02 * sine(seg(t, pop(last) + 0.2, d)));
      cam.style.transform = `translate(${dir[0] * pan}px, ${dir[1] * pan}px) scale(${z})`;

      links.forEach((K, i) => {
        const a = leave(i), b = a + travel;
        const u = ease.inOutCubic(seg(t, a, b)), v = ease.inOutCubic(seg(t + 0.016, a, b)) - u;
        const head = [lerp(K.from[0], K.p1[0], u), lerp(K.from[1], K.p1[1], u)];
        const drawn = (head[0] - K.p0[0]) * dir[0] + (head[1] - K.p0[1]) * dir[1];
        K.line.style.display = t >= a && drawn > 0 ? '' : 'none';
        K.line.setAttribute('x1', K.p0[0]); K.line.setAttribute('y1', K.p0[1]);
        K.line.setAttribute('x2', head[0]); K.line.setAttribute('y2', head[1]);
        K.line.setAttribute('stroke-dashoffset', -t * s * 0.22); // dashes keep marching toward the next step
        // the dot: pops out of the tile, stretches with speed, gets swallowed by the tile it lands on
        const live = t >= a && t < pop(i + 1);
        const r = dr * ease.outBack(seg(t, a, a + 0.14), 2.2), stretch = 1 + Math.min(0.9, v * 22);
        for (const [e, k] of [[K.dot, 1], [K.halo, 1.9 + 0.25 * Math.sin(t * 14)]]) {
          e.style.display = live ? '' : 'none';
          e.setAttribute('cx', head[0]); e.setAttribute('cy', head[1]);
          e.setAttribute('rx', r * k * (horiz ? stretch : 1 / Math.sqrt(stretch)));
          e.setAttribute('ry', r * k * (horiz ? 1 / Math.sqrt(stretch) : stretch));
        }
      });

      tiles.forEach((T, i) => {
        const tp = pop(i), q = spring(t - tp, 3, 0.5), qc = clamp(q);
        T.box.style.display = t < tp ? 'none' : '';
        // grows from the dot: size, position and roundness all morph from the dot into the tile
        const sc = lerp((dr * 2) / s, 1, q);
        const off = [(T.origin[0] - T.P.x) * (1 - q), (T.origin[1] - T.P.y) * (1 - q)];
        let sx = sc, sy = sc;
        const k = (i < last ? kick(t - leave(i)) * 0.08 : 0) + (i === last ? kick(t - tLand + 0.06, 3.6, 7) * 0.12 : 0);
        if (horiz) { sx *= 1 - k; sy *= 1 + k; } else { sx *= 1 + k; sy *= 1 - k; }
        T.box.style.transform = `translate(${off[0]}px, ${off[1]}px) scale(${sx}, ${sy})`;
        T.box.style.borderRadius = lerp(s / 2, R, ease.outCubic(qc)) + 'px';
        const swallow = ease.inOutCubic(seg(t, tp + 0.02, tp + 0.26));
        T.core.style.transform = `scale(${Math.min(1, (2 * dr * (1 - swallow)) / (s * Math.max(0.01, sc)))})`;
        // number rolls up into the tile; on the last one it rolls on out for the check
        const nIn = ease.outQuart(seg(t, tp + 0.1, tp + 0.42)), nOut = i === last ? ease.inCubic(seg(t, tFill + 0.02, tFill + 0.2)) : 0;
        T.num.style.transform = `translateY(${(1 - nIn) * s * 0.75 - nOut * s * 0.8}px)`;
        if (i === last) {
          T.flood.style.transform = `scale(${ease.outCubic(seg(t, tFill, tFill + 0.26))})`;
          T.tick.draw(ease.inOutCubic(seg(t, tFill + 0.08, tLand)));
          const rp = seg(t, tLand - 0.06, tLand + 0.36);
          T.ripple.style.display = rp > 0 && rp < 1 ? '' : 'none';
          T.ripple.style.transform = `scale(${1.04 + 0.6 * ease.outCubic(rp)})`;
          T.ripple.style.opacity = (1 - rp) * (1 - rp);
        }
        // label slides out from behind its tile; earlier steps dim while the next one talks, then relight on the check
        T.rows.forEach((row, j) => {
          const p = ease.outQuint(seg(t, tp + 0.14 + j * 0.07, tp + 0.6 + j * 0.07));
          const wipe = ease.outCubic(seg(t, tp + 0.14 + j * 0.07, tp + 0.5 + j * 0.07));
          row.r.style.display = p > 0 ? '' : 'none';
          row.r.style.transform = horiz ? `translateY(${-(1 - p) * fs * 0.35}px)` : `translateX(${-(1 - p) * fs * 0.7}px)`;
          // feathered wipe, so letters resolve in reading order rather than being sliced
          const m = wipe >= 1 ? 'none' : `linear-gradient(90deg, #000 ${wipe * 125 - 25}%, transparent ${wipe * 125}%)`;
          row.r.style.maskImage = m; row.r.style.webkitMaskImage = m;
        });
        const dim = i < last ? ease.inOutCubic(seg(t, pop(i + 1), pop(i + 1) + 0.3)) : 0;
        const relight = ease.inOutCubic(seg(t, tLand + i * 0.06, tLand + 0.3 + i * 0.06));
        T.clip.style.opacity = 1 - 0.55 * dim * (1 - relight);
      });
    },
  };
}
