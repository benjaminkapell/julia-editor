// Pick a corner: a goal in perspective (posts, crossbar, a light net), split into zones. A slot-machine
// ticker spins through the options while a chase light hops across the zones in step with it, slows with
// tension, clunks onto the chosen side with an accent flash; that zone lights up and the ball flies
// from the spot into the corner, stretching the net. Adapted from HyperFrames' ticker-takeover.
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, clamp, lerp } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
const measure = (s, family, weight, size, ls = 0) => { mctx.font = `${weight} ${size}px "${family}"`; return mctx.measureText(s).width + s.length * ls * size; };
const fmt = n => n.toFixed(1);
let uid = 0;
// SVG tags the engine's el() doesn't know about
const svgEl = (tag, parent, attrs = {}) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const up = s => String(s ?? '').trim().toUpperCase();

  // ---------- content ----------
  let opts = (Array.isArray(C.options) ? C.options : String(C.options || '').split(/[,\n]/)).map(up).filter(Boolean).slice(0, 3);
  if (opts.length < 2) opts = ['LINKS', 'MITTE', 'RECHTS'];
  const n = opts.length;
  const pickRaw = up(C.pick);
  let pick = opts.findIndex(o => o === pickRaw);
  if (pick < 0 && pickRaw) pick = opts.findIndex(o => o.includes(pickRaw) || pickRaw.includes(o));
  if (pick < 0) pick = n - 1;
  const label = String(C.label ?? '').trim();

  // ---------- layout ----------
  // full screen: label, ticker, goal, then the pitch down to the penalty spot. A half: everything tighter,
  // the ball waits just below the goal line
  const safeH = Math.min(H, ctx.region?.safeH ?? H * 0.86);
  const tall = safeH > 1000;
  const L = tall
    ? { top: 60, lab: label ? 60 : 0, g1: label ? 50 : 0, TH: 330, g2: 140, GWmax: 960, below: 440, bot: 40 }
    : { top: 26, lab: label ? 46 : 0, g1: label ? 20 : 0, TH: 156, g2: 38, GWmax: 900, below: 0, bot: 22 };
  const ratio = 0.34; // goal height / width (a touch taller than a real 7.32 × 2.44 m, so it reads at this size)
  const fixed = L.lab + L.g1 + L.TH + L.g2 + L.below;
  const GH = Math.min(L.GWmax * ratio, safeH - L.top - L.bot - fixed), GW = GH / ratio;
  const total = fixed + GH;
  const y0 = L.top + Math.max(0, (safeH - L.top - L.bot - total) / 2);
  const labY = y0, tY = y0 + L.lab + L.g1, gy0 = tY + L.TH + L.g2, gy1 = gy0 + GH;
  const cx = W / 2, gx0 = cx - GW / 2, gx1 = cx + GW / 2;

  // perspective: camera at about 70 % of the bar's height, the back of the net ~15 % smaller
  const vp = [cx, gy1 - GH * 0.7], kb = 0.85;
  const back = ([x, y]) => [vp[0] + (x - vp[0]) * kb, vp[1] + (y - vp[1]) * kb];
  const [bx0, by0] = back([gx0, gy0]), [bx1, by1] = back([gx1, gy1]);
  const bar = Math.max(9, GW * 0.017);

  // zones on the goal mouth, left to right
  const zx = i => gx0 + (GW * i) / n;
  const targetFront = i => {
    const fx = i === 0 ? 0.09 : i === n - 1 ? 0.91 : (i + 0.5) / n;
    const fy = i === 0 || i === n - 1 ? 0.2 : 0.3;
    return [gx0 + GW * fx, gy0 + GH * fy];
  };
  const I = back(targetFront(pick));

  // ---------- layers ----------
  const svgLayer = z => el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: z, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  // a soft pool of light behind the goal
  el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1,
    background: `radial-gradient(ellipse ${GW * 0.75}px ${GH * 1.5}px at ${cx}px ${(gy0 + gy1) / 2}px, color-mix(in srgb, ${S.ink} 7%, transparent), transparent 70%)` });

  // zone fills + chase light
  const zoneSvg = svgLayer(2);
  const zones = opts.map((_, i) => el('rect', zoneSvg, {}, { x: zx(i), y: gy0, width: GW / n, height: GH, fill: S.ink, 'fill-opacity': 0 }));
  const lit = el('rect', zoneSvg, {}, { x: zx(pick), y: gy0, width: GW / n, height: GH, fill: S.accent, 'fill-opacity': 0 });

  // net: back plane grid (bends on impact), side and roof strands (static)
  const netSvg = svgLayer(3);
  const netStatic = el('path', netSvg, {}, { fill: 'none', stroke: S.ink, 'stroke-opacity': 0.16, 'stroke-width': 1.4 });
  const netBack = el('path', netSvg, {}, { fill: 'none', stroke: S.ink, 'stroke-opacity': 0.3, 'stroke-width': 1.6 });
  const netEdge = el('path', netSvg, {}, { fill: 'none', stroke: S.ink, 'stroke-opacity': 0.5, 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
  const cols = Math.round(GW / 40), cell = (bx1 - bx0) / cols, rows = Math.max(4, Math.round((by1 - by0) / cell));
  const lerpP = (a, b, p) => [lerp(a[0], b[0], p), lerp(a[1], b[1], p)];
  {
    let s = '';
    const line = (a, b) => { s += `M${fmt(a[0])} ${fmt(a[1])}L${fmt(b[0])} ${fmt(b[1])}`; };
    const FL = [gx0, gy0], FR = [gx1, gy0], FLb = [gx0, gy1], FRb = [gx1, gy1];
    const BL = [bx0, by0], BR = [bx1, by0], BLb = [bx0, by1], BRb = [bx1, by1];
    const depth = 4;
    for (let r = 1; r < rows; r++) { const f = r / rows; line(lerpP(FL, FLb, f), lerpP(BL, BLb, f)); line(lerpP(FR, FRb, f), lerpP(BR, BRb, f)); }
    for (let k = 1; k < depth; k++) { const f = k / depth; line(lerpP(FL, BL, f), lerpP(FLb, BLb, f)); line(lerpP(FR, BR, f), lerpP(FRb, BRb, f)); line(lerpP(FL, BL, f), lerpP(FR, BR, f)); }
    for (let c = 1; c < cols; c++) { const f = c / cols; line(lerpP(FL, FR, f), lerpP(BL, BR, f)); }
    netStatic.setAttribute('d', s);
    netEdge.setAttribute('d', `M${gx0} ${gy0}L${bx0} ${by0}L${bx1} ${by0}L${gx1} ${gy0}M${bx0} ${by0}L${bx0} ${by1}L${bx1} ${by1}L${bx1} ${by0}M${gx0} ${gy1}L${bx0} ${by1}M${gx1} ${gy1}L${bx1} ${by1}`);
  }
  // back grid as sampled polylines, pinched towards the ball while it sits in the net
  const R = GH * 0.42;
  const backPath = A => {
    const pt = (x, y) => {
      if (A > 0) {
        const g = Math.exp(-((x - I[0]) ** 2 + (y - I[1]) ** 2) / (R * R));
        x += (I[0] - x) * A * g; y += (I[1] - y) * A * g;
        // pushed back: everything near the ball also drifts towards the vanishing point
        x += (vp[0] - x) * A * 0.25 * g; y += (vp[1] - y) * A * 0.25 * g;
      }
      return `${fmt(x)} ${fmt(y)}`;
    };
    let s = '';
    const steps = 18;
    for (let c = 1; c < cols; c++) { const x = lerp(bx0, bx1, c / cols); s += 'M'; for (let j = 0; j <= steps; j++) s += (j ? 'L' : '') + pt(x, lerp(by0, by1, j / steps)); }
    for (let r = 1; r < rows; r++) { const y = lerp(by0, by1, r / rows); s += 'M'; for (let j = 0; j <= steps * 2; j++) s += (j ? 'L' : '') + pt(lerp(bx0, bx1, j / (steps * 2)), y); }
    return s;
  };
  netBack.setAttribute('d', backPath(0));

  // zone dividers + labels
  const divSvg = svgLayer(4);
  const dividers = [];
  for (let i = 1; i < n; i++) dividers.push(el('line', divSvg, {}, { x1: zx(i), y1: gy0 + bar, x2: zx(i), y2: gy1, stroke: S.ink, 'stroke-opacity': 0.45, 'stroke-width': 2, 'stroke-dasharray': '10 12' }));
  const zfs = Math.max(44, GH * (tall ? 0.17 : 0.15));
  const zlabels = opts.map((o, i) => {
    let fs = zfs; const w = GW / n - 30;
    while (measure(o, S.cond.font, S.cond.weight, fs, 0.06) > w && fs > 30) fs -= 2;
    return el('div', shell.panel, { position: 'absolute', left: zx(i) + 'px', top: gy1 - GH * 0.08 - fs + 'px', width: GW / n + 'px', height: fs + 'px', lineHeight: fs + 'px', textAlign: 'center', zIndex: 5,
      fontFamily: `"${S.cond.font}"`, fontWeight: S.cond.weight, fontSize: fs + 'px', letterSpacing: '0.06em', color: S.muted, whiteSpace: 'nowrap' });
  });
  zlabels.forEach((e, i) => (e.textContent = opts[i]));

  // pitch: goal line, six-yard line, penalty spot (full screen only)
  const pitchSvg = svgLayer(6);
  const goalLine = el('line', pitchSvg, {}, { x1: 0, y1: gy1, x2: W, y2: gy1, stroke: S.ink, 'stroke-opacity': 0.55, 'stroke-width': 2.5 });
  const spotY = tall ? gy1 + L.below * 0.86 : H + GH * 0.1;
  const sixY = tall ? gy1 + L.below * 0.3 : 0;
  const six = tall ? el('line', pitchSvg, {}, { x1: 0, y1: sixY, x2: W, y2: sixY, stroke: S.ink, 'stroke-opacity': 0.22, 'stroke-width': 2 }) : null;
  const spot = tall ? el('ellipse', pitchSvg, {}, { cx, cy: spotY, rx: 20, ry: 7, fill: S.ink, 'fill-opacity': 0.55 }) : null;

  // ball (+ its trajectory), under the posts and the bar
  const ballSvg = svgLayer(7);
  const rb = GH * 0.1, r0 = rb * (tall ? 2.1 : 2.4);
  const B0 = tall ? [cx, spotY - r0 * 0.85] : [cx, H - r0 * 0.15];
  const ctrl = [lerp(B0[0], I[0], 0.35), Math.min(B0[1], I[1]) - GH * 0.25];
  const traj = el('path', ballSvg, {}, { d: `M${B0[0]} ${B0[1]}Q${ctrl[0]} ${ctrl[1]} ${I[0]} ${I[1]}`, fill: 'none', stroke: S.accent, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-opacity': 0.8 });
  const trajLen = traj.getTotalLength();
  traj.setAttribute('stroke-dasharray', `${trajLen} ${trajLen}`);
  const ring = el('circle', ballSvg, {}, { cx: I[0], cy: I[1], r: rb, fill: 'none', stroke: S.accent, 'stroke-width': 4, opacity: 0 });
  const ball = el('g', ballSvg);
  el('circle', ball, {}, { cx: 0, cy: 0, r: 50, fill: S.ink });
  // a classic panel pattern: a centre pentagon and five half-hidden ones at the rim
  const pent = (x, y, r, a0) => Array.from({ length: 5 }, (_, k) => { const a = a0 + (k * 2 * Math.PI) / 5; return `${fmt(x + r * Math.cos(a))},${fmt(y + r * Math.sin(a))}`; }).join(' ');
  const clipId = 'cp-ball-' + String(ctx.id || 'x').replace(/[^\w-]/g, '') + '-' + (++uid);
  const defs = el('defs', ballSvg); const cp = el('clipPath', defs, {}, { id: clipId }); el('circle', cp, {}, { cx: 0, cy: 0, r: 50 });
  const pats = el('g', ball, {}, { 'clip-path': `url(#${clipId})` });
  svgEl('polygon', pats, { points: pent(0, 0, 15, -Math.PI / 2), fill: S.bg });
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    svgEl('polygon', pats, { points: pent(Math.cos(a) * 49, Math.sin(a) * 49, 13, a + Math.PI), fill: S.bg });
    el('line', pats, {}, { x1: Math.cos(a) * 15, y1: Math.sin(a) * 15, x2: Math.cos(a) * 36, y2: Math.sin(a) * 36, stroke: S.bg, 'stroke-width': 2.5 });
  }
  // soft shading towards the lower right, so it reads as a sphere
  const gid = clipId + '-g';
  const rg = svgEl('radialGradient', defs, { id: gid, cx: '0.35', cy: '0.3', r: '0.8' });
  el('stop', rg, {}, { offset: '0.45', 'stop-color': S.bg, 'stop-opacity': 0 });
  el('stop', rg, {}, { offset: '1', 'stop-color': S.bg, 'stop-opacity': 0.3 });
  el('circle', ball, {}, { cx: 0, cy: 0, r: 50, fill: `url(#${gid})` });
  el('circle', ball, {}, { cx: 0, cy: 0, r: 50, fill: 'none', stroke: S.bg, 'stroke-opacity': 0.35, 'stroke-width': 2 });

  // posts and crossbar, drawn on as one stroke (the centre line sits half a bar outside the mouth)
  const frameSvg = svgLayer(8);
  const h2 = bar / 2;
  const frame = el('path', frameSvg, {}, { d: `M${gx0 - h2} ${gy1}L${gx0 - h2} ${gy0 - h2}L${gx1 + h2} ${gy0 - h2}L${gx1 + h2} ${gy1}`, fill: 'none', stroke: S.ink, 'stroke-width': bar, 'stroke-linejoin': 'miter', 'stroke-linecap': 'butt' });
  const frameLen = 2 * (GH + h2) + GW + bar;
  frame.setAttribute('stroke-dasharray', `${frameLen} ${frameLen}`);

  // ---------- ticker ----------
  const itemH = L.TH * 0.78;
  const padX = tall ? 110 : 80;
  let fs = itemH * 0.98;
  const widest = () => Math.max(...opts.map(o => measure(o, S.cond.font, S.cond.weight, fs, 0.02)));
  while (widest() + padX * 2 > W - 100 && fs > 60) fs -= 4;
  const TW = clamp(widest() + padX * 2, W * 0.56, W - 100), TH = L.TH;
  const rad = tall ? 22 : 16;
  const tick = el('div', shell.panel, { position: 'absolute', left: cx - TW / 2 + 'px', top: tY + 'px', width: TW + 'px', height: TH + 'px', zIndex: 10, transformOrigin: '50% 50%' });
  const box = el('div', tick, { position: 'absolute', inset: '0', borderRadius: rad + 'px', border: `2px solid color-mix(in srgb, ${S.ink} 34%, transparent)`, background: `color-mix(in srgb, ${S.ink} 5%, transparent)`, overflow: 'hidden' });
  const win = el('div', box, { position: 'absolute', inset: '0', overflow: 'hidden',
    maskImage: 'linear-gradient(to bottom, transparent 0%, #000 26%, #000 74%, transparent 100%)', webkitMaskImage: 'linear-gradient(to bottom, transparent 0%, #000 26%, #000 74%, transparent 100%)' });
  const reel = el('div', win, { position: 'absolute', left: '0', top: '0', width: '100%', height: '0', willChange: 'transform' });
  // centre the caps (not the em box) in each slot
  mctx.font = `${S.cond.weight} ${fs}px "${S.cond.font}"`;
  const m = mctx.measureText('H');
  const A = m.fontBoundingBoxAscent, D = m.fontBoundingBoxDescent, cap = m.actualBoundingBoxAscent;
  const capShift = -((A - D) / 2 - cap / 2);
  const cycles = 3, F = cycles * n + pick;
  const items = Array.from({ length: F + 2 }, (_, k) => {
    const e = el('div', reel, { position: 'absolute', left: '0', top: TH / 2 - itemH / 2 + k * itemH + capShift + 'px', width: '100%', height: itemH + 'px', lineHeight: itemH + 'px', textAlign: 'center',
      fontFamily: `"${S.cond.font}"`, fontWeight: S.cond.weight, fontSize: fs + 'px', letterSpacing: '0.02em', color: S.ink, whiteSpace: 'nowrap', transformOrigin: '50% 50%' });
    e.textContent = opts[k % n];
    return e;
  });
  const flash = el('div', box, { position: 'absolute', inset: '0', background: S.accent, opacity: 0 });
  // paylines: two accent notches pointing at the winning slot
  const aw = tall ? 26 : 20;
  const notch = side => el('div', tick, { position: 'absolute', top: TH / 2 - aw + 'px', [side]: -aw * 0.5 + 'px', width: aw + 'px', height: aw * 2 + 'px', background: S.accent,
    clipPath: side === 'left' ? 'polygon(0 0, 100% 50%, 0 100%)' : 'polygon(100% 0, 0 50%, 100% 100%)' });
  const notchL = notch('left'), notchR = notch('right');

  const lab = label ? el('div', shell.panel, { position: 'absolute', left: '0', top: labY + 'px', width: W + 'px', height: L.lab * 1.3 + 'px', overflow: 'hidden', zIndex: 10, textAlign: 'center' }) : null;
  const labIn = lab ? el('div', lab, { fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: L.lab + 'px', lineHeight: L.lab * 1.2 + 'px', letterSpacing: S.body.ls + 'em', color: S.muted, whiteSpace: 'nowrap' }) : null;
  if (labIn) labIn.textContent = label;

  // ---------- timing ----------
  const R0 = 0.38, LOCK = 0.4 + 0.5 * (d - 0.4), roll = LOCK - R0;
  const ACC = roll * 0.3, DEC = roll - ACC;
  const accFrac = (4 * ACC) / (3 * DEC + 4 * ACC); // speeds match where the spin-up hands over to the slow-down
  const pos = t => {
    if (t <= R0) return 0;
    if (t < R0 + ACC) return F * accFrac * ease.inCubic((t - R0) / ACC);
    if (t < LOCK) return F * accFrac + F * (1 - accFrac) * ease.outBack((t - R0 - ACC) / DEC, 1.1);
    return F;
  };
  const SHOT = LOCK + 0.08, FLY = 0.3, LAND = SHOT + FLY;
  const quad = (p, a, c, b) => (1 - p) * (1 - p) * a + 2 * (1 - p) * p * c + p * p * b;

  return {
    sounds: [{ t: LOCK, s: 'tick' }, { t: LAND, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);

      // goal draws on, net and pitch follow
      const pf = ease.inOutCubic(seg(t, 0.1, 0.62));
      frame.setAttribute('stroke-dashoffset', frameLen * (1 - pf));
      const gl = ease.outCubic(seg(t, 0.12, 0.55));
      goalLine.setAttribute('x1', cx - (W / 2) * gl); goalLine.setAttribute('x2', cx + (W / 2) * gl);
      if (six) { const sl = ease.outCubic(seg(t, 0.22, 0.65)); six.setAttribute('x1', cx - (W / 2) * sl); six.setAttribute('x2', cx + (W / 2) * sl); }
      if (spot) spot.setAttribute('transform', `translate(${cx} ${spotY}) scale(${ease.outBack(seg(t, 0.3, 0.55))}) translate(${-cx} ${-spotY})`);
      const nw = ease.outCubic(seg(t, 0.28, 0.8));
      netSvg.style.clipPath = `inset(0 0 ${(1 - nw) * 100}% 0)`;
      netSvg.style.opacity = clamp(seg(t, 0.28, 0.5));
      for (const dv of dividers) dv.setAttribute('stroke-opacity', 0.45 * clamp(seg(t, 0.5, 0.75)) * (1 - 0.5 * seg(t, LOCK, LOCK + 0.3)));

      // ticker opens from its centre line
      const ti = ease.outQuart(seg(t, 0.16, 0.5));
      tick.style.opacity = clamp(seg(t, 0.16, 0.3));
      tick.style.transform = `scale(${0.9 + 0.1 * ti}, ${0.3 + 0.7 * ti})`;
      if (lab) labIn.style.transform = `translateY(${(1 - ease.outCubic(seg(t, 0.22, 0.6))) * L.lab * 1.3}px)`;

      // the roll
      const p = pos(t), v = Math.abs(pos(t + 0.008) - pos(t - 0.008)) / 0.016;
      reel.style.transform = `translateY(${-p * itemH}px)`;
      const blur = Math.min(5, v * itemH * 0.0009);
      win.style.filter = blur > 0.25 ? `blur(${blur.toFixed(2)}px)` : 'none';
      const lk = seg(t, LOCK, LOCK + 0.32);
      const locked = t >= LOCK;
      const fin = items[F];
      fin.style.color = locked ? S.accent : S.ink;
      fin.style.transform = locked ? `scale(${1 + 0.14 * (1 - ease.outExpo(lk))})` : 'none';
      flash.style.opacity = locked ? 0.85 * (1 - ease.outCubic(seg(t, LOCK, LOCK + 0.36))) : 0;
      // the paylines knock inwards on the lock
      const kn = locked ? Math.sin(Math.PI * seg(t, LOCK, LOCK + 0.22)) * aw * 0.45 : 0;
      notchL.style.transform = `translateX(${kn}px)`; notchR.style.transform = `translateX(${-kn}px)`;

      // chase light hops across the zones with the reel; the chosen zone lights up on the lock
      const cur = ((Math.round(p) % n) + n) % n;
      zones.forEach((z, i) => z.setAttribute('fill-opacity', !locked && t > R0 && i === cur ? 0.11 : 0));
      const lf = locked ? 0.26 + 0.34 * (1 - ease.outCubic(seg(t, LOCK, LOCK + 0.5))) : 0;
      lit.setAttribute('fill-opacity', lf * clamp(seg(t, LOCK, LOCK + 0.05)));
      zlabels.forEach((e, i) => {
        const on = locked ? i === pick : t > R0 && i === cur;
        e.style.color = locked && i === pick ? S.ink : on ? S.ink : S.muted;
        e.style.opacity = clamp(seg(t, 0.45, 0.7)) * (locked && i !== pick ? 1 - 0.55 * lk : 1);
        e.style.transform = `translateY(${(1 - ease.outCubic(seg(t, 0.45, 0.7))) * 20}px)`;
      });

      // the shot: from the spot into the corner, shrinking with distance, then held by the net
      const bIn = ease.outBack(seg(t, 0.42, 0.68), 1.6);
      let bx = B0[0], by = B0[1], br = r0 * bIn, rot = 0;
      if (t >= SHOT) {
        const f = seg(t, SHOT, LAND), q = ease.outCubic(f);
        bx = quad(q, B0[0], ctrl[0], I[0]); by = quad(q, B0[1], ctrl[1], I[1]);
        br = lerp(r0, rb, 1 - (1 - f) * (1 - f));
        rot = 540 * q;
        traj.setAttribute('stroke-dashoffset', trajLen * (1 - q));
        traj.setAttribute('stroke-opacity', 0.8 * (1 - 0.6 * seg(t, LAND + 0.1, LAND + 0.6)));
      } else traj.setAttribute('stroke-dashoffset', trajLen);
      if (t >= LAND) { const dt = t - LAND; br = rb * (1 + 0.16 * Math.exp(-dt * 9) * Math.cos(dt * 30)); }
      ball.setAttribute('transform', `translate(${fmt(bx)} ${fmt(by)}) rotate(${fmt(rot)}) scale(${(br / 50).toFixed(4)})`);
      ball.style.display = br > 0.5 ? '' : 'none';
      // the net gives, swings and holds the ball
      let Anet = 0;
      if (t >= LAND - 0.03) { const dt = t - LAND + 0.03; Anet = clamp(dt / 0.06) * (0.2 + 0.32 * Math.exp(-dt * 5) * Math.cos(dt * 14)); }
      netBack.setAttribute('d', backPath(Anet));
      const rp = seg(t, LAND, LAND + 0.55);
      ring.setAttribute('r', rb * (1 + 1.8 * ease.outCubic(rp)));
      ring.setAttribute('opacity', t >= LAND ? (1 - rp) * 0.9 : 0);
    },
  };
}
