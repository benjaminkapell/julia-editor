// Coach's tactics board: a tilted pitch inks itself in, magnet pucks drop into formation,
// chalk arrows draw the move and the last one curls into a ring under the condensed label.
import { stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// the condensed face isn't preloaded by the engine: measure only once it is in
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

// pitch geometry in metres (yards for american football): u across, v down from the far end line
const arc = (cu, cv, r, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cu + r * Math.cos(a), cv + r * Math.sin(a)]; });
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]];
const flip = (pl, L) => pl.map(([u, v]) => [u, L - v]);
const PI = Math.PI;

const SPORTS = {
  football() {
    const L = 105, box = [rect(-20.16, 0, 20.16, 16.5), rect(-9.16, 0, 9.16, 5.5), arc(0, 11, 9.15, 0.645, 2.497, 24), arc(-34, 0, 1, 0, PI / 2, 8), arc(34, 0, 1, PI / 2, PI, 8)];
    return {
      w: 68, view: 50, L, vAct: 33, above: 2.5,
      lines: [rect(-34, 0, 34, L), rect(-3.66, -2, 3.66, 0), ...box, [[-34, L / 2], [34, L / 2]], arc(0, L / 2, 9.15, 0, 2 * PI, 64), ...box.map(p => flip(p, L))],
      spots: [[0, 11], [0, L / 2], [0, L - 11]],
      fills: Array.from({ length: 9 }, (_, i) => rect(-34, i * 2 * L / 18, 34, (i * 2 + 1) * L / 18)),
      pucks: [[2, 31, 1], [-21, 21, 1], [20, 19.5, 1], [-4, 21.5, 1], [-9, 12.5, 0], [6.5, 12, 0], [0.5, 24.5, 0], [0, 2.4, 0]],
      ball: 0, shift: [2.4, 0.6],
      arrows: [{ from: 0, to: 2, bend: -2.5, kind: 'pass' }, { from: 3, to: [-1.5, 10.5], bend: -3.5, kind: 'run', mover: true }, { from: 2, to: 'ring', bend: 6, kind: 'final' }],
      ring: [-1.5, 8.2, 2.5],
    };
  },
  handball() {
    const L = 40, six = [...arc(-1.5, 0, 6, PI, PI / 2, 20), ...arc(1.5, 0, 6, PI / 2, 0, 20)];
    const nine = [arc(-1.5, 0, 9, 2.807, PI / 2, 22), [[-1.5, 9], [1.5, 9]], arc(1.5, 0, 9, PI / 2, 0.335, 22)];
    return {
      w: 20, view: 21, L, vAct: 14.2, above: 1.3,
      lines: [rect(-10, 0, 10, L), rect(-1.5, -1, 1.5, 0), six, [[-0.5, 7], [0.5, 7]], [[-10, L / 2], [10, L / 2]], flip(six, L)],
      dashed: nine,
      spots: [],
      fills: [[...six, [7.5, 0], [-7.5, 0]]],
      pucks: [[0.5, 13.2, 1], [-6.6, 11.6, 1], [6.9, 11.2, 1], [-1.3, 7.5, 1], [-5, 7.1, 0], [2.4, 7.5, 0], [6.3, 6.5, 0], [0.5, 1.4, 0]],
      ball: 0, shift: [0.9, 0],
      arrows: [{ from: 0, to: 2, bend: -1, kind: 'pass' }, { from: 3, to: [3.4, 8.7], bend: 1, kind: 'run', mover: true }, { from: 2, to: 'ring', bend: -2.4, kind: 'final' }],
      ring: [-0.9, 0.6, 0.85],
    };
  },
  basketball() {
    const L = 28, a = Math.acos(6.6 / 6.75);
    const end = [rect(-2.45, 0, 2.45, 5.8), arc(0, 5.8, 1.8, 0, 2 * PI, 40), [[-6.6, 0], [-6.6, 2.99], ...arc(0, 1.575, 6.75, PI - a, a, 48), [6.6, 2.99], [6.6, 0]],
      [[-0.9, 1.2], [0.9, 1.2]], arc(0, 1.575, 0.23, 0, 2 * PI, 16), arc(0, 1.575, 1.25, PI, 0, 20)];
    return {
      w: 15, view: 15.6, L, vAct: 11.3, above: 0.8,
      lines: [rect(-7.5, 0, 7.5, L), ...end, [[-7.5, L / 2], [7.5, L / 2]], arc(0, L / 2, 1.8, 0, 2 * PI, 40), ...end.map(p => flip(p, L))],
      spots: [],
      fills: [rect(-2.45, 0, 2.45, 5.8), flip(rect(-2.45, 0, 2.45, 5.8), L)],
      pucks: [[0, 10, 1], [-5.6, 6.2, 1], [5.8, 7.2, 1], [2.4, 3.6, 1], [-0.4, 8.4, 0], [-4.3, 5.1, 0], [4.4, 5.9, 0], [1, 2.6, 0]],
      ball: 0, shift: [0.7, 0],
      arrows: [{ from: 0, to: 2, bend: -0.8, kind: 'pass' }, { from: 3, to: [-1.8, 2.8], bend: -1, kind: 'run', mover: true }, { from: 2, to: 'ring', bend: 1.6, kind: 'final' }],
      ring: [0, 1.575, 0.7],
    };
  },
  americanfootball() {
    const L = 70, yard = [], hash = [];
    for (let v = 10; v < L; v += 5) yard.push([[-26.65, v], [26.65, v]]);
    for (let v = 11; v < L; v++) if (v % 5) for (const [a, b] of [[-26.2, -25.5], [-3.4, -2.8], [2.8, 3.4], [25.5, 26.2]]) hash.push([[a, v], [b, v]]);
    return {
      w: 53.3, view: 48, L, vAct: 32, above: 1,
      lines: [rect(-26.65, 0, 26.65, L), ...yard, [[-3.08, 0], [3.08, 0]]],
      ticks: hash,
      spots: [],
      fills: [rect(-26.65, 0, 26.65, 10), ...Array.from({ length: 6 }, (_, i) => rect(-26.65, 10 + i * 10, 26.65, 15 + i * 10))],
      pucks: [[0, 30, 1], [-17, 23, 1], [16.5, 23, 1], [4.5, 31, 1], [-16, 17, 0], [15, 16.5, 0], [-3, 12.5, 0], [4, 18.5, 0]],
      ball: 0, shift: [0, 0],
      arrows: [{ from: 2, to: [10, 8.5], bend: -2.5, kind: 'run', mover: true }, { from: 1, to: [-10, 12], bend: 2.5, kind: 'run' }, { from: 0, to: 'ring', bend: -5, kind: 'final' }],
      ring: [9.5, 5.5, 3],
    };
  },
};

