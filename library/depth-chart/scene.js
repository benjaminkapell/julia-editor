// Depth chart: one position, 2-4 name plates. The speaker's plate starts on top and gets pushed down
// in springy swaps until the final order settles; then the accent ring closes around it and the big question lands.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => { const v = parseInt(String(hex).slice(1, 7), 16) || 0; return (0.2126 * (v >> 16 & 255) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255)) / 255; };
const norm = s => String(s || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const F = S.cond, D = S.display;
  const fnt = (s, f = F) => `${f.weight} ${s}px "${f.font}"`;
  const tw = (s, size, ls = F.ls) => textWidth(s, size, F.font, F.weight) + s.length * ls * size;
  // where the cap centre of a single line sits, so names are optically centred in their bars
  const capMid = (size, f = F) => {
    mctx.font = fnt(size, f);
    const m = mctx.measureText('HNR');
    return (size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent / 2;
  };

  // ---- content ----
  let names = (Array.isArray(C.names) ? C.names : String(C.names || '').split('\n')).map(s => String(s || '').trim().toUpperCase()).filter(Boolean);
  if (names.length < 2) names = ['AREOLA', 'BUFFON', 'TRAPP'];
  names = names.slice(0, 4).map(s => s.slice(0, 18));
  const n = names.length;
  const position = (String(C.position || '').trim() || 'TOR').toUpperCase().slice(0, 22);
  const question = String(C.question || '').trim();
  const hl = norm(C.highlight);
  let h = hl ? names.findIndex(s => norm(s) === hl) : -1;
  if (h < 0 && hl) h = names.findIndex(s => norm(s).includes(hl) || hl.includes(norm(s)));
  if (h < 0) h = n - 1;
  const imgs = names.map((_, i) => ctx.assets?.image?.('photo' + (i + 1)) || null);

  // ---- the shuffle: the highlighted plate starts at the far end and walks to its slot in adjacent swaps ----
  // order[slot] = name index. h > 0: it starts on top and gets pushed down; h = 0: it starts last and climbs.
  const others = names.map((_, i) => i).filter(i => i !== h);
  let order = h > 0 ? [h, ...others] : [...others, h];
  const startSlot = []; order.forEach((ni, s) => (startSlot[ni] = s));
  const swaps = []; // { a, b } slots swapped; the plate in b moves to a and vice versa
  {
    const cur = order.slice();
    let s = cur.indexOf(h);
    while (s !== h) {
      const t = s < h ? s + 1 : s - 1;
      swaps.push({ mover: h, other: cur[t], from: s, to: t });
      [cur[s], cur[t]] = [cur[t], cur[s]];
      s = t;
    }
  }
  const m = swaps.length;

  // ---- layout: header, rule, plates, question, centred in the TikTok-safe height ----
  const safe = Math.min(H, ctx.region?.safeH ?? H * 0.86);
  const tall = safe > 1000;
  // a half is wide and short: the chart takes the left, the question stands beside it
  const side = !tall && !!question && W / safe > 1.25;
  const GW = side ? 530 : 960, x0 = side ? 52 : (W - GW) / 2;
  const QW = side ? W - x0 - GW - 50 - 44 : GW, qx = side ? x0 + GW + 50 : x0;
  const marg = tall ? 120 : 26, avail = safe - 2 * marg;
  const hs = tall ? 112 : clamp(safe * 0.1, 50, 70);
  const headGap = hs * (tall ? 0.62 : 0.5);
  const qGap = question && !side ? (tall ? 76 : clamp(safe * 0.05, 18, 40)) : 0;
  // the question, wrapped into balanced lines: the line count that allows the biggest size wins
  const qw = (x, sz) => textWidth(x, sz, D.font, D.weight) + x.length * D.ls * sz;
  const splits = (words, L) => {
    if (L === 1) return [[words.join(' ')]];
    const out = [];
    for (let i = 1; i <= words.length - L + 1; i++) for (const rest of splits(words.slice(i), L - 1)) out.push([words.slice(0, i).join(' '), ...rest]);
    return out;
  };
  const fitQ = (maxS, maxL, maxH = Infinity) => {
    const words = question.split(/\s+/).filter(Boolean);
    let best = null;
    for (let L = 1; L <= Math.min(maxL, words.length); L++) {
      for (const lines of splits(words, L)) {
        const sz = Math.min(maxS, maxS * QW / Math.max(...lines.map(x => qw(x, maxS))), maxH / (L * 1.02));
        // a new line has to buy real size, and the last line should not be a lonely word
        const score = sz * (1 - 0.06 * (L - 1)) * (lines.length > 1 && lines[L - 1].length < 3 ? 0.8 : 1);
        if (!best || score > best.score) best = { s: sz, L: lines, score };
      }
    }
    return best;
  };
  let Q = { s: 0, L: [] };
  if (question) Q = tall ? fitQ(150 * (D.scale || 1), 2) : side ? fitQ(120 * (D.scale || 1), 3, avail * 0.8) : fitQ(clamp(safe * 0.13, 60, 104), 2, avail * 0.25);
  const qLH = Q.s * 1.02, qH = Q.L.length * qLH;
  const pgk = 0.14;
  const room = avail - hs - headGap - (side ? 0 : qGap + qH);
  const ph = clamp(room / (n + (n - 1) * pgk), 64, tall ? (n > 3 ? 196 : 236) : 150);
  const pg = Math.round(ph * pgk), pitch = ph + pg;
  const chartH = hs + headGap + n * ph + (n - 1) * pg;
  const total = chartH + (side ? 0 : qGap + qH);
  const top = marg + Math.max(0, (avail - total) * (tall ? 0.46 : 0.5));
  const yHead = top, yPl = top + hs + headGap;
  // beside the chart the question centres on the plates; below it, it follows them
  const yQ = side ? yPl + (n * ph + (n - 1) * pg) / 2 - qH / 2 : yPl + n * ph + (n - 1) * pg + qGap;
  const slotY = s => yPl + s * pitch;

  const numW = Math.round(ph * 0.62), numGap = Math.round(ph * 0.16);
  const px = x0 + numW + numGap, pw = GW - numW - numGap;
  const imgW = Math.round(ph * 1.08);
  const pad = Math.round(ph * 0.24), stripe = Math.max(6, Math.round(ph * 0.055));
  // one name size for every plate, fitted to the longest name (and the photo column where there is one)
  let ns = ph * 0.68;
  for (let i = 0; i < n; i++) {
    const maxW = pw - pad - stripe - (imgs[i] ? imgW + pad * 0.4 : pad);
    ns = Math.min(ns, ns * maxW / Math.max(1, tw(names[i], ns, 0.03)));
  }

  const dark = lum(S.bg) < 0.5;
  const plateBg = `color-mix(in srgb, ${S.ink} ${dark ? 11 : 7}%, ${S.bg})`;
  const plateBgHi = `color-mix(in srgb, ${S.ink} ${dark ? 15 : 10}%, ${S.bg})`;
  const rule = `color-mix(in srgb, ${S.ink} ${dark ? 30 : 22}%, ${S.bg})`;
  const radius = Math.max(4, Math.round(ph * 0.05));

  const stack = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${W / 2}px ${safe / 2}px` });
  const txt = (parent, s, size, color, f = F, st = {}) => {
    const e = el('div', parent, { position: 'absolute', left: '0', top: '0', font: fnt(size, f), letterSpacing: f.ls + 'em', lineHeight: size + 'px', color, whiteSpace: 'pre', ...st });
    e.textContent = s;
    return e;
  };
  const mask = (parent, x, y, w, hgt, z = 1) => el('div', parent, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: hgt + 'px', overflow: 'hidden', zIndex: z });

  // ---- header: the position, then a hairline the full width of the chart ----
  const headMask = mask(stack, x0, yHead - hs * 0.2, GW, hs * 1.3);
  const head = txt(headMask, position, hs, S.ink, F, { left: '0', top: hs * 0.2 + 'px', letterSpacing: '0.06em' });
  const ruleEl = el('div', stack, { position: 'absolute', left: x0 + 'px', top: yHead + hs + headGap * 0.42 + 'px', width: GW + 'px', height: Math.max(2, Math.round(hs * 0.04)) + 'px', background: rule, transformOrigin: '0 50%' });

  // ---- slot numbers: fixed; the one under the highlighted plate turns accent at the end ----
  const nums = Array.from({ length: n }, (_, s) => {
    const sz = ph * 0.74;
    const box = mask(stack, x0, slotY(s), numW, ph, 2);
    const mk = col => txt(box, String(s + 1), sz, col, F, { width: numW + 'px', textAlign: 'right', top: ph / 2 - capMid(sz) + 'px' });
    const base = mk(S.muted), hi = mk(S.accent);
    hi.style.opacity = 0;
    return { box, base, hi };
  });

  // ---- plates ----
  const plates = names.map((name, i) => {
    const root = el('div', stack, { position: 'absolute', left: px + 'px', top: '0', width: pw + 'px', height: ph + 'px', zIndex: 3, transformOrigin: '30% 50%' });
    const body = el('div', root, { position: 'absolute', inset: '0', background: plateBg, borderRadius: radius + 'px', overflow: 'hidden' });
    const bar = el('div', body, { position: 'absolute', left: '0', top: '0', width: stripe + 'px', height: '100%', background: S.ink });
    const barHi = el('div', body, { position: 'absolute', left: '0', top: '0', width: stripe + 'px', height: '100%', background: S.accent, transformOrigin: '50% 100%', transform: 'scaleY(0)' });
    let photo = null;
    if (imgs[i]) {
      const box = el('div', body, { position: 'absolute', right: '0', top: '0', width: imgW + 'px', height: ph + 'px', overflow: 'hidden' });
      photo = imgs[i].cloneNode();
      // head and shoulders fill the bar: the cut-out is wider than its box and centred on the face
      Object.assign(photo.style, { position: 'absolute', left: Math.round((imgW - ph * 1.75) / 2) + 'px', top: Math.round(ph * 0.06) + 'px', width: Math.round(ph * 1.75) + 'px', height: 'auto', display: 'block' });
      box.appendChild(photo);
    }
    const label = txt(body, name, ns, S.ink, F, { left: stripe + pad + 'px', top: ph / 2 - capMid(ns) + 'px', letterSpacing: '0.03em' });
    // the accent ring, drawn on around the bar with a small gap
    const off = Math.max(8, Math.round(ph * 0.07)), sw = Math.max(5, Math.round(ph * 0.045));
    const ring = el('svg', root, { position: 'absolute', left: -off + 'px', top: -off + 'px', width: pw + 2 * off + 'px', height: ph + 2 * off + 'px', overflow: 'visible', zIndex: 4 }, { viewBox: `0 0 ${pw + 2 * off} ${ph + 2 * off}` });
    const rr = el('rect', ring, {}, { x: sw / 2, y: sw / 2, width: pw + 2 * off - sw, height: ph + 2 * off - sw, rx: radius + off * 0.8, fill: 'none', stroke: S.accent, 'stroke-width': sw, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
    return { root, body, bar, barHi, label, photo, ring, rr, i };
  });

  // ---- question ----
  const qLines = Q.L.map((line, li) => {
    const box = mask(stack, qx - 20, yQ + li * qLH - Q.s * 0.12, QW + 40, Q.s * 1.24, 5);
    const words = line.split(' ').map(w => {
      const e = el('span', box, { position: 'absolute', left: '0', top: Q.s * 0.12 + 'px', font: fnt(Q.s, D), letterSpacing: D.ls + 'em', lineHeight: Q.s + 'px', whiteSpace: 'pre', color: /\d/.test(w) ? S.accent : S.ink });
      e.textContent = w;
      return e;
    });
    // centre the line, position the words
    const sp = textWidth(' ', Q.s, D.font, D.weight);
    const ws = words.map(e => textWidth(e.textContent, Q.s, D.font, D.weight) + e.textContent.length * D.ls * Q.s);
    let x = 20 + (side ? 0 : (QW - (ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1))) / 2);
    words.forEach((e, k) => { e.style.left = x + 'px'; x += ws[k] + sp; });
    return words;
  });
  const qWords = qLines.flat();

  // ---- timing: the shuffle compresses on short moments; the question always holds >= 0.6 s ----
  const plan = k => {
    const tH = 0.18, tE = 0.3, eStag = 0.07 * k, eDur = 0.42;
    const ts0 = tE + (n - 1) * eStag + eDur * 0.8 + 0.08 * k;
    const sw = m > 1 ? clamp(0.82 * k / (m - 1), 0.2, 0.38) : 0;
    const settle = ts0 + Math.max(0, m - 1) * sw + 0.34;
    const tR = settle - 0.06, tQ = tR + 0.14 * k;
    const qEnd = tQ + Math.max(0, qWords.length - 1) * 0.06 + 0.42;
    return { tH, tE, eStag, eDur, ts0, sw, settle, tR, tQ, qEnd: question ? qEnd : tR + 0.4 };
  };
  let P = plan(1.15);
  for (let k = 1.15; k > 0.5 && P.qEnd > d - 0.22 - 0.62; k -= 0.05) P = plan(k);
  const tSwap = j => P.ts0 + j * P.sw;
  const out0 = d - 0.22;

  return {
    sounds: [...swaps.map((_, j) => ({ t: tSwap(j), s: 'click' })), { t: P.tR + 0.3, s: 'pop-dry' }].reduce((a, c) => (a.length && c.t - a[a.length - 1].t < 0.25 ? a : [...a, c]), []), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // the whole chart settles from a hair larger, like a camera that has already locked off
      const pop = ease.outCubic(seg(t, 0.12, 0.7));
      stack.style.transform = `scale(${1.035 - 0.035 * pop})`;

      // header + rule
      const hp = ease.outQuart(seg(t, P.tH, P.tH + 0.45));
      head.style.transform = `translateY(${(1 - hp) * hs * 1.15}px)`;
      ruleEl.style.transform = `scaleX(${ease.inOutCubic(seg(t, P.tH + 0.06, P.tH + 0.6))})`;

      // slot numbers drop in, staggered
      nums.forEach((N, s) => {
        const p = ease.outQuart(seg(t, P.tE + s * P.eStag, P.tE + s * P.eStag + 0.4));
        N.base.style.transform = N.hi.style.transform = `translateY(${(1 - p) * -ph * 0.9}px)`;
        const lit = h === s ? ease.outCubic(seg(t, P.tR + 0.1, P.tR + 0.35)) : 0;
        N.hi.style.opacity = lit; N.base.style.opacity = 1 - lit;
      });

      // plates: wipe in from the left in their starting slots, then swap on springs
      const ringP = ease.inOutCubic(seg(t, P.tR, P.tR + 0.34));
      const focus = ease.outCubic(seg(t, P.tR, P.tR + 0.4));
      for (const pl of plates) {
        const s0 = startSlot[pl.i];
        const te = P.tE + s0 * P.eStag;
        const ep = ease.outQuart(seg(t, te, te + P.eDur));
        pl.body.style.clipPath = ep >= 1 ? 'none' : `inset(0 ${(1 - ep) * 100}% 0 0 round ${radius}px)`;
        pl.label.style.transform = `translateX(${(1 - ease.outCubic(seg(t, te + 0.05, te + P.eDur + 0.1))) * -ph * 0.5}px)`;
        pl.root.style.opacity = t < te ? 0 : 1;

        let y = slotY(s0), dx = 0, sc = 1, lift = 0, z = 3;
        swaps.forEach((S2, j) => {
          const role = pl.i === S2.mover ? 1 : pl.i === S2.other ? -1 : 0;
          if (!role) return;
          const ts = tSwap(j), dt = t - ts;
          const from = role === 1 ? S2.from : S2.to, to = role === 1 ? S2.to : S2.from;
          y += (slotY(to) - slotY(from)) * spring(dt, 2.4, 0.62);
          // the plate that climbs pops forward and slides out a touch; the one it passes ducks behind
          const bump = Math.sin(Math.PI * seg(dt, 0, 0.42));
          const climbs = to < from;
          if (bump > 0) {
            if (climbs) { dx += bump * ph * 0.16; sc += bump * 0.045; lift = Math.max(lift, bump); z = 6; }
            else { dx -= bump * ph * 0.06; sc -= bump * 0.03; z = Math.min(z, 2); }
          }
        });
        // the highlighted plate: a small lift when the ring closes; the others step back
        const isH = pl.i === h;
        if (isH) sc += 0.035 * Math.sin(Math.PI * seg(t, P.tR + 0.12, P.tR + 0.5)) ;
        pl.root.style.zIndex = isH && t > P.tR ? 7 : z;
        pl.root.style.transform = `translate(${dx}px, ${y}px) scale(${sc})`;
        pl.body.style.boxShadow = lift > 0.01 ? `0 ${ph * 0.12 * lift}px ${ph * 0.45 * lift}px rgba(0,0,0,${(dark ? 0.55 : 0.22) * lift})` : 'none';
        pl.body.style.background = isH && focus > 0.5 ? plateBgHi : plateBg;
        pl.body.style.opacity = isH ? 1 : 1 - 0.5 * focus;
        if (pl.photo) pl.photo.style.filter = `grayscale(${isH ? 1 - focus : 1}) contrast(1.05)`;
        pl.barHi.style.transform = `scaleY(${isH ? ease.outCubic(seg(t, P.tR + 0.05, P.tR + 0.35)) : 0})`;
        pl.ring.style.display = isH ? '' : 'none';
        if (isH) pl.rr.setAttribute('stroke-dashoffset', 1 - ringP);
        if (isH) pl.rr.style.opacity = ringP > 0.001 ? 1 : 0;
      }

      // the question rises word by word
      qWords.forEach((e, k) => {
        const p = ease.outQuart(seg(t, P.tQ + k * 0.06, P.tQ + k * 0.06 + 0.42));
        e.style.transform = `translateY(${(1 - p) * Q.s * 1.15}px)`;
      });
      // before the panel leaves, the chart lifts off a beat ahead of it
      const lo = ease.inCubic(seg(t, out0 - 0.08, d));
      stack.style.opacity = 1 - lo * 0.4;
    },
  };
}
