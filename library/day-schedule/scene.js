// A 24-hour dial: a playhead sweeps the day, every part of it fills in as an arc and lands in the
// timetable beside it; the clock in the middle counts the hours, then turns into the total.
import { el, stage } from '/engine/src/util.js';
import { cutaway, Odometer, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const DEF = ['07–16 Bank', '16–17 Heim', '17–18 Zug', '18–20 Training'];
const pad = n => String(n).padStart(2, '0');
const fmtH = h => { const H = Math.floor(h + 1e-6) % 24, M = Math.round((h - Math.floor(h + 1e-6)) * 60); return M ? `${pad(H)}:${pad(M)}` : pad(H); };

// "07–16 Bank", "7:30-9 Uhr Schule", "22 bis 6 Schlaf"
function parse(line) {
  const m = String(line || '').match(/^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\s*)?(?:[–—-]|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\b)?\s*(.*)$/i);
  if (!m) return null;
  const a = +m[1] + (+m[2] || 0) / 60;
  let b = +m[3] + (+m[4] || 0) / 60;
  if (b <= a) b += 24;
  if (a > 24) return null;
  return { a, b, label: (m[5] || '').trim() || '–', time: `${fmtH(a)}–${fmtH(b)}` };
}

// angles: 0° = midnight at the top, clockwise
const P = (cx, cy, r, deg) => { const t = deg * Math.PI / 180; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; };
function arc(cx, cy, r, a0, a1) {
  if (a1 - a0 < 0.05) return '';
  if (a1 - a0 >= 359.9) return arc(cx, cy, r, a0, a0 + 180) + ' ' + arc(cx, cy, r, a0 + 180, a0 + 359.9);
  const [x0, y0] = P(cx, cy, r, a0), [x1, y1] = P(cx, cy, r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const cond = S.cond?.font || S.display.font, condW = S.cond?.weight || 400;

  // ---- content
  let blocks = (Array.isArray(C.blocks) ? C.blocks : String(C.blocks || '').split('\n')).map(parse).filter(Boolean);
  if (blocks.length < 1) blocks = DEF.map(parse);
  blocks = blocks.slice(0, 6).sort((p, q) => p.a - q.a);
  const n = blocks.length;
  const want = String(C.accent || '').trim().toLowerCase();
  let acc = want ? blocks.findIndex(b => b.label.toLowerCase() === want) : -1;
  if (acc < 0 && want) acc = blocks.findIndex(b => b.label.toLowerCase().includes(want) || want.includes(b.label.toLowerCase()));
  if (acc < 0) acc = n - 1;
  const h0 = blocks[0].a, h1 = Math.max(...blocks.map(b => b.b));
  const span = h1 - h0;
  const spanTxt = `${String(Math.round(span * 2) / 2).replace('.', ',')} h`;
  const tot = String(C.total || '').trim();
  const tm = tot.match(/^\s*([\d.,]+\s*(?:h|std\.?|stunden))(?=\s|$)\s*(.*)$/i);
  const big = (tm ? tm[1] : spanTxt).replace(/\s+/g, ' ').toUpperCase();
  const sub = tm ? tm[2] : tot;

  // ---- layout: side by side in a half, stacked full screen
  const safe = Math.min(H, ctx.region?.safeH ?? H * 0.86);
  const side = safe < W * 1.05;
  const UP = s => s.toUpperCase();
  // swatch, then the times a size smaller, then the label
  const colW = s => s * 0.42 + textWidth('00–00', s * 0.7, cond, condW) + s * 0.3;
  const widest = sz => Math.max(...blocks.map(b => textWidth(UP(b.label), sz, cond, condW)));
  let Ro, cx, cy, ls, rowH, lx, timeW, lw;
  if (side) {
    Ro = Math.min(safe * 0.43, W * 0.235);
    ls = clamp((Ro * 2 * 0.92) / n / 1.18, 52, 92);
    const room = W - 2 * 48 - 2 * Ro - 64;
    const fitL = s => colW(s) + widest(s);
    while (fitL(ls) > room && ls > 48) ls -= 2;
    rowH = ls * 1.18;
    timeW = colW(ls);
    lw = timeW + widest(ls);
    const gw = 2 * Ro + 64 + lw, x0 = (W - gw) / 2;
    cx = x0 + Ro; cy = safe / 2 + 4; lx = x0 + 2 * Ro + 64;
  } else {
    ls = clamp(620 / n / 1.18, 64, 124);
    while (colW(ls) + widest(ls) > W - 200 && ls > 48) ls -= 2;
    rowH = ls * 1.18;
    const listH = n * rowH, gap = Math.max(70, safe * 0.05);
    Ro = Math.min(W * 0.36, (safe - 150 - gap - listH) / 2);
    const top = (safe - (2 * Ro + gap + listH)) / 2;
    cx = W / 2; cy = top + Ro;
    timeW = colW(ls);
    lw = timeW + widest(ls);
    lx = (W - lw) / 2;
  }
  const sw = Ro * 0.16, Rm = Ro - sw / 2, Ri = Ro - sw;
  const listTop = side ? cy - (n * rowH) / 2 : cy + Ro + Math.max(70, safe * 0.05);

  // ---- timing
  const T0 = 0.62, T1 = Math.max(T0 + 0.8, d * 0.6), TT = T1 + 0.1;
  // hours are not equal on screen: long blocks get compressed, the accent block gets room to breathe
  const stops = [...new Set(blocks.flatMap(b => [b.a, b.b]))].sort((p, q) => p - q);
  const wts = stops.slice(1).map((s, i) => {
    const mid = (stops[i] + s) / 2, inB = blocks.findIndex(b => mid > b.a && mid < b.b);
    return inB < 0 ? 0.2 + Math.sqrt(s - stops[i]) * 0.15 : (0.55 + Math.sqrt(s - stops[i]) * 0.45) * (inB === acc ? 1.4 : 1);
  });
  const cum = [0]; wts.forEach(w => cum.push(cum[cum.length - 1] + w));
  const Wsum = cum[cum.length - 1] || 1;
  const sweepU = u => {
    const x = u * Wsum;
    for (let i = 0; i < wts.length; i++) if (x <= cum[i + 1] || i === wts.length - 1) return lerp(stops[i], stops[i + 1], clamp((x - cum[i]) / (wts[i] || 1)));
    return h1;
  };
  const warp = u => (1 - Math.cos(Math.PI * u)) / 2;
  const hourAt = t => {
    if (t < T0) return h0 * ease.inOutCubic(seg(t, 0.28, T0 - 0.02)); // swings from midnight to the first start
    return sweepU(warp(seg(t, T0, T1)));
  };
  const timeOfHour = h => { // monotonic, so bisect
    let lo = 0.28, hi = T1;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (hourAt(m) < h - 1e-6) lo = m; else hi = m; }
    return hi;
  };
  const ticks = []; for (let k = 1; k <= Math.floor(h1 + 1e-6); k++) ticks.push({ k, t: timeOfHour(k) });
  blocks.forEach(b => { b.t = Math.max(T0 - 0.06, timeOfHour(b.a + 1e-4) - 0.05); });

  // ---- build
  const shell = cutaway(ctx, { bg: S.bg });
  const svg = shell.paint;
  const mk = (tag, attrs) => el(tag, svg, {}, attrs);
  const track = mk('path', { fill: 'none', stroke: S.ink, 'stroke-opacity': 0.1, 'stroke-width': sw });
  const tickEls = Array.from({ length: 24 }, (_, k) => {
    const major = k % 6 === 0, r0 = Ri - sw * 0.28, r1 = r0 - (major ? sw * 0.55 : sw * 0.24);
    const [x0, y0] = P(cx, cy, r0, k * 15), [x1, y1] = P(cx, cy, r1, k * 15);
    return { e: mk('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: S.ink, 'stroke-width': major ? 4 : 2.5, 'stroke-linecap': 'round' }), k, major };
  });
  const arcs = blocks.map(() => mk('path', { fill: 'none', 'stroke-width': sw, 'stroke-linecap': 'butt' }));
  const bracket = mk('path', { fill: 'none', stroke: S.ink, 'stroke-width': 4, 'stroke-linecap': 'round' });
  const bTicks = [0, 1].map(() => mk('line', { stroke: S.ink, 'stroke-width': 4, 'stroke-linecap': 'round' }));
  const handHalo = mk('line', { stroke: S.bg, 'stroke-width': 16, 'stroke-linecap': 'round' });
  const hand = mk('line', { stroke: S.ink, 'stroke-width': 6, 'stroke-linecap': 'round' });

  const layer = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 20 });
  const txt = (parent, s, size, color, font = cond, wgt = condW, extra = {}) => {
    const e = el('div', parent, Object.assign({ position: 'absolute', left: '0', top: '0', whiteSpace: 'pre', fontFamily: `"${font}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: size + 'px', color, letterSpacing: (font === cond ? S.cond?.ls ?? 0 : S.body.ls) + 'em' }, extra));
    e.textContent = s; return e;
  };
  const clip = (x, y, w, h) => el('div', layer, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', overflow: 'hidden' });

  // clock in the middle: the hours roll, ":00" stays put
  const cs = Ri * 0.6, hw = textWidth('00', cs, cond, condW) + cs * 0.06, cw = textWidth(':00', cs, cond, condW);
  const clockX = cx - (hw + cw) / 2, clockY = cy - cs * 0.5;
  const clockBox = clip(clockX - 10, clockY - cs * 0.1, hw + cw + 20, cs * 1.06);
  const hrA = txt(clockBox, '', cs, S.ink, cond, condW, { width: hw + 'px', textAlign: 'center', left: '10px' });
  const hrB = txt(clockBox, '', cs, S.ink, cond, condW, { width: hw + 'px', textAlign: 'center', left: '10px' });
  const colon = txt(clockBox, ':00', cs, S.ink, cond, condW, { left: 10 + hw + 'px' });

  // total, replaces the clock
  const bs = Math.min(Ri * 0.78, (2 * Ri * 0.82) / (textWidth(big, 100, cond, condW) / 100));
  const subS = sub ? Math.max(38, Math.min(Ri * 0.26, (2 * Ri * 0.84) / (textWidth(sub, 100, S.body.font, S.body.weight) / 100))) : 0;
  const totH = bs * 0.92 + (sub ? subS * 1.3 : 0);
  const bigTop = cy - totH / 2 - bs * 0.04;
  const bigBox = clip(cx - Ri, bigTop, 2 * Ri, bs * 1.0);
  const odo = new Odometer(bigBox, big, { size: bs, family: cond, weight: condW, color: S.ink, ls: S.cond?.ls ?? 0 });
  const subBox = sub ? clip(cx - Ri, bigTop + bs * 0.98, 2 * Ri, subS * 1.3) : null;
  const subEl = sub ? txt(subBox, sub, subS, S.muted, S.body.font, S.body.weight, { width: 2 * Ri + 'px', textAlign: 'center', top: subS * 0.1 + 'px' }) : null;

  // timetable rows
  const rows = blocks.map((b, i) => {
    const y = listTop + i * rowH;
    const box = clip(lx - 20, y, lw + 40, rowH);
    const inner = el('div', box, { position: 'absolute', left: '20px', top: '0', width: lw + 'px', height: rowH + 'px' });
    const ty = (rowH - ls) / 2 + ls * 0.06;
    const sq = el('div', inner, { position: 'absolute', left: '0', top: ty + ls * 0.13 + 'px', width: ls * 0.16 + 'px', height: ls * 0.7 + 'px', transformOrigin: '50% 100%' });
    const line = el('div', inner, { position: 'absolute', left: ls * 0.42 + 'px', top: ty + 'px', display: 'flex', alignItems: 'baseline', whiteSpace: 'pre', lineHeight: ls + 'px', fontFamily: `"${cond}"`, fontWeight: condW, letterSpacing: (S.cond?.ls ?? 0) + 'em' });
    const tEl = el('span', line, { display: 'inline-block', width: timeW - ls * 0.42 + 'px', fontSize: ls * 0.7 + 'px', color: S.muted });
    tEl.textContent = b.time;
    const lEl = el('span', line, { fontSize: ls + 'px', color: i === acc ? S.accent : S.ink });
    lEl.textContent = UP(b.label);
    const rule = el('div', layer, { position: 'absolute', left: lx + 'px', top: y + rowH - 1 + 'px', width: lw + 'px', height: '2px', background: S.ink, opacity: 0.14, transformOrigin: '0 50%' });
    return { box, inner, sq, tEl, lEl, rule };
  });

  return {
    sounds: [{ t: TT + 0.1, s: 'pop-dry' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [cx, cy]);
      const hNow = hourAt(t), aNow = (hNow / 24) * 360;
      const end = seg(t, TT, TT + 0.5);

      // dial
      const tp = ease.inOutCubic(seg(t, 0.08, 0.52));
      track.setAttribute('d', arc(cx, cy, Rm, 0, 360 * tp));
      for (const k of tickEls) {
        const on = ease.outCubic(seg(tp * 24, k.k - 0.2, k.k + 1.6));
        k.e.setAttribute('stroke-opacity', on * (k.major ? 0.7 : 0.28));
      }
      blocks.forEach((b, i) => {
        const a0 = (b.a / 24) * 360 + 0.7, a1 = (Math.min(hNow, b.b) / 24) * 360 - (hNow >= b.b ? 0.7 : 0);
        arcs[i].setAttribute('d', t >= T0 - 0.02 && hNow > b.a ? arc(cx, cy, Rm, a0, a1) : '');
        const current = hNow < b.b + 1e-6 && t < TT;
        arcs[i].setAttribute('stroke', i === acc ? S.accent : current ? S.ink : S.muted);
        arcs[i].setAttribute('stroke-opacity', i === acc ? 1 : lerp(1, 0.75, end));
        // the story's block steps forward once the day is complete
        if (i === acc) arcs[i].setAttribute('stroke-width', sw * (1 + 0.42 * ease.outBack(seg(t, TT + 0.02, TT + 0.4), 2.2)));
      });

      // hand
      const hIn = ease.outBack(seg(t, 0.22, 0.5), 2), hOut = ease.inCubic(seg(t, TT, TT + 0.3));
      const ext = sw * 0.42 * clamp(hIn, 0, 1.2) * (1 - hOut);
      const [hx0, hy0] = P(cx, cy, Ri - ext, aNow), [hx1, hy1] = P(cx, cy, Ro + ext, aNow);
      for (const e of [handHalo, hand]) { e.setAttribute('x1', hx0); e.setAttribute('y1', hy0); e.setAttribute('x2', hx1); e.setAttribute('y2', hy1); e.style.display = ext > 0.5 ? '' : 'none'; }

      // the day's span: a thin bracket outside the ring
      const bp = ease.inOutCubic(seg(t, TT + 0.05, TT + 0.55));
      const rb = Ro + Math.max(12, sw * 0.32), A0 = (h0 / 24) * 360, A1 = (h1 / 24) * 360;
      bracket.setAttribute('d', bp > 0 ? arc(cx, cy, rb, A0, lerp(A0, A1, bp)) : '');
      [A0, lerp(A0, A1, bp)].forEach((a, j) => {
        const [x0, y0] = P(cx, cy, rb - 9, a), [x1, y1] = P(cx, cy, rb + 9, a);
        Object.entries({ x1: x0, y1: y0, x2: x1, y2: y1 }).forEach(([k, v]) => bTicks[j].setAttribute(k, v));
        bTicks[j].style.display = bp > 0 ? '' : 'none';
      });

      // clock: counts the hours as the hand moves
      let ki = -1; for (let i = 0; i < ticks.length; i++) if (ticks[i].t <= t) ki = i;
      const cur = ki >= 0 ? ticks[ki].k : 0, prev = cur - 1;
      const roll = ki >= 0 ? ease.outCubic(seg(t, ticks[ki].t, ticks[ki].t + 0.1)) : 1;
      const lh = cs * 1.0;
      if (hrA.textContent !== pad(((prev % 24) + 24) % 24)) hrA.textContent = pad(((prev % 24) + 24) % 24);
      if (hrB.textContent !== pad(cur % 24)) hrB.textContent = pad(cur % 24);
      const cIn = ease.outQuart(seg(t, 0.26, 0.56)), cOut = ease.inCubic(seg(t, TT - 0.02, TT + 0.2));
      const cy0 = cs * 0.1 + (1 - cIn) * lh * 1.1 - cOut * lh * 1.1;
      hrA.style.transform = `translateY(${cy0 - roll * lh * 1.25}px)`;
      hrB.style.transform = `translateY(${cy0 + (1 - roll) * lh * 1.25}px)`;
      colon.style.transform = `translateY(${cy0}px)`;
      hrA.style.display = roll >= 1 ? 'none' : '';

      // total rises in and counts up
      const bIn = ease.outQuart(seg(t, TT + 0.06, TT + 0.42));
      bigBox.style.display = t < TT ? 'none' : '';
      odo.frame(ease.outCubic(seg(t, TT + 0.06, TT + 0.75)), Ri, bs * 0.04 + bs * 1.12 * 0.78 - bs * 0.1 + (1 - bIn) * bs * 1.1);
      if (subEl) subEl.style.transform = `translateY(${(1 - ease.outQuart(seg(t, TT + 0.2, TT + 0.55))) * subS * 1.4}px)`;

      // timetable
      rows.forEach((r, i) => {
        const b = blocks[i];
        const p = ease.outQuart(seg(t, b.t, b.t + 0.34));
        r.inner.style.transform = `translateY(${(1 - p) * rowH}px)`;
        r.rule.style.transform = `scaleX(${ease.inOutCubic(seg(t, b.t + 0.04, b.t + 0.4))})`;
        const current = hNow < b.b + 1e-6 && t < TT;
        r.sq.style.background = i === acc ? S.accent : current ? S.ink : S.muted;
        r.sq.style.transform = `scaleY(${ease.outBack(seg(t, b.t + 0.06, b.t + 0.3), 2)})`;
        r.inner.style.opacity = i === acc ? 1 : lerp(1, 0.5, end);
      });
    },
  };
}
