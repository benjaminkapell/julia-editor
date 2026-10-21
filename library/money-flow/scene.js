// Follow the money: stops joined by Sankey ribbons (width = amount). The route sweeps in, money pours
// through it like liquid (parabolic front, streamlines, amounts riding the flow), then a tracer runs back
// up the chain and the source lights up in the accent. Top-to-bottom when the stage is tall, left-to-right in a half.
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const UNIT = [[/^(mrd|milliarde)/i, 1e9], [/^(mio|million)/i, 1e6], [/^(tsd|tausend)/i, 1e3]];
const AMT = /^(.*?\d[\d.,]*\s*(?:(?:Mrd|Mio|Tsd|Milliarden?|Millionen?|Tausend)\.?\s*)?(?:€|\$|£|EUR|USD|CHF)?)\s*(.*)$/i;
// "120 Mio. € Prämie" -> head "120 MIO. €", sub "PRÄMIE", val 1.2e8 (NaN when there is no number)
const parseAmount = s => {
  s = String(s || '').trim();
  const m = s.match(AMT);
  if (!m) return { head: s.toUpperCase(), sub: '', val: NaN };
  const raw = m[1].match(/\d[\d.,]*/)[0];
  const rest = m[1].slice(m[1].indexOf(raw) + raw.length).trim();
  const mult = UNIT.find(([re]) => re.test(rest))?.[1] ?? 1;
  const val = parseFloat(raw.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * mult;
  return { head: m[1].trim().toUpperCase(), sub: m[2].trim().toUpperCase(), val };
};
const cubic = (a, b, c, d, s) => { const r = 1 - s; return r * r * r * a + 3 * r * r * s * b + 3 * r * s * s * c + s * s * s * d; };
const f1 = v => v.toFixed(1);

let uid = 0;
export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const F = S.cond, D = S.display;
  const id = `mf${++uid}_`;
  const cw = (s, size) => textWidth(s, size, F.font, F.weight) + s.length * F.ls * size;
  const dw = (s, size) => textWidth(s, size, D.font, D.weight) + s.length * D.ls * size;
  const CAP = 0.7; // Bebas cap height / size

  let names = (Array.isArray(C.nodes) ? C.nodes : []).map(s => String(s).trim()).filter(Boolean).slice(0, 4);
  if (names.length < 2) names = ['Saudi-Arabien', 'DAZN', 'FIFA Klub-WM'];
  names = names.map(s => s.toUpperCase());
  const n = names.length, nl = n - 1;
  const amts = Array.from({ length: nl }, (_, k) => parseAmount((Array.isArray(C.amounts) ? C.amounts : [])[k] || ''));
  const title = String(C.title ?? '').trim();

  // ---- orientation: u runs along the flow, v across it
  const tall = safe > W * 1.15;
  const P = (u, v) => (tall ? [v, u] : [u, v]);
  const T = tall ? 190 : clamp(safe * 0.29, 110, 176);   // thickest ribbon
  const vals = amts.map(a => a.val);
  const vmax = Math.max(...vals.filter(v => v > 0), 0);
  const wl = vals.map(v => (vmax > 0 && v > 0 ? T * Math.max(0.2, v / vmax) : T));   // width of every link
  const len = names.map((_, i) => Math.max(i > 0 ? wl[i - 1] : 0, i < nl ? wl[i] : 0)); // node bar lengths
  const barT = 14;

  // ---- type sizes and positions
  const lines2 = (s, size, maxW) => {
    if (cw(s, size) <= maxW) return [s];
    const w = s.split(/\s+/);
    if (w.length < 2) return [s];
    let best = null;
    for (let i = 1; i < w.length; i++) {
      const l = [w.slice(0, i).join(' '), w.slice(i).join(' ')], m = Math.max(...l.map(x => cw(x, size)));
      if (!best || m < best.m) best = { l, m };
    }
    return best.l;
  };
  const blockW = (ls, size) => Math.max(...ls.map(x => cw(x, size)));
  let u = [], c = [], nameSize, nameLines, labels = [];
  let titleSize = 0, titleY = 0, tallAmt = 0;
  const above = i => tall || i % 2 === 0;
  const margin = tall ? 70 : 72;

  if (!tall) {
    const span = W - 2 * margin - barT;
    u = names.map((_, i) => margin + barT / 2 + (i * span) / nl);
    // zigzag: high stops carry their name above, low stops below, so neighbours never fight for width
    const z = T * 0.2;
    c = names.map((_, i) => (i % 2 ? z : -z));
    const anchor = (i, w) => (i === 0 ? [u[i] - barT / 2, u[i] - barT / 2 + w] : i === nl ? [u[i] + barT / 2 - w, u[i] + barT / 2] : [u[i] - w / 2, u[i] + w / 2]);
    for (nameSize = 78; nameSize > 40; nameSize -= 2) {
      nameLines = names.map(s => lines2(s, nameSize, (2 * span) / nl - 60));
      const sp = nameLines.map((l, i) => anchor(i, blockW(l, nameSize)));
      if (sp.every((s, i) => s[0] >= margin - 20 && s[1] <= W - margin + 20 && (i < 2 || s[0] >= sp[i - 2][1] + 40))) break;
    }
  } else {
    // names | ribbon column | amounts, sized together and centred as one block
    const z = 30, gap = 34;
    let N = 0, A = 0;
    for (nameSize = 92; nameSize > 44; nameSize -= 2) {
      tallAmt = Math.round(nameSize * 1.3);
      nameLines = names.map(s => lines2(s, nameSize, 380));
      N = Math.max(...nameLines.map(l => blockW(l, nameSize)));
      A = Math.max(0, ...amts.map(a => Math.max(cw(a.head, tallAmt), a.sub ? cw(a.sub, Math.max(44, tallAmt * 0.4)) : 0)));
      if (N + A + 2 * gap + 2 * z + T <= W - 2 * margin) break;
    }
    const left = (W - (N + A + 2 * gap + 2 * z + T)) / 2, vc = left + N + gap + z + T / 2;
    c = names.map((_, i) => vc + (i % 2 ? z : -z));
  }
  const nameLH = nameSize * 0.98;
  const nameBlockH = l => (l.length - 1) * nameLH + nameSize * CAP;
  const top = i => c[i] - len[i] / 2; // bars and ribbons are top-aligned (Sankey): leaks hang below

  // amounts: inside the ribbon when it has room (half), otherwise beside it
  amts.forEach((a, k) => {
    const L = Math.abs((tall ? 0 : u[k + 1] - u[k])) - barT;
    let size, inside = false, subSize = 0;
    if (!tall) {
      size = Math.min(96, wl[k] * 0.52);
      while (size > 44 && cw(a.head, size) > L - 80) size -= 2;
      subSize = a.sub ? Math.max(44, size * 0.46) : 0;
      while (subSize && subSize > 44 && cw(a.sub, subSize) > L - 80) subSize -= 2;
      const need = size * CAP + (a.sub ? 16 + subSize * CAP : 0) + 30;
      inside = need <= wl[k] && cw(a.head, size) <= L - 70 && (!a.sub || cw(a.sub, subSize) <= L - 70);
      if (!inside) { size = 72; while (size > 44 && cw(a.head, size) > L - 40) size -= 2; subSize = a.sub ? 44 : 0; }
    }
    labels.push({ ...a, size, subSize, inside });
  });

  if (!tall) {
    // vertical extent of the composition, then centre it in the safe area
    let lo = Math.min(...names.map((_, i) => (above(i) ? top(i) - 22 - nameBlockH(nameLines[i]) : top(i))));
    let hi = Math.max(...names.map((_, i) => top(i) + len[i] + (above(i) ? 0 : 26 + nameBlockH(nameLines[i]))));
    // thin ribbons carry their amount beside them: below, unless a name already sits there
    const nameRect = i => {
      const l = nameLines[i], bw = blockW(l, nameSize), bh = nameBlockH(l);
      const x0 = i === 0 ? u[i] - barT / 2 : i === nl ? u[i] + barT / 2 - bw : u[i] - bw / 2;
      const y0 = above(i) ? top(i) - 22 - bh : top(i) + len[i] + 26;
      return [x0, x0 + bw, y0, y0 + bh];
    };
    labels.forEach((lb, k) => {
      if (lb.inside) return;
      const mid = (u[k] + u[k + 1]) / 2;
      const hits = (x0, x1, y0, y1) => x0 < margin - 10 || x1 > W - margin + 10 || names.some((_, i) => { const q = nameRect(i); return x0 < q[1] + 24 && x1 > q[0] - 24 && y0 < q[3] + 16 && y1 > q[2] - 16; });
      let pick = null;
      // biggest size first, then below / above, then slide along the link until it is clear of every name
      for (let size = lb.size; size >= 44 && !pick; size -= 4) {
        const sub = lb.sub ? Math.min(44, size) : 0;
        const hw = Math.max(cw(lb.head, size), sub ? cw(lb.sub, sub) : 0), hh = size * CAP + (sub ? 14 + sub * CAP : 0);
        const yb = Math.max(top(k), top(k + 1)) + wl[k] + 26, ya = Math.min(top(k), top(k + 1)) - 24 - hh;
        for (const side of [1, -1]) for (const dx of [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150]) {
          if (pick) break;
          const y = side > 0 ? yb : ya, x = mid + dx;
          if (!hits(x - hw / 2, x + hw / 2, y, y + hh)) pick = { size, sub, side, dx, y, hh };
        }
      }
      pick ??= { size: 44, sub: lb.sub ? 44 : 0, side: 1, dx: 0, y: Math.max(top(k), top(k + 1)) + wl[k] + 26, hh: 44 * CAP + (lb.sub ? 14 + 44 * CAP : 0) };
      Object.assign(lb, { size: pick.size, subSize: pick.sub, side: pick.side, dx: pick.dx });
      lo = Math.min(lo, pick.y); hi = Math.max(hi, pick.y + pick.hh);
    });
    if (title) {
      titleSize = Math.min(64, (W - 2 * margin) / Math.max(1, dw(title, 100)) * 100);
      titleY = lo - 54; // baseline
      lo = titleY - titleSize * 0.73;
    }
    const shift = Math.max(30, (safe - (hi - lo)) / 2) - lo;
    c = c.map(v => v + shift); titleY += shift;
  } else {
    // amount size: the right side of the column
    labels.forEach(lb => { lb.size = tallAmt; lb.subSize = lb.sub ? Math.max(44, tallAmt * 0.4) : 0; });
    titleSize = title ? Math.min(78, (W - 2 * margin) / Math.max(1, dw(title, 100)) * 100) : 0;
    const head = title ? titleSize * 0.73 + 110 : 0;
    const h0 = nameBlockH(nameLines[0]) / 2, h1 = nameBlockH(nameLines[nl]) / 2;
    const Ls = clamp((safe - 240 - head - h0 - h1) / nl, 280, 520);
    const total = head + h0 + Ls * nl + h1;
    const y0 = Math.max(60, (safe - total) / 2);
    titleY = y0 + titleSize * 0.73;
    u = names.map((_, i) => y0 + head + h0 + i * Ls);
  }

  // ---- ribbons in (u, v): constant width, top edge eases from one bar's top to the next
  const links = wl.map((w, k) => {
    const a = u[k] + barT / 2, b = u[k + 1] - barT / 2, L = b - a, v0 = top(k), v1 = top(k + 1);
    const at = s => [cubic(a, a + L * 0.5, b - L * 0.5, b, s), cubic(v0, v0, v1, v1, s)];
    const N = 40, pts = Array.from({ length: N + 1 }, (_, i) => at(i / N));
    // cross-section at a given u (bisection on the monotone bezier)
    const cross = U => {
      let lo = 0, hi = 1;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (at(m)[0] < U) lo = m; else hi = m; }
      const v = at((lo + hi) / 2)[1];
      return { c: v + w / 2, hw: w / 2 };
    };
    return { k, w, a, b, L, pts, cross };
  });
  const pathOf = (edgeA, edgeB) => {
    let s = '';
    edgeA.forEach(([uu, vv], i) => { const [x, y] = P(uu, vv); s += (i ? 'L' : 'M') + f1(x) + ' ' + f1(y); });
    for (let i = edgeB.length - 1; i >= 0; i--) { const [x, y] = P(edgeB[i][0], edgeB[i][1]); s += 'L' + f1(x) + ' ' + f1(y); }
    return s + 'Z';
  };
  const ribbonD = lk => pathOf(lk.pts.map(([a, v]) => [a - 0.6, v]), lk.pts.map(([a, v]) => [a + 0.6, v + lk.w]));
  // leaks: where less leaves a stop than arrived, the rest peels off below and fades out
  const leaks = [];
  for (let i = 1; i < nl; i++) {
    const r = wl[i - 1] - wl[i];
    if (r < 6) continue;
    const a = u[i] + barT / 2, L = (u[i + 1] - u[i]) * 0.34, v0 = top(i) + wl[i], dv = r * 0.5 + 24;
    const pts = Array.from({ length: 25 }, (_, j) => { const s = j / 24; return [cubic(a, a + L * 0.5, a + L * 0.6, a + L, s), cubic(v0, v0, v0 + dv, v0 + dv, s)]; });
    leaks.push({ i, a, L, d: pathOf(pts, pts.map(([x, v]) => [x, v + r])) });
  }

  // ---- SVG
  const svg = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const defs = el('defs', svg);
  const clip = name => { const cp = el('clipPath', defs, {}, { id: id + name }); return el('path', cp); };
  const trackClip = clip('track'), liqClip = clip('liq');
  const g = (parent, attrs = {}, style = {}) => el('g', parent, style, attrs);
  const ns = 'http://www.w3.org/2000/svg';
  const mk = (tag, parent, attrs) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.appendChild(e); return e; };
  leaks.forEach((lk, j) => {
    const gr = mk('linearGradient', defs, { id: id + 'leak' + j, gradientUnits: 'userSpaceOnUse', x1: P(lk.a, 0)[0], y1: P(lk.a, 0)[1], x2: P(lk.a + lk.L, 0)[0], y2: P(lk.a + lk.L, 0)[1] });
    mk('stop', gr, { offset: '0', 'stop-color': S.ink, 'stop-opacity': '0.5' });
    mk('stop', gr, { offset: '1', 'stop-color': S.ink, 'stop-opacity': '0' });
  });

  const track = g(svg, { 'clip-path': `url(#${id}track)` });
  links.forEach(lk => mk('path', track, { d: ribbonD(lk), fill: S.ink, 'fill-opacity': '0.1' }));
  leaks.forEach((lk, j) => mk('path', track, { d: lk.d, fill: `url(#${id}leak${j})`, opacity: '0.25' }));

  const barRect = (parent, i, fill, op = 1) => {
    const [x, y] = P(u[i] - barT / 2, top(i) - 0), [w, h] = tall ? [len[i], barT] : [barT, len[i]];
    return mk('rect', parent, { x: f1(x), y: f1(y), width: f1(w), height: f1(h), fill, 'fill-opacity': op });
  };
  const baseBars = names.map((_, i) => barRect(svg, i, S.ink, 0.3));

  const liq = g(svg, { 'clip-path': `url(#${id}liq)` });
  links.forEach(lk => mk('path', liq, { d: ribbonD(lk), fill: S.ink }));
  leaks.forEach((lk, j) => mk('path', liq, { d: lk.d, fill: `url(#${id}leak${j})` }));
  const liqBars = names.map((_, i) => barRect(liq, i, S.ink));
  // crisp joints either side of every stop, so each link reads as its own payment
  const seams = [];
  names.forEach((_, i) => [-1, 1].forEach(sg => {
    if ((i === 0 && sg < 0) || (i === nl && sg > 0)) return;
    const r = barRect(liq, i, S.bg);
    r.setAttribute(tall ? 'height' : 'width', 3);
    const [x, y] = P(u[i] + sg * (barT / 2 + 2) - 1.5, 0);
    r.setAttribute(tall ? 'y' : 'x', f1(tall ? y : x));
    seams.push({ r, i });
  }));
  // streamlines: the centre runs faster than the edges, like real flow in a channel
  const streams = [];
  links.forEach(lk => [[0.24, 0.7, 40], [0.5, 1, 90], [0.76, 0.78, 50]].forEach(([f, sp, dash], j) => {
    const pts = lk.pts.map(([a, v]) => P(a, v + lk.w * f));
    const p = mk('path', liq, { d: 'M' + pts.map(q => q.map(f1).join(' ')).join('L'), fill: 'none', stroke: S.bg, 'stroke-width': lk.w > 60 ? 3 : 2, 'stroke-opacity': 0.2, 'stroke-linecap': 'round', 'stroke-dasharray': `${dash} ${dash * 2.2}` });
    streams.push({ p, sp: 300 * sp, ph: rand(lk.k * 7 + j) * 200 });
  }));

  // amount labels: inside ones live in the liquid (clipped to their own ribbon), outside ones beside it
  const txt = (parent, s, size, font, attrs = {}) => {
    const e = mk('text', parent, { 'font-family': `"${font.font}"`, 'font-weight': font.weight, 'font-size': f1(size), 'letter-spacing': f1(font.ls * size), fill: S.ink, ...attrs });
    e.textContent = s; return e;
  };
  labels.forEach((lb, k) => {
    const lk = links[k];
    let parent = svg;
    if (lb.inside) {
      const cp = el('clipPath', defs, {}, { id: id + 'rib' + k }); mk('path', cp, { d: ribbonD(lk) });
      parent = g(g(liq, { 'clip-path': `url(#${id}rib${k})` }));
    }
    lb.g = g(parent);
    const col = lb.inside ? S.bg : S.ink;
    const anchor = tall ? 'start' : 'middle';
    lb.hw = Math.max(cw(lb.head, lb.size), lb.sub ? cw(lb.sub, lb.subSize) : 0);
    lb.hh = lb.size * CAP + (lb.sub ? 14 + lb.subSize * CAP : 0);
    txt(lb.g, lb.head, lb.size, F, { fill: col, 'text-anchor': anchor, x: 0, y: lb.size * CAP - lb.hh / 2 });
    if (lb.sub) txt(lb.g, lb.sub, lb.subSize, F, { fill: lb.inside ? S.bg : S.muted, 'fill-opacity': lb.inside ? 0.72 : 1, 'text-anchor': anchor, x: 0, y: lb.hh / 2 });
  });

  // names
  const nameGroups = nameLines.map((ls, i) => {
    const bh = nameBlockH(ls), bw = blockW(ls, nameSize);
    let x, yTop, anchor;
    if (!tall) {
      anchor = i === 0 ? 'start' : i === nl ? 'end' : 'middle';
      x = i === 0 ? u[i] - barT / 2 : i === nl ? u[i] + barT / 2 : u[i];
      yTop = above(i) ? top(i) - 22 - bh : top(i) + len[i] + 26;
    } else {
      anchor = 'end'; x = top(i) - 34; yTop = u[i] - bh / 2;
    }
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - bw : x - bw / 2;
    const root = g(svg);
    const cp = el('clipPath', defs, {}, { id: id + 'nm' + i });
    mk('rect', cp, { x: f1(x0 - 20), y: f1(yTop - nameSize * 0.4), width: f1(bw + 40), height: f1(bh + nameSize * 0.75) });
    const inner = g(g(root, { 'clip-path': `url(#${id}nm${i})` }));
    const rows = ls.map((l, j) => txt(inner, l, nameSize, F, { 'text-anchor': anchor, x: f1(x), y: f1(yTop + nameSize * CAP + j * nameLH) }));
    return { root, inner, rows, box: { x: x0, y: yTop, w: bw, h: bh }, anchor };
  });

  // the source lights up: an accent band wipes in behind its name, the name turns to onBand on it
  const nb = nameGroups[0].box, pad = [18, 14];
  const band = mk('rect', svg, { x: f1(nb.x - pad[0]), y: f1(nb.y - pad[1]), width: f1(nb.w + 2 * pad[0]), height: f1(nb.h + 2 * pad[1]), fill: S.accent });
  svg.insertBefore(band, nameGroups[0].root);
  const bandCp = el('clipPath', defs, {}, { id: id + 'band' }), bandClipR = mk('rect', bandCp, { x: 0, y: 0, width: 0, height: 0 });
  const srcOn = g(svg, { 'clip-path': `url(#${id}band)` });
  nameLines[0].forEach((l, j) => txt(srcOn, l, nameSize, F, { fill: S.onBand, 'text-anchor': nameGroups[0].anchor, x: nameGroups[0].rows[j].getAttribute('x'), y: nameGroups[0].rows[j].getAttribute('y') }));
  const srcBar = barRect(svg, 0, S.accent);

  // tracer: a short accent comet that runs from the last stop back up to the source
  const tracePts = [];
  for (let k = nl - 1; k >= 0; k--) for (let i = links[k].pts.length - 1; i >= 0; i--) { const [a, v] = links[k].pts[i]; tracePts.push(P(a, v + links[k].w / 2)); }
  const tracer = mk('path', svg, { d: 'M' + tracePts.map(q => q.map(f1).join(' ')).join('L'), fill: 'none', stroke: S.accent, 'stroke-width': 8, 'stroke-linecap': 'round' });
  let traceLen = 0;
  for (let i = 1; i < tracePts.length; i++) traceLen += Math.hypot(tracePts[i][0] - tracePts[i - 1][0], tracePts[i][1] - tracePts[i - 1][1]);

  // title, word by word
  let titleWords = [];
  if (title) {
    const words = title.split(/\s+/), sp = dw(' ', titleSize);
    const widths = words.map(w => dw(w, titleSize)), tw = widths.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
    const cp = el('clipPath', defs, {}, { id: id + 'tt' });
    mk('rect', cp, { x: 0, y: f1(titleY - titleSize * 1.05), width: W, height: f1(titleSize * 1.35) });
    const tg = g(svg, { 'clip-path': `url(#${id}tt)` });
    let x = W / 2 - tw / 2;
    titleWords = words.map((w, i) => {
      const e = txt(g(tg), w, titleSize, D, { x: f1(x), y: f1(titleY) });
      x += widths[i] + sp;
      return e.parentNode;
    });
  }

  // ---- timing
  const tTrack = [0.2, 0.7];
  const flow0 = 0.55, flowDur = clamp(d - 0.55 - 0.22 - 1.15, 0.8, 2.0), flow1 = flow0 + flowDur;
  const tr0 = flow1 + 0.02, tr1 = tr0 + Math.min(0.5, 0.18 + 0.12 * nl), lit = tr1 - 0.06;
  const uS = u[0] - barT / 2 - 1, uE = u[nl] + barT / 2 + 1;
  const bounds = [uS, ...u.slice(1, nl).map(x => x + barT / 2), uE];
  const front = t => {
    const p = clamp((t - flow0) / flowDur) * nl, k = Math.min(nl - 1, Math.floor(p)), q = p - k;
    return { k, q, U: lerp(bounds[k], bounds[k + 1], ease.inOutCubic(q)) };
  };
  const vSpan = tall ? W : H;
  const frontD = (U, bulge, lk, t, floor) => {
    let s = '';
    const pts = [];
    const cr = lk ? lk.cross(clamp(U, lk.a, lk.b)) : null;
    for (let i = 0; i <= 36; i++) {
      const v = -40 + (vSpan + 80) * i / 36;
      let uf = U;
      if (cr && bulge > 0) {
        const x = clamp(Math.abs(v - cr.c) / cr.hw);
        uf = U - bulge * x * x + Math.sin(v * 0.045 + t * 9) * 4 * Math.min(1, bulge / 20);
      }
      pts.push([Math.max(uf, floor), v]);
    }
    const all = [[-60, pts[0][1]], ...pts, [-60, pts[pts.length - 1][1]]];
    all.forEach(([a, v], i) => { const [x, y] = P(a, v); s += (i ? 'L' : 'M') + f1(x) + ' ' + f1(y); });
    return s + 'Z';
  };
  const barGrow = (i, t) => spring(t - (0.22 + i * 0.09), 2.6, 0.62);
  const setBar = (r, i, s) => {
    // grow from the bar's top edge across the flow
    const [x, y] = P(u[i] - barT / 2, top(i)), L = len[i] * clamp(s, 0, 1.08);
    if (tall) r.setAttribute('width', f1(L)); else r.setAttribute('height', f1(L));
    r.setAttribute(tall ? 'x' : 'y', f1(tall ? x : y));
  };

  return {
    sounds: [{ t: flow0 + 0.15, s: 'coins' }, { t: lit, s: 'pop' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // title
      titleWords.forEach((w, i) => {
        const e = ease.outQuart(seg(t, 0.12 + i * 0.06, 0.62 + i * 0.06));
        w.setAttribute('transform', `translate(0 ${f1((1 - e) * titleSize * 1.05)})`);
      });
      // route sweeps in
      const tp = ease.inOutCubic(seg(t, tTrack[0], tTrack[1]));
      trackClip.setAttribute('d', frontD(lerp(uS - 2, uE + 2, tp), 0, null, t, -60));
      names.forEach((_, i) => { const s = barGrow(i, t); setBar(baseBars[i], i, s); setBar(liqBars[i], i, s); });
      for (const sm of seams) setBar(sm.r, sm.i, barGrow(sm.i, t));
      nameGroups.forEach((ng, i) => {
        const e = ease.outQuart(seg(t, 0.3 + i * 0.1, 0.85 + i * 0.1));
        ng.inner.setAttribute('transform', `translate(0 ${f1((1 - e) * (ng.box.h + nameSize * 0.5))})`);
      });
      // money pours
      const fr = front(t);
      const lk = links[fr.k];
      const bulge = t < flow0 ? 0 : Math.min(lk.w * 0.55, 90) * Math.pow(Math.sin(Math.PI * clamp(fr.q)), 0.6);
      liqClip.setAttribute('d', t < flow0 ? 'M0 0Z' : frontD(fr.U, bulge, lk, t, bounds[fr.k]));
      for (const st of streams) st.p.setAttribute('stroke-dashoffset', f1(-(t * st.sp) - st.ph));
      // amounts ride the front, then settle mid-ribbon
      labels.forEach((lb, k) => {
        const L = links[k], mid = (L.a + L.b) / 2;
        const U = t < flow0 ? -1e4 : fr.k > k ? 1e4 : fr.k < k ? -1e4 : fr.U;
        let um, op = 1;
        if (lb.inside) {
          um = clamp(U - 26 - lb.hw / 2, L.a + 18 + lb.hw / 2, mid);
          if (um > mid - 1) um = mid;
          const cr = L.cross(um);
          lb.g.setAttribute('transform', `translate(${f1(um)} ${f1(cr.c)})`);
          lb.g.setAttribute('opacity', U < L.a ? 0 : 1);
        } else {
          um = tall ? Math.min(Math.max(U - lb.hh * 0.6, L.a + lb.hh * 0.5), mid) : Math.min(Math.max(U - lb.hw / 2 - 20, mid + (lb.dx || 0) - 90), mid + (lb.dx || 0));
          op = clamp((U - L.a) / 120);
          const cr = L.cross(um);
          const [x, y] = tall ? [Math.max(top(k), top(k + 1)) + L.w + 34, um] : [um, lb.side > 0 ? Math.max(top(k), top(k + 1)) + L.w + 26 + lb.hh / 2 : Math.min(top(k), top(k + 1)) - 24 - lb.hh / 2];
          lb.g.setAttribute('transform', `translate(${f1(x)} ${f1(y)})`);
          lb.g.setAttribute('opacity', f1(op * 1000) / 1000);
        }
      });
      // tracer back to the source, then the source lights up
      const head = ease.inOutCubic(seg(t, tr0, tr1)), tail = ease.inOutCubic(seg(t, tr0 + 0.14, tr1 + 0.08));
      tracer.setAttribute('stroke-dasharray', `${f1(Math.max(0.01, (head - tail) * traceLen))} ${f1(traceLen * 3)}`);
      tracer.setAttribute('stroke-dashoffset', f1(-tail * traceLen));
      tracer.style.display = head > tail + 0.002 ? '' : 'none';
      const bw = ease.outExpo(seg(t, lit, lit + 0.4));
      const bwid = nb.w + 2 * pad[0], bx = nb.x - pad[0] + (nameGroups[0].anchor === 'end' ? bwid * (1 - bw) : 0);
      for (const r of [band, bandClipR]) { r.setAttribute('x', f1(bx)); r.setAttribute('width', f1(bwid * bw)); }
      bandClipR.setAttribute('y', band.getAttribute('y')); bandClipR.setAttribute('height', band.getAttribute('height'));
      band.style.display = bw > 0.001 ? '' : 'none';
      const sb = ease.outCubic(seg(t, lit - 0.06, lit + 0.24));
      setBar(srcBar, 0, sb * barGrow(0, t));
      srcBar.style.display = sb > 0.001 ? '' : 'none';
    },
  };
}
