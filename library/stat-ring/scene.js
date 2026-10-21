// Stat ring: the shot opens on a single dot, the camera pulls back to reveal a dial, and a thick
// arc sweeps to the percentage while an odometer counts up in the middle. Ticks light as the arc
// passes them; when the number lands the ring pulses, a ripple runs along the ticks to the arc's
// end and a painted sparkle pops there.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Stroke } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');
const TAU = Math.PI * 2;
let uid = 0;

// "87%" -> pre '', num '87', suf '%'. A trailing [.,]d or [.,]dd is a decimal part, longer groups are thousands.
function parse(str) {
  const m = str.match(/^(.*?)(\d(?:[\d.,']*\d)?)(.*)$/);
  if (!m) return null;
  const [, pre, num, suf] = m;
  const dm = num.match(/[.,](\d{1,2})$/);
  return { pre: pre.trim(), num, suf: suf.trim(), gap: /^\s/.test(suf), dec: dm ? dm[1].length : 0, V: parseInt(num.replace(/\D/g, ''), 10) || 0 };
}

// ring fill 0..1: the percent field, else "3 in 4" / "4.8/5", else the number itself if it fits 0-100
function fillOf(C, value, P) {
  const f = parseFloat(String(C.percent ?? '').replace(',', '.'));
  if (isFinite(f)) return clamp(f / 100);
  const r = value.match(/(\d+(?:[.,]\d+)?)\s*(?:\/|in|of|out of)\s*(\d+(?:[.,]\d+)?)/i);
  if (r) return clamp(parseFloat(r[1].replace(',', '.')) / (parseFloat(r[2].replace(',', '.')) || 1));
  if (P) { const n = P.V / 10 ** P.dec; return n <= 100 ? n / 100 : 1; }
  return 0.75;
}

// point on the circle at fraction f, clockwise from 12 o'clock
const at = (cx, cy, r, f) => [cx + r * Math.sin(f * TAU), cy - r * Math.cos(f * TAU)];
function arcPath(cx, cy, r, f0, f1) {
  const n = (v) => v.toFixed(2);
  const [x0, y0] = at(cx, cy, r, f0);
  if (f1 - f0 < 1e-4) return `M${n(x0)} ${n(y0)}L${n(x0 + 0.01)} ${n(y0)}`; // zero length + round caps = a dot
  const fm = (f0 + f1) / 2, [xm, ym] = at(cx, cy, r, fm), [x1, y1] = at(cx, cy, r, f1);
  return `M${n(x0)} ${n(y0)}A${n(r)} ${n(r)} 0 0 1 ${n(xm)} ${n(ym)}A${n(r)} ${n(r)} 0 0 1 ${n(x1)} ${n(y1)}`;
}
// a quick swell that peaks at `w` seconds and dies away
const bump = (u, w = 0.07) => (u <= 0 ? 0 : (u / w) * Math.exp(1 - u / w));

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const valueTxt = String(C.value || '').trim() || '87%';
  const labelTxt = String(C.label || '').trim();
  const P = parse(valueTxt);
  const fill = fillOf(C, valueTxt, P);
  // vertical: ring over label, a touch above centre. Wide frames: ring left, label right.
  const wide = H < W * 0.9;
  // a half: fit the dial (plus the sparkle above it when the fill ends near the top) inside the safe height
  const safeH = Math.min(H, ctx.region?.safeH ?? H);
  const P0 = parse(String(C.value || '').trim() || '87%');
  const topK = Math.max(0, -Math.cos(fillOf(C, String(C.value || '').trim() || '87%', P0) * TAU));
  const s = wide ? Math.min(H / 1250, safeH / ((858 + 130 * topK) * 1.1)) : Math.min(1, H / 1700);
  const F = S.display.font, FW = S.display.weight, LS = S.display.ls, SC = S.display.scale || 1;
  const id = `sr${++uid}`;

  // --- geometry: ring with ticks outside it -----------------------------------------------------
  const R = 345 * s, SW = 72 * s, N = 50;
  const r0 = R + SW / 2 + 18 * s, TL = [15 * s, 30 * s], TW = [5 * s, 7.5 * s];
  const rOut = r0 + TL[1];
  // wide: ring + label column sit side by side as one group, centred on the frame
  const gapL = 64 * s, labelW = wide ? W - 2 * 64 - rOut * 2 - gapL : 920, labelMax = wide ? 72 : 78 * s;
  let labelSize = 0, labelLines = labelTxt;
  if (labelTxt) {
    labelSize = fitSize([labelTxt], S.body.font, S.body.weight, labelW, labelMax, S.body.ls);
    const words = labelTxt.split(/\s+/);
    const wOfL = (str, size) => textWidth(str, size, S.body.font, S.body.weight) + str.length * S.body.ls * size;
    if (wide && labelSize < 50 && words.length > 1) {
      // the narrow side column: wrap greedily at a readable size
      const lines = [];
      for (const w of words) {
        const cur = lines.length ? lines[lines.length - 1] + ' ' + w : w;
        if (lines.length && wOfL(cur, 50) <= labelW) lines[lines.length - 1] = cur; else lines.push(w);
      }
      labelLines = lines.join('\n');
      labelSize = fitSize(lines, S.body.font, S.body.weight, labelW, labelMax, S.body.ls);
    } else if (labelSize < Math.max(50, labelMax * 0.74) && words.length > 1) {
      // two balanced lines read bigger than one squeezed line
      let best = 1, bw = Infinity;
      for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' ').length, b = words.slice(i).join(' ').length;
        if (Math.max(a, b) < bw) { bw = Math.max(a, b); best = i; }
      }
      labelLines = words.slice(0, best).join(' ') + '\n' + words.slice(best).join(' ');
      labelSize = fitSize(labelLines.split('\n'), S.body.font, S.body.weight, labelW, labelMax, S.body.ls);
    }
    labelSize = Math.max(44, labelSize);
  }
  const nLines = labelLines.split('\n').length, LH = 1.12;
  const labelWReal = labelTxt ? Math.min(labelW, Math.max(...labelLines.split('\n').map(l => textWidth(l, labelSize, S.body.font, S.body.weight) + l.length * S.body.ls * labelSize))) : 0;
  const cx = wide && labelTxt ? (W - (rOut * 2 + gapL + labelWReal)) / 2 + rOut : W / 2;
  const colL = cx + rOut + gapL;
  const labelGap = 132 * s;
  const compH = wide ? rOut * 2 : rOut * 2 + (labelTxt ? labelGap + labelSize * (nLines - 0.25) * LH : 0);
  const cy = wide ? safeH / 2 + topK * 65 * s : (H - compH) / 2 - H * 0.015 + rOut;
  // label anchor = first baseline, centred on its column
  const labelX = wide ? colL + labelWReal / 2 : cx;
  const labelY = wide ? cy + labelSize * 0.36 - ((nLines - 1) * labelSize * LH) / 2 : cy + rOut + labelGap;
  const dotX = cx, dotY = cy - R;
  const focusY = wide ? cy : H / 2; // the camera frames the dial's centre (in a half that's inside the safe height)

  // --- timeline (compresses for short moments) -------------------------------------------------
  const k = clamp((d - 0.55) / 1.85, 0.55, 1.2);
  const tDot = 0.04, tTrack = 0.08, dTrack = 0.5 * k;
  const tCam = 0.1, dCam = 0.68 * k, Z0 = 2.5;
  const tS = 0.42 * k, dS = 1.05 * k;
  // soft start, long landing: the count decelerates into its final digit
  const sweep = t => { const x = seg(t, tS, tS + dS), y = x * x * (3 - 2 * x) * 0.3 + x * 0.7; return 1 - Math.pow(1 - y, 3); };
  const V = P ? P.V : 0;
  const thr = 1 - Math.min(0.012, 0.04 / Math.max(1, V));
  let tLand = tS + dS;
  for (let i = 0; i <= 600; i++) { const t = tS + (dS * i) / 600; if (sweep(t) >= thr) { tLand = t; break; } }
  const tLabel = tS + dS * 0.55, dWave = 0.28 * k, tSpark = tLand + dWave * 0.85;

  const content = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '0 0', willChange: 'transform' });

  // --- ring ------------------------------------------------------------------------------------
  const svg = el('svg', content, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const ring = el('g', svg);
  const track = el('circle', ring, {}, { cx, cy, r: R, fill: 'none', stroke: S.muted, 'stroke-width': SW, opacity: 0 });
  const ticks = Array.from({ length: N }, (_, i) => {
    const major = i % 5 === 0, f = i / N;
    const line = el('line', ring, {}, { 'stroke-width': TW[+major], 'stroke-linecap': 'round' });
    // they switch on from the top outwards, both ways round, as the track draws
    const dist = Math.min(f, 1 - f);
    return { line, f, len: TL[+major], tIn: tTrack + dist * 2 * dTrack * 0.8, tLit: Infinity };
  });
  // when the sweeping arc passes each tick (sampled from the same closed-form sweep)
  for (let i = 0; i <= 900; i++) {
    const t = tS + (dS * i) / 900, f = sweep(t) * fill;
    for (const T of ticks) if (T.tLit === Infinity && T.f <= f + 1e-6 && T.f <= fill + 1e-6) T.tLit = t;
  }
  const lit = ticks.filter(T => T.tLit < Infinity);
  const arc = el('path', ring, {}, { fill: 'none', stroke: S.accent, 'stroke-linecap': 'round' });

  // --- the number: tabular odometer slots between static prefix / separators / suffix -----------
  mc.font = `${FW} 100px "${F}"`;
  const CAP = mc.measureText('0').actualBoundingBoxAscent / 100;
  const mh = mc.measureText('Hg');
  const BASE = ((100 - (mh.fontBoundingBoxAscent + mh.fontBoundingBoxDescent)) / 2 + mh.fontBoundingBoxAscent) / 100;
  const DW = Math.max(...[...'0123456789'].map(c => mc.measureText(c).width)) / 100;
  const wOf = str => (mc.font = `${FW} 100px "${F}"`, mc.measureText(str).width / 100);

  const parts = [];
  if (P) {
    if (P.pre) parts.push(P.pre.length <= 2 ? { t: P.pre, rel: 0.5, raised: true, color: S.accent } : { t: P.pre, rel: 0.34, color: S.muted });
    let slot = P.num.replace(/\D/g, '').length;
    for (const ch of P.num) parts.push(/\d/.test(ch) ? { digit: --slot } : { t: ch, rel: 1, color: S.ink, sep: slot });
    if (P.suf) {
      const u = P.suf;
      parts.push(u[0] === '%' ? { t: u, rel: 0.5, raised: true, color: S.accent, gap: 0.035 }
        : u[0] === '/' ? { t: u, rel: 0.46, color: S.muted, gap: 0.03 }
        : u.length <= 3 && !/\s/.test(u) ? { t: u, rel: 0.5, color: S.accent, gap: P.gap ? 0.09 : 0.04 }
        : { t: u, rel: 0.32, color: S.muted, gap: 0.1 });
    }
  } else parts.push({ t: valueTxt, rel: 1, color: S.ink });
  // lay out at size 100, then scale to fit inside the ring
  const place = size => {
    let x = 0;
    parts.forEach((p, i) => {
      if (p.gap) x += p.gap * size;
      if (i && parts[i - 1].raised && parts[i - 1].rel < 1) x += 0.03 * size;
      p.x = x; p.sz = (p.rel || 1) * size;
      p.w = p.digit !== undefined ? DW * size : wOf(p.t) * p.sz;
      x += p.w + LS * p.sz;
    });
    return x - LS * size;
  };
  const maxW = (R - SW / 2) * 2 * 0.8;
  const size = Math.min(330 * s * SC, (maxW / place(100)) * 100);
  const numW = place(size);
  const baseY = cy + (CAP * size) / 2;
  const num = el('div', content, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${cx}px ${cy}px` });
  const slotH = size * 1.32, padX = size * 0.14;
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.assign(defs.style, { position: 'absolute', width: '0', height: '0' });
  num.appendChild(defs);
  const slots = [], seps = [];
  for (const p of parts) {
    const x = cx - numW / 2 + p.x;
    if (p.digit !== undefined) {
      const box = el('div', num, { position: 'absolute', left: x - padX + 'px', top: baseY - slotH / 2 - (CAP * size) / 2 + 'px', width: p.w + padX * 2 + 'px', height: slotH + 'px', overflow: 'hidden',
        maskImage: 'linear-gradient(transparent, #000 16%, #000 84%, transparent)', webkitMaskImage: 'linear-gradient(transparent, #000 16%, #000 84%, transparent)' });
      const strip = el('div', box, { position: 'absolute', left: padX + 'px', top: '0', width: p.w + 'px', willChange: 'transform' });
      for (let j = 0; j <= 10; j++) {
        const cell = el('div', strip, { position: 'relative', height: slotH + 'px' });
        el('span', cell, { position: 'absolute', left: '0', width: '100%', textAlign: 'center', top: slotH / 2 - (BASE - CAP / 2) * size + 'px', font: `${FW} ${size}px "${F}"`, lineHeight: '1', color: S.ink }).textContent = j % 10;
      }
      const fid = `${id}-b${p.digit}`;
      defs.insertAdjacentHTML('beforeend', `<filter id="${fid}" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="0 0"/></filter>`);
      slots.push({ box, strip, k: p.digit, fid, blur: defs.lastChild.firstChild });
    } else {
      const g = el('span', num, { position: 'absolute', left: x + 'px', top: baseY - (p.raised ? CAP * (size - p.sz) : 0) - BASE * p.sz + 'px', font: `${FW} ${p.sz}px "${F}"`, letterSpacing: LS + 'em', lineHeight: '1', whiteSpace: 'pre', color: p.color });
      g.textContent = p.t;
      if (p.sep !== undefined) seps.push({ g, k: p.sep }); // k = the digit on its left
    }
  }
  // odometer position of digit k (0 = rightmost) for a running value v: it only rolls while every digit below it rolls 9 -> 0
  // each step dwells on the digit and then clicks over, so a slow landing reads as whole numbers
  const detent = f => ease.inOutCubic(clamp((f - 0.3) / 0.6));
  const pos = (v, kk) => { const pw = 10 ** kk, n = Math.floor(v / pw); return n + detent(clamp(v - n * pw - (pw - 1))); };
  // leading zeros stay as ghosts until the count reaches them (terminal-style tabular figures)
  const sig = (v, kk) => (kk <= (P ? P.dec : 0) ? 1 : clamp(v - (10 ** kk - 1)));

  // --- label -------------------------------------------------------------------------------------
  const label = labelTxt ? new KineticText(content, [{ at: 0, text: labelLines, dur: 0.5 }], {
    family: S.body.font, weight: S.body.weight, size: labelSize, ls: S.body.ls, lh: LH, color: S.ink,
    x: labelX, y: labelY, z: 12, stagger: 0.012, roll: 0.5 }) : null;

  // --- sparkle at the arc's end: three rays and a twinkle, painted --------------------------------
  const spark = el('svg', content, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 14 }, { viewBox: `0 0 ${W} ${H}` });
  const [hx, hy] = at(cx, cy, R, fill);
  const nrm = [Math.sin(fill * TAU), -Math.cos(fill * TAU)];
  const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  const rays = [-0.5, 0, 0.5].map((a, i) => {
    const dv = rot(nrm, a), a0 = rOut - R + 24 * s, a1 = a0 + (i === 1 ? 70 : 50) * s;
    return new Stroke(spark, [[hx + dv[0] * a0, hy + dv[1] * a0], [hx + dv[0] * a1, hy + dv[1] * a1]], { width: 13 * s, color: S.paint, taperIn: 0.25, taperOut: 0.35, wobble: 0.02, seed: i + 2 });
  });
  // a four-point twinkle painted as four tapered arms out of one centre
  const twinkle = (a, dist, r, seed) => {
    const dv = rot(nrm, a), x = hx + dv[0] * dist, y = hy + dv[1] * dist;
    const g = el('g', spark);
    const arms = [0, 1, 2, 3].map(j => {
      const an = (j * Math.PI) / 2, rr = r * (j % 2 ? 0.86 : 1);
      return new Stroke(g, [[x, y], [x + Math.cos(an) * rr * 0.5, y + Math.sin(an) * rr * 0.5], [x + Math.cos(an) * rr, y + Math.sin(an) * rr]],
        { width: r * 0.5, color: S.paint, taperIn: 0.001, taperOut: 0.98, wobble: 0.03, seed: seed + j });
    });
    return { g, x, y, arms };
  };
  const stars = [twinkle(0.88, rOut - R + 72 * s, 56 * s, 5), twinkle(-1.0, rOut - R + 50 * s, 26 * s, 9)];

  return {
    sounds: [{ t: tLand, s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);

      // camera: locked on the dot, then pulls back (log-space zoom) to frame the dial, then a slow push
      const e = ease.inOutCubic(seg(t, tCam, tCam + dCam));
      const z = Math.pow(Z0, 1 - e) * (1 + 0.03 * ease.inOutCubic(seg(t, tLand - 0.2, d)));
      const fx = lerp(dotX, W / 2, e), fy = lerp(dotY, focusY, e);
      content.style.transform = `translate(${W / 2 - fx * z}px, ${focusY - fy * z}px) scale(${z})`;

      // ring pulse when the number lands
      const pu = bump(t - tLand, 0.08);
      const rs = 1 + 0.035 * pu;
      ring.setAttribute('transform', `translate(${cx} ${cy}) scale(${rs}) translate(${-cx} ${-cy})`);

      // the track fades up under the dot as the ticks switch on
      track.setAttribute('opacity', (0.2 * ease.inOutCubic(seg(t, tTrack, tTrack + dTrack))).toFixed(3));

      // arc: born as a dot, then sweeps
      const p = sweep(t);
      const born = Math.max(0, spring(t - tDot, 2.6, 0.45));
      arc.setAttribute('d', born > 0.01 ? arcPath(cx, cy, R, 0, p * fill) : '');
      arc.setAttribute('stroke-width', (SW * born * (1 + 0.16 * pu)).toFixed(2));

      // ticks: switch on, light up with a flick as the arc passes, ripple once to the arc's end on landing
      const head = p * fill;
      for (let i = 0; i < N; i++) {
        const T = ticks[i];
        const on = ease.outCubic(seg(t, T.tIn, T.tIn + 0.18));
        const isLit = t >= T.tLit;
        const wave = isLit ? bump(t - tLand - (T.f / Math.max(0.05, fill)) * dWave, 0.06) : 0;
        const len = T.len * (on + (isLit ? 0.9 * bump(t - T.tLit, 0.05) : 0) + 0.8 * wave);
        const [x0, y0] = at(cx, cy, r0, T.f), [x1, y1] = at(cx, cy, r0 + Math.max(0.01, len), T.f);
        const L = T.line;
        L.setAttribute('x1', x0.toFixed(1)); L.setAttribute('y1', y0.toFixed(1));
        L.setAttribute('x2', x1.toFixed(1)); L.setAttribute('y2', y1.toFixed(1));
        L.setAttribute('stroke', isLit ? S.accent : S.muted);
        L.setAttribute('opacity', (on * (isLit ? 1 : 0.4)).toFixed(3));
      }

      // number: fades up as the camera finds it, rolls with the arc, thumps with the pulse
      const nIn = ease.outCubic(seg(t, tS - 0.05, tS + 0.3 * k));
      num.style.opacity = nIn;
      num.style.transform = `translateY(${(1 - nIn) * 30 * s}px) scale(${1 + 0.05 * pu})`;
      const v = V * p, h = 1 / 120;
      for (const sl of slots) {
        const ps = pos(v, sl.k);
        sl.strip.style.transform = `translateY(${(-(((ps % 10) + 10) % 10) * slotH).toFixed(2)}px)`;
        const speed = Math.abs(pos(V * sweep(t + h), sl.k) - pos(V * sweep(t - h), sl.k)) / (2 * h);
        const b = Math.min(size * 0.06, speed * slotH * 0.0009);
        sl.blur.setAttribute('stdDeviation', `0 ${b.toFixed(2)}`);
        sl.strip.style.filter = b > 0.4 ? `url(#${sl.fid})` : 'none';
        sl.box.style.opacity = lerp(0.2, 1, sig(v, sl.k));
      }
      for (const sp of seps) sp.g.style.opacity = lerp(0.2, 1, sig(v, sp.k));

      label?.frame(t - tLabel);

      // sparkle: rays shoot out and retract, the twinkles pop and turn slowly while it holds
      const u = t - tSpark;
      rays.forEach((r, i) => {
        const ui = u - Math.abs(i - 1) * 0.03;
        r.draw(ease.outCubic(seg(ui, 0, 0.16)), 1, ease.inCubic(seg(ui, 0.14, 0.4)));
      });
      stars.forEach((st, i) => {
        const ui = u - 0.04 - i * 0.07;
        const sc = Math.max(0, spring(ui, 2.4, 0.42)) * (1 + 0.06 * Math.sin(Math.max(0, ui) * 7));
        st.g.setAttribute('transform', `translate(${st.x} ${st.y}) rotate(${(ui > 0 ? ui * 40 : 0) - 20 * (1 - clamp(sc))}) scale(${sc}) translate(${-st.x} ${-st.y})`);
        for (const a of st.arms) a.draw(ui > 0 ? ease.outCubic(seg(ui, 0, 0.14)) : 0);
      });
    },
  };
}
