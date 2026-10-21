// In the red: a month-by-month balance steps down past a dashed zero line. The figure ticks with it,
// right-aligned like a bank statement, gains its minus at the crossing and loses its green.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};
const hex = c => { const h = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mixHex = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
let uid = 0;

// "-40.000 €" -> { prefix, value: -40000, dec, suffix }; any sign in the input is ignored, the low point is always negative
function parse(s) {
  const m = String(s || '').match(/^\s*[-−–]?\s*([^\d\s-−–]*)\s*([\d.,']*\d)\s*(.*)$/);
  if (!m) return { prefix: '', value: -40000, dec: 0, suffix: '€' };
  const raw = m[2].replace(/'/g, ''), ci = raw.lastIndexOf(',');
  const dec = ci >= 0 ? raw.length - ci - 1 : 0;
  const value = -Math.abs(parseFloat((ci >= 0 ? raw.slice(0, ci).replace(/\./g, '') + '.' + raw.slice(ci + 1) : raw.replace(/\./g, '')))) || -40000;
  return { prefix: m[1], value, dec, suffix: m[3].trim() };
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const id = 'itr' + uid++;
  const V = parse(ctx.content.value || '-40.000 €');
  const label = (ctx.content.label || 'Zwei Jahre im Minus').slice(0, 30);
  const fmt = v => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: V.dec, maximumFractionDigits: V.dec });
  const step = V.dec ? Math.pow(10, -V.dec) : Math.abs(V.value) >= 5000 ? 10 : 1;

  // balance series: 24 monthly steps from a healthy start down to the low point
  const end = V.value, mag = Math.abs(end);
  const start = +(mag * 0.6).toPrecision(2);
  const N = 24, vals = [];
  for (let k = 0; k <= N; k++) {
    const s = k / N;
    const base = lerp(start, end, Math.pow(s, 1.15));
    const noise = (rand(k * 7.3 + 2) - 0.38) * 0.16 * (start - end) * Math.sin(Math.PI * s);
    vals.push(k === N ? end : k === 0 ? start : Math.max(end * 0.94, base + noise));
  }

  // layout: figure, label, chart, stacked and centred in the TikTok-safe height
  const safe = ctx.region?.safeH ?? H * 0.86;
  const gap = clamp(safe * 0.045, 24, 64);
  const unitK = 0.42, sufGap = 0.14;
  const numStr = '−' + V.prefix + fmt(end);
  const wAt100 = textWidth(numStr, 100, S.display.font, S.display.weight) * 1.04 + (V.suffix ? (textWidth(V.suffix, 100 * unitK, S.display.font, S.display.weight) + 100 * sufGap) : 0);
  const F = Math.min(clamp(safe * 0.25, 120, 260), 940 / wAt100 * 100);
  const LS = Math.min(clamp(safe * 0.04, 46, 64), fitSize([label], S.body.font, S.body.weight, 900, 64, S.body.ls));
  const Ch = clamp(safe * 0.88 - F - LS * 1.2 - gap * 2, 190, 600);
  const total = F + gap * 0.5 + LS * 1.2 + gap * 1.5 + Ch;
  // centre in the safe height, optically a touch lower on a tall canvas
  const top = Math.max(16, Math.min((safe - total) / 2 + safe * 0.05, safe - total - 30));
  const numY = top, labelY = top + F + gap * 0.5 + LS * 0.6, cy0 = top + F + gap * 2 + LS * 1.2, cy1 = cy0 + Ch;
  const cx0 = 140, cx1 = 960;

  // the figure: a right-aligned row (minus, digits, unit) so it ticks from the left like a statement column
  const wFinal = wAt100 * F / 100;
  const row = el('div', shell.panel, { position: 'absolute', left: W / 2 - wFinal / 2 + 'px', top: numY + 'px', width: wFinal + 'px', height: F + 'px',
    display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', whiteSpace: 'nowrap', zIndex: 20, lineHeight: '1',
    fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: F + 'px', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.035em', willChange: 'transform' });
  const minusW = textWidth('−', F, S.display.font, S.display.weight) * 0.96;
  const minus = el('span', row, { display: 'inline-block', overflow: 'hidden', width: '0px', textAlign: 'left' });
  const minusIn = el('span', minus, { display: 'inline-block' });
  minusIn.textContent = '−';
  const digits = el('span', row, {});
  const unit = el('span', row, { fontSize: F * unitK + 'px', marginLeft: F * sufGap + 'px', color: S.muted, letterSpacing: '-0.01em' });
  unit.textContent = V.suffix;

  const lab = new KineticText(shell.panel, [{ at: 0, text: label, dur: 0.5 }], {
    family: S.body.font, weight: S.body.weight, size: LS, ls: S.body.ls, color: S.muted, x: W / 2, y: labelY, z: 20, stagger: 0.012 });

  // chart geometry
  const vmax = Math.max(...vals) * 1.12, vmin = end * 1.1;
  const Y = v => cy0 + (vmax - v) / (vmax - vmin) * Ch;
  const X = k => lerp(cx0, cx1, k / N);
  const y0 = Y(0);
  const pts = [[X(0), Y(vals[0])]];
  for (let k = 0; k < N; k++) { pts.push([X(k + 1), Y(vals[k])]); pts.push([X(k + 1), Y(vals[k + 1])]); }
  const segLen = [0];
  for (let i = 1; i < pts.length; i++) segLen.push(segLen[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = segLen[segLen.length - 1];
  // point and balance at arc length s
  const at = s => {
    s = clamp(s, 0, L);
    let i = 1; while (i < segLen.length - 1 && segLen[i] < s) i++;
    const f = (s - segLen[i - 1]) / (segLen[i] - segLen[i - 1] || 1);
    const x = lerp(pts[i - 1][0], pts[i][0], f), y = lerp(pts[i - 1][1], pts[i][1], f);
    return { x, y, v: vmax - (y - cy0) / Ch * (vmax - vmin) };
  };
  const ptsStr = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');

  const svg = sv('svg', shell.panel, { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', zIndex: 10, overflow: 'visible' });
  const defs = sv('defs', svg);
  const pat = sv('pattern', defs, { id: id + 'h', patternUnits: 'userSpaceOnUse', width: 16, height: 16, patternTransform: 'rotate(45)' });
  sv('rect', pat, { x: 0, y: 0, width: 3, height: 16, fill: S.muted });
  const cpAbove = sv('clipPath', defs, { id: id + 'a' }); sv('rect', cpAbove, { x: 0, y: -50, width: W, height: y0 + 50 });
  const cpBelow = sv('clipPath', defs, { id: id + 'b' }); sv('rect', cpBelow, { x: 0, y: y0, width: W, height: H });
  const cpReveal = sv('clipPath', defs, { id: id + 'r' }); const revealRect = sv('rect', cpReveal, { x: cx0 - 4, y: 0, width: 0, height: H });
  const cpZero = sv('clipPath', defs, { id: id + 'z' }); const zeroRect = sv('rect', cpZero, { x: cx0 - 60, y: y0 - 30, width: 0, height: 60 });

  // frame hairlines and month ticks
  const grid = sv('g', svg, {});
  for (const gy of [cy0, cy1]) sv('line', grid, { x1: cx0, x2: cx1, y1: gy, y2: gy, stroke: S.muted, 'stroke-width': 1.5, opacity: 0.22 });
  const ticks = sv('g', svg, {});
  for (let k = 0; k <= N; k++) sv('line', ticks, { x1: X(k), x2: X(k), y1: y0 - (k % 12 ? 7 : 14), y2: y0 + (k % 12 ? 7 : 14), stroke: S.muted, 'stroke-width': 2 });
  // area below zero, hatched
  const area = [[cx0, y0], ...pts.map(p => [p[0], Math.max(p[1], y0)]), [cx1, y0]].map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const areaG = sv('g', svg, { 'clip-path': `url(#${id}r)` });
  sv('polygon', areaG, { points: area, fill: S.muted, opacity: 0.1 });
  sv('polygon', areaG, { points: area, fill: `url(#${id}h)`, opacity: 0.5 });
  // dashed zero line, drawn in from the left
  const zeroG = sv('g', svg, { 'clip-path': `url(#${id}z)` });
  sv('line', zeroG, { x1: cx0 - 40, x2: cx1 + 30, y1: y0, y2: y0, stroke: S.ink, 'stroke-width': 3, 'stroke-dasharray': '14 12', opacity: 0.75 });
  const zeroLab = sv('text', svg, { x: cx0 - 58, y: y0, 'text-anchor': 'end', 'dominant-baseline': 'central', fill: S.muted, 'font-family': S.body.font, 'font-weight': S.body.weight, 'font-size': 44 });
  zeroLab.textContent = '0';
  // the balance line: one path, green above zero, warning tone below
  const lineAttrs = { points: ptsStr, fill: 'none', 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': `${L} ${L}`, 'stroke-dashoffset': L };
  const lineUp = sv('polyline', sv('g', svg, { 'clip-path': `url(#${id}a)` }), { ...lineAttrs, stroke: S.accent });
  const lineDn = sv('polyline', sv('g', svg, { 'clip-path': `url(#${id}b)` }), { ...lineAttrs, stroke: S.accent2 });
  // crossing ring and the head dot
  const ring = sv('circle', svg, { r: 0, fill: 'none', stroke: S.accent2, 'stroke-width': 3, opacity: 0 });
  const dot = sv('circle', svg, { r: 13, fill: S.accent, stroke: S.bg, 'stroke-width': 6 });

  // timing
  const tc0 = 0.48, cd = clamp(d - tc0 - 0.22 - 0.7, 0.62, 1.45), tc1 = tc0 + cd;
  const prog = t => ease.inOutCubic(seg(t, tc0, tc1)) * L;
  // when the head crosses zero (closed form from the series, sampled once)
  let tz = tc1;
  for (let k = 0; k <= 400; k++) { const tt = tc0 + cd * k / 400; if (at(prog(tt)).v < 0) { tz = tt; break; } }
  const xz = at(prog(tz)).x;
  ring.setAttribute('cx', xz); ring.setAttribute('cy', y0);

  return {
    sounds: [{ t: tz, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // figure rises in
      const pin = ease.outQuart(seg(t, 0.14, 0.52));
      row.style.opacity = clamp(seg(t, 0.14, 0.34));
      row.style.filter = pin < 0.98 ? `blur(${(1 - pin) * 10}px)` : 'none';
      row.style.transform = `translateY(${(1 - pin) * F * 0.3}px)`;
      // chart scaffolding
      zeroRect.setAttribute('width', ease.inOutCubic(seg(t, 0.2, 0.62)) * (cx1 - cx0 + 120));
      ticks.style.opacity = 0.55 * ease.outCubic(seg(t, 0.32, 0.6));
      grid.style.opacity = ease.outCubic(seg(t, 0.25, 0.6));
      zeroLab.style.opacity = ease.outCubic(seg(t, 0.4, 0.62));

      // the balance runs
      const s = prog(t), h = at(s);
      const off = L - s;
      lineUp.setAttribute('stroke-dashoffset', off); lineDn.setAttribute('stroke-dashoffset', off);
      revealRect.setAttribute('width', Math.max(0, h.x - cx0 + 4));
      const v = t >= tc1 ? end : Math.round(h.v / step) * step;
      const neg = v < 0;
      const txt = V.prefix + fmt(v === 0 ? 0 : v);
      if (digits.textContent !== txt) digits.textContent = txt;
      // at the crossing: minus slides in, the green drains to the warning tone
      const pm = ease.outCubic(seg(t, tz, tz + 0.2));
      minus.style.width = (neg ? pm : 0) * minusW + 'px';
      minusIn.style.transform = `translateX(${(1 - pm) * minusW * 0.6}px)`;
      const pc = neg ? ease.inOutCubic(seg(t, tz, tz + 0.3)) : 0;
      const col = mixHex(S.accent, S.accent2, pc);
      row.style.color = col;
      // the figure sinks a touch with the balance and settles
      const sink = Math.sin(Math.PI * seg(t, tz, tz + 0.5)) * F * 0.04;
      row.style.transform = `translateY(${(1 - pin) * F * 0.3 + sink}px)`;

      const dotOn = seg(t, tc0 - 0.08, tc0 + 0.04);
      dot.setAttribute('cx', h.x); dot.setAttribute('cy', h.y);
      dot.setAttribute('r', 13 * ease.outBack(dotOn, 2));
      dot.setAttribute('fill', h.y > y0 + 1 ? S.accent2 : S.accent);
      dot.style.display = dotOn > 0 ? '' : 'none';

      const pr = seg(t, tz, tz + 0.6);
      ring.setAttribute('r', 12 + ease.outCubic(pr) * 52);
      ring.setAttribute('opacity', pr > 0 && pr < 1 ? 0.7 * (1 - pr) : 0);

      lab.frame(t - (tz + 0.08));
    },
  };
}
