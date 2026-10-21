// Talent flow map: a calm, flat Natural Earth map. The camera starts close on the origin country, which fills
// accent; then it pulls back as 1-4 arcs fly out to the destinations. Each destination fills a lighter green as
// its arc lands, its dot pops with a pulse and its German label sets; small dots keep travelling along the routes.
import { geoMercator, geoPath, geoArea, geoCentroid, geoDistance, geoGraticule } from 'd3-geo';
import { feature } from 'topojson-client';
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const world = await (await fetch('/library/_assets/world-50m.json')).json();
const COUNTRIES = feature(world, world.objects.countries).features.filter(f => f.properties.name !== 'Antarctica');

// German names for the usual suspects (labels fall back to these, inputs may use them too)
const DE = {
  'United States of America': 'USA', Germany: 'Deutschland', Spain: 'Spanien', Italy: 'Italien', France: 'Frankreich',
  'United Kingdom': 'England', Netherlands: 'Niederlande', Belgium: 'Belgien', Switzerland: 'Schweiz', Austria: 'Österreich',
  Poland: 'Polen', Turkey: 'Türkei', Greece: 'Griechenland', Portugal: 'Portugal', Brazil: 'Brasilien', Argentina: 'Argentinien',
  Canada: 'Kanada', Mexico: 'Mexiko', Japan: 'Japan', China: 'China', 'Saudi Arabia': 'Saudi-Arabien', 'United Arab Emirates': 'VAE',
  Qatar: 'Katar', Australia: 'Australien', Russia: 'Russland', Sweden: 'Schweden', Norway: 'Norwegen', Denmark: 'Dänemark',
  Finland: 'Finnland', Croatia: 'Kroatien', Serbia: 'Serbien', Lithuania: 'Litauen', 'South Korea': 'Südkorea', India: 'Indien',
  'South Africa': 'Südafrika', Egypt: 'Ägypten', Morocco: 'Marokko', Ireland: 'Irland', Czechia: 'Tschechien', Hungary: 'Ungarn',
  Slovenia: 'Slowenien', Slovakia: 'Slowakei', Romania: 'Rumänien', Bulgaria: 'Bulgarien', Ukraine: 'Ukraine', Israel: 'Israel',
  Iceland: 'Island', Colombia: 'Kolumbien', Chile: 'Chile', Uruguay: 'Uruguay', Nigeria: 'Nigeria', Ghana: 'Ghana', Senegal: 'Senegal',
  'Bosnia and Herz.': 'Bosnien', Montenegro: 'Montenegro', Latvia: 'Lettland', Estonia: 'Estland', Luxembourg: 'Luxemburg',
};
const ALIAS = { usa: 'United States of America', us: 'United States of America', 'united states': 'United States of America', 'vereinigte staaten': 'United States of America',
  uk: 'United Kingdom', england: 'United Kingdom', 'großbritannien': 'United Kingdom', 'great britain': 'United Kingdom', 'czech republic': 'Czechia',
  holland: 'Netherlands', 'korea': 'South Korea', uae: 'United Arab Emirates', 'bosnia and herzegovina': 'Bosnia and Herz.', 'türkiye': 'Turkey' };
const norm = s => String(s || '').trim().toLowerCase();
function findCountry(q) {
  const n = norm(q);
  if (!n) return null;
  const name = ALIAS[n] || Object.keys(DE).find(k => norm(DE[k]) === n) || n;
  return COUNTRIES.find(f => norm(f.properties.name) === norm(name))
    || COUNTRIES.find(f => norm(f.properties.name).startsWith(n))
    || COUNTRIES.find(f => n.length > 3 && norm(f.properties.name).includes(n)) || null;
}
// the main landmass (contiguous USA, mainland France…): fitting and dots use it, the fill uses the whole country
function mainland(f) {
  const g = f.geometry;
  if (g.type !== 'MultiPolygon') return f;
  let best = null, ba = -1;
  for (const c of g.coordinates) { const p = { type: 'Polygon', coordinates: c }, a = geoArea(p); if (a > ba) { ba = a; best = p; } }
  return { type: 'Feature', geometry: best, properties: f.properties };
}

