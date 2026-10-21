// Distance route: an abstract map line draws itself through up to three legs, each in its own line style
// (wave = swim, solid = bike, dots = run), a km counter rides the head, legs pin their labels in as they
// complete, and the total stamps big in condensed type under the finished route.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};
const mc = document.createElement('canvas').getContext('2d');
const metrics = (family, weight) => {
  mc.font = `${weight} 100px "${family}"`;
  const m = mc.measureText('H'), g = mc.measureText('Hg');
  const asc = g.fontBoundingBoxAscent, desc = g.fontBoundingBoxDescent;
  // cap height and where the baseline sits inside a line-height:1 box, both as fractions of the size
  return { cap: m.actualBoundingBoxAscent / 100, base: ((100 - (asc + desc)) / 2 + asc) / 100 };
};
const widthOf = (t, size, family, weight, ls = 0) => { mc.font = `${weight} ${size}px "${family}"`; return mc.measureText(t).width + t.length * ls * size; };

// "3,8" -> 3.8, "1.500" -> 1500, "42.2" -> 42.2
function parseNum(s) {
  if (/,/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, ''));
  return parseFloat(s);
}
const fmt = (v, dec) => v.toLocaleString('de-DE', { minimumFractionDigits: dec, maximumFractionDigits: dec });

// "3,8 km Schwimmen" -> { dist: '3,8 KM', km: 3.8, name: 'SCHWIMMEN', dec: 1 }
function parseLeg(line) {
  const s = String(line || '').trim();
  const m = s.match(/^([\d.,]*\d)\s*(km|mi|m|k)?\b\s*(.*)$/i);
  if (!m) return { dist: s.toUpperCase(), km: 0, name: '', dec: 0, unit: 'km' };
  const v = parseNum(m[1]), unit = (m[2] || 'km').toLowerCase();
  const dec = /,/.test(m[1]) ? m[1].split(',')[1].length : /^\d+\.\d{1,2}$/.test(m[1]) ? m[1].split('.')[1].length : 0;
  const km = unit === 'm' ? v / 1000 : v;
  return { dist: (m[1] + ' ' + (m[2] || 'km')).toUpperCase(), km: Number.isFinite(km) ? km : 0, name: m[3].trim().toUpperCase(), dec, unit: unit === 'mi' ? 'mi' : 'km' };
}
// line style: by discipline if the label names one, otherwise by order
function styleOf(name, i) {
  if (/schwimm|swim|wasser|kraul|ruder|row|kanu|padd/i.test(name)) return 'wave';
  if (/lauf|run|marath|trail|walk|geh|wander/i.test(name)) return 'dots';
  if (/rad|bike|cycl|fahr|ski|tour/i.test(name)) return 'solid';
  return ['wave', 'solid', 'dots'][i % 3];
}

// Catmull-Rom through the points, then resampled at equal arc steps
function routeSamples(P, step) {
  const dense = [];
  const Q = [P[0], ...P, P[P.length - 1]];
  for (let i = 1; i < Q.length - 2; i++) {
    const [p0, p1, p2, p3] = [Q[i - 1], Q[i], Q[i + 1], Q[i + 2]];
    for (let k = 0; k < 60; k++) {
      const t = k / 60, t2 = t * t, t3 = t2 * t;
      dense.push([0, 1].map(d => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  dense.push(P[P.length - 1]);
  const out = [dense[0]];
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let r = step - acc;
    while (r <= l) { const f = r / l; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); r += step; }
    acc = (acc + l) % step;
  }
  out.push(dense[dense.length - 1]);
  return out;
}

// the condensed face isn't preloaded by the engine: load every style's condensed face before the module
// resolves (the engine awaits the import), so the layout is measured once, with the real metrics
await Promise.all([...new Set(Object.values(STYLES).map(s => s.cond && `${s.cond.weight} 100px "${s.cond.font}"`).filter(Boolean))]
  .map(spec => document.fonts.load(spec).catch(() => {})));

export default function create(ctx) {
  const shell = cutaway(ctx);
  const draw = build(ctx, shell);
  return {
    sounds: draw.sounds || [], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, ctx.d);
      draw(t);
    },
  };
}

