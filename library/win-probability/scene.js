// Win probability comeback: a live win-probability line sinks to almost nothing while the score runs away
// and the room goes dark; a dot pins the low point, then the line turns, climbs to 100 % in accent and the score rolls to the final.
// Adapted from HyperFrames block decline-chart (Apache-2.0, HeyGen): one progress value drives the line, the number and the darkening.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

let uid = 0;
// the game, x = game time 0..1, y = win chance 0..1 (shaped on Super Bowl LI): an even start, the slide to 3:28,
// a flat floor, then the late climb, level at the end of regulation, and the overtime drive to 100 %
const PTS = [[0, 0.5], [0.05, 0.53], [0.1, 0.47], [0.16, 0.5], [0.21, 0.44], [0.27, 0.33], [0.31, 0.36], [0.35, 0.2], [0.39, 0.13],
  [0.43, 0.1], [0.48, 0.05], [0.535, 0.006], [0.6, 0.012], [0.66, 0.02], [0.72, 0.05], [0.76, 0.1], [0.8, 0.18], [0.84, 0.36],
  [0.875, 0.5], [0.92, 0.66], [0.96, 0.82], [1, 1]];
const LOWX = 0.535;
const PERIODS = {
  'Q1–Q4 + OT': [['Q1', 0.22], ['Q2', 0.22], ['Q3', 0.22], ['Q4', 0.22], ['OT', 0.12]],
  'Q1–Q4': [['Q1', 0.25], ['Q2', 0.25], ['Q3', 0.25], ['Q4', 0.25]],
  '1. HZ · 2. HZ + Verl.': [['1. HZ', 0.42], ['2. HZ', 0.42], ['Verl.', 0.16]],
  '1. HZ · 2. HZ': [['1. HZ', 0.5], ['2. HZ', 0.5]],
};

// Catmull-Rom through the points, sampled densely, clamped to the chart
function sample(n = 360) {
  const out = [];
  for (let i = 0; i < PTS.length - 1; i++) {
    const p0 = PTS[Math.max(0, i - 1)], p1 = PTS[i], p2 = PTS[i + 1], p3 = PTS[Math.min(PTS.length - 1, i + 2)];
    const k = Math.max(2, Math.round(n * (p2[0] - p1[0])));
    for (let j = 0; j < k; j++) {
      const s = j / k, s2 = s * s, s3 = s2 * s;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s2 + (-a + 3 * b - 3 * c + d) * s3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), clamp(cr(p0[1], p1[1], p2[1], p3[1]), 0.004, 1)]);
    }
  }
  out.push(PTS[PTS.length - 1]);
  return out;
}