// colour helpers: every map tint is mixed from the look's own colours
const rgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mixc = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
const css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
const lum = c => { const f = v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const r = clamp(Math.min(W, safe * 1.25) / 1080, 0.7, 1);

  // ---- content (falls back to the sample)
  const C = ctx.content || {};
  let from = findCountry(C.from);
  let tos = (Array.isArray(C.to) ? C.to : String(C.to || '').split('\n')).map((q, i) => ({ f: findCountry(q), i })).filter(o => o.f && o.f !== from).slice(0, 4);
  let labels = Array.isArray(C.labels) ? C.labels : String(C.labels || '').split('\n');
  if (!from || !tos.length) {
    from = findCountry('United States of America');
    tos = ['Germany', 'Spain', 'Italy'].map((q, i) => ({ f: findCountry(q), i }));
    labels = [];
  }
  const fromName = from.properties.name;
  const title = String(C.title ?? '').trim();

  // ---- palette
  const BG = rgb(S.bg), INK = rgb(S.ink), ACC = rgb(S.accent);
  const light = lum(BG) > 0.4;
  const tint = p => mixc(BG, INK, p);
  const LAND = tint(light ? 0.085 : 0.13), BORDER = tint(light ? 0.22 : 0.26), GRID = tint(light ? 0.06 : 0.07);
  const DEST = mixc(LAND, ACC, light ? 0.42 : 0.5);
  const onAcc = contrast(BG, ACC) >= contrast(INK, ACC) ? S.bg : S.ink;

  // ---- layout: title on top, the map area below, everything above TikTok's overlay
  const full = H > 1200;
  const titleLs = S.display.ls;
  const tw = (l, size) => textWidth(l, size, S.display.font, S.display.weight) * (1 + titleLs * 0.35);
  // one line if it fits big, else the most balanced two (or three) lines
  const wrap = (size, nl) => {
    const words = title.split(/\s+/).filter(Boolean);
    if (nl === 1 || words.length < 2) return [words.join(' ')];
    let best = null;
    const rec = (i, acc) => {
      if (acc.length === nl - 1) { const ls = [...acc, words.slice(i).join(' ')]; const m = Math.max(...ls.map(l => tw(l, size))); if (!best || m < best.m) best = { m, ls }; return; }
      for (let j = i + 1; j < words.length; j++) rec(j, [...acc, words.slice(i, j).join(' ')]);
    };
    rec(0, []);
    return best ? best.ls : [words.join(' ')];
  };
  let tSize = Math.round((full ? 92 : 80) * Math.min(1, W / 1080)), tLines = [];
  if (title) {
    const maxW = 940;
    outer: for (; tSize > 46; tSize -= 2) for (const nl of [1, 2, 3]) {
      if (nl === 3 && tSize > 56) continue;
      const ls = wrap(tSize, nl);
      if (ls.every(l => tw(l, tSize) <= maxW) && (nl === 1 || ls.length === nl)) { tLines = ls; break outer; }
    }
    if (!tLines.length) tLines = wrap(tSize, 3);
  }
  const lh = tSize * 1.06;
  const titleTop = full ? Math.max(150, H * 0.1) : Math.max(34, H * 0.05);
  const titleBot = title ? titleTop + tLines.length * lh : titleTop - 30;
  const rect = { x0: 56, x1: W - 96, y0: titleBot + (full ? 70 : 34), y1: safe - (full ? 40 : 22) };

  // ---- projection in base units, then a 2D camera (scale k, centre c) on top
  const proj = geoMercator().scale(400).translate([0, 0]).precision(0.2);
  const path = geoPath(proj);
  const P = f => proj(geoCentroid(mainland(f)));
  const O = { f: from, p: P(from), label: DE[fromName] || fromName };
  const D = tos.map(({ f, i }) => ({ f, p: P(f), label: String(labels[i] || '').trim() || DE[f.properties.name] || f.properties.name }));
  const n = D.length;

  // arcs: screen-space style quadratic curves in base units, bowed upwards, farther ones bow higher
  const NS = 72;
  D.forEach((o, i) => {
    const [x0, y0] = O.p, [x1, y1] = o.p, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    let nx = -dy / L, ny = dx / L;
    if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
    const lift = L * (0.26 + 0.03 * i);
    const cx = (x0 + x1) / 2 + nx * lift, cy = (y0 + y1) / 2 + ny * lift;
    o.arc = Array.from({ length: NS }, (_, j) => { const u = j / (NS - 1), a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; return [a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1]; });
  });

  // ---- type sizes
  const labSize = Math.max(44, Math.round(60 * r)), pillSize = Math.max(40, Math.round(46 * r));
  const lab = o => ({ w: textWidth(o.label, labSize, S.display.font, S.display.weight) * (1 + S.display.ls * 0.4) + 6, h: labSize * 1.1 });
  const pillPad = pillSize * 0.42;
  const pillDim = { w: textWidth(O.label, pillSize, S.display.font, S.display.weight) * (1 + S.display.ls * 0.4) + pillPad * 2, h: pillSize * 1.5 };
  D.forEach(o => Object.assign(o, lab(o)));

  // ---- final framing: fit dots + arcs + labels into the map area (labels are fixed px, so iterate)
  const pts = [O.p, ...D.map(o => o.p)];
  let bx0 = Math.min(...pts.map(p => p[0])), bx1 = Math.max(...pts.map(p => p[0])), by0 = Math.min(...pts.map(p => p[1])), by1 = Math.max(...pts.map(p => p[1]));
  const minSpan = 70; // base units (~10° of longitude): never zoom into a single street
  const grow = (a, b) => { const m = (a + b) / 2, s = Math.max(b - a, minSpan) / 2; return [m - s, m + s]; };
  [bx0, bx1] = grow(bx0, bx1); [by0, by1] = grow(by0, by1);
  const rw = rect.x1 - rect.x0, rh = rect.y1 - rect.y0, rc = [(rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2];
  let kF = Math.min(rw * 0.8 / (bx1 - bx0), rh * 0.7 / (by1 - by0));
  let cF = [(bx0 + bx1) / 2, (by0 + by1) / 2];
  const toS = (p, k, c, ctr = rc) => [(p[0] - c[0]) * k + ctr[0], (p[1] - c[1]) * k + ctr[1]];
  const gap = 18;
  const DIRS = [[1, 0, 0], [1, 0.75, 1], [0.15, 1, 2], [1, -0.75, 3], [0.15, -1, 4], [-1, 0, 5], [-1, 0.75, 6], [-1, -0.75, 7]];
  let place = [];
  const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const layout = (k, c) => {
    const sd = D.map(o => toS(o.p, k, c)), so = toS(O.p, k, c);
    const arcs = D.map(o => o.arc.map(p => toS(p, k, c)));
    const boxes = [], dotBoxes = [so, ...sd].map(([x, y]) => ({ x0: x - 14, x1: x + 14, y0: y - 14, y1: y + 14 }));
    const items = [{ o: O, s: so, w: pillDim.w, h: pillDim.h, pref: [2, 6, 1, 4] }, ...D.map((o, i) => ({ o, s: sd[i], w: o.w, h: o.h, pref: [0, 1, 3] }))];
    const res = [];
    for (const it of items) {
      let best = null;
      for (const [ux, uy, id] of DIRS) for (const extra of [0, 34, 80, 130]) {
        const cx = it.s[0] + ux * (it.w / 2 + gap + extra), cy = it.s[1] + uy * (it.h / 2 + gap + extra);
        const b = { x0: cx - it.w / 2, x1: cx + it.w / 2, y0: cy - it.h / 2, y1: cy + it.h / 2 };
        let sc = extra * 1.2 + (it.pref.includes(id) ? it.pref.indexOf(id) * 6 : 40);
        for (const o of boxes) if (overlaps(b, { x0: o.x0 - 10, x1: o.x1 + 10, y0: o.y0 - 6, y1: o.y1 + 6 })) sc += 1e4;
        for (const o of dotBoxes) if (overlaps(b, o)) sc += 5e3;
        for (const a of arcs) for (let j = 4; j < a.length - 2; j += 3) if (a[j][0] > b.x0 && a[j][0] < b.x1 && a[j][1] > b.y0 && a[j][1] < b.y1) sc += 25;
        if (best === null || sc < best.sc) best = { sc, b, cx, cy, extra };
      }
      boxes.push(best.b);
      res.push({ ...best, it, lead: best.extra > 0 ? 'edge' : null });
    }
    // clustered destinations: a tidy callout column beside them, elbow leaders, in map order top to bottom
    const xs = sd.map(p => p[0]);
    if (n >= 2 && (Math.max(...xs) - Math.min(...xs) < rw * 0.42) ) {
      const side = xs.reduce((a, b) => a + b, 0) / n >= so[0] ? 1 : -1;
      const colX = side > 0 ? Math.max(...xs) + 46 : Math.min(...xs) - 46;
      const order = D.map((o, i) => i).sort((a, b) => sd[a][1] - sd[b][1]);
      const sp = D[0].h + 16, ys = order.map(i => sd[i][1]);
      for (let q = 1; q < ys.length; q++) ys[q] = Math.max(ys[q], ys[q - 1] + sp);
      const shift = order.reduce((a, i, q) => a + sd[i][1] - ys[q], 0) / n;
      order.forEach((i, q) => {
        const o = D[i], cy = ys[q] + shift, cx = colX + side * o.w / 2;
        const b = { x0: cx - o.w / 2, x1: cx + o.w / 2, y0: cy - o.h / 2, y1: cy + o.h / 2 };
        boxes[i + 1] = b;
        const [x, y] = sd[i], e1 = colX - side * 26, e2 = colX - side * 8;
        res[i + 1] = { ...res[i + 1], b, cx, cy, extra: 1, lead: [[e1 - x, cy - y], [e2 - x, cy - y]] };
      });
    }
    let ux0 = Infinity, ux1 = -Infinity, uy0 = Infinity, uy1 = -Infinity;
    const add = (x0, x1, y0, y1) => { ux0 = Math.min(ux0, x0); ux1 = Math.max(ux1, x1); uy0 = Math.min(uy0, y0); uy1 = Math.max(uy1, y1); };
    for (const b of [...boxes, ...dotBoxes]) add(b.x0, b.x1, b.y0, b.y1);
    for (const a of arcs) for (const [x, y] of a) add(x - 6, x + 6, y - 6, y + 6);
    return { res, u: { x0: ux0, x1: ux1, y0: uy0, y1: uy1 } };
  };
  for (let it = 0; it < 8; it++) {
    const { res, u } = layout(kF, cF);
    place = res;
    const ratio = Math.min(rw / (u.x1 - u.x0), rh / (u.y1 - u.y0));
    // recentre the union inside the map area, shrink the map if it overflows
    const du = [(u.x0 + u.x1) / 2 - rc[0], (u.y0 + u.y1) / 2 - rc[1]];
    cF = [cF[0] + du[0] / kF, cF[1] + du[1] / kF];
    if (ratio < 1) kF *= Math.max(0.6, ratio * 0.985);
    else if (Math.abs(du[0]) < 1 && Math.abs(du[1]) < 1) break;
  }
  const off = place.map(p => [p.cx - toS(p.it.o.p, kF, cF)[0], p.cy - toS(p.it.o.p, kF, cF)[1]]);
  // start: close on the origin, centred in the map area
  const k0 = kF * 1.6, c0 = O.p;

  // ---- timing (scaled to the clip length)
  const f = clamp((d - 0.9) / 2.4, 0.62, 1.2);
  const T = x => x * f;
  const tFill = T(0.3), tCam0 = T(0.5), tCam1 = T(1.8);
  const arcDur = T(0.95);
  D.forEach((o, i) => { o.t0 = T(0.72 + i * 0.14); o.t1 = o.t0 + arcDur; });
  const TRIP = 1.1; // seconds for a travelling dot to cross a route

  // ---- DOM (everything but the title sits in `world`, which takes the slow push-in)
  const world = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1, transformOrigin: `${rc[0]}px ${rc[1]}px` });
  const svgMap = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 }, { viewBox: `0 0 ${W} ${H}` });
  const cam = el('g', svgMap);
  el('path', cam, { fill: 'none', stroke: css(GRID), strokeWidth: '1.2' }, { d: path(geoGraticule().step([10, 10]).extentMajor([[-180, -80], [180, 84]])()), 'vector-effect': 'non-scaling-stroke' });
  const special = new Map([[from, 'o'], ...D.map(o => [o.f, o])]);
  for (const c of COUNTRIES) {
    if (special.has(c)) continue;
    el('path', cam, { fill: css(LAND), stroke: css(BORDER), strokeWidth: '1', strokeLinejoin: 'round' }, { d: path(c), 'vector-effect': 'non-scaling-stroke' });
  }
  // a highlighted country is split: its core (mainland + nearby islands) fills, far territories (Alaska, Guiana…) stay land
  const split = cf => {
    const g = cf.geometry, m = geoCentroid(mainland(cf));
    if (g.type !== 'MultiPolygon') return [cf, null];
    const near = [], far = [];
    for (const c of g.coordinates) (geoDistance(geoCentroid({ type: 'Polygon', coordinates: c }), m) < 0.2 ? near : far).push(c);
    const mp = cs => ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: cs }, properties: {} });
    return [mp(near), far.length ? mp(far) : null];
  };
  for (const o of [O, ...D]) {
    const [core, rest] = split(o.f);
    if (rest) el('path', cam, { fill: css(LAND), stroke: css(BORDER), strokeWidth: '1' }, { d: path(rest), 'vector-effect': 'non-scaling-stroke' });
    o.el = el('path', cam, { fill: css(LAND), stroke: css(BORDER), strokeWidth: '1' }, { d: path(core), 'vector-effect': 'non-scaling-stroke' });
  }

  // quiet the map under the title and into TikTok's overlay
  const fadeTop = titleBot + (full ? 60 : 20);
  el('div', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: fadeTop + 'px', zIndex: 2, background: `linear-gradient(${css(BG, title ? 0.94 : 0.6)} ${title ? 62 : 20}%, ${css(BG, 0)})` });
  el('div', world, { position: 'absolute', left: '0', top: safe - 30 + 'px', width: W + 'px', height: H - safe + 30 + 'px', zIndex: 2, background: `linear-gradient(${css(BG, 0)}, ${css(BG, 0.85)})` });

  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 3, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const aw = Math.max(5, 8 * r);
  for (const o of D) {
    o.casing = el('path', svg, { fill: 'none', stroke: S.bg, strokeOpacity: '0.85', strokeWidth: aw + 6 + 'px', strokeLinecap: 'round', strokeLinejoin: 'round' });
    o.line = el('path', svg, { fill: 'none', stroke: S.accent, strokeWidth: aw + 'px', strokeLinecap: 'round', strokeLinejoin: 'round' });
    o.lead = el('path', svg, { fill: 'none', stroke: S.ink, strokeOpacity: '0.55', strokeWidth: '2' });
    o.trav = [0, 1, 2].map(() => el('circle', svg, { fill: S.ink }, { r: aw * 0.75 }));
    o.head = el('circle', svg, { fill: S.ink }, { r: aw * 1.15 });
    o.ring = el('circle', svg, { fill: 'none', stroke: S.accent, strokeWidth: '3' });
    o.dot = el('circle', svg, { fill: S.ink, stroke: S.accent, strokeWidth: aw * 0.9 + 'px' }, { r: 10 * r + 3 });
  }
  O.ring = el('circle', svg, { fill: 'none', stroke: S.accent, strokeWidth: '3' });
  O.lead = el('path', svg, { fill: 'none', stroke: S.ink, strokeOpacity: '0.55', strokeWidth: '2' });
  O.dot = el('circle', svg, { fill: S.ink, stroke: S.bg, strokeWidth: 5 * r + 'px' }, { r: 12 * r + 3 });

  const halo = `0 0 2px ${S.bg}, 0 0 10px ${css(BG, 0.9)}, 0 0 22px ${css(BG, 0.7)}`;
  const mk = (o, isPill) => {
    const e = el('div', world, { position: 'absolute', left: '0', top: '0', zIndex: 4, whiteSpace: 'nowrap', fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight,
      fontSize: (isPill ? pillSize : labSize) + 'px', letterSpacing: S.display.ls * 0.6 + 'em', lineHeight: '1', willChange: 'transform' });
    if (isPill) Object.assign(e.style, { background: S.accent, color: onAcc, padding: `${pillSize * 0.25}px ${pillPad}px`, borderRadius: pillSize * 0.75 + 'px', height: pillDim.h + 'px', lineHeight: pillDim.h - pillSize * 0.5 + 'px', boxSizing: 'border-box' });
    else Object.assign(e.style, { color: S.ink, textShadow: halo, height: o.h + 'px', lineHeight: o.h + 'px' });
    e.textContent = o.label;
    return e;
  };
  O.tag = mk(O, true);
  D.forEach(o => { o.tag = mk(o, false); });

  // title: words rise out of a mask, line by line
  const tWords = [];
  if (title) {
    const box = el('div', shell.panel, { position: 'absolute', left: '0', top: titleTop + 'px', width: W + 'px', zIndex: 5, textAlign: 'center' });
    tLines.forEach((line, li) => {
      const row = el('div', box, { overflow: 'hidden', height: lh + 'px', paddingBottom: tSize * 0.1 + 'px', marginBottom: -tSize * 0.1 + 'px',
        fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: tSize + 'px', letterSpacing: titleLs + 'em', lineHeight: lh + 'px', color: S.ink, whiteSpace: 'nowrap' });
      line.split(' ').forEach((w, wi, arr) => {
        const s = el('span', row, { display: 'inline-block', willChange: 'transform' });
        s.textContent = w;
        if (wi < arr.length - 1) row.appendChild(document.createTextNode(' '));
        tWords.push({ s, li });
      });
    });
  }

  const polyD = (a, p) => {
    if (p <= 0) return '';
    const x = p * (a.length - 1), j = Math.floor(x), u = x - j;
    let s = `M${a[0][0].toFixed(1)} ${a[0][1].toFixed(1)}`;
    for (let q = 1; q <= j; q++) s += `L${a[q][0].toFixed(1)} ${a[q][1].toFixed(1)}`;
    if (j < a.length - 1) s += `L${lerp(a[j][0], a[j + 1][0], u).toFixed(1)} ${lerp(a[j][1], a[j + 1][1], u).toFixed(1)}`;
    return s;
  };
  const at = (a, p) => { const x = clamp(p) * (a.length - 1), j = Math.min(a.length - 2, Math.floor(x)), u = x - j; return [lerp(a[j][0], a[j + 1][0], u), lerp(a[j][1], a[j + 1][1], u)]; };
  const pulse = (ring, [x, y], t0, t, R) => {
    const p = seg(t, t0, t0 + 0.6);
    ring.style.display = p > 0 && p < 1 ? '' : 'none';
    ring.setAttribute('cx', x); ring.setAttribute('cy', y); ring.setAttribute('r', 10 + ease.outCubic(p) * R);
    ring.style.opacity = (1 - p) * 0.9;
  };
  const tag = (e, x, y, w, h, p) => {
    const s = ease.outBack(clamp(p), 1.6);
    e.style.display = p > 0 ? '' : 'none';
    e.style.opacity = clamp(p * 3);
    e.style.transform = `translate(${x - w / 2}px, ${y - h / 2 + (1 - clamp(p)) * 16}px) scale(${0.82 + 0.18 * s})`;
  };

  return {
    sounds: D.filter((o, i) => i === 0 || (i === D.length - 1 && o.t1 - D[0].t1 >= 0.25)).map(o => ({ t: o.t1, s: 'pop-dry' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // camera: hold close on the origin, pull back while the arcs fly, then a slow push-in during the hold
      const e = ease.inOutCubic(seg(t, tCam0, tCam1));
      world.style.transform = `scale(${1 + 0.03 * ease.outCubic(seg(t, tCam1, d))})`;
      const k = Math.exp(lerp(Math.log(k0), Math.log(kF), e));
      const c = [lerp(c0[0], cF[0], e), lerp(c0[1], cF[1], e)];
      cam.setAttribute('transform', `translate(${rc[0] - c[0] * k} ${rc[1] - c[1] * k}) scale(${k})`);
      const scr = p => toS(p, k, c);

      // title
      for (const w of tWords) {
        const p = ease.outQuart(seg(t, 0.22 + w.li * 0.08 + tWords.indexOf(w) * 0.035, 0.22 + w.li * 0.08 + tWords.indexOf(w) * 0.035 + 0.5));
        w.s.style.transform = `translateY(${(1 - p) * 110}%)`;
      }

      // origin: fills accent, dot pops with a pulse, its tag sets
      O.el.style.fill = css(mixc(LAND, ACC, ease.outCubic(seg(t, tFill, tFill + 0.35))));
      const so = scr(O.p);
      const po = ease.outBack(seg(t, tFill + 0.05, tFill + 0.4), 2);
      O.dot.setAttribute('cx', so[0]); O.dot.setAttribute('cy', so[1]);
      O.dot.style.transform = `scale(${Math.max(0, po)})`; O.dot.style.transformOrigin = `${so[0]}px ${so[1]}px`;
      pulse(O.ring, so, tFill + 0.12, t, 70 * r);
      const op = place[0], ox = so[0] + off[0][0], oy = so[1] + off[0][1];
      tag(O.tag, ox, oy, pillDim.w, pillDim.h, seg(t, tFill + 0.15, tFill + 0.5));
      O.lead.setAttribute('d', op.extra > 0 && t > tFill + 0.2 ? `M${so[0]} ${so[1]}L${ox} ${oy}` : '');

      // arcs, landings, labels
      D.forEach((o, i) => {
        const a = o.arc.map(scr);
        const p = ease.inOutCubic(seg(t, o.t0, o.t1));
        const dStr = polyD(a, p);
        o.line.setAttribute('d', dStr); o.casing.setAttribute('d', dStr);
        const h = at(a, p);
        o.head.style.display = p > 0 && p < 1 ? '' : 'none';
        o.head.setAttribute('cx', h[0]); o.head.setAttribute('cy', h[1]);
        // travelling dots once the route is open
        o.trav.forEach((c, j) => {
          const q = (t - o.t1 - 0.05 - j * TRIP / 3) / TRIP, u = q - Math.floor(q);
          c.style.display = q > 0 ? '' : 'none';
          const s = at(a, ease.inOutCubic(u) * 0.94 + 0.03);
          c.setAttribute('cx', s[0]); c.setAttribute('cy', s[1]);
          c.style.opacity = Math.min(1, u * 6, (1 - u) * 6) * 0.9;
        });
        const sd = a[a.length - 1];
        const land = seg(t, o.t1 - 0.05, o.t1 + 0.3);
        o.el.style.fill = css(mixc(LAND, DEST, ease.outCubic(land)));
        const pd = ease.outBack(seg(t, o.t1 - 0.04, o.t1 + 0.3), 2.2);
        o.dot.setAttribute('cx', sd[0]); o.dot.setAttribute('cy', sd[1]);
        o.dot.style.transform = `scale(${Math.max(0, pd)})`; o.dot.style.transformOrigin = `${sd[0]}px ${sd[1]}px`;
        o.dot.style.display = pd > 0 ? '' : 'none';
        pulse(o.ring, sd, o.t1, t, 54 * r);
        const pl = place[i + 1], lx = sd[0] + off[i + 1][0], ly = sd[1] + off[i + 1][1];
        tag(o.tag, lx, ly, o.w, o.h, seg(t, o.t1 + 0.04, o.t1 + 0.4));
        // leader from the dot to the label's nearest edge
        const pLead = ease.outCubic(seg(t, o.t1 + 0.02, o.t1 + 0.3));
        if (pl.lead && pLead > 0) {
          const ex = clamp(sd[0], lx - o.w / 2, lx + o.w / 2), ey = clamp(sd[1], ly - o.h / 2, ly + o.h / 2);
          const pts = pl.lead === 'edge' ? [[ex, ey]] : pl.lead.map(([x, y]) => [sd[0] + x, sd[1] + y]);
          o.lead.setAttribute('d', polyD([sd, ...pts], pLead));
        } else o.lead.setAttribute('d', '');
      });
    },
  };
}
