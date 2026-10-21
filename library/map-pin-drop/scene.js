// Map pin drop: a city drawn in code (seeded street grid, diagonal avenues, a river with bridges and tree-lined
// banks, parks, extruded blocks) flies in, turns and tilts into 2.5D; an accent pin drops with a squash-and-bounce
// and a pulse, a label card pops above it, and a dotted walking route draws in from the bottom.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

// colour helpers: every map tint is mixed from the look's own colours
const rgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
const css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
const lum = c => { const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function hueSat([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (!c) return { h: 0, s: 0 };
  const h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return { h: h * 60, s: c / (1 - Math.abs(mx + mn - 1)) };
}

const EXT = 5200, RW = 130, BANK = 24, SIDE = 7, PLAZA = 105;
const WALKER = '<circle cx="13.6" cy="3.6" r="2.4" stroke="none"/><path d="M12.4 7.4L10.6 14.2L8.2 21M10.6 14.2L14 17.2L14.6 21.4M12.4 7.4L9.2 9.6L8 12.6M12.4 7.4L14.8 10.4L17.6 11.4" fill="none"/>';

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const place = String(ctx.content.place || '').trim() || 'Alexanderplatz';
  const caption = String(ctx.content.caption ?? '').trim();
  const k = clamp(Math.min(W, H * 0.9) / 1080, 0.62, 1);
  const safe = (ctx.region && ctx.region.safeH) || H * 0.86;

  // ---- palette
  const BG = rgb(S.bg), INK = rgb(S.ink), ACC = rgb(S.accent), AC2 = rgb(S.accent2), BAND = rgb(S.onBand);
  const light = lum(BG) > 0.4;
  const tint = p => mix(BG, INK, p);
  const a2 = hueSat(AC2);
  const water = a2.s > 0.25 && a2.h > 150 && a2.h < 265 ? mix(BG, AC2, light ? 0.3 : 0.4) : light ? tint(0.23) : mix(BG, [0, 0, 0], 0.34);
  const C = {
    block: css(tint(light ? 0.065 : 0.08)),
    street: css(light ? [255, 255, 255] : tint(0.2)),
    park: css(tint(light ? 0.02 : 0.035)),
    tree: css(tint(light ? 0.12 : 0.14)),
    water: css(water),
    rail: css(tint(light ? 0.2 : 0.26)),
    roof: tint(light ? 0.12 : 0.16),
    wallHi: tint(light ? 0.17 : 0.12),
    wallLo: tint(light ? 0.27 : 0.055),
  };

  // ---- the city, in world units; the pin sits at (0, 0) on a round plaza
  let sd = 7;
  const R = () => rand(sd++);
  const run = sign => { const o = []; for (let p = 0; p < EXT;) { p += 140 + R() * 120; o.push(sign * p); } return o; };
  const xs = [...run(-1).reverse(), 0, ...run(1)], ys = [...run(-1).reverse(), 0, ...run(1)];
  const i0 = xs.indexOf(0), j0 = ys.indexOf(0);
  const xL = xs[i0 - 2], yB = ys[j0 + 1]; // the walking route comes up xL, turns along yB, ends up x = 0
  const hwx = i => (i === i0 ? 17 : (i - i0) % 4 === 0 ? 13 : 9);
  const hwy = j => (j === j0 || j === j0 + 1 ? 17 : (j - j0) % 4 === 0 ? 13 : 9);
  // the river is a graph y = fr(x), stroked as one thick line
  const fr = x => yB + 270 + 110 * Math.sin(x / 820) + 35 * Math.sin(x / 330 + 2.3);
  const dfr = x => (110 / 820) * Math.cos(x / 820) + (35 / 330) * Math.cos(x / 330 + 2.3);
  const riverHalf = x => (RW / 2 + BANK) * Math.sqrt(1 + dfr(x) ** 2);
  const river = new Path2D();
  for (let x = -EXT; x <= EXT; x += 40) x === -EXT ? river.moveTo(x, fr(x)) : river.lineTo(x, fr(x));
  const diags = [[0, 0, 0.62], [0, 0, 2.4], [-1500, -800, 1.08]].map(([ox, oy, a]) => ({ ox, oy, dx: Math.cos(a), dy: Math.sin(a) }));

  // streets, grouped by width; a few minor segments are left out so the grid isn't a perfect lattice
  const roads = new Map();
  const road = hw => (roads.has(hw) || roads.set(hw, new Path2D()), roads.get(hw));
  const lay = (lines, other, hwOf, protect, vertical) => lines.forEach((c, i) => {
    const hw = hwOf(i), p = road(hw);
    let open = false;
    for (let j = 0; j < other.length - 1; j++) {
      const m = (other[j] + other[j + 1]) / 2;
      const nearRiver = vertical ? Math.abs(m - fr(c)) < 320 : false;
      if (hw === 9 && c !== protect && !nearRiver && Math.hypot(c, m) > 320 && R() < 0.14) { open = false; continue; }
      const a = vertical ? [c, other[j]] : [other[j], c], b = vertical ? [c, other[j + 1]] : [other[j + 1], c];
      if (!open) p.moveTo(a[0], a[1]);
      p.lineTo(b[0], b[1]); open = true;
    }
  });
  lay(xs, ys, hwx, xL, true);
  lay(ys, xs, hwy, yB, false);
  for (const D of diags) { const p = road(15); p.moveTo(D.ox - D.dx * EXT * 1.6, D.oy - D.dy * EXT * 1.6); p.lineTo(D.ox + D.dx * EXT * 1.6, D.oy + D.dy * EXT * 1.6); }
  const plaza = new Path2D(); plaza.arc(0, 0, PLAZA, 0, Math.PI * 2);

  // bridges: every other vertical street, the route street, and each avenue where it meets the water
  const bridges = [];
  xs.forEach((x, i) => { if (Math.abs(x) < EXT - 200 && (i % 2 === 0 || x === xL || i === i0)) { const y = fr(x), h = riverHalf(x) + 4; bridges.push([x, y - h, x, y + h, hwx(i)]); } });
  for (const D of diags) {
    let prev = null;
    for (let s = -EXT * 1.6; s <= EXT * 1.6; s += 25) {
      const gx = D.ox + D.dx * s, gv = D.oy + D.dy * s - fr(gx);
      if (prev && Math.sign(gv) !== Math.sign(prev.g) && Math.abs(gx) < EXT) {
        let a = prev.s, b = s;
        for (let n = 0; n < 24; n++) { const m = (a + b) / 2; if (Math.sign(D.oy + D.dy * m - fr(D.ox + D.dx * m)) === Math.sign(prev.g)) a = m; else b = m; }
        const cx = D.ox + D.dx * a, cy = D.oy + D.dy * a, tl = Math.hypot(1, dfr(cx));
        const sinA = Math.abs(D.dx * dfr(cx) / tl - D.dy / tl);
        const hh = (RW / 2 + BANK) / Math.max(0.3, sinA) + 4;
        bridges.push([cx - D.dx * hh, cy - D.dy * hh, cx + D.dx * hh, cy + D.dy * hh, 15]);
      }
      prev = { s, g: gv };
    }
  }

  // parks: two near the pin plus a scatter, as rounded blobs filled with tree canopies
  const parkCells = new Set();
  const parks = new Path2D(), trees = new Path2D();
  const tree = (x, y, r) => { trees.moveTo(x + r, y); trees.arc(x, y, r, 0, Math.PI * 2); };
  const addPark = (ia, ib, ja, jb) => {
    for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) parkCells.add(i + ',' + j);
    const x0 = xs[ia] + hwx(ia) + 5, x1 = xs[ib + 1] - hwx(ib + 1) - 5, y0 = ys[ja] + hwy(ja) + 5, y1 = ys[jb + 1] - hwy(jb + 1) - 5;
    parks.roundRect(x0, y0, x1 - x0, y1 - y0, Math.min(46, (x1 - x0) / 3, (y1 - y0) / 3));
    for (let x = x0 + 22; x < x1 - 16; x += 30) for (let y = y0 + 22; y < y1 - 16; y += 30) {
      if (R() < 0.3) continue;
      tree(x + (R() - 0.5) * 12, y + (R() - 0.5) * 12, 8 + R() * 5);
    }
  };
  addPark(i0 + 1, i0 + 2, j0 - 3, j0 - 2);
  addPark(i0 - 4, i0 - 3, j0 - 1, j0 - 1);
  for (let i = 2; i < xs.length - 3; i++) for (let j = 2; j < ys.length - 3; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (Math.hypot(cx, cy) > 700 && Math.abs(cy - fr(cx)) > 400 && rand(i * 71 + j * 13) < 0.035 && !parkCells.has(i + ',' + j)) addPark(i, i, j, j);
  }
  // a line of trees along both banks, broken where bridges cross
  for (let x = -EXT; x <= EXT; x += 36) {
    if (bridges.some(B => Math.abs((B[0] + B[2]) / 2 - x) < 40) || rand(x * 0.37 + 3) < 0.18) continue;
    const off = RW / 2 + BANK / 2;
    tree(x, fr(x) - off * Math.sqrt(1 + dfr(x) ** 2), 9);
    tree(x + 18, fr(x + 18) + off * Math.sqrt(1 + dfr(x + 18) ** 2), 9);
  }

  // buildings: lots carved out of each block, cleared around avenues, water and the plaza
  const blocked = (x0, y0, x1, y1) => {
    const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (const D of diags) {
      const s = cs.map(([x, y]) => (x - D.ox) * D.dy - (y - D.oy) * D.dx);
      if (Math.min(...s) < 22 && Math.max(...s) > -22) return true;
    }
    const sr = cs.map(([x, y]) => y - fr(x)), hr = riverHalf((x0 + x1) / 2) + 10;
    if (Math.min(...sr) < hr && Math.max(...sr) > -hr) return true;
    return Math.hypot(clamp(0, x0, x1), clamp(0, y0, y1)) < PLAZA + 12;
  };
  const blds = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const dist = Math.hypot((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
    if (dist > 1500 + 700 * rand(i * 131 + j * 17) || parkCells.has(i + ',' + j)) continue;
    const x0 = xs[i] + hwx(i) + SIDE, x1 = xs[i + 1] - hwx(i + 1) - SIDE, y0 = ys[j] + hwy(j) + SIDE, y1 = ys[j + 1] - hwy(j + 1) - SIDE;
    const w = x1 - x0, h = y1 - y0;
    const nx = w > h ? 1 + Math.floor(R() * 2.8) : w > 110 ? 2 : 1;
    const ny = h >= w ? 1 + Math.floor(R() * 2.8) : h > 110 ? 2 : 1;
    const cuts = n => { const c = [0]; for (let q = 1; q < n; q++) c.push((q + (R() - 0.5) * 0.35) / n); c.push(1); return c; };
    const cx = cuts(nx), cy = cuts(ny), G = 4;
    for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
      const lx0 = x0 + w * cx[a] + (a ? G : 0), lx1 = x0 + w * cx[a + 1] - (a < nx - 1 ? G : 0);
      const ly0 = y0 + h * cy[b] + (b ? G : 0), ly1 = y0 + h * cy[b + 1] - (b < ny - 1 ? G : 0);
      if (R() < 0.07 || lx1 - lx0 < 16 || ly1 - ly0 < 16 || blocked(lx0, ly0, lx1, ly1)) continue;
      const hgt = 14 + R() ** 2 * 48 + 44 * Math.exp(-dist / 650) + (R() < 0.05 ? 64 : 0);
      blds.push({ x0: lx0, y0: ly0, x1: lx1, y1: ly1, h: hgt, p: new Float32Array(8), sy: 0, hs: 0 });
    }
  }

  // walking route: up xL from below the frame, across the bridge, along yB, up to the plaza; dots every 30 units
  const routeDots = (() => {
    const P = [[xL, yB + 1250], [xL, yB], [0, yB], [0, 0]], r = 50, pts = [P[0]];
    for (let i = 1; i < P.length - 1; i++) {
      const [a, b, c] = [P[i - 1], P[i], P[i + 1]];
      const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const p0 = [b[0] - (b[0] - a[0]) / la * r, b[1] - (b[1] - a[1]) / la * r], p2 = [b[0] + (c[0] - b[0]) / lc * r, b[1] + (c[1] - b[1]) / lc * r];
      for (let s = 0; s <= 1.001; s += 0.1) pts.push([lerp(lerp(p0[0], b[0], s), lerp(b[0], p2[0], s), s), lerp(lerp(p0[1], b[1], s), lerp(b[1], p2[1], s), s)]);
    }
    pts.push(P[P.length - 1]);
    const out = []; let acc = 0, next = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay);
      while (next <= acc + L) { const f = (next - acc) / L; out.push({ x: ax + (bx - ax) * f, y: ay + (by - ay) * f, s: next }); next += 36; }
      acc += L;
    }
    return out.filter(o => o.s < acc - 95);
  })();
  const routeLen = routeDots.length ? routeDots[routeDots.length - 1].s : 1;

  // ---- DOM: map canvas, haze toward the horizon, label card
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  const haze = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H * 0.5 + 'px', zIndex: 5, pointerEvents: 'none',
    background: `linear-gradient(to bottom, ${css(BG, 0.96)} 0%, ${css(BG, 0.6)} 32%, ${css(BG, 0)} 100%)` });

  const nameSize = fitSize([place], S.display.font, S.display.weight, 800 * k, 120 * k * (S.display.scale || 1), S.display.ls);
  const capSize = Math.max(44, 54 * k), iconS = 52 * k, iconGap = 12 * k;
  const padX = 48 * k, padT = 44 * k, padB = 42 * k;
  const nameW = textWidth(place, nameSize, S.display.font, S.display.weight) + S.display.ls * nameSize * (place.length - 1);
  const capW = caption ? textWidth(caption, capSize, S.body.font, S.body.weight) + S.body.ls * capSize * caption.length + iconS + iconGap : 0;
  const cardW = Math.max(nameW, capW) + padX * 2;
  const nb = padT + nameSize * 0.76, capTop = nb + nameSize * 0.24 + 14 * k;
  const cardH = caption ? capTop + capSize * 1.25 + padB : nb + nameSize * 0.24 + padB;
  const tq = 36 * k, tailH = tq * 0.6;
  const capC = css(mix(INK, BG, 0.7));
  const iconC = contrast(ACC, INK) >= 3 ? S.accent : capC;
  const card = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: cardW + 'px', height: cardH + tailH + 'px', zIndex: 20,
    transformOrigin: `50% ${cardH + tailH}px`, willChange: 'transform', filter: `drop-shadow(0 ${16 * k}px ${24 * k}px rgba(0,0,0,${light ? 0.2 : 0.45}))` });
  el('div', card, { position: 'absolute', left: cardW / 2 - tq / 2 + 'px', top: cardH - tq * 0.6 + 'px', width: tq + 'px', height: tq + 'px', background: S.ink, transform: 'rotate(45deg)', borderRadius: 5 * k + 'px' });
  const body = el('div', card, { position: 'absolute', left: '0', top: '0', width: cardW + 'px', height: cardH + 'px', background: S.ink, borderRadius: 34 * k + 'px', overflow: 'hidden' });
  const nameKT = new KineticText(body, [{ at: 0, text: place, dur: 0.45 }], { family: S.display.font, weight: S.display.weight, size: nameSize, ls: S.display.ls,
    color: S.bg, x: cardW / 2, y: nb, z: 2, stagger: Math.min(0.022, 0.26 / place.length), roll: 0.55, blur: 8 });
  let capRow = null;
  if (caption) {
    capRow = el('div', body, { position: 'absolute', left: '0', top: capTop + 'px', width: cardW + 'px', height: capSize * 1.25 + 'px', display: 'flex', alignItems: 'center',
      justifyContent: 'center', gap: iconGap + 'px', zIndex: 3 });
    const walk = /walk|foot|stroll|step/i.test(caption);
    const ic = el('svg', capRow, { width: iconS + 'px', height: iconS + 'px', flex: 'none' }, { viewBox: '0 0 24 24', fill: iconC, stroke: iconC, 'stroke-width': '2.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    ic.innerHTML = walk ? WALKER : '<circle cx="12" cy="12" r="5" stroke="none"/><circle cx="12" cy="12" r="9" fill="none" stroke-width="1.8" opacity=".55"/>';
    el('span', capRow, { fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: capSize + 'px', letterSpacing: S.body.ls + 'em', color: capC, whiteSpace: 'nowrap', lineHeight: '1' }).textContent = caption;
  }

  // pin: a teardrop, tip at (0, 0), head centred hc above it
  const pr = 64 * k, hc = 142 * k, pinTop = hc + pr;
  const pin = new Path2D();
  { const b = Math.asin(pr / hc); pin.moveTo(0, 0); pin.arc(0, -hc, pr, b, Math.PI - b, true); pin.closePath(); }
  const pinGrad = g.createLinearGradient(-pr, 0, pr, 0);
  pinGrad.addColorStop(0, css(mix(ACC, [255, 255, 255], 0.08))); pinGrad.addColorStop(0.55, css(ACC)); pinGrad.addColorStop(1, css(mix(ACC, [0, 0, 0], 0.16)));

  // ---- timing (scales with the moment's length)
  const zoomEnd = clamp(0.44 * d, 0.78, 1.3), landT = zoomEnd - 0.16, dropT = landT - 0.3, cardT = landT + 0.06;
  const routeT0 = landT + 0.14, routeT1 = Math.min(routeT0 + 0.95, d - 0.36);
  const Z0 = 0.28, TILT = 42;
  const camAt = t => {
    const e = ease.inOutCubic(seg(t, -0.3, zoomEnd));
    const dr = ease.inOutCubic(seg(t, zoomEnd - 0.15, d));
    const z = Z0 * Math.pow(1 / Z0, e) * (1 + 0.06 * dr);
    const th = (lerp(-26, -8, e) + 3 * dr) * Math.PI / 180;
    const ph = TILT * ease.inOutCubic(seg(t, 0.05, zoomEnd + 0.12)) * Math.PI / 180;
    const tx = lerp(420, 0, e), ty = lerp(640, 0, e), ay = lerp(H * 0.5, Math.min(H * (H > W ? 0.62 : 0.72), safe - 80 * k), e);
    const cz = Math.cos(th) * z, sz = Math.sin(th) * z, cp = Math.cos(ph);
    const a = cz, c = -sz, b = sz * cp, dd = cz * cp;
    return { a, b, c, d: dd, e: W / 2 - (a * tx + c * ty), f: ay - (b * tx + dd * ty), z, th, ph, cp, up: z * Math.sin(ph), tiltP: ph / (TILT * Math.PI / 180) };
  };

  const order = [];
  const drawBuildings = M => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const st = Math.sin(M.th), ct = Math.cos(M.th);
    // every footprint is axis-aligned, so wall visibility and shade are shared per side: light from the left
    const N = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([nx, ny]) => {
      const nu = nx * ct - ny * st, nv = nx * st + ny * ct;
      return { vis: nv > 0.01, col: css(mix(C.wallLo, C.wallHi, clamp(0.5 + 0.5 * (-0.8 * nu + 0.6 * nv)))) };
    });
    order.length = 0;
    for (const B of blds) {
      const P = B.p, hs = B.h * M.up;
      P[0] = M.a * B.x0 + M.c * B.y0 + M.e; P[1] = M.b * B.x0 + M.d * B.y0 + M.f;
      P[2] = M.a * B.x1 + M.c * B.y0 + M.e; P[3] = M.b * B.x1 + M.d * B.y0 + M.f;
      P[4] = M.a * B.x1 + M.c * B.y1 + M.e; P[5] = M.b * B.x1 + M.d * B.y1 + M.f;
      P[6] = M.a * B.x0 + M.c * B.y1 + M.e; P[7] = M.b * B.x0 + M.d * B.y1 + M.f;
      const mnx = Math.min(P[0], P[2], P[4], P[6]), mxx = Math.max(P[0], P[2], P[4], P[6]);
      const mny = Math.min(P[1], P[3], P[5], P[7]) - hs, mxy = Math.max(P[1], P[3], P[5], P[7]);
      if (mnx > W + 10 || mxx < -10 || mny > H + 10 || mxy < -10) continue;
      B.hs = hs; B.sy = (P[1] + P[5]) / 2;
      order.push(B);
    }
    const roofC = css(C.roof);
    if (M.up * 60 < 0.6) { // flat: one path for every footprint
      g.beginPath();
      for (const B of order) { const P = B.p; g.moveTo(P[0], P[1]); g.lineTo(P[2], P[3]); g.lineTo(P[4], P[5]); g.lineTo(P[6], P[7]); g.closePath(); }
      g.fillStyle = roofC; g.fill();
      return;
    }
    order.sort((u, v) => u.sy - v.sy);
    for (const B of order) {
      const P = B.p, hs = B.hs;
      for (let s = 0; s < 4; s++) {
        if (!N[s].vis) continue;
        const i = s * 2, j = ((s + 1) % 4) * 2;
        g.beginPath(); g.moveTo(P[i], P[i + 1]); g.lineTo(P[j], P[j + 1]); g.lineTo(P[j], P[j + 1] - hs); g.lineTo(P[i], P[i + 1] - hs); g.closePath();
        g.fillStyle = N[s].col; g.fill();
      }
      g.beginPath(); g.moveTo(P[0], P[1] - hs); g.lineTo(P[2], P[3] - hs); g.lineTo(P[4], P[5] - hs); g.lineTo(P[6], P[7] - hs); g.closePath();
      g.fillStyle = roofC; g.fill();
    }
  };

  return {
    sounds: [{ t: landT, s: 'pop-dry' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      if (t < 0 || t > d) return;
      const M = camAt(t);
      const world = () => g.setTransform(M.a * dpr, M.b * dpr, M.c * dpr, M.d * dpr, M.e * dpr, M.f * dpr);

      // ground
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = C.block; g.fillRect(0, 0, cv.width, cv.height);
      world();
      g.lineCap = 'butt'; g.lineJoin = 'round';
      g.strokeStyle = C.street;
      for (const [hw, p] of roads) { g.lineWidth = hw * 2; g.stroke(p); }
      g.fillStyle = C.street; g.fill(plaza);
      g.strokeStyle = C.park; g.lineWidth = RW + BANK * 2; g.stroke(river);
      g.strokeStyle = C.water; g.lineWidth = RW; g.stroke(river);
      for (const [x0, y0, x1, y1, hw] of bridges) {
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
        g.strokeStyle = C.rail; g.lineWidth = hw * 2 + 8; g.stroke();
        g.strokeStyle = C.street; g.lineWidth = hw * 2; g.stroke();
      }
      g.fillStyle = C.park; g.fill(parks);
      g.fillStyle = C.tree; g.fill(trees);
      drawBuildings(M);

      // walking route, on top like a navigation overlay
      const rp = seg(t, routeT0, routeT1);
      if (rp > 0 && routeDots.length) {
        const front = ease.outCubic(rp) * (routeLen + 60);
        world();
        const ring = new Path2D(), dot = new Path2D();
        for (const D of routeDots) {
          if (D.s > front) break;
          const r = 12 * ease.outBack(clamp((front - D.s) / 110), 2.2);
          if (r <= 0.2) continue;
          ring.moveTo(D.x + r + 5, D.y); ring.arc(D.x, D.y, r + 5, 0, Math.PI * 2);
          dot.moveTo(D.x + r, D.y); dot.arc(D.x, D.y, r, 0, Math.PI * 2);
        }
        g.fillStyle = css(BG, light ? 1 : 0.85); g.fill(ring);
        g.fillStyle = S.accent; g.fill(dot);
      }

      // pin: shadow, pulse rings, then the body with squash and stretch
      const px = M.e, py = M.f; // world (0, 0) on screen
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (t >= dropT) {
        const u = seg(t, dropT, landT), tl = t - landT, fallH = py + pinTop + 120 * k;
        let lift = (1 - u * u) * fallH, sx = 1, sy = 1 + 0.16 * u * (tl < 0 ? 1 : 0);
        if (tl >= 0) {
          const q = seg(tl, 0.05, 0.3);
          lift = 40 * k * 4 * q * (1 - q);
          const sq = 0.24 * Math.exp(-((tl / 0.045) ** 2)) + 0.09 * Math.exp(-(((tl - 0.31) / 0.04) ** 2));
          sy = 1 - sq + (q > 0 && q < 1 ? 0.05 : 0); sx = 1 + 0.6 * sq;
        }
        const near = clamp(1 - lift / (fallH * 0.7));
        // pulse: a strong double ring on impact, then a softer heartbeat through the hold
        for (let i = 0; i < 6; i++) {
          const t0 = landT + (i < 2 ? i * 0.34 : 0.34 + (i - 1) * 0.62), s = seg(t, t0, t0 + 1.05);
          if (s <= 0 || s >= 1) continue;
          const amp = i < 2 ? 1 : 0.55;
          const rr = lerp(30, 240, ease.outCubic(s)) * k;
          g.beginPath(); g.ellipse(px, py, rr, rr * M.cp, 0, 0, Math.PI * 2);
          g.fillStyle = css(ACC, 0.14 * amp * (1 - s)); g.fill();
          g.strokeStyle = css(ACC, 0.85 * amp * (1 - s) ** 1.4); g.lineWidth = lerp(9, 2, s) * k; g.stroke();
        }
        // soft contact shadow
        const shR = 46 * k * (0.35 + 0.65 * near);
        const sh = g.createRadialGradient(px, py, 0, px, py, shR);
        sh.addColorStop(0, `rgba(0,0,0,${(light ? 0.3 : 0.55) * near})`); sh.addColorStop(1, 'rgba(0,0,0,0)');
        g.save(); g.translate(px, py); g.scale(1, M.cp * 0.7); g.translate(-px, -py);
        g.fillStyle = sh; g.beginPath(); g.arc(px, py, shR, 0, Math.PI * 2); g.fill(); g.restore();
        // body
        g.save();
        g.translate(px, py - lift); g.scale(sx, sy);
        g.fillStyle = pinGrad; g.fill(pin);
        g.beginPath(); g.arc(0, -hc, pr * 0.38, 0, Math.PI * 2); g.fillStyle = css(BAND); g.fill();
        g.restore();
      }
      haze.style.opacity = (0.9 * M.tiltP).toFixed(3);

      // label card pops out of the pin, name rolls in, caption follows
      const cp = seg(t, cardT, cardT + 0.45);
      card.style.display = cp > 0 ? '' : 'none';
      if (cp > 0) {
        const sc = 0.3 + 0.7 * ease.outBack(cp, 1.6);
        const tipY = py - pinTop - 18 * k;
        card.style.transform = `translate(${px - cardW / 2}px, ${tipY - cardH - tailH + (1 - ease.outCubic(cp)) * 36 * k}px) scale(${sc})`;
        card.style.opacity = clamp(cp * 5);
        nameKT.frame(t - cardT - 0.07);
        if (capRow) {
          const q = ease.outCubic(seg(t, cardT + 0.2, cardT + 0.55));
          capRow.style.opacity = q; capRow.style.transform = `translateY(${(1 - q) * 22 * k}px)`;
        }
      }
    },
    dispose() { cv.width = cv.height = 0; },
  };
}
