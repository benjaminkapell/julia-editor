// Injury report: a clinical front-view athlete draws on in ink from the crown down, a scan line passes over it,
// the injured part lights up inside the silhouette and a reticle marker locks on. A callout leader draws out
// to a rule, the diagnosis rises in under it and the status row wipes in. Medical-desk calm, one green accent.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const rgb = h => { const n = parseInt(String(h).replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;

// --- the figure, in units: 1000 tall, x = 0 on the centre line, right half only (mirrored for the left) ---
// pieces meet at corners (armpit, sole), each piece is a smooth Catmull-Rom curve
const HALF = [
  // crown, skull, jaw, neck, trapezius, deltoid, outer arm, hand, inner arm up to the armpit
  [[0, 0], [30, 6], [46, 32], [48, 64], [43, 93], [31, 113], [23, 126], [23, 146], [46, 160], [80, 172], [106, 186], [121, 212],
    [127, 250], [129, 300], [132, 360], [136, 410], [142, 468], [148, 522], [156, 562], [159, 598], [151, 630], [137, 634],
    [127, 612], [122, 572], [118, 532], [112, 474], [106, 414], [100, 352], [94, 302], [88, 270]],
  // flank, waist, hip, outer leg, calf, ankle, foot
  [[88, 270], [85, 306], [79, 352], [72, 402], [73, 448], [79, 492], [86, 534], [90, 582], [86, 648], [77, 716], [80, 760],
    [82, 802], [74, 858], [60, 918], [60, 950], [70, 980], [66, 998], [46, 1002], [28, 1000]],
  // inner leg back up to the crotch
  [[28, 1000], [27, 978], [25, 940], [30, 882], [30, 820], [25, 762], [23, 722], [19, 662], [13, 604], [6, 566], [0, 552]],
];
// anatomy hints (right half; mirrored): collarbone, chest, kneecap, plus centre lines
const DETAIL = [
  [[8, 170], [38, 176], [70, 180], [100, 192]],
  [[6, 272], [30, 282], [58, 280], [80, 264]],
  [[34, 700], [46, 690], [58, 700], [58, 726], [46, 740], [34, 728], [34, 700]],
];
const CENTRE = [[[0, 200], [0, 300]], [[0, 330], [0, 470]]];

// where each part sits (right side of the body, so the callout runs straight out), and how wide its glow is
let ids = 0;
const sv = (tag, parent, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.appendChild(e); return e; };
const PARTS = {
  head: { at: [0, 54], r: 78 },
  shoulder: { at: [108, 210], r: 66 },
  back: { at: [0, 440], r: 92, spine: true },
  hamstring: { at: [50, 612], r: 70 },
  knee: { at: [52, 716], r: 56 },
  ankle: { at: [44, 940], r: 50 },
};

