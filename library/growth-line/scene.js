// Growth chart: a monotone line draws itself through the data with a soft accent area under it,
// a glowing dot rides the tip, lands with a ring burst, a value pill pops beside it and the camera pushes in.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Odometer, cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { bigLines } from '/engine/templates/cutaways.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};
const mc = document.createElement('canvas').getContext('2d');
let uid = 0;

// "1.2k" -> 1200, "$40" -> 40, "12%" -> 12
const num = s => {
  const str = String(s).replace(/,/g, '');
  const m = str.match(/-?\d*\.?\d+/);
  if (!m) return NaN;
  const mul = /\d\s*k\b/i.test(str) ? 1e3 : /\d\s*m\b/i.test(str) ? 1e6 : /\d\s*b\b/i.test(str) ? 1e9 : 1;
  return parseFloat(m[0]) * mul;
};

// Fritsch–Butland monotone cubic through points sorted by x: never overshoots the data
function monotone(P) {
  const n = P.length, h = [], m = [], tg = [];
  for (let i = 0; i < n - 1; i++) { h.push(P[i + 1][0] - P[i][0]); m.push((P[i + 1][1] - P[i][1]) / h[i]); }
  tg[0] = m[0]; tg[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) tg[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]);
  return x => {
    let i = 0;
    while (i < n - 2 && x > P[i + 1][0]) i++;
    const s = clamp((x - P[i][0]) / h[i]), s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * P[i][1] + (s3 - 2 * s2 + s) * h[i] * tg[i] + (3 * s2 - 2 * s3) * P[i + 1][1] + (s3 - s2) * h[i] * tg[i + 1];
  };
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const id = 'gl' + uid++;
  const F = S.display.font, FW = S.display.weight, LS = S.display.ls, K = S.display.scale || 1;
  const u = clamp(H / 1500, 0.55, 1);

  // --- data ---
  const raw = Array.isArray(C.values) ? C.values : String(C.values || '').split('\n');
  let vals = raw.map(num).filter(Number.isFinite).slice(0, 10);
  if (vals.length < 2) vals = [2, 3, 3, 5, 8, 13, 24];
  const n = vals.length;
  const title = String(C.title || '').trim() || 'Monthly users';
  let tag = String(C.tag || '').trim();
  if (!tag) {
    const a = vals[0], b = vals[n - 1];
    const pct = a > 0 ? Math.round((b / a - 1) * 100) : null;
    tag = pct === null ? String(b) : (pct >= 0 ? '+' : '−') + Math.abs(pct).toLocaleString('en-US') + '%';
  }

  // --- layout: title block + chart, centred as one unit ---
  const mx = H < W ? 170 : 104, cx0 = mx, cx1 = W - mx, cw = cx1 - cx0;
  let tSize = Math.min(150 * u * K, fitSize([title], F, FW, cw, 999, LS)), tLines = [title];
  if (tSize < 90 * u * K && /\s/.test(title)) {
    const b = bigLines([title], { family: F, weight: FW, ls: LS, k: K }, 132 * u, cw, 2);
    tLines = b.wrapped[0].split('\n');
    tSize = Math.min(b.size, fitSize(tLines, F, FW, cw, 999, LS));
  }
  mc.font = `${FW} 100px "${F}"`;
  const cap = mc.measureText('H').actualBoundingBoxAscent / 100;
  const tLH = 1.04;
  const titleBlock = tSize * cap + (tLines.length - 1) * tSize * tLH;
  // keep the whole unit above TikTok's bottom overlay (matters in the half, where safeH is ~70 % of H)
  const SH = (ctx.region && ctx.region.safeH) || H;
  const gap = 165 * u, ch = Math.min(800, H * 0.42, SH - titleBlock - gap - 160 * u);
  const top = Math.max(24, Math.min((H - (titleBlock + gap + ch)) / 2, SH - (titleBlock + gap + ch) - 80 * u));
  const cy0 = top + titleBlock + gap, cy1 = cy0 + ch;

  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), span = hi0 - lo0 || Math.abs(hi0) || 1;
  const lo = lo0 >= 0 && lo0 <= span * 1.5 ? 0 : lo0 - span * 0.18;
  const hi = hi0 + (hi0 - lo || 1) * 0.1;
  const P = vals.map((v, i) => [cx0 + (i / (n - 1)) * cw, cy1 - ((v - lo) / (hi - lo || 1)) * ch]);
  const f = monotone(P);
  const [dotX, dotY] = P[n - 1];

  // --- timing: the line takes what's left after a readable hold on the landing ---
  const tA = 0.42;
  const tB = tA + clamp(d - 0.22 - 0.85 - tA, 0.55, 1.2);
  const tPill = tB + 0.05;

  // --- build ---
  const layer = z => el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: z, transformOrigin: '0 0', willChange: 'transform' });
  const cam = layer(10), head = layer(11);
  const svg = sv('svg', cam, { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible' });
  const defs = sv('defs', svg);
  const areaG = sv('linearGradient', defs, { id: id + 'a', gradientUnits: 'userSpaceOnUse', x1: 0, y1: cy0, x2: 0, y2: cy1 });
  [[0, 0.4], [0.55, 0.14], [1, 0]].forEach(([o, a]) => sv('stop', areaG, { offset: o, 'stop-color': S.accent, 'stop-opacity': a }));
  const haloG = sv('radialGradient', defs, { id: id + 'h' });
  [[0, 0.6], [0.35, 0.22], [1, 0]].forEach(([o, a]) => sv('stop', haloG, { offset: o, 'stop-color': S.accent, 'stop-opacity': a }));
  const blur = sv('filter', defs, { id: id + 'b', filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
  sv('feGaussianBlur', blur, { stdDeviation: 10 * u });

  const GL = 4;
  const grid = [...Array(GL + 1)].map((_, i) => sv('line', svg, {
    x1: cx0, x2: cx0, y1: cy0 + (i * ch) / GL, y2: cy0 + (i * ch) / GL, stroke: S.ink,
    'stroke-width': i === GL ? 3 * u : 2 * u, 'stroke-opacity': i === GL ? 0.3 : 0.1, 'stroke-linecap': 'round' }));
  const ticks = P.map(([x]) => sv('line', svg, { x1: x, x2: x, y1: cy1 + 16 * u, y2: cy1 + 16 * u, stroke: S.ink, 'stroke-width': 3 * u, 'stroke-opacity': 0.3, 'stroke-linecap': 'round' }));

  const lw = 14 * u;
  const area = sv('path', svg, { fill: `url(#${id}a)` });
  const drop = sv('line', svg, { x1: dotX, x2: dotX, y1: dotY, y2: dotY, stroke: S.accent, 'stroke-width': 3 * u, 'stroke-dasharray': `${2 * u} ${9 * u}`, 'stroke-linecap': 'round', 'stroke-opacity': 0.7 });
  const glow = sv('path', svg, { fill: 'none', stroke: S.accent, 'stroke-width': lw * 2.2, 'stroke-opacity': 0.32, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: `url(#${id}b)` });
  const line = sv('path', svg, { fill: 'none', stroke: S.accent, 'stroke-width': lw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const marks = P.slice(0, -1).map(([x, y]) => sv('circle', svg, { cx: x, cy: y, r: 0, fill: S.bg, stroke: S.accent, 'stroke-width': 4.5 * u }));
  const rings = [0, 1].map(() => sv('circle', svg, { cx: dotX, cy: dotY, r: 0, fill: 'none', stroke: S.accent }));
  const halo = sv('circle', svg, { r: 0, fill: `url(#${id}h)` });
  const core = sv('circle', svg, { r: 0, fill: S.accent, stroke: S.bg, 'stroke-width': 6 * u });

  // title, left-aligned to the chart
  const titles = tLines.map((l, i) => {
    mc.font = `${FW} ${tSize}px "${F}"`;
    const w = mc.measureText(l).width + (l.length - 1) * LS * tSize;
    return new KineticText(head, [{ at: 0, text: l, dur: 0.5 }], {
      family: F, weight: FW, size: tSize, ls: LS, color: S.ink, x: cx0 + w / 2, y: top + tSize * cap + i * tSize * tLH, z: 20, stagger: 0.016 });
  });

  // value pill: tucked beside the dot, nudged until it clears the line
  const tagSize = 108 * u * K;
  const pill = el('div', cam, { position: 'absolute', left: '0', top: '0', background: S.accent, zIndex: 30, overflow: 'hidden',
    boxShadow: '0 14px 36px rgba(0,0,0,.16), 0 3px 8px rgba(0,0,0,.10)' });
  const odo = new Odometer(pill, tag, { size: tagSize, family: F, weight: FW, color: S.onBand, ls: LS, z: 2 });
  const ph = tagSize * 1.5, pw = odo.w + tagSize * 0.95;
  const hits = (px0, cy) => {
    const m = 26 * u + lw / 2, t0 = cy - ph / 2 - m, b0 = cy + ph / 2 + m;
    for (let x = px0 - m; x <= px0 + pw + m; x += 4) { const y = f(x); if (y > t0 && y < b0) return true; }
    return false;
  };
  // closest clear spot to the left of the dot: prefer staying level with it, then sliding left
  let pcy = null, pLeft = null, best = Infinity;
  for (let dx = 0; dx <= 200 * u; dx += 10 * u) {
    const px0 = dotX - 48 * u - dx - pw;
    if (px0 < cx0 - 20) break;
    for (let k = 0; k < 140; k++) for (const c of [dotY - k * 6, dotY + k * 6]) {
      const cost = k * 6 + dx * 0.9;
      if (cost < best && c >= cy0 - ph * 0.35 && c <= cy1 - ph / 2 - 12 && !hits(px0, c)) { best = cost; pcy = c; pLeft = px0; }
    }
  }
  if (pcy === null) { pcy = Math.max(cy0 - ph * 0.35, dotY - ph / 2 - 60 * u); pLeft = Math.min(W - 60 - pw, dotX - pw / 2); }
  const pTop = pcy - ph / 2;
  Object.assign(pill.style, { width: pw + 'px', height: ph + 'px', borderRadius: ph / 2 + 'px',
    transformOrigin: `${clamp(dotX - pLeft, 0, pw)}px ${clamp(dotY - pTop, 0, ph)}px` });
  // centre the digits optically inside the pill
  mc.font = `${FW} ${tagSize}px "${F}"`;
  const mm = mc.measureText('0'), mh = mc.measureText('Hg'), olh = tagSize * 1.12;
  const base = (olh - (mh.fontBoundingBoxAscent + mh.fontBoundingBoxDescent)) / 2 + mh.fontBoundingBoxAscent;
  const odoY = ph / 2 + mm.actualBoundingBoxAscent / 2 - base + 0.78 * olh;

  // camera: starts close on the first point and pulls back as the line runs, then pushes toward the landing
  const O1 = P[0], O2 = [lerp(W / 2, (pLeft + pw + dotX) / 2, 0.6), lerp((cy0 + cy1) / 2, dotY, 0.55)];
  const fx = x => x.toFixed(1);

  return {
    sounds: [{ t: tB, s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);

      // zoom a about the first point, then zoom b about the landing pivot: screen = a·b·w + T
      const a = lerp(1.1, 1, ease.inOutCubic(seg(t, tA - 0.15, tA + (tB - tA) * 0.9)));
      const b = 1 + 0.075 * spring(t - tB, 1.25, 0.82) + 0.05 * ease.inCubic(seg(t, d - 0.3, d));
      const Tx = O2[0] * (1 - b) + b * O1[0] * (1 - a), Ty = O2[1] * (1 - b) + b * O1[1] * (1 - a);
      cam.style.transform = `translate(${fx(Tx)}px, ${fx(Ty)}px) scale(${(a * b).toFixed(4)})`;
      // the title only rides the landing push, so it never crops
      head.style.transform = `translate(${fx(O2[0] * (1 - b))}px, ${fx(O2[1] * (1 - b))}px) scale(${b.toFixed(4)})`;

      titles.forEach((T, i) => T.frame(t - 0.14 - i * 0.07));

      // gridlines sweep in from the left, baseline first
      grid.forEach((g, i) => {
        const q = ease.outQuart(seg(t, 0.16 + (GL - i) * 0.045, 0.62 + (GL - i) * 0.045));
        g.setAttribute('x2', fx(lerp(cx0, cx1, q)));
      });
      ticks.forEach((tk, i) => {
        const q = ease.outCubic(seg(t, 0.3 + i * 0.03, 0.55 + i * 0.03));
        tk.setAttribute('y2', fx(cy1 + 16 * u + 16 * u * q));
        tk.style.opacity = q > 0.01 ? 1 : 0;
      });

      // the line: fixed x-grid samples so the curve never shimmers, plus the exact tip
      const p = ease.inOutCubic(seg(t, tA, tB));
      const tipX = lerp(cx0, cx1, p), tipY = f(tipX);
      const on = t >= tA - 0.12;
      let dl = `M${fx(cx0)} ${fx(f(cx0))}`;
      for (let x = cx0 + 4; x < tipX; x += 4) dl += `L${fx(x)} ${fx(f(x))}`;
      dl += `L${fx(tipX)} ${fx(tipY)}`;
      const drawn = p > 0.0005;
      line.setAttribute('d', drawn ? dl : '');
      glow.setAttribute('d', drawn ? dl : '');
      area.setAttribute('d', drawn ? `${dl}L${fx(tipX)} ${fx(cy1)}L${fx(cx0)} ${fx(cy1)}Z` : '');
      area.style.opacity = ease.outCubic(seg(t, tA, tA + 0.35));

      marks.forEach((c, i) => {
        const q = drawn ? clamp((tipX - P[i][0] + 6) / 70) : 0;
        c.setAttribute('r', fx(Math.max(0, 9 * u * ease.outBack(q, 2.4))));
      });

      // the dot: pops in at the start, rides the tip, kicks on landing
      const sIn = on ? spring(t - (tA - 0.12), 3, 0.55) : 0;
      const up = ease.outCubic(seg(t, tB - 0.02, tB + 0.08));
      const back = spring(t - tB - 0.08, 2.2, 0.42);
      const kick = 1 + 0.6 * up * (1 - back);
      const ds = Math.max(0, sIn * kick);
      core.setAttribute('cx', fx(tipX)); core.setAttribute('cy', fx(tipY));
      core.setAttribute('r', fx(17 * u * ds));
      halo.setAttribute('cx', fx(tipX)); halo.setAttribute('cy', fx(tipY));
      const breathe = t > tB ? 1 + 0.08 * Math.sin((t - tB) * Math.PI * 2 / 0.75) * clamp((t - tB) / 0.3) : 1;
      halo.setAttribute('r', fx(78 * u * ds * breathe));

      // ring burst on landing, then a steady pulse
      const per = 0.75, life = 1.15;
      rings.forEach((r, j) => {
        let m = Math.floor((t - tB) / per);
        if (((m % 2) + 2) % 2 !== j) m -= 1;
        const age = t - tB - m * per;
        if (t < tB || m < 0 || age > life) { r.setAttribute('r', 0); return; }
        const q = age / life, big = m === 0;
        r.setAttribute('r', fx(lerp(18 * u, (big ? 170 : 110) * u, ease.outCubic(q))));
        r.setAttribute('stroke-width', fx(lerp(big ? 7 : 4, 1, q) * u));
        r.setAttribute('stroke-opacity', ((big ? 0.85 : 0.55) * Math.pow(1 - q, 1.6)).toFixed(3));
      });

      // a dashed guide drops from the dot to the baseline
      drop.setAttribute('y2', fx(lerp(dotY, cy1, ease.outCubic(seg(t, tB + 0.06, tB + 0.5)))));

      // value pill springs out of the dot, digits roll up to the number
      const pop = spring(t - tPill, 2.5, 0.5);
      pill.style.display = t >= tPill ? '' : 'none';
      pill.style.opacity = clamp((t - tPill) * 14);
      pill.style.transform = `translate(${fx(pLeft)}px, ${fx(pTop)}px) rotate(${fx((1 - pop) * -7)}deg) scale(${Math.max(0, pop).toFixed(4)})`;
      odo.frame(ease.outQuart(seg(t, tPill + 0.02, tPill + 0.75)), pw / 2, odoY);
    },
  };
}
