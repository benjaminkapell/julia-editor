// Unit chart: one dot per person ripples in, a wave lights the few in green, they glide into one
// corner block (so the share can be read at a glance) and the fewest turn ink. Counters roll beside them.
import { el, stage, rand } from '/engine/src/util.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';

const NUM = /\d[\d.,]*(?:\s*(?:[–—-]|bis)\s*\d[\d.,]*)?/;
const MULT = { tsd: 1e3, tausend: 1e3, mio: 1e6, millionen: 1e6, mrd: 1e9, milliarden: 1e9 };
// German numbers: "1.200" is twelve hundred, "1,5" is one and a half
const toN = x => +(/^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x.replace(/\./g, '').replace(',', '.'));

// "60–70 über 1 Mio. €" -> { num: '60–70', val: 65, label: 'über 1 Mio. €' }
function parse(s) {
  s = String(s || '').trim();
  const m = s.match(NUM);
  if (!m) return null;
  const nums = m[0].split(/\s*(?:[–—-]|bis)\s*/).map(toN);
  let val = nums.reduce((a, b) => a + b, 0) / nums.length;
  let rest = s.slice(m.index + m[0].length), unit = '';
  const mw = rest.trim().match(/^(tsd|tausend|mio|millionen|mrd|milliarden)\b\.?/i);
  if (mw) { val *= MULT[mw[1].toLowerCase()]; unit = ' ' + mw[0]; rest = rest.trim().slice(mw[0].length); }
  // a share ("max. 5 % wurden Profi"): the % belongs to the number, the count comes from the total (create)
  const mp = !mw && rest.trim().match(/^(%|prozent\b)/i);
  if (mp) { unit = ' %'; rest = rest.trim().slice(mp[0].length); }
  let pre = s.slice(0, m.index).trim();
  const num = (pre.length <= 4 && pre ? pre + ' ' : '') + m[0].replace(/\s*(?:[–—-]|bis)\s*/, '–') + unit;
  if (pre.length <= 4) pre = '';
  const label = (pre + ' ' + rest).replace(/^\s*>\s*/, 'über ').replace(/\s+/g, ' ').trim();
  return { num, val, label, pct: !!mp };
}

// columns x rows that give the biggest dots inside a box
// (fill: prefer grids that span the full width, so title, grid and counters share one edge)
function fit(n, bw, bh, fill = 0) {
  let best = null;
  for (const need of fill ? [fill, 0] : [0]) {
    for (let c = 4; c <= 140; c++) {
      const r = Math.ceil(n / c), p = Math.min(bw / c, bh / r, 72), sc = p * (n % c ? 0.8 : 1);
      if (c * p >= need * bw && (!best || sc > best.sc)) best = { c, r, p, sc };
    }
    if (best) return best;
  }
  return best;
}