function curve(pts, mirror = 1) {
  const P = pts.map(([x, y]) => [x * mirror, y]);
  const f = v => v.toFixed(2);
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}
// one half as a single drawable path (pieces joined at their corners)
const halfPath = m => HALF.map((p, i) => (i ? curve(p, m).replace(/^M[^C]*/, '') : curve(p, m))).join('');
// the closed silhouette (right half down, left half back up), for the clip and the fill
function silhouette() {
  let d = halfPath(1);
  const left = HALF.slice().reverse().map(p => p.slice().reverse());
  d += left.map(p => curve(p, -1).replace(/^M[^C]*/, '')).join('');
  return d + 'Z';
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const part = PARTS[C.part] ? C.part : 'knee';
  const P = PARTS[part];
  const diag = (String(C.diagnosis || '').trim() || 'Kreuzbandriss').slice(0, 30);
  const status = String(C.status || '').trim().toUpperCase().slice(0, 30);

  // --- layout: tall = figure over the text block, wide (halves) = figure left, text right ---
  const SH = ctx.region?.safeH || H * 0.86;
  const tall = H > W * 1.2;
  const dFam = S.display.font, dW = S.display.weight, dLs = S.display.ls;
  const cFam = S.cond.font, cW = S.cond.weight;
  const wOf = (s, size) => textWidth(s, size, dFam, dW) + s.length * dLs * size;
  // diagnosis: one line, or the best two-line split, whichever sets bigger
  const words = diag.split(/\s+/);
  const layoutText = (maxW, max) => {
    const opts = [[diag]];
    for (let i = 1; i < words.length; i++) opts.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
    let best = null;
    for (const lines of opts) {
      const size = Math.min(max, ...lines.map(l => (maxW / wOf(l, 100)) * 100));
      // prefer one line unless two lines set clearly bigger
      const score = size * (lines.length === 1 ? 1.12 : 1);
      if (!best || score > best.score) best = { lines, size, score };
    }
    return best;
  };

  let figH, s, cx, figTop, x0, x1, xk, ruleY, txt, statSize, textAlign;
  const lw = tall ? 5 : 4;
  if (tall) {
    x0 = 90; x1 = W - 90;
    txt = layoutText(x1 - x0, 150);
    statSize = 84;
    const textH = 34 + txt.lines.length * txt.size * 1.04 + (status ? 30 + statSize * 0.95 : 0);
    const gap = SH * 0.05;
    figH = Math.min(SH * 0.58, SH * 0.9 - gap - textH);
    s = figH / 1002;
    figTop = (SH - (figH + gap + textH)) / 2 + SH * 0.01;
    cx = W / 2;
    ruleY = figTop + figH + gap;
    xk = cx + 160 * s + 70;
    textAlign = 'center';
  } else {
    figH = SH * 0.84;
    s = figH / 1002;
    figTop = (SH - figH) / 2;
    cx = W * 0.165;
    x0 = W * 0.33; x1 = W - 60;
    xk = x0 - 40;
    txt = layoutText(x1 - x0, Math.min(108, H * 0.13));
    statSize = clamp(H * 0.072, 48, 66);
    const textH = 26 + txt.lines.length * txt.size * 1.04 + (status ? 22 + statSize * 0.95 : 0);
    ruleY = (SH - textH) / 2;
    textAlign = 'left';
  }
  const M = [cx + P.at[0] * s, figTop + P.at[1] * s];

  // --- background: a fine dot grid, strongest around the figure ---
  const grid = el('div', shell.panel, { position: 'absolute', inset: '0', zIndex: 1,
    backgroundImage: `radial-gradient(${rgba(S.ink, 0.16)} 1.6px, transparent 1.8px)`, backgroundSize: '36px 36px', backgroundPosition: `${(cx % 36) - 18}px ${(M[1] % 36) - 18}px`,
    WebkitMaskImage: `radial-gradient(ellipse ${W * 0.7}px ${H * 0.55}px at ${cx}px ${figTop + figH / 2}px, #000 0%, transparent 100%)`,
    maskImage: `radial-gradient(ellipse ${W * 0.7}px ${H * 0.55}px at ${cx}px ${figTop + figH / 2}px, #000 0%, transparent 100%)` });

  // --- the figure (SVG, units scaled into place; strokes stay a constant width) ---
  const svg = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const uid = 'ir' + (++ids);
  const defs = el('defs', svg);
  const clip = el('clipPath', defs, {}, { id: uid + 'c' });
  el('path', clip, {}, { d: silhouette() });
  const grad = sv('radialGradient', defs, { id: uid + 'g', cx: P.at[0], cy: P.at[1], r: P.r * 1.6, gradientUnits: 'userSpaceOnUse' });
  sv('stop', grad, { offset: '0', 'stop-color': S.accent, 'stop-opacity': '0.75' });
  sv('stop', grad, { offset: '0.45', 'stop-color': S.accent, 'stop-opacity': '0.28' });
  sv('stop', grad, { offset: '1', 'stop-color': S.accent, 'stop-opacity': '0' });
  const scanG = sv('linearGradient', defs, { id: uid + 's', x1: '0', y1: '0', x2: '0', y2: '1' });
  sv('stop', scanG, { offset: '0', 'stop-color': S.accent, 'stop-opacity': '0' });
  sv('stop', scanG, { offset: '1', 'stop-color': S.accent, 'stop-opacity': '0.32' });

  const fig = el('g', svg, {}, { transform: `translate(${cx} ${figTop}) scale(${s})` });
  const inner = el('g', fig, {}, { 'clip-path': `url(#${uid}c)` });
  const fill = el('rect', inner, {}, { x: -200, y: -10, width: 400, height: 1030, fill: S.ink });
  const scan = el('rect', inner, {}, { x: -200, y: 0, width: 400, height: 150, fill: `url(#${uid}s)` });
  const glow = el('circle', inner, {}, { cx: P.at[0], cy: P.at[1], r: P.r * 1.6, fill: `url(#${uid}g)` });
  const spine = P.spine ? Array.from({ length: 9 }, (_, i) => el('rect', inner, {}, { x: -9 + i * 0.4, y: 300 + i * 26, width: 18 + i * 0.8, height: 18, rx: 5, fill: S.accent })) : [];
  const line = (dd, w, col) => el('path', fig, {}, { d: dd, fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
  const halves = [line(halfPath(1), lw, S.ink), line(halfPath(-1), lw, S.ink)];
  const details = [...DETAIL.flatMap(p => [line(curve(p, 1), lw * 0.55, S.muted), line(curve(p, -1), lw * 0.55, S.muted)]), ...CENTRE.map(p => line(curve(p, 1), lw * 0.55, S.muted))];
  const lens = [...halves, ...details].map(p => p.getTotalLength());
  [...halves, ...details].forEach((p, i) => p.setAttribute('stroke-dasharray', `${lens[i] + 1} ${lens[i] + 1}`));
  // scan hairline (screen space, across the figure)
  const scanLine = el('line', svg, {}, { stroke: S.accent, 'stroke-width': 2.5, 'stroke-linecap': 'round' });

  // --- marker: dot, reticle, pulse rings ---
  const mk = el('g', svg, {}, {});
  const mr = tall ? 20 : 13;
  const rings = [0, 1].map(() => el('circle', mk, {}, { cx: M[0], cy: M[1], fill: 'none', stroke: S.accent }));
  const ret = el('g', mk, {}, {});
  const retC = el('circle', ret, {}, { cx: 0, cy: 0, r: mr * 2.7, fill: 'none', stroke: S.accent, 'stroke-width': 2.5 });
  const ticks = [0, 1, 2, 3].map(k => {
    const a = (k * Math.PI) / 2, r0 = mr * 2.7 + 6, r1 = mr * 2.7 + 6 + mr * 1.1;
    return el('line', ret, {}, { x1: Math.cos(a) * r0, y1: Math.sin(a) * r0, x2: Math.cos(a) * r1, y2: Math.sin(a) * r1, stroke: S.accent, 'stroke-width': 3, 'stroke-linecap': 'round' });
  });
  const dot = el('circle', mk, {}, { cx: M[0], cy: M[1], r: mr, fill: S.accent, stroke: S.bg, 'stroke-width': 4 });

  // --- callout: leader from the reticle edge to the rule, the rule under/over the text ---
  const r0 = mr * 2.7 + 6 + mr * 1.1 + 6;
  const lead = [[M[0] + r0, M[1]], [xk, M[1]], [xk, ruleY]];
  const leadD = `M${lead.map(p => p.join(' ')).join('L')}`;
  const leader = el('path', svg, {}, { d: leadD, fill: 'none', stroke: S.ink, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  const leadL = Math.abs(xk - lead[0][0]) + Math.abs(ruleY - M[1]);
  leader.setAttribute('stroke-dasharray', `${leadL + 1} ${leadL + 1}`);
  const ruleA = el('line', svg, {}, { x1: xk, y1: ruleY, stroke: S.ink, 'stroke-width': 3, 'stroke-linecap': 'round' });
  const ruleB = tall ? el('line', svg, {}, { x1: xk, y1: ruleY, stroke: S.ink, 'stroke-width': 3, 'stroke-linecap': 'round' }) : null;
  const joint = el('circle', svg, {}, { cx: xk, cy: ruleY, r: 6, fill: S.ink });

  // --- type ---
  const tb = el('div', shell.panel, { position: 'absolute', left: x0 + 'px', top: ruleY + (tall ? 34 : 26) + 'px', width: x1 - x0 + 'px', zIndex: 20, textAlign });
  const lineEls = txt.lines.map(l => {
    const mask = el('div', tb, { overflow: 'hidden', height: txt.size * 1.2 + 'px', marginBottom: -txt.size * 0.16 + 'px' });
    const inn = el('div', mask, { fontFamily: `"${dFam}"`, fontWeight: dW, fontSize: txt.size + 'px', letterSpacing: dLs + 'em', lineHeight: txt.size * 1.04 + 'px', color: S.ink, whiteSpace: 'nowrap' });
    inn.textContent = l;
    return inn;
  });
  let statEl = null;
  if (status) {
    statEl = el('div', tb, { marginTop: (tall ? 30 : 22) + 'px', fontFamily: `"${cFam}"`, fontWeight: cW, fontSize: statSize + 'px', lineHeight: statSize * 0.95 + 'px', letterSpacing: '0.06em', whiteSpace: 'nowrap', color: S.ink });
    const ci = status.indexOf(':');
    if (ci > 0) {
      el('span', statEl, { color: S.muted }).textContent = status.slice(0, ci + 1) + ' ';
      el('span', statEl, {}).textContent = status.slice(ci + 1).trim();
    } else statEl.textContent = status;
  }

  // --- timing ---
  const tDraw = [0.12, 1.0], tScan = [0.3, 1.05], tLock = 0.98, tLead = [1.08, 1.42], tRule = [1.36, 1.7], tText = 1.5, tStat = 1.78;

  return {
    sounds: [{ t: tLock + 0.08, s: 'pop-dry' }, ...(statEl && tStat + 0.05 <= d - 0.4 ? [{ t: tStat + 0.05, s: 'click' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [cx, figTop + figH * 0.45]);
      grid.style.opacity = ease.outCubic(seg(t, 0.05, 0.6));

      // outline: both halves draw from the crown down together; anatomy hints follow
      const pd = ease.inOutCubic(seg(t, tDraw[0], tDraw[1]));
      halves.forEach((p, i) => p.setAttribute('stroke-dashoffset', (lens[i] + 1) * (1 - pd)));
      const pdt = ease.outCubic(seg(t, 0.7, 1.15));
      details.forEach((p, i) => p.setAttribute('stroke-dashoffset', (lens[i + 2] + 1) * (1 - pdt)));
      fill.setAttribute('opacity', 0.07 * ease.outCubic(seg(t, 0.8, 1.3)));

      // scan pass over the body, then out
      const ps = ease.inOutCubic(seg(t, tScan[0], tScan[1]));
      const sy = lerp(-20, 1020, ps), on = ps > 0 && ps < 1;
      const sOp = on ? Math.min(1, ps * 6, (1 - ps) * 6) : 0;
      scan.setAttribute('y', sy - 150); scan.setAttribute('opacity', sOp);
      const syS = figTop + sy * s, sw = 190 * s;
      scanLine.setAttribute('x1', cx - sw); scanLine.setAttribute('x2', cx + sw);
      scanLine.setAttribute('y1', syS); scanLine.setAttribute('y2', syS);
      scanLine.setAttribute('opacity', sOp);

      // lock-on: glow inside the body, reticle closes in and rotates to rest, dot pops, rings pulse
      const pl = seg(t, tLock, tLock + 0.45);
      const breath = t > tLock + 0.45 ? 0.82 + 0.18 * Math.cos((t - tLock - 0.45) * Math.PI * 2 / 1.1) : 1;
      glow.setAttribute('opacity', ease.outCubic(pl) * breath);
      spine.forEach((r, i) => r.setAttribute('opacity', 0.55 * ease.outCubic(seg(t, tLock + i * 0.03, tLock + 0.3 + i * 0.03))));
      const pop = t < tLock ? 0 : Math.max(0, ease.outBack(seg(t, tLock, tLock + 0.32), 2.2));
      dot.setAttribute('r', mr * pop);
      dot.setAttribute('opacity', pop > 0 ? 1 : 0);
      const pr = ease.outCubic(seg(t, tLock - 0.04, tLock + 0.42));
      ret.setAttribute('transform', `translate(${M[0]} ${M[1]}) rotate(${-90 * (1 - pr)}) scale(${lerp(1.9, 1, pr)})`);
      ret.setAttribute('opacity', pr);
      rings.forEach((rg, i) => {
        const T = 1.1, q = t < tLock + 0.1 ? -1 : (((t - tLock - 0.1 - i * T / 2) % T) + T) % T / T;
        const live = t >= tLock + 0.1 + i * T / 2;
        if (!live || q < 0) { rg.setAttribute('opacity', 0); return; }
        rg.setAttribute('r', lerp(mr, mr * 5.2, ease.outCubic(q)));
        rg.setAttribute('stroke-width', lerp(4, 1, q));
        rg.setAttribute('opacity', 0.9 * (1 - q) ** 1.6);
      });

      // callout leader, then the rule opens from the joint
      const pL = ease.inOutCubic(seg(t, tLead[0], tLead[1]));
      leader.setAttribute('stroke-dashoffset', (leadL + 1) * (1 - pL));
      leader.setAttribute('opacity', pL > 0 ? 1 : 0);
      const pR = ease.outQuart(seg(t, tRule[0], tRule[1]));
      ruleA.setAttribute('x2', lerp(xk, x1, pR)); ruleA.setAttribute('y2', ruleY); ruleA.setAttribute('opacity', pR > 0 ? 1 : 0);
      if (ruleB) { ruleB.setAttribute('x2', lerp(xk, x0, pR)); ruleB.setAttribute('y2', ruleY); ruleB.setAttribute('opacity', pR > 0 ? 1 : 0); }
      joint.setAttribute('r', 6 * ease.outBack(seg(t, tLead[1] - 0.06, tLead[1] + 0.18), 2));

      // diagnosis rises in under the rule, line by line; status wipes in
      lineEls.forEach((e, i) => {
        const p = ease.outQuart(seg(t, tText + i * 0.09, tText + 0.5 + i * 0.09));
        e.style.transform = `translateY(${(1 - p) * 108}%)`;
      });
      if (statEl) {
        const p = ease.outQuart(seg(t, tStat, tStat + 0.45));
        statEl.style.clipPath = textAlign === 'center' ? `inset(0 ${(1 - p) * 50}% 0 ${(1 - p) * 50}%)` : `inset(0 ${(1 - p) * 100}% 0 0)`;
        statEl.style.transform = `translateY(${(1 - p) * 14}px)`;
      }
    },
  };
}