const lum = c => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
  if (!m) return 0;
  const v = parseInt(m[1], 16);
  return (0.2126 * (v >> 16) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, id = 'wp' + (++uid);
  const shell = cutaway(ctx);
  const c = ctx.content || {};
  const team = ((c.team || '').trim() || 'PATRIOTS').toUpperCase().slice(0, 14);
  const lowScore = (c.score || '').trim() || '3:28';
  const finalRaw = (c.final || '').trim() || '34:28 n.V.';
  const lowTxt = (c.low || '').trim() || '< 1 %';
  const label = (c.label || '').trim();
  const periods = PERIODS[c.periods] || PERIODS['Q1–Q4 + OT'];
  const D = S.display, B = S.body, C = S.cond;
  const dark = lum(S.bg) < 0.5;
  const wOf = (txt, size, f) => textWidth(txt, size, f.font, f.weight) + Math.max(0, txt.length - 1) * f.ls * size;

  // --- layout: scorebug on top, chart under it, both inside the TikTok-safe height
  const safe = ctx.region?.safeH ?? H * 0.86;
  const compact = safe < 1100;
  const u = Math.min(W, safe * (compact ? 1.5 : 1.15)) / 1080;
  const L = 78, R = 958; // right edge stays clear of TikTok's button strip
  const aS = Math.max(30, 40 * u); // axis labels
  const gw = wOf('100 %', aS, B) + 18 * u;
  const X0 = L + gw, X1 = R, CW = X1 - X0;

  // score: "3:28" -> numbers + separators; the final may add a suffix like "n.V."
  const split = s => { const m = /^([\d\s:–\-]*\d)(.*)$/.exec(s); return m ? [m[1].trim(), m[2].trim()] : [s, '']; };
  const [finalScore, suffix] = split(finalRaw);
  const nums = s => (s.match(/\d+/g) || []).map(Number);
  const lowN = nums(lowScore), finN = nums(finalScore);
  const countable = lowN.length > 0 && lowN.length === finN.length && finalScore.replace(/\d+/g, '#') === lowScore.replace(/\d+/g, '#');
  const tmpl = lowScore.replace(/\d+/g, '#').split('#'); // separators around the numbers
  const digits = lowN.map((v, i) => Math.max(String(v).length, String(countable ? finN[i] : v).length));

  // full screen stacks the scorebug (team + game on one line, the score big under it); a half keeps it on one row
  const stack = !compact;
  const sS0 = compact ? 172 * u : 290 * u;
  const lS = Math.max(44, 50 * u);
  const sfS = sS0 * (stack ? 0.22 : 0.3);
  const dw = k => textWidth('0', k, C.font, C.weight);
  const sepW = (k, i) => wOf(tmpl[i] || '', k, C) + (tmpl[i] ? 0.06 * k : 0);
  const scoreW = k => digits.reduce((w, n, i) => w + n * dw(k) + sepW(k, i), 0) + sepW(k, digits.length);
  const sfW = suffix ? wOf(suffix, sfS, B) + 34 * u : 0;
  const sS = Math.min(sS0, ((R - L) * (stack ? 0.95 : 0.56) - sfW) / (scoreW(100) / 100));
  const sw = scoreW(sS);
  const tS = stack ? Math.min(104 * u, fitSize([team], C.font, C.weight, (R - L) * 0.5, 400, C.ls))
    : Math.min(Math.max(56, (0.7 * sS - (label ? 1.3 * lS : 0)) / 0.7), fitSize([team], C.font, C.weight, R - L - sw - sfW - 40, 400, C.ls));
  const labS = !label ? 0 : stack ? Math.min(lS, fitSize([label], B.font, B.weight, R - L - wOf(team, tS, C) - 50 * u, 200, B.ls))
    : Math.min(lS, fitSize([label], B.font, B.weight, R - L - sw - sfW - 40, 200, B.ls));

  const m = safe * (compact ? 0.06 : 0.07), rowA = stack ? tS * 0.72 + 44 * u : 0, headH = rowA + sS * 0.72, gapH = (compact ? 44 : 110) * u, xlab = aS * 2.1;
  const chH = clamp(safe - 2 * m - headH - gapH - xlab, 180, CW * 1.2);
  const top = Math.max(m * 0.7, (safe - (headH + gapH + chH + xlab)) / 2);
  const yBase = top + headH; // score baseline = label baseline
  const CT = top + headH + gapH, CB = CT + chH;
  const px = nx => X0 + nx * CW, py = ny => CB - ny * chH;
  const lw = Math.max(6, 11 * u);

  // --- timing: base cut for 3.4 s, stretched/squeezed; ≥0.6 s hold on the final
  const f = clamp((d - 0.9) / 2.5, 0.66, 1.3), T = b => b * f;
  const tDrop0 = T(0.36), tLow = T(1.24), tClimb0 = T(1.6), tEnd = T(2.5);
  const tipX = t => t < tClimb0 ? lerp(0, LOWX, ease.inOutCubic(seg(t, tDrop0, tLow))) : lerp(LOWX, 1, ease.inOutCubic(seg(t, tClimb0, tEnd)));
  const pDrop = t => ease.inOutCubic(seg(t, tDrop0, tLow)), pClimb = t => ease.inOutCubic(seg(t, tClimb0, tEnd));

  // --- ambience: a lifted room that sinks with the line, then an accent glow from the finish
  const amb = el('div', shell.panel, { position: 'absolute', inset: '0', zIndex: 1 });
  const lift = el('div', amb, { position: 'absolute', inset: '0',
    background: dark ? `radial-gradient(120% 70% at 30% 18%, ${S.ink}24, transparent 70%)` : `radial-gradient(120% 70% at 30% 18%, ${S.accent}14, transparent 70%)` });
  const gloom = el('div', amb, { position: 'absolute', inset: '0',
    background: `radial-gradient(130% 90% at 50% 45%, rgba(0,0,0,${dark ? 0.15 : 0.06}), rgba(0,0,0,${dark ? 0.75 : 0.2}))` });
  const gloomFlat = el('div', amb, { position: 'absolute', inset: '0', background: '#000' });
  const glow = el('div', amb, { position: 'absolute', inset: '0',
    background: `radial-gradient(90% 55% at ${px(1) / W * 100}% ${py(1) / H * 100}%, ${S.accent}${dark ? '4a' : '2a'}, transparent 70%)` });

  // --- chart
  const world = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5, transformOrigin: '0 0' });
  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const defs = el('defs', svg);
  const grad = (gid, col, a) => {
    const g = el('linearGradient', defs, {}, { id: gid, gradientUnits: 'userSpaceOnUse', x1: 0, y1: CT, x2: 0, y2: CB });
    el('stop', g, {}, { offset: 0, 'stop-color': col, 'stop-opacity': a });
    el('stop', g, {}, { offset: 1, 'stop-color': col, 'stop-opacity': 0 });
  };
  grad(id + 'gi', S.ink, 0.1); grad(id + 'ga', S.accent, dark ? 0.32 : 0.22);
  const reveal = el('rect', el('clipPath', defs, {}, { id: id + 'r' }), {}, { x: X0 - 40, y: -H, width: 0, height: 3 * H });

  const line = (x1, y1, x2, y2, col, w, o = 1) => el('line', svg, { opacity: o }, { x1, y1, x2, y2, stroke: col, 'stroke-width': w });
  const grid = [0, 0.5, 1].map(k => line(X0, py(k), X0, py(k), S.ink, k ? Math.max(1.5, 2 * u) : Math.max(2.5, 3 * u), k ? 0.16 : 0.45));
  // period breaks: thin verticals at each period end, the overtime band slightly lit
  let acc = 0;
  const breaks = [], plabels = [];
  periods.forEach(([name, w], i) => {
    const a = acc; acc += w;
    if (i < periods.length - 1) breaks.push(line(px(acc), CB, px(acc), CB, S.ink, Math.max(1.5, 2 * u), 0.14));
    plabels.push({ name, x: px(a + w / 2) });
  });
  const ot = /OT|Verl/.test(periods[periods.length - 1][0]) ? el('rect', svg, { opacity: 0 }, { x: px(1 - periods[periods.length - 1][1]), y: CT, width: periods[periods.length - 1][1] * CW, height: chH, fill: S.ink }) : null;
  if (ot) svg.insertBefore(ot, svg.firstChild.nextSibling);

  const P = sample();
  const iLow = P.findIndex(p => p[0] >= LOWX);
  const toXY = p => [px(p[0]), py(p[1])];
  const pathOf = pts => pts.map((p, i) => { const [x, y] = toXY(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  const lenOf = pts => { let l = 0; for (let i = 1; i < pts.length; i++) { const [a, b] = [toXY(pts[i - 1]), toXY(pts[i])]; l += Math.hypot(b[0] - a[0], b[1] - a[1]); } return l; };
  const A = P.slice(0, iLow + 1), Bp = P.slice(iLow);
  const areaOf = pts => `M${px(pts[0][0])} ${CB}` + pts.map(p => `L${toXY(p).map(v => v.toFixed(1)).join(' ')}`).join('') + `L${px(pts[pts.length - 1][0])} ${CB}Z`;
  const areas = el('g', svg, {}, { 'clip-path': `url(#${id}r)` });
  el('path', areas, {}, { d: areaOf(A), fill: `url(#${id}gi)` });
  el('path', areas, {}, { d: areaOf(Bp), fill: `url(#${id}ga)` });
  const stroke = (pts, col) => el('path', svg, {}, { d: pathOf(pts), fill: 'none', stroke: col, 'stroke-width': lw, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  const lenA = lenOf(A), lenB = lenOf(Bp);
  const pathA = stroke(A, S.ink), pathB = stroke(Bp, S.accent);
  pathA.setAttribute('stroke-dasharray', `${lenA} ${lenA + 10}`); pathB.setAttribute('stroke-dasharray', `${lenB} ${lenB + 10}`);
  // arc length up to x, for the dash reveal
  const cumOf = pts => { const c = [0]; for (let i = 1; i < pts.length; i++) { const [a, b] = [toXY(pts[i - 1]), toXY(pts[i])]; c.push(c[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } return c; };
  const cA = cumOf(A), cB = cumOf(Bp);
  const at = (pts, cum, x) => {
    if (x <= pts[0][0]) return { y: pts[0][1], l: 0 };
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
      const k = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1);
      return { y: lerp(pts[i - 1][1], pts[i][1], k), l: lerp(cum[i - 1], cum[i], k) };
    }
    return { y: pts[pts.length - 1][1], l: cum[cum.length - 1] };
  };
  const lowY = py(A[A.length - 1][1]), lowX = px(A[A.length - 1][0]);

  // low point: leader, ring, shock ring
  const callS = Math.min((compact ? 96 : 132) * u, fitSize([lowTxt], D.font, D.weight, CW * 0.52, 300, D.ls));
  const callBase = Math.min(py(compact ? 0.5 : 0.46), lowY - callS * 1.4);
  const leader = line(lowX, lowY, lowX, lowY, S.ink, Math.max(2, 3 * u), 0.55);
  leader.setAttribute('stroke-dasharray', `${7 * u} ${8 * u}`);
  const ring = (col, w, fill = 'none') => el('circle', svg, {}, { cx: lowX, cy: lowY, r: 0, fill, stroke: col, 'stroke-width': w });
  const shock = ring(S.ink, Math.max(2, 3 * u));
  const lowDot = ring(S.ink, Math.max(3, 5 * u), S.bg);
  const endX = px(1), endY = py(1);
  const endHalo = el('circle', svg, {}, { cx: endX, cy: endY, r: 0, fill: S.accent, opacity: 0.22 });
  const endRing = el('circle', svg, {}, { cx: endX, cy: endY, r: 0, fill: 'none', stroke: S.accent, 'stroke-width': Math.max(3, 4 * u) });
  const tip = el('circle', svg, {}, { cx: 0, cy: 0, r: 0, fill: S.ink });

  // --- type
  const box = (parent, txt, f, size, color, z = 20) => {
    const wrap = el('div', parent, { position: 'absolute', left: '0', top: '0', overflow: 'hidden', zIndex: z, whiteSpace: 'pre', lineHeight: '1' });
    const inner = el('div', wrap, { fontFamily: `"${f.font}"`, fontWeight: f.weight, fontSize: size + 'px', letterSpacing: f.ls + 'em', color, lineHeight: size * 1.18 + 'px', height: size * 1.18 + 'px' });
    inner.textContent = txt;
    return { wrap, inner, w: wOf(txt, size, f), size };
  };
  // baseline of a 1.18-line box sits at ~0.93 of the font size for these faces
  const place = (b, x, base, align = 'left') => {
    const left = align === 'left' ? x : align === 'right' ? x - b.w : x - b.w / 2;
    b.wrap.style.left = left + 'px'; b.wrap.style.top = base - b.size * 0.98 + 'px';
  };
  const rise = (b, p) => { b.inner.style.transform = `translateY(${(1 - p) * 105}%)`; };

  const teamB = box(shell.panel, team, C, tS, S.ink);
  const teamBase = stack ? top + tS * 0.72 : label ? yBase - labS * 1.3 : yBase;
  place(teamB, L, teamBase);
  const labB = label ? box(shell.panel, label, B, labS, S.muted) : null;
  if (labB) stack ? place(labB, R, teamBase, 'right') : place(labB, L, yBase);
  const axis = [[1, '100 %'], [0.5, '50 %'], [0, '0 %']].map(([k, s]) => { const b = box(world, s, B, aS, S.muted, 6); place(b, X0 - 16 * u, py(k) + aS * 0.36, 'right'); return { b, k }; });
  const xl = plabels.map(p => { const b = box(world, p.name, B, aS, S.muted, 6); place(b, p.x, CB + aS * 1.55, 'center'); return b; });
  const call = box(world, lowTxt, { ...D, ls: -0.02 }, callS, S.ink, 8);
  place(call, clamp(lowX, X0 + call.w / 2, X1 - call.w / 2), callBase, 'center');
  call.wrap.style.background = 'transparent';

  // the score: tabular digit slots that roll like a stadium board; a slot widens smoothly when it gains a digit
  const scoreRoot = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', zIndex: 20 });
  const lh = sS * 1.1, DW = dw(sS);
  const items = [];
  const cell = (parent, extra = {}) => el('div', parent, { position: 'absolute', top: '0', height: lh + 'px', lineHeight: lh + 'px', whiteSpace: 'pre',
    fontFamily: `"${C.font}"`, fontWeight: C.weight, fontSize: sS + 'px', color: S.ink, ...extra });
  const sep = i => { if (tmpl[i]) { const e = cell(scoreRoot, { left: '0' }); e.textContent = tmpl[i]; items.push({ e, w: sepW(sS, i), pad: 0.03 * sS }); } };
  const slots = [];
  digits.forEach((n, i) => {
    sep(i);
    const win = el('div', scoreRoot, { position: 'absolute', left: '0', top: '0', height: lh + 'px', overflow: 'hidden' });
    const sl = { win, a: cell(win, { right: '0' }), b: cell(win, { right: '0' }), cur: null, w: DW };
    slots.push(sl); items.push({ e: win, slot: sl });
  });
  sep(digits.length);
  // lay the row out for this frame's slot widths, returns the row width
  const layoutScore = () => {
    let x = 0;
    for (const it of items) {
      if (it.slot) { it.e.style.left = x + 'px'; it.e.style.width = it.slot.w + 'px'; x += it.slot.w; }
      else { it.e.style.left = x + it.pad + 'px'; x += it.w; }
    }
    return x;
  };
  const sfPill = suffix ? el('div', shell.panel, { position: 'absolute', zIndex: 21, background: S.accent, color: S.onBand, borderRadius: sfS * 0.22 + 'px',
    fontFamily: `"${B.font}"`, fontWeight: 800, fontSize: sfS + 'px', letterSpacing: '0', lineHeight: sfS * 1.5 + 'px', height: sfS * 1.5 + 'px', padding: `0 ${sfS * 0.42}px`, whiteSpace: 'pre' }) : null;
  if (sfPill) sfPill.textContent = suffix;
  const finB = countable ? null : box(shell.panel, finalScore, C, sS, S.accent);
  if (finB) stack ? place(finB, L, yBase) : place(finB, R - sfW, yBase, 'right');
  const scoreTop = yBase - sS * 0.88;
  const setNum = (s, v) => {
    // v is continuous: the integer part shows, the fraction rolls the next value in from below
    const n = Math.floor(v + 1e-6), fr = ease.inOutCubic(clamp((v - n) * 1.6));
    if (s.cur !== n) { s.a.textContent = String(n); s.b.textContent = String(n + 1); s.cur = n; }
    s.w = DW * lerp(String(n).length, String(n + 1).length, fr);
    s.a.style.transform = `translateY(${-fr * lh}px)`; s.b.style.transform = `translateY(${(1 - fr) * lh}px)`;
  };

  const pop = (t, t0, len = 0.3, k = 2) => clamp(ease.outBack(seg(t, t0, t0 + len), k), 0, 1.4);
  return {
    sounds: [{ t: tLow, s: 'thud' }, { t: tEnd, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const pd = pDrop(t), pc = pClimb(t);
      // the room darkens in lockstep with the drop and lifts with the climb
      const dim = pd * (1 - pc);
      lift.style.opacity = 1 - pd;
      gloom.style.opacity = dim;
      gloomFlat.style.opacity = dim * (dark ? 0 : 0.08);
      glow.style.opacity = ease.outCubic(seg(t, tClimb0 + T(0.4), tEnd + 0.2));

      // grid + axes build
      grid.forEach((g, k) => g.setAttribute('x2', lerp(X0, X1, ease.inOutCubic(seg(t, T(0.08 + k * 0.05), T(0.5 + k * 0.05))))));
      breaks.forEach((g, i) => g.setAttribute('y1', lerp(CB, CT, ease.outCubic(seg(t, T(0.2 + i * 0.04), T(0.55 + i * 0.04))))));
      if (ot) ot.style.opacity = 0.05 * ease.outCubic(seg(t, T(0.3), T(0.6)));
      axis.forEach(({ b }, i) => rise(b, ease.outCubic(seg(t, T(0.14 + i * 0.04), T(0.44 + i * 0.04)))));
      xl.forEach((b, i) => rise(b, ease.outCubic(seg(t, T(0.2 + i * 0.03), T(0.5 + i * 0.03)))));
      // 100 % lights up when the line gets there
      const hit = seg(t, tEnd - 0.05, tEnd + 0.15);
      axis[0].b.inner.style.color = hit > 0.5 ? S.accent : S.muted;

      // the line
      const nx = tipX(t);
      const a = at(A, cA, Math.min(nx, LOWX)), b = at(Bp, cB, Math.max(nx, LOWX));
      pathA.setAttribute('stroke-dashoffset', lenA - a.l);
      pathA.style.opacity = t < tDrop0 ? 0 : 1;
      pathB.setAttribute('stroke-dashoffset', lenB - (t < tClimb0 ? 0 : b.l));
      pathB.style.opacity = t < tClimb0 ? 0 : 1;
      reveal.setAttribute('width', px(nx) - X0 + 40);
      const ty = py(nx <= LOWX ? a.y : b.y);
      tip.setAttribute('cx', px(nx)); tip.setAttribute('cy', ty);
      tip.setAttribute('r', (t < tEnd ? 11 : lerp(11, 16, pop(t, tEnd, 0.35))) * u * pop(t, tDrop0 - 0.12, 0.25));
      tip.setAttribute('fill', t >= tClimb0 ? S.accent : S.ink);

      // low point: dot, shock, leader and the callout
      lowDot.setAttribute('r', 13 * u * pop(t, tLow - 0.02, 0.3));
      const qs = seg(t, tLow, tLow + 0.55);
      shock.setAttribute('r', t >= tLow && qs < 1 ? lerp(14, 70, ease.outCubic(qs)) * u : 0);
      shock.style.opacity = 1 - qs;
      const ql = ease.outCubic(seg(t, tLow + 0.04, tLow + 0.34));
      leader.setAttribute('y2', lerp(lowY - 20 * u, callBase + callS * 0.28, ql));
      leader.setAttribute('y1', lowY - 20 * u);
      leader.style.opacity = ql > 0 ? 0.55 : 0;
      rise(call, ease.outQuart(seg(t, tLow + 0.12, tLow + 0.46)));
      // the callout steps back once the climb is on
      call.inner.style.opacity = lerp(1, 0.4, ease.inOutCubic(seg(t, tClimb0 + T(0.5), tEnd)));
      leader.style.opacity = (ql > 0 ? 0.55 : 0) * lerp(1, 0.5, ease.inOutCubic(seg(t, tClimb0 + T(0.5), tEnd)));

      // finish: bright dot
      const qe = seg(t, tEnd, tEnd + 0.6);
      endRing.setAttribute('r', t >= tEnd && qe < 1 ? lerp(16, 64, ease.outCubic(qe)) * u : 0);
      endRing.style.opacity = 1 - qe;
      endHalo.setAttribute('r', 34 * u * pop(t, tEnd, 0.4, 1.6));

      // slow push toward the low point, released for the climb
      const push = ease.inOutCubic(seg(t, tDrop0, tLow + 0.2)) * (1 - ease.inOutCubic(seg(t, tClimb0, tEnd)));
      const s = 1 + 0.045 * push, fx = lowX, fy = (CT + CB) / 2;
      world.style.transform = `translate(${fx - fx * s}px, ${fy - fy * s}px) scale(${s})`;

      // scorebug
      const tIn = T(0.1);
      rise(teamB, ease.outQuart(seg(t, tIn, tIn + 0.4)));
      if (labB) rise(labB, ease.outQuart(seg(t, tIn + 0.08, tIn + 0.48)));
      const sIn = ease.outQuart(seg(t, tIn + 0.06, tIn + 0.46));
      const fin = suffix ? ease.outCubic(seg(t, tEnd - 0.1, tEnd + 0.25)) : 0;
      scoreRoot.style.opacity = sIn;
      slots.forEach((sl, i) => {
        const lowV = lowN[i], finV = countable ? finN[i] : lowV;
        const v = t < tClimb0 ? lowV * pd : lowV + (finV - lowV) * ease.inOutCubic(seg(t, tClimb0 + 0.05, tEnd - 0.02));
        setNum(sl, v);
        const col = t >= tEnd - 0.02 && finV !== lowV ? S.accent : S.ink;
        sl.a.style.color = col; sl.b.style.color = col;
      });
      const swNow = layoutScore();
      const sx0 = stack ? L : R - fin * sfW - swNow;
      scoreRoot.style.transform = `translate(${sx0}px, ${scoreTop + (1 - sIn) * 40 * u}px)`;
      // a score that can't be counted (different shape) rolls out, the final rolls in
      if (finB) {
        const q = ease.inOutCubic(seg(t, tEnd - 0.15, tEnd + 0.2));
        scoreRoot.style.clipPath = `inset(0 0 ${q * 100}% 0)`;
        finB.inner.style.transform = `translateY(${(1 - q) * 105}%)`;
      }
      if (sfPill) {
        const q = pop(t, tEnd, 0.35, 1.8);
        sfPill.style.left = (stack ? L + swNow : R - sfW) + 26 * u + 'px';
        sfPill.style.top = yBase - sS * (stack ? 0.6 : 0.42) - sfS * 0.75 + 'px';
        sfPill.style.transform = `scale(${q})`;
        sfPill.style.transformOrigin = '0% 50%';
        sfPill.style.opacity = q > 0.01 ? 1 : 0;
      }
    },
  };
}