export default function create(ctx) {
  const S = ctx.style, C = ctx.content, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86, full = safe > 1000;
  const k = clamp((d - 0.3) / 3, 0.7, 1.3); // stretch the phases with the duration

  // ---- content
  const T = parse(C.total) || parse('1.200 Profis'), P = parse(C.part) || parse('70 über 1 Mio. €'), P2 = parse(C.part2);
  // a share lights its share of the dots (Ben, 2026-10-27: "max. 5 % von 26.000" lit 1 dot, as if it were 5 people)
  for (const x of [P, P2]) if (x?.pct) x.val = T.val * x.val / 100;
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 1e4, 2e4, 5e4, 1e5, 1e6, 1e7];
  const per = steps.find(s => T.val / s <= 1600) || 1e7;
  const n = Math.round(clamp(T.val / per, 10, 1600));
  const k1 = Math.round(clamp(P.val / per, 1, n - 1));
  const k2 = P2 ? Math.round(clamp(P2.val / per, 1, k1)) : 0;
  if (per > 1) T.label += ` (1 Punkt = ${per.toLocaleString('de-DE')})`;
  const cols = [
    { ...T, color: S.muted, sw: S.ink, swA: 0.32 },
    { ...P, color: S.accent, sw: S.accent, swA: 1 },
    ...(k2 ? [{ ...P2, color: S.ink, sw: S.ink, swA: 1 }] : []),
  ];

  // ---- type sizes
  const Dp = { f: S.display.font, w: S.display.weight, k: S.display.scale || 1 }, B = S.body;
  const cw = 940;
  let ts = (full ? 92 : 62) * Dp.k, title = (C.title || 'Wer es nach oben schafft').trim();
  let tl = wrap(title, ts, Dp.f, Dp.w, cw).split('\n');
  while (tl.length > 2 && ts > 44) { ts *= 0.92; tl = wrap(title, ts, Dp.f, Dp.w, cw).split('\n'); }
  const tlh = ts * 1.06, titleH = tl.length * tlh;
  const titleW = Math.max(...tl.map(l => textWidth(l, ts, Dp.f, Dp.w)));
  const ls = 44, lsH = ls * 1.15;

  // ---- layout: stacked (title, grid, counter row) or, in a short half, grid with counters beside it
  const padT = full ? 70 : 34, padB = full ? 60 : 26, gapT = full ? 64 : 30;
  const stack = (() => {
    // columns as wide as their number or label needs, the spare width shared out
    let ns = full ? 118 : 78;
    const need = s => cols.map(c => Math.max(textWidth(c.num.replace(/\d/g, '0'), s, Dp.f, Dp.w), 28 + textWidth(c.label, ls, B.font, B.weight)));
    const numW = s => cols.map(c => textWidth(c.num.replace(/\d/g, '0'), s, Dp.f, Dp.w) + 70).reduce((a, b) => a + b, 0);
    const gapC = 28, total = s => need(s).reduce((a, b) => a + b, 0) + gapC * (cols.length - 1);
    while ((numW(ns) > cw || total(ns) > cw) && ns > 72) ns -= 2;
    const nd = need(ns), sum = nd.reduce((a, b) => a + b, 0);
    const spare = cw - sum - gapC * (cols.length - 1);
    const colWs = spare >= 0 ? nd.map(w => w + spare / cols.length) : nd.map(w => (w / sum) * (cw - gapC * (cols.length - 1)));
    const lines = Math.max(...cols.map((c, i) => wrap(c.label, ls, B.font, B.weight, colWs[i] - 26).split('\n').length));
    const statsH = ns * 1.12 + 10 + lines * lsH, gapS = full ? 62 : 30;
    const colX = colWs.map((_, i) => colWs.slice(0, i).reduce((a, b) => a + b + gapC, 0));
    const g = fit(n, cw, safe - padT - padB - titleH - gapT - gapS - statsH, 0.94);
    return { kind: 'stack', g, ns, statsH, gapS, colWs, colX, h: titleH + gapT + g.r * g.p + gapS + statsH };
  })();
  const side = (() => {
    const sw = 330, gap = 50;
    const ns = Math.min(64, ...cols.map(c => 64 * (sw / Math.max(1, textWidth(c.num.replace(/\d/g, '0'), 64, Dp.f, Dp.w)))));
    const rowH = ns * 1.12 + 6 + lsH, colH = cols.length * rowH + (cols.length - 1) * 14;
    const g = fit(n, cw - sw - gap, safe - padT - padB - titleH - gapT);
    return { kind: 'side', g, ns, sw, gap, rowH, colH, h: titleH + gapT + Math.max(colH, g.r * g.p) };
  })();
  const L = full || stack.g.p >= side.g.p * 0.97 ? stack : side;
  const { g } = L, pitch = g.p, gw = g.c * pitch, gh = g.r * pitch, R = pitch * 0.34;
  const blockW = L.kind === 'stack' ? cw : Math.max(gw + L.gap + L.sw, titleW);
  const X0 = Math.round((W - blockW) / 2);
  const Y0 = Math.round(padT + Math.max(0, (safe - padT - padB - L.h) / 2));
  const gx = X0 + (L.kind === 'stack' ? Math.round((cw - gw) / 2) : 0), gy = Y0 + titleH + gapT + (L.kind === 'side' ? Math.max(0, (L.colH - g.r * g.p) / 2) : 0);

  // ---- timeline (seconds at d = 3.3, scaled by k)
  const tT = 0.12 * k, tG = 0.2 * k, tL = 0.95 * k, tS = 1.35 * k, tP = 1.88 * k;
  const ripG = 0.55 * k, ripL = 0.34 * k, mv = 0.5 * k;

  // ---- title: words rise out of their line masks
  const titleEl = el('div', shell.panel, { position: 'absolute', left: X0 + 'px', top: Y0 + 'px', zIndex: 20 });
  const words = [];
  tl.forEach((line, li) => {
    const row = el('div', titleEl, { position: 'relative', height: tlh + 'px', overflow: 'hidden', whiteSpace: 'nowrap',
      font: `${Dp.w} ${ts}px "${Dp.f}"`, letterSpacing: S.display.ls + 'em', lineHeight: tlh + 'px', color: S.ink });
    line.split(' ').forEach((w, wi) => {
      const sp = el('span', row, { display: 'inline-block', willChange: 'transform', marginRight: wi < line.split(' ').length - 1 ? ts * 0.24 + 'px' : '0' });
      sp.textContent = w; words.push(sp);
    });
  });

  // ---- dots on one canvas
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g2 = cv.getContext('2d');
  // slot q counts from the bottom-right corner, leftwards then up: the highlighted groups gather there
  const slotXY = q => [gx + (g.c - 1 - (q % g.c) + 0.5) * pitch, gy + (g.r - 1 - Math.floor(q / g.c) + 0.5) * pitch];
  const dots = Array.from({ length: n }, (_, q) => {
    const [x, y] = slotXY(q);
    const u = ((x - gx) / gw) * 0.62 + ((y - gy) / gh) * 0.38; // diagonal wave coordinate, 0 top-left .. 1 bottom-right
    return { q, x0: x, y0: y, x1: x, y1: y, u, lit: false, ink: false, appear: tG + u * ripG + rand(q * 3.1 + 7) * 0.06 * k, mvAt: 0 };
  });
  // the highlighted few start scattered through the crowd
  const order = dots.map((_, i) => i).sort((a, b) => rand(a * 12.9898 + n) - rand(b * 12.9898 + n));
  for (const i of order.slice(0, k1)) dots[i].lit = true;
  // then swap places: lit dots outside the corner block trade with grey dots inside it
  const goIn = dots.filter(o => o.lit && o.q >= k1), goOut = dots.filter(o => !o.lit && o.q < k1);
  goIn.sort((a, b) => a.q - b.q); goOut.sort((a, b) => b.q - a.q);
  goIn.forEach((a, i) => {
    const b = goOut[i];
    [a.x1, a.y1, b.x1, b.y1] = [b.x0, b.y0, a.x0, a.y0];
    a.mvAt = b.mvAt = tS + rand(a.q * 1.7 + 3) * 0.16 * k;
    a.arc = b.arc = (rand(a.q + 0.5) - 0.5) * 0.3;
  });
  // final slot decides the ink group
  for (const o of dots) { const q = o.lit ? (o.q < k1 ? o.q : goOut[goIn.indexOf(o)].q) : -1; o.ink = o.lit && q < k2; o.fq = q; }

  // ---- counters
  const swatches = [], labels = [], odos = [];
  cols.forEach((c, i) => {
    let x, y, ns = L.ns, colW;
    if (L.kind === 'stack') { colW = L.colWs[i]; x = X0 + L.colX[i]; y = gy + gh + L.gapS; }
    else {
      // counters spread down the grid's height, centred on it
      colW = L.sw; x = gx + gw + L.gap;
      const gap = cols.length > 1 ? clamp((gh - cols.length * L.rowH) / (cols.length - 1), 14, 60) : 0;
      const tot = cols.length * L.rowH + (cols.length - 1) * gap;
      y = gy + (gh - tot) / 2 + i * (L.rowH + gap);
    }
    const odo = new Odometer(shell.panel, c.num, { size: ns, family: Dp.f, weight: Dp.w, color: c.color, ls: -0.03, z: 20 });
    odos.push({ odo, x: x + odo.w / 2, y: y + odo.lh * 0.78 });
    const ly = y + ns * 1.12 + (L.kind === 'stack' ? 10 : 6) - ns * 0.1;
    const lab = el('div', shell.panel, { position: 'absolute', left: x + 28 + 'px', top: ly + 'px', width: colW - 26 + 'px', zIndex: 20,
      font: `${B.weight} ${ls}px "${B.font}"`, letterSpacing: B.ls + 'em', lineHeight: lsH + 'px', color: S.muted, whiteSpace: 'pre' });
    lab.textContent = wrap(c.label, ls, B.font, B.weight, colW - 26);
    labels.push(lab);
    const sz = 18;
    swatches.push(el('div', shell.panel, { position: 'absolute', left: x + 2 + 'px', top: ly + lsH / 2 - sz / 2 + 'px', width: sz + 'px', height: sz + 'px',
      borderRadius: '50%', background: c.sw, zIndex: 20 }));
  });
  const colAt = [tG + 0.12 * k, tL + 0.05 * k, tP + 0.04 * k];
  // hairline under the grid (stacked) or beside it (side)
  const rule = el('div', shell.panel, L.kind === 'stack'
    ? { position: 'absolute', left: X0 + 'px', top: gy + gh + L.gapS / 2 - 1 + 'px', width: blockW + 'px', height: '2px', background: S.ink, opacity: 0.18, transformOrigin: '0 50%', zIndex: 20 }
    : { position: 'absolute', left: gx + gw + L.gap / 2 - 1 + 'px', top: gy + 'px', width: '2px', height: gh + 'px', background: S.ink, opacity: 0.18, transformOrigin: '50% 0', zIndex: 20 });

  const disc = (x, y, r, color, a) => {
    if (a <= 0.004 || r <= 0.1) return;
    g2.globalAlpha = a; g2.fillStyle = color;
    g2.beginPath(); g2.arc(x, y, r, 0, Math.PI * 2); g2.fill();
  };

  return {
    sounds: [{ t: tL, s: 'pop-soft' }, ...(k2 ? [{ t: tP, s: 'pop-dry' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // title
      words.forEach((w, i) => {
        const p = ease.outQuart(seg(t, tT + i * 0.045 * k, tT + i * 0.045 * k + 0.5 * k));
        w.style.transform = `translateY(${(1 - p) * 110}%)`;
      });
      // dots
      g2.setTransform(dpr, 0, 0, dpr, 0, 0);
      g2.clearRect(0, 0, W, H);
      const baseA = lerp(0.3, 0.17, ease.inOutCubic(seg(t, tL, tL + ripL + 0.3 * k)));
      const wave = (t - tL) / ripL; // light wave front in u units
      for (const o of dots) {
        const a = seg(t, o.appear, o.appear + 0.32 * k);
        if (a <= 0) continue;
        const pop = ease.outBack(a, 2.2);
        // glide along a gentle arc when the few gather in the corner
        const m = o.mvAt ? ease.inOutCubic(seg(t, o.mvAt, o.mvAt + mv)) : 0;
        let x = lerp(o.x0, o.x1, m), y = lerp(o.y0, o.y1, m);
        if (m > 0 && m < 1) { const s = Math.sin(Math.PI * m) * o.arc; x += -(o.y1 - o.y0) * s; y += (o.x1 - o.x0) * s; }
        const shimmer = t > tL - 0.2 && t < tL + ripL + 0.4 ? Math.exp(-(((o.u - wave) / 0.045) ** 2)) * 0.45 : 0;
        if (!o.lit) {
          const ga = Math.min(1, a * 2) * baseA + shimmer * 0.4, rr = R * pop * (1 + 0.3 * shimmer);
          if (!o.mvAt) { disc(x, y, rr, S.ink, ga); continue; }
          // grey dots don't travel: they make room in the block and reappear where the lit one left
          const out = ease.inCubic(seg(t, o.mvAt, o.mvAt + mv * 0.45)), back = ease.outBack(seg(t, o.mvAt + mv * 0.75, o.mvAt + mv * 1.25), 1.8);
          disc(o.x0, o.y0, rr * (1 - out), S.ink, ga);
          disc(o.x1, o.y1, rr * back, S.ink, ga);
          continue;
        }
        // lit: the wave passes and leaves it green, with a little pop
        const lq = seg(t, tL + o.u * ripL, tL + o.u * ripL + 0.26 * k), lp = 1 + 0.7 * Math.sin(Math.PI * lq) * (1 - lq * 0.4);
        const iq = o.ink ? seg(t, tP + (o.fq / Math.max(1, k2)) * 0.2 * k, tP + (o.fq / Math.max(1, k2)) * 0.2 * k + 0.24 * k) : 0;
        const ip = 1 + 0.6 * Math.sin(Math.PI * iq);
        const r = R * (1 + 0.14 * ease.outCubic(lq)) * pop * (lq > 0 ? lp : 1 + 0.3 * shimmer) * (iq > 0 ? ip : 1);
        disc(x, y, r, S.ink, Math.min(1, a * 2) * baseA * (1 - lq) + shimmer * 0.4 * (1 - lq));
        disc(x, y, r, S.accent, ease.outCubic(lq) * (1 - iq));
        disc(x, y, r, S.ink, iq);
      }
      g2.globalAlpha = 1;
      // counters and labels
      odos.forEach((o, i) => {
        const at = colAt[i], p = seg(t, at, at + 0.22 * k);
        o.odo.frame(seg(t, at, at + 0.75 * k), o.x, o.y + (1 - ease.outCubic(p)) * 26, { opacity: p });
        const lp = ease.outCubic(seg(t, at + 0.12 * k, at + 0.42 * k));
        labels[i].style.opacity = lp; labels[i].style.transform = `translateY(${(1 - lp) * 18}px)`;
        swatches[i].style.transform = `scale(${ease.outBack(seg(t, at + 0.1 * k, at + 0.36 * k), 2.4)})`;
        swatches[i].style.opacity = cols[i].swA;
      });
      const rp = ease.inOutCubic(seg(t, tG + 0.1 * k, tG + 0.7 * k));
      rule.style.transform = L.kind === 'stack' ? `scaleX(${rp})` : `scaleY(${rp})`;
    },
  };
}