function build(ctx, shell) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const SH = (ctx.region && ctx.region.safeH) || H;
  const CF = S.cond.font, CW = S.cond.weight, CL = S.cond.ls || 0;
  const BF = S.body.font, BW = S.body.weight;
  const cM = metrics(CF, CW), bM = metrics(BF, BW);

  // --- content ---
  let raw = (Array.isArray(C.segments) ? C.segments : String(C.segments || '').split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, 3);
  if (!raw.length) raw = ['3,8 km Schwimmen', '180 km Rad', '42,2 km Laufen'];
  const legs = raw.map(parseLeg).map((l, i) => Object.assign(l, { style: styleOf(l.name, i) }));
  const n = legs.length;
  const sum = legs.reduce((a, l) => a + l.km, 0);
  const dec = Math.max(...legs.map(l => l.dec));
  const unit = legs.every(l => l.unit === 'mi') ? 'MI' : 'KM';
  let total = String(C.total || '').trim();
  if (!total) total = sum > 0 ? `${fmt(sum, Number.isInteger(+sum.toFixed(dec)) ? 0 : dec)} ${unit.toLowerCase()}` : legs[n - 1].dist;
  total = total.toUpperCase();
  const tm = total.match(/^(.*\d)\s*(.*)$/);
  const totNum = tm ? tm[1] : total, totUnit = tm ? tm[2] : '';

  // visual length of each leg: longer legs read longer, but a 3,8 km swim still gets room to breathe
  const maxKm = Math.max(...legs.map(l => l.km), 1e-6);
  const wts = legs.map(l => 0.6 + 0.4 * Math.sqrt(Math.max(0, l.km) / maxKm));
  const wsum = wts.reduce((a, b) => a + b, 0);

  // --- layout: label row above, route band, label row below, total; centred as one unit ---
  const tall = H > W * 1.2;
  const rows = n > 1 ? 2 : 1;
  const totW = s => widthOf(totNum, s, CF, CW, CL) + (totUnit ? s * 0.12 + widthOf(totUnit, s, CF, CW, CL) : 0);
  // full screen: route and total stacked; half: the route fills the safe area and the total takes over at the end
  let u = tall ? 1 : 0.94, L;
  for (let i = 0; i < 24; i++) {
    const distS = 160 * u, nameS = Math.max(44, 50 * u), tick = 40 * u;
    const lab = distS * cM.cap + 16 * u + nameS * bM.cap;
    const bandH = tall ? 540 * u : 220 * u;
    const route = (rows === 2 ? lab + tick : 0) + bandH + tick + lab;
    const fit = s => s * 900 / Math.max(1, totW(s));
    const totS = tall ? Math.min(420 * u, fit(420 * u)) : Math.min(0.62 * SH / cM.cap, fit(400));
    const gap = 130 * u;
    const U = tall ? route + gap + totS * cM.cap : route;
    L = { distS, nameS, tick, lab, bandH, totS, gap, U };
    if (U <= SH - (tall ? 70 : 56) || u < 0.4) break;
    u *= 0.96;
  }
  const top = Math.max(26, (SH - L.U) / 2);
  const bandTop = top + (rows === 2 ? L.lab + L.tick : 0), bandBot = bandTop + L.bandH;
  const belowTop = bandBot + L.tick;
  const totBase = tall ? belowTop + L.lab + L.gap + L.totS * cM.cap : SH / 2 + L.totS * cM.cap / 2;
  const mx = tall ? 118 : 150, rx0 = mx, rx1 = W - mx;

  // the route: a gentle map line through a few fixed waypoints
  const WP = tall
    ? [[0, 0.78], [0.07, 0.46], [0.19, 0.3], [0.29, 0.44], [0.38, 0.74], [0.5, 0.8], [0.6, 0.5], [0.7, 0.2], [0.83, 0.16], [0.92, 0.4], [1, 0.3]]
    : [[0, 0.7], [0.1, 0.3], [0.24, 0.24], [0.38, 0.66], [0.52, 0.8], [0.66, 0.42], [0.8, 0.14], [0.91, 0.36], [1, 0.26]];
  const STEP = 2;
  const R = routeSamples(WP.map(([x, y]) => [lerp(rx0, rx1, x), bandTop + y * L.bandH]), STEP);
  const RL = (R.length - 1) * STEP;
  const at = s => {
    const f = clamp(s, 0, RL) / STEP, i = Math.min(R.length - 2, Math.floor(f)), k = f - i;
    const a = R[i], b = R[i + 1];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, nx: -ty, ny: tx };
  };
  let acc = 0;
  for (let i = 0; i < n; i++) { legs[i].a = acc * RL; acc += wts[i] / wsum; legs[i].b = acc * RL; legs[i].km0 = legs.slice(0, i).reduce((a, l) => a + l.km, 0); }

  // --- timing ---
  const t0 = 0.34;
  const stampAt = Math.max(t0 + 0.9, Math.min(d - (tall ? 0.92 : 0.82), t0 + 2.2));
  // the last label lands before the total (in a half the route clears for it)
  const drawEnd = stampAt - (tall ? 0.3 : 0.6);
  let tacc = t0;
  for (const l of legs) { l.t0 = tacc; tacc += (drawEnd - t0) * ((l.b - l.a) / RL); l.t1 = tacc; }
  // head position (arc length) at time t: each leg eases out of and into its transition pin
  const headAt = t => {
    for (const l of legs) if (t < l.t1) {
      const p = seg(t, l.t0, l.t1);
      return l.a + (l.b - l.a) * lerp(p, ease.inOutCubic(p), 0.55);
    }
    return RL;
  };

  // --- build ---
  const cam = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `50% ${(top + L.U / 2).toFixed(0)}px` });
  cam.className = 'droute';
  const grp = el('div', cam, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `50% ${(top + L.U / 2).toFixed(0)}px` });
  const svg = sv('svg', grp, { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible' });
  const lw = Math.max(7, 12 * u);
  // a faint grid of map dots, so the line reads as a course across terrain rather than a chart
  const grid = sv('g', svg, { fill: S.muted, opacity: 0.0 });
  const gs = 60 * u;
  for (let y = top - 40 * u; y <= bandBot + 40 * u; y += gs) for (let x = 60; x <= W - 60; x += gs) sv('circle', grid, { cx: x.toFixed(1), cy: y.toFixed(1), r: (2.2 * u).toFixed(2) });
  // the planned course, hairline, ahead of the head
  const pathOf = (a, b, step = 4, off = null) => {
    let s = '';
    for (let x = a; ; x += step) {
      const q = Math.min(x, b), p = at(q), o = off ? off(q) : 0;
      s += (s ? 'L' : 'M') + (p.x + p.nx * o).toFixed(1) + ' ' + (p.y + p.ny * o).toFixed(1);
      if (q >= b) break;
    }
    return s;
  };
  const ghost = sv('path', svg, { d: pathOf(0, RL), fill: 'none', stroke: S.muted, 'stroke-width': Math.max(2, 3 * u), 'stroke-linecap': 'round', 'stroke-dasharray': `${(2 * u).toFixed(1)} ${(14 * u).toFixed(1)}` });
  const ink = S.ink;
  for (const l of legs) {
    l.path = sv('path', svg, { fill: 'none', stroke: ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    if (l.style === 'solid') l.path.setAttribute('stroke-width', lw);
    if (l.style === 'wave') l.path.setAttribute('stroke-width', lw * 0.62);
    if (l.style === 'dots') { l.path.setAttribute('stroke-width', lw * 1.15); l.path.setAttribute('stroke-dasharray', `0.01 ${(lw * 2.5).toFixed(1)}`); }
    // the wave fades to the centre line at both ends so it meets the transition pins cleanly
    const amp = lw * 1.1, wl = lw * 4.2;
    l.off = l.style === 'wave' ? s => amp * Math.sin(((s - l.a) / wl) * Math.PI * 2) * clamp((s - l.a) / (wl * 0.6)) * clamp((l.b - s) / (wl * 0.6)) : null;
  }
  // label ticks: from the middle of each leg to its label row
  for (let i = 0; i < n; i++) {
    const l = legs[i], m = at((l.a + l.b) / 2);
    l.mid = m;
    l.up = rows === 2 && i % 2 === 1;
    const y1 = l.up ? bandTop - L.tick + 6 * u : belowTop - 6 * u;
    l.tick = sv('line', svg, { x1: m.x.toFixed(1), x2: m.x.toFixed(1), y1: m.y.toFixed(1), y2: m.y.toFixed(1), stroke: S.muted, 'stroke-width': Math.max(2, 2.5 * u) });
    l.ty = y1;
    l.mdot = sv('circle', svg, { cx: m.x.toFixed(1), cy: m.y.toFixed(1), r: (5.5 * u).toFixed(1), fill: S.muted });
  }
  // pins: start, every transition, finish
  const pinR = Math.max(8, 13 * u);
  const pins = [0, ...legs.map(l => l.b)].map((s, i) => {
    const p = at(s);
    const g = sv('g', svg, { transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})` });
    const c = sv('circle', g, { r: pinR, fill: S.bg, stroke: ink, 'stroke-width': Math.max(3.5, 5 * u) });
    return { g, c, p, s, i };
  });
  // finish ripple + head
  const ripple = sv('circle', svg, { r: pinR, fill: 'none', stroke: S.accent, 'stroke-width': Math.max(2.5, 4 * u), opacity: 0 });
  const halo = sv('circle', svg, { r: pinR * 2, fill: S.accent, opacity: 0 });
  const head = sv('circle', svg, { r: pinR * 1.05, fill: S.accent, opacity: 0 });

  // labels: distance in condensed type, discipline in small caps, each line rising out of a mask
  const line = (parent, text, size, family, weight, ls, color, y, base) => {
    const box = el('div', parent, { position: 'absolute', left: '0', top: (y - size * base - size * 0.08).toFixed(1) + 'px', height: (size * 1.16).toFixed(1) + 'px', overflow: 'hidden', width: '100%' });
    const tx = el('div', box, { position: 'absolute', left: '0', right: '0', top: (size * 0.08).toFixed(1) + 'px', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px', lineHeight: '1', letterSpacing: ls + 'em', color });
    tx.textContent = text;
    return tx;
  };
  for (const l of legs) {
    l.wd = Math.max(widthOf(l.dist, L.distS, CF, CW, CL), l.name ? widthOf(l.name, L.nameS, BF, BW, 0.08) : 0) + 20;
    l.cx = clamp(l.mid.x, 50 + l.wd / 2, W - 50 - l.wd / 2);
  }
  // labels sharing a row keep a clear gap: push the later one right, then pull back from the edge
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (legs[i].up === legs[j].up) {
    const A = legs[i], B = legs[j], need = A.wd / 2 + B.wd / 2 + 56 * u - (B.cx - A.cx);
    if (need > 0) { const sh = clamp(need, 0, W - 50 - B.wd / 2 - B.cx); B.cx += sh; A.cx = Math.max(50 + A.wd / 2, A.cx - (need - sh)); }
  }
  for (const l of legs) {
    const wd = l.wd, cx = l.cx;
    const y0 = l.up ? bandTop - L.tick - L.lab : belowTop;
    l.lab = el('div', grp, { position: 'absolute', left: (cx - wd / 2).toFixed(1) + 'px', top: '0', width: wd.toFixed(1) + 'px', height: H + 'px', pointerEvents: 'none' });
    const distBase = y0 + L.distS * cM.cap, nameBase = distBase + 16 * u + L.nameS * bM.cap;
    l.t1el = line(l.lab, l.dist, L.distS, CF, CW, CL, ink, distBase, cM.base);
    l.t2el = l.name ? line(l.lab, l.name, L.nameS, BF, BW, 0.08, S.muted, nameBase, bM.base) : null;
  }
  // the km counter riding the head
  const ctrS = Math.max(52, 84 * u);
  const ctr = el('div', grp, { padding: `0 ${(0.12 * ctrS).toFixed(0)}px`, margin: `0 ${(-0.12 * ctrS).toFixed(0)}px`, background: S.bg, position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', fontFamily: `"${CF}"`, fontWeight: CW, fontSize: ctrS + 'px', lineHeight: '1', letterSpacing: CL + 'em', color: ink });
  const ctrNum = el('span', ctr), ctrUnit = el('span', ctr, { color: S.muted, marginLeft: '0.18em' });
  ctrUnit.textContent = unit;
  const cdec = dec || 1;
  const ctrMaxW = widthOf(fmt(sum, cdec) + ' ' + unit, ctrS, CF, CW, CL);
  // the total
  const tot = el('div', cam, { position: 'absolute', left: '0', top: (totBase - L.totS * cM.base).toFixed(1) + 'px', width: W + 'px', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: `"${CF}"`, fontWeight: CW, fontSize: L.totS.toFixed(1) + 'px', lineHeight: '1', letterSpacing: CL + 'em', color: ink, transformOrigin: `50% ${(L.totS * (cM.base - cM.cap / 2)).toFixed(1)}px` });
  el('span', tot).textContent = totNum;
  if (totUnit) el('span', tot, { color: S.accent, marginLeft: '0.12em' }).textContent = totUnit;

  // sound cues (lib/sfx.mjs): a click as each leg completes and its pin pops, a thud when the total stamps; kept 0.25 s apart
  const sounds = [...legs.map(l => ({ t: l.t1 - 0.03, s: 'click' })), { t: stampAt + 0.11, s: 'thud' }]
    .reduce((k, c) => (k.length && c.t - k[k.length - 1].t < 0.25 ? k : [...k, c]), []);
  return Object.assign(t => {
    {
      // a slow push in over the whole moment, with a small jolt when the total lands
      const land = t - stampAt - 0.11;
      const jolt = land > 0 ? Math.exp(-land * 16) * Math.sin(land * 60) * 7 * u : 0;
      cam.style.transform = `translateY(${jolt.toFixed(2)}px) scale(${(1 + 0.035 * ease.inOutCubic(seg(t, 0.2, d))).toFixed(4)})`;

      const intro = ease.outCubic(seg(t, 0.12, 0.42));
      grid.setAttribute('opacity', (0.22 * intro).toFixed(3));
      ghost.setAttribute('opacity', (0.75 * intro).toFixed(3));

      const s = headAt(t);
      for (const l of legs) {
        const e = clamp(s, l.a, l.b);
        l.path.setAttribute('d', e > l.a + 0.5 ? pathOf(l.a, e, l.style === 'wave' ? 2 : 4, l.off) : '');
      }
      // pins pop when the head reaches them
      for (const p of pins) {
        const tp = p.i === 0 ? t0 - 0.06 : legs[p.i - 1].t1 - 0.03;
        const k = Math.max(0, spring(t - tp, 3.2, 0.45));
        p.g.setAttribute('transform', `translate(${p.p.x.toFixed(1)} ${p.p.y.toFixed(1)}) scale(${k.toFixed(3)})`);
        p.g.style.display = k < 0.01 ? 'none' : '';
      }
      // labels pin in once their leg is complete
      for (const l of legs) {
        const tl = l.t1 - 0.04;
        const g = ease.outQuart(seg(t, tl, tl + 0.22));
        l.mdot.setAttribute('r', (5.5 * u * ease.outBack(seg(t, tl - 0.04, tl + 0.14), 2.4)).toFixed(2));
        l.tick.setAttribute('y2', lerp(l.mid.y, l.ty, g).toFixed(1));
        l.tick.style.opacity = g > 0 ? 1 : 0;
        const r1 = ease.outQuart(seg(t, tl + 0.06, tl + 0.4)), r2 = ease.outQuart(seg(t, tl + 0.12, tl + 0.46));
        l.t1el.style.transform = `translateY(${((1 - r1) * 105).toFixed(1)}%)`;
        if (l.t2el) l.t2el.style.transform = `translateY(${((1 - r2) * 110).toFixed(1)}%)`;
      }
      // head + counter
      const hp = at(s);
      const hOn = ease.outBack(seg(t, t0 - 0.1, t0 + 0.12), 2), hOff = ease.inCubic(seg(t, stampAt, stampAt + 0.2));
      const hs = Math.max(0, hOn);
      head.setAttribute('cx', hp.x.toFixed(1)); head.setAttribute('cy', hp.y.toFixed(1));
      head.setAttribute('r', (pinR * 1.05 * hs).toFixed(2)); head.setAttribute('opacity', hs > 0 ? 1 : 0);
      halo.setAttribute('cx', hp.x.toFixed(1)); halo.setAttribute('cy', hp.y.toFixed(1));
      const pulse = 0.5 + 0.5 * Math.sin((t - t0) * 9);
      halo.setAttribute('r', (pinR * (1.6 + 0.5 * pulse) * hs).toFixed(2));
      halo.setAttribute('opacity', (0.22 * (1 - 0.5 * pulse) * clamp(hs) * (1 - hOff)).toFixed(3));
      // finish: one accent ripple as the total lands
      const rp = seg(t, stampAt + 0.08, stampAt + 0.6);
      ripple.setAttribute('cx', hp.x.toFixed(1)); ripple.setAttribute('cy', hp.y.toFixed(1));
      ripple.setAttribute('r', (pinR * (1 + 2.6 * ease.outCubic(rp))).toFixed(2));
      ripple.setAttribute('opacity', rp > 0 && rp < 1 ? (1 - rp).toFixed(3) : 0);

      let km = 0;
      for (const l of legs) km += l.km * clamp((s - l.a) / (l.b - l.a || 1));
      ctrNum.textContent = fmt(km, cdec);
      const cIn = ease.outQuart(seg(t, t0 + 0.02, t0 + 0.3));
      const cx = clamp(hp.x + pinR * 1.6, 40, W - 40 - ctrMaxW), cy = hp.y - pinR * 1.5 - ctrS * cM.cap;
      ctr.style.transform = `translate(${cx.toFixed(1)}px, ${(cy - ctrS * (cM.base - cM.cap) + (1 - cIn) * 24 * u - hOff * 30 * u).toFixed(1)}px)`;
      ctr.style.opacity = (cIn * (1 - hOff)).toFixed(3);

      // half: the route clears the stage for the total
      if (!tall) {
        const g = ease.inCubic(seg(t, stampAt - 0.14, stampAt + 0.04));
        grp.style.opacity = (1 - g).toFixed(3);
        grp.style.transform = `translateY(${(-g * 40 * u).toFixed(1)}px) scale(${(1 - 0.06 * g).toFixed(4)})`;
      }
      // the total stamps: drops from oversized, slams, settles with a small spring
      const st = t - stampAt - (tall ? 0 : 0.01);
      if (st < 0) { tot.style.opacity = 0; }
      else {
        const slam = ease.inCubic(seg(st, 0, 0.11));
        const settle = st > 0.11 ? spring(st - 0.11, 4.5, 0.38) : 0;
        const sc = st < 0.11 ? lerp(1.55, 0.96, slam) : lerp(0.96, 1, settle);
        tot.style.opacity = clamp(st / 0.06).toFixed(3);
        tot.style.transform = `scale(${sc.toFixed(4)})`;
      }
    }
  }, { sounds });
}