// quadratic bezier from a to b, bowed sideways by `bend`
const curve = (a, b, bend, n = 48) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  const c = [(a[0] + b[0]) / 2 - dy / l * bend, (a[1] + b[1]) / 2 + dx / l * bend];
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return [s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]; });
};
const cum = pts => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
// sub-polyline between lengths a and b
const cut = (pts, a, b) => {
  const c = cum(pts), out = [];
  const at = s => { let i = 1; while (i < c.length - 1 && c[i] < s) i++; const f = (s - c[i - 1]) / ((c[i] - c[i - 1]) || 1); return [lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)]; };
  out.push(at(a));
  for (let i = 0; i < pts.length; i++) if (c[i] > a && c[i] < b) out.push(pts[i]);
  out.push(at(b));
  return out;
};
const D = pts => pts.length ? 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') : '';

let uid = 0;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const key = SPORTS[ctx.content.sport] ? ctx.content.sport : 'football';
  const sp = SPORTS[key]();
  const label = (ctx.content.label || 'Spielplan').toUpperCase().slice(0, 24);
  const C = S.cond || S.display;
  const id = 'tb' + (++uid);

  // ---- layout: label on top, the action block of the board below it, centred in the safe area
  const safe = ctx.region?.safeH ?? H * 0.86;
  const full = !ctx.place || ctx.place === 'full';
  const P = 2400, TH0 = full ? 40 : 48, TH = TH0 * PI / 180;
  const size = fitSize([label], C.font, C.weight, W * 0.84, Math.min(240, H * 0.135), C.ls ?? 0);
  const capH = size * 0.72, pad = Math.min(W, H) * 0.07;
  const reach = k => { const Y = sp.vAct * k; return Y * Math.cos(TH) * P / (P - Y * Math.sin(TH)); };
  const gapOf = k => size * 0.5 + sp.above * k;
  let k = W * 0.88 / sp.view;
  while (k > 2 && capH + gapOf(k) + reach(k) > safe - pad * 2) k *= 0.98;
  const block = capH + gapOf(k) + reach(k);
  const top = Math.max(pad, (safe - block) / 2);
  const base = top + capH, oy = base + gapOf(k);
  const dotR = clamp(Math.min(W, H * 1.2) * 0.03, 18, 34);
  const lw = 2.6 * Math.sqrt(Math.min(W, H) / 1080);

  // timeline, squeezed for short moments
  const sc = clamp((d - 0.85) / 2.2, 0.5, 1.1);
  const T = x => 0.1 + (x - 0.1) * sc;

  // ---- svg layers
  const svg = sv('svg', shell.panel, { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible' });
  const defs = sv('defs', svg);
  // chalk: a little tooth knocked out of the strokes, edges roughened
  const f = sv('filter', defs, { id: id + 'c', x: '-10%', y: '-10%', width: '120%', height: '120%' });
  sv('feTurbulence', f, { type: 'fractalNoise', baseFrequency: '0.75', numOctaves: '2', seed: '7', result: 'n' });
  sv('feDisplacementMap', f, { in: 'SourceGraphic', in2: 'n', scale: '2.2', xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' });
  sv('feColorMatrix', f, { in: 'n', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.6 0 0 0 -0.55', result: 'm' });
  sv('feComposite', f, { in: 'd', in2: 'm', operator: 'in' });
  // the near end of the board falls away so the eye stays on the play
  const grad = sv('linearGradient', defs, { id: id + 'g', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: H });
  const g0 = sv('stop', grad, { offset: '0', 'stop-color': '#fff' }), g1 = sv('stop', grad, { offset: '0.7', 'stop-color': '#fff' });
  sv('stop', grad, { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0.12' });
  const mask = sv('mask', defs, { id: id + 'm', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H });
  sv('rect', mask, { x: 0, y: 0, width: W, height: H, fill: `url(#${id}g)` });
  const fadeFrom = Math.min(0.92, (oy + reach(k) + dotR * 3) / H);
  g0.setAttribute('offset', '0'); g1.setAttribute('offset', fadeFrom.toFixed(3));

  const board = sv('g', svg, { mask: `url(#${id}m)` });
  const fills = sp.fills.map(() => sv('path', board, { fill: S.ink }));
  const lines = sp.lines.map(() => sv('path', board, { fill: 'none', stroke: S.ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1 }));
  const dashed = (sp.dashed || []).map(() => sv('path', board, { fill: 'none', stroke: S.ink, 'stroke-linecap': 'butt' }));
  const ticks = sv('path', board, { fill: 'none', stroke: S.ink, 'stroke-linecap': 'round' });
  const spots = sp.spots.map(() => sv('path', board, { fill: S.ink }));

  const chalk = sv('g', svg, { filter: `url(#${id}c)` });
  const ringFill = sv('path', svg, { fill: S.accent });
  const pulse = sv('path', svg, { fill: 'none', stroke: S.accent });
  const ring = sv('path', chalk, { fill: 'none', stroke: S.accent, 'stroke-linecap': 'round', pathLength: 1 });
  const pk = sv('g', svg);

  // ---- arrows (pitch space), trimmed so they leave a puck and land on a puck or the ring
  const rM = dotR * 1.35 / k;
  const [ru, rv, rr] = sp.ring;
  const arrows = sp.arrows.map((a, i) => {
    const A = sp.pucks[a.from], B = a.to === 'ring' ? [ru, rv] : typeof a.to === 'number' ? sp.pucks[a.to] : a.to;
    const raw = curve(A, B, a.bend), len = cum(raw).at(-1);
    const endTrim = a.to === 'ring' ? rr * 1.15 : typeof a.to === 'number' ? rM : 0;
    const pts = cut(raw, rM, Math.max(rM + 0.1, len - endTrim));
    const col = a.kind === 'final' ? S.accent : S.ink;
    const line = sv('path', chalk, { fill: 'none', stroke: col, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const head = sv('path', chalk, { fill: 'none', stroke: col, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const win = a.kind === 'final' ? [1.36, 1.8] : i === 0 ? [0.9, 1.2] : [1.08, 1.42];
    return { ...a, raw, pts, line, head, win };
  });
  const finalA = arrows.at(-1), mover = arrows.find(a => a.mover);

  // ---- pucks: magnets on the board, a short cylinder with a contact shadow
  const pucks = sp.pucks.map(([u, v, us], i) => {
    const g = sv('g', pk);
    const shadow = sv('ellipse', g, { fill: '#000' });
    const side = sv('path', g, us ? { fill: S.accent, style: 'filter:brightness(0.62)' } : { fill: S.bg, stroke: S.ink });
    const topE = sv('ellipse', g, us ? { fill: S.accent } : { fill: S.bg, stroke: S.ink });
    const a = rand(i * 7 + 3) * PI * 2, r = sp.w * (0.08 + rand(i * 11 + 1) * 0.08);
    return { u, v, us, i, g, shadow, side, topE, from: [u + Math.cos(a) * r, v + Math.sin(a) * r * 0.6] };
  });
  const ball = sv('circle', pk, { fill: S.ink, stroke: S.bg });

  const text = new KineticText(shell.panel, [{ at: 0, text: label, dur: 0.5 }], {
    family: C.font, weight: C.weight, size, ls: C.ls ?? 0, color: S.ink, x: W / 2, y: base, z: 30, stagger: 0.022, roll: 0.5, blur: 8 });

  return {
    sounds: [{ t: T(0.32) + 0.15, s: 'pop-dry' }, { t: T(1.92), s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // camera: settles from a steep tilt, then keeps a slow push
      const cam = ease.outCubic(seg(t, 0.05, T(1.2)));
      const drift = seg(t, T(1.2), d);
      const th = (lerp(TH0 + 16, TH0, cam) - 2.5 * drift) * PI / 180;
      const kk = k * lerp(0.9, 1, cam) * (1 + 0.03 * drift);
      const cth = Math.cos(th), sth = Math.sin(th);
      const pr = (u, v) => { const X = u * kk, Y = v * kk, s = P / (P - Y * sth); return [W / 2 + X * s, oy + Y * cth * s, s]; };
      const prAll = pts => pts.map(p => pr(p[0], p[1]));

      // board ink
      const fillIn = ease.outCubic(seg(t, T(0.25), T(0.9)));
      sp.fills.forEach((pl, i) => { fills[i].setAttribute('d', D(prAll(pl)) + 'Z'); fills[i].style.opacity = 0.035 * fillIn; });
      sp.lines.forEach((pl, i) => {
        const q = ease.inOutCubic(seg(t, T(0.08 + i * 0.035), T(0.6 + i * 0.035)));
        const P2 = prAll(pl), mid = P2[P2.length >> 1][2];
        lines[i].setAttribute('d', q > 0 ? D(P2) : '');
        lines[i].setAttribute('stroke-dasharray', `${q.toFixed(4)} 2`);
        lines[i].setAttribute('stroke-width', (lw * mid).toFixed(2));
        lines[i].style.opacity = 0.5;
      });
      const late = ease.outCubic(seg(t, T(0.4), T(0.85)));
      (sp.dashed || []).forEach((pl, i) => {
        dashed[i].setAttribute('d', D(prAll(pl)));
        dashed[i].setAttribute('stroke-width', lw);
        dashed[i].setAttribute('stroke-dasharray', `${(lw * 5).toFixed(1)} ${(lw * 4).toFixed(1)}`);
        dashed[i].style.opacity = 0.5 * late;
      });
      if (sp.ticks) { ticks.setAttribute('d', sp.ticks.map(pl => D(prAll(pl))).join('')); ticks.setAttribute('stroke-width', lw); ticks.style.opacity = 0.4 * late; }
      sp.spots.forEach(([u, v], i) => { spots[i].setAttribute('d', D(prAll(arc(u, v, Math.max(0.25, 3 / kk), 0, 2 * PI, 12))) + 'Z'); spots[i].style.opacity = 0.5 * late; });

      // pucks drop in (staggered), slide into formation; defence shuffles towards the ball
      const shuffle = ease.inOutCubic(seg(t, T(1.0), T(1.6)));
      const run = ease.inOutCubic(seg(t, T(1.38), T(2.0)));
      const pos = pucks.map(p => {
        const t0 = T(0.32 + p.i * 0.05);
        const slide = ease.outCubic(seg(t, t0, t0 + 0.42 * sc + 0.08));
        let u = lerp(p.from[0], p.u, slide), v = lerp(p.from[1], p.v, slide);
        if (!p.us) { u += sp.shift[0] * shuffle; v += sp.shift[1] * shuffle; }
        if (mover && sp.pucks[mover.from] === sp.pucks[p.i] && run > 0) {
          const c = cum(mover.raw), s = c.at(-1) * 0.82 * run;
          [u, v] = cut(mover.raw, 0, Math.max(0.001, s)).at(-1);
        }
        const land = spring(t - t0, 2.4, 0.5);
        return { p, u, v, lift: Math.abs(1 - land) * dotR * 4.5, alpha: clamp((t - t0) * 12) };
      });
      const sorted = pos.slice().sort((a, b) => a.v - b.v);
      sorted.forEach(o => pk.insertBefore(o.p.g, ball));
      for (const o of pos) {
        const { p } = o;
        if (o.alpha <= 0) { p.g.style.display = 'none'; continue; }
        p.g.style.display = '';
        const [x, y, s] = pr(o.u, o.v);
        const rx = dotR * s, ry = rx * cth, hgt = dotR * 0.42 * s * sth, yy = y - o.lift - hgt;
        p.g.style.opacity = o.alpha;
        const sh = clamp(o.lift / (dotR * 4.5));
        Object.entries({ cx: x, cy: y + hgt * 0.4, rx: rx * (1.05 + sh * 0.4), ry: ry * (1.05 + sh * 0.4) }).forEach(([a, val]) => p.shadow.setAttribute(a, val.toFixed(1)));
        p.shadow.style.opacity = 0.28 * (1 - sh * 0.7);
        p.side.setAttribute('d', `M${(x - rx).toFixed(1)} ${yy.toFixed(1)}L${(x - rx).toFixed(1)} ${(yy + hgt).toFixed(1)}A${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${(x + rx).toFixed(1)} ${(yy + hgt).toFixed(1)}L${(x + rx).toFixed(1)} ${yy.toFixed(1)}Z`);
        Object.entries({ cx: x, cy: yy, rx, ry }).forEach(([a, val]) => p.topE.setAttribute(a, val.toFixed(1)));
        if (!p.us) { p.side.setAttribute('stroke-width', (3 * s).toFixed(1)); p.topE.setAttribute('stroke-width', (3.4 * s).toFixed(1)); }
      }

      // chalk arrows: the tip leads, the head snaps on at the end
      const aw = lw * 4;
      let ballAt = null;
      for (const a of arrows) {
        const q = (a.kind === 'final' ? ease.inOutCubic : ease.outCubic)(seg(t, T(a.win[0]), T(a.win[1])));
        const S2 = prAll(a.pts), c = cum(S2), L = c.at(-1);
        const part = q > 0 ? cut(S2, 0, Math.max(0.5, L * q)) : [];
        const wdt = aw * (a.kind === 'final' ? 1.25 : 1);
        a.line.setAttribute('d', D(part));
        a.line.setAttribute('stroke-width', wdt.toFixed(1));
        a.line.setAttribute('stroke-dasharray', a.kind === 'run' ? `${(wdt * 2.2).toFixed(1)} ${(wdt * 2).toFixed(1)}` : 'none');
        const hq = ease.outBack(seg(t, T(a.win[1] - 0.06), T(a.win[1] + 0.12)), 2);
        if (hq > 0 && part.length > 1) {
          const tip = part.at(-1), bk = cut(S2, Math.max(0, L - 14), Math.max(0.5, L - 13.5))[0];
          let dx = tip[0] - bk[0], dy = tip[1] - bk[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
          const hs = wdt * 3.4 * hq, sp2 = 0.55;
          const p1 = [tip[0] - hs * (dx * Math.cos(sp2) - dy * Math.sin(sp2)), tip[1] - hs * (dy * Math.cos(sp2) + dx * Math.sin(sp2))];
          const p2 = [tip[0] - hs * (dx * Math.cos(sp2) + dy * Math.sin(sp2)), tip[1] - hs * (dy * Math.cos(sp2) - dx * Math.sin(sp2))];
          a.head.setAttribute('d', D([p1, tip, p2]));
          a.head.setAttribute('stroke-width', wdt.toFixed(1));
        } else a.head.setAttribute('d', '');
        // the ball rides the tip of every ball arrow
        if (a.kind !== 'run' && q > 0) ballAt = q < 1 ? part.at(-1) : a === finalA ? pr(ru, rv) : S2.at(-1);
      }
      const [bx0, by0] = (() => { const o = pos[sp.ball]; const [x, y, s] = pr(o.u, o.v); return [x + dotR * 0.9 * s, y - dotR * 0.5 * s - o.lift]; })();
      const bpos = ballAt || [bx0, by0];
      const bAlpha = pos[sp.ball].alpha * clamp(seg(t, T(0.75), T(0.9)));
      ball.setAttribute('cx', bpos[0].toFixed(1)); ball.setAttribute('cy', bpos[1].toFixed(1));
      ball.setAttribute('r', (dotR * 0.36).toFixed(1)); ball.setAttribute('stroke-width', (dotR * 0.14).toFixed(1));
      ball.style.opacity = bAlpha;

      // target ring: hand-drawn, slightly over one turn, a soft fill and a single pulse
      const rq = ease.inOutCubic(seg(t, T(1.7), T(1.98)));
      const loopPts = Array.from({ length: 65 }, (_, i) => { const f = i / 64, a = -2.1 + f * PI * 2 * 1.08, r = rr * (1 + 0.07 * f); return [ru + Math.cos(a) * r, rv + Math.sin(a) * r]; });
      ring.setAttribute('d', rq > 0 ? D(prAll(loopPts)) : '');
      ring.setAttribute('stroke-dasharray', `${rq.toFixed(4)} 2`);
      ring.setAttribute('stroke-width', (aw * 1.15).toFixed(1));
      const fq = ease.outCubic(seg(t, T(1.85), T(2.1)));
      ringFill.setAttribute('d', fq > 0 ? D(prAll(arc(ru, rv, rr * (0.6 + 0.4 * fq), 0, 2 * PI, 40))) + 'Z' : '');
      ringFill.style.opacity = 0.2 * fq;
      const pq = seg(t, T(1.92), T(2.45));
      pulse.setAttribute('d', pq > 0 && pq < 1 ? D(prAll(arc(ru, rv, rr * (1.1 + 1.2 * ease.outCubic(pq)), 0, 2 * PI, 48))) + 'Z' : '');
      pulse.setAttribute('stroke-width', lw * 1.4);
      pulse.style.opacity = 0.7 * (1 - pq);

      text.frame(t - T(1.82));
    },
  };
}
