// Summit path: a line-art massif draws itself, a dot climbs the switchbacks past pinned stages,
// slips back once (the setback), then pushes on to the peak where a flag plants and the summit word lands.
import { stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};
const f1 = v => v.toFixed(1);
const poly = pts => pts.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1])).join('');

// front massif silhouette in (u, v): u across the mountain box, v up from the base
const LEFT = [[-0.1, 0], [0.16, 0.3], [0.24, 0.36], [0.4, 0.74], [0.46, 0.86], [0.5, 1]];
const RIGHT = [[1.1, 0], [0.88, 0.3], [0.76, 0.58], [0.7, 0.62], [0.62, 0.8], [0.56, 0.9], [0.5, 1]];
const edgeAt = (side, v) => {
  for (let i = 1; i < side.length; i++) {
    const [a, b] = [side[i - 1], side[i]];
    if (v >= a[1] && v <= b[1]) return lerp(a[0], b[0], (v - a[1]) / (b[1] - a[1] || 1));
  }
  return 0.5;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const steps = (ctx.content.steps?.filter(s => s && s.trim()).length ? ctx.content.steps.filter(s => s && s.trim()) : ['Kreisliga', 'Verletzung', 'Comeback']).slice(0, 4);
  const word = (ctx.content.summit || 'Bundesliga').trim().slice(0, 16);
  const setback = ctx.content.setback === undefined ? 'Rückschlag' : String(ctx.content.setback).trim();
  const n = steps.length, k = n >= 3 ? 1 : 0; // the stage where it slips

  // ---- layout: summit word, flag, mountain stacked and centred in the TikTok-safe height
  const safe = ctx.region?.safeH ?? H * 0.86;
  const u = clamp(Math.min(W, safe * 1.2) / 1080, 0.6, 1);
  const D = S.display, B = S.body;
  const wordSize = fitSize([word], D.font, D.weight, 920, Math.min(190, safe * 0.2), D.ls);
  const gapW = wordSize * 0.32, fh = Math.round(Math.min(160, safe * 0.11));
  const padT = safe * 0.06, padB = safe * 0.05;
  const mh = Math.min(900, safe - padT - padB - wordSize * 0.78 - gapW - fh);
  // short halves get a broader massif so the stages still have room
  const mw = Math.min(W * 0.84, mh * 1.15 + Math.max(0, 600 - mh));
  const total = wordSize * 0.78 + gapW + fh + mh;
  const top = Math.max(padT, (safe - total) / 2 - safe * 0.01);
  const baseline = top + wordSize * 0.76;
  const peakY = baseline + gapW + fh, base = peakY + mh, cx = W / 2;
  const X = uu => cx + (uu - 0.5) * mw, Y = v => base - v * mh;
  const P = ([a, b]) => [X(a), Y(b)];
  const peak = [cx, peakY];

  // ---- svg
  const svg = sv('svg', shell.panel, { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible', zIndex: 10 });
  const cam = sv('g', svg);
  const line = (parent, dpath, color, width, extra = {}) => sv('path', parent, { d: dpath, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '0 2', ...extra });
  const reveal = (p, a) => { a.setAttribute('stroke-dasharray', `${clamp(p).toFixed(4)} 2`); a.style.opacity = p > 0.002 ? 1 : 0; };
  const wF = 5.5 * u + 0.5, wB = 3.6 * u + 0.4;

  // back ridges sit in stage-width space so they always frame the main peak; filled with bg so the front occludes them
  const backL = [[-0.06, 0], [0.06, 0.34], [0.11, 0.42], [0.17, 0.6], [0.24, 0.47], [0.3, 0.4], [0.46, 0]].map(([a, b]) => [W * a, Y(b)]);
  const backR = [[0.5, 0], [0.7, 0.42], [0.78, 0.5], [0.86, 0.7], [0.91, 0.6], [0.96, 0.64], [1.08, 0.3], [1.14, 0]].map(([a, b]) => [W * a, Y(b)]);
  const ridges = [backL, backR].map((pts, i) => {
    sv('path', cam, { d: poly(pts) + 'Z', fill: S.bg });
    return line(cam, poly(pts), S.muted, wB, { opacity: 1 });
  });
  const front = [...LEFT, ...RIGHT.slice().reverse().slice(1)].map(P);
  sv('path', cam, { d: poly(front) + 'Z', fill: S.bg });
  const frontL = line(cam, poly(LEFT.map(P)), S.ink, wF), frontR = line(cam, poly(RIGHT.map(P)), S.ink, wF);
  // ink detail: snow line under the peak and hatching down the shaded flank
  const snow = line(cam, poly([[0.43, 0.8], [0.47, 0.75], [0.5, 0.81], [0.54, 0.74], [0.585, 0.79]].map(P)), S.ink, wB);
  const hatch = [0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68].map((v, i) => {
    const e = edgeAt(RIGHT, v) - 0.022, len = 0.045 + (i % 3) * 0.015;
    return line(cam, poly([P([e, v]), P([e - len * 0.5, v - len])]), S.muted, wB * 0.9);
  });
  const ground = line(cam, `M${f1(-20)} ${f1(base)}L${f1(W + 20)} ${f1(base)}`, S.ink, wB);

  // ---- switchback path: start at the foot, one turn per stage, then straight for the summit
  const turnsUV = steps.map((_, i) => {
    const v = 0.14 + ((i + 0.5) / n) * 0.6, left = (n - 1 - i) % 2 === 0;
    return [left ? edgeAt(LEFT, v) + 0.2 : edgeAt(RIGHT, v) - 0.24, v, left];
  });
  // the foot sits opposite the first turn
  const corners = [[turnsUV[0][2] ? 0.66 : 0.34, 0], ...turnsUV.map(t => [t[0], t[1]]), [0.5, 1]].map(P);
  const R = 36 * u, pts = [], turnIdx = [];
  pts.push(corners[0]);
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(R, l1 / 2, l2 / 2);
    const p0 = [b[0] + (a[0] - b[0]) * r / l1, b[1] + (a[1] - b[1]) * r / l1], p2 = [b[0] + (c[0] - b[0]) * r / l2, b[1] + (c[1] - b[1]) * r / l2];
    for (let q = 0; q <= 12; q++) {
      const t = q / 12, m = 1 - t;
      pts.push([m * m * p0[0] + 2 * m * t * b[0] + t * t * p2[0], m * m * p0[1] + 2 * m * t * b[1] + t * t * p2[1]]);
      if (q === 6) turnIdx.push(pts.length - 1);
    }
  }
  pts.push(corners[corners.length - 1]);
  // dense, arc-length parametrised
  const dense = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
    for (let j = 1; j <= m; j++) dense.push([lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)]);
  }
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = s => {
    const target = clamp(s) * L;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] < target) lo = mid; else hi = mid; }
    const f = (target - cum[lo]) / (cum[hi] - cum[lo] || 1);
    return { p: [lerp(dense[lo][0], dense[hi][0], f), lerp(dense[lo][1], dense[hi][1], f)], i: lo };
  };
  const sub = (s0, s1) => {
    if (s1 - s0 < 0.0005) return '';
    const a = at(s0), b = at(s1);
    return poly([a.p, ...dense.slice(a.i + 1, b.i + 1), b.p]);
  };
  // s of each turn: nearest dense point to the rounded corner's midpoint
  const turnS = turnIdx.map(ti => {
    const q = pts[ti];
    let best = 0, bd = 1e9;
    dense.forEach((p, i) => { const dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd < bd) { bd = dd; best = i; } });
    return cum[best] / L;
  });

  // dotted trail ahead of the climber
  const sp = 22 * u, nd = Math.floor(L / sp);
  const dotG = sv('g', cam, { fill: S.muted });
  const dots = Array.from({ length: nd }, (_, i) => { const q = at((i + 0.5) / nd).p; return sv('circle', dotG, { cx: f1(q[0]), cy: f1(q[1]), r: 0 }); });
  const ghost = sv('path', cam, { fill: 'none', stroke: S.accent, 'stroke-width': 7 * u, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': `${f1(2 * u)} ${f1(14 * u)}`, opacity: 0.85 });
  const trail = sv('path', cam, { fill: 'none', stroke: S.accent, 'stroke-width': 7 * u, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

  // ---- climb schedule (closed form): ease between keyframes, one overshoot + slip at stage k
  const tA = Math.min(0.55, 0.3 + d * 0.08), tc = d - clamp(0.3 * d, 0.8, 1.0);
  const up = 0.045, down = 0.075, slipDur = 0.3, pauseDur = 0.12;
  const climbEase = p => 0.45 * p + 0.55 * ease.inOutCubic(p);
  const plan = [];
  let cur = 0;
  turnS.forEach((s, i) => {
    if (i === k) {
      plan.push({ to: s + up, w: s + up - cur, e: ease.outCubic });
      plan.push({ to: s - down, fixed: slipDur, e: ease.inOutCubic, slip: true });
      plan.push({ to: s - down, fixed: pauseDur, e: ease.lin });
      cur = s - down;
    } else { plan.push({ to: s, w: s - cur, e: climbEase }); cur = s; }
  });
  plan.push({ to: 1, w: 1 - cur, e: ease.inOutCubic });
  const fixed = plan.reduce((a, p) => a + (p.fixed || 0), 0), wsum = plan.reduce((a, p) => a + (p.w || 0), 0);
  let t0 = tA, s0 = 0;
  for (const p of plan) { p.t0 = t0; p.s0 = s0; p.dur = p.fixed || (p.w / wsum) * (tc - tA - fixed); t0 += p.dur; s0 = p.to; }
  const slipSeg = plan.find(p => p.slip);
  const climb = t => {
    if (t <= tA) return { s: 0, max: 0 };
    let max = 0;
    for (const p of plan) {
      if (t < p.t0 + p.dur) { const s = lerp(p.s0, p.to, p.e(seg(t, p.t0, p.t0 + p.dur))); return { s, max: Math.max(max, s) }; }
      max = Math.max(max, p.to);
    }
    return { s: 1, max: 1 };
  };
  // when the dot first reaches each stage
  const arrive = turnS.map(s => { for (let t = tA; t < tc; t += 0.004) if (climb(t).s >= s - 0.004) return t; return tc; });

  // ---- stage pins + labels
  const lab0 = clamp(Math.round(Math.min(W, safe) * 0.085), 44, 62);
  const labels = turnsUV.map(([, , left], i) => {
    const q = at(turnS[i]).p, lead = 30 * u + 12;
    let size = lab0;
    // keep right-hand labels clear of TikTok's button strip
    const room = left ? q[0] - lead - 40 : W - 110 - (q[0] + lead);
    while (size > 44 && textWidth(steps[i], size, B.font, B.weight) > room) size -= 2;
    const tw = textWidth(steps[i], size, B.font, B.weight), padX = size * 0.28;
    const g = sv('g', cam);
    const lineEl = sv('path', g, { d: `M${f1(q[0])} ${f1(q[1])}L${f1(q[0] + (left ? -lead : lead))} ${f1(q[1])}`, stroke: S.ink, 'stroke-width': 3 * u + 0.5, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '0 2' });
    const box = sv('g', g);
    const x0 = left ? q[0] - lead - tw - padX : q[0] + lead + padX;
    sv('rect', box, { x: f1(x0 - padX), y: f1(q[1] - size * 0.66), width: f1(tw + padX * 2), height: f1(size * 1.32), fill: S.bg });
    const tx = sv('text', box, { x: f1(x0), y: f1(q[1] + size * 0.36), fill: S.ink, 'font-family': B.font, 'font-weight': B.weight, 'font-size': size, 'letter-spacing': `${B.ls}em` });
    tx.textContent = steps[i];
    const pin = sv('circle', cam, { cx: f1(q[0]), cy: f1(q[1]), r: 0, fill: S.bg, stroke: S.ink, 'stroke-width': 3.5 * u + 0.5 });
    return { g, lineEl, box, pin, q, left, size, x0, tw, padX };
  });
  // setback tag: a pill under the stage where it slipped, with a small down-chevron
  const K = labels[k];
  const tagSize = 44, tagTW = setback ? textWidth(setback, tagSize, B.font, 700) : 0;
  const tagH = tagSize * 1.36, tagW = setback ? tagTW + tagH * 1.35 : tagH;
  const tagX = clamp(K.left ? K.x0 + K.tw - tagW : K.x0 - K.padX * 0.4, 40, W - 110 - tagW), tagY = K.q[1] + K.size * 0.62 + 10 * u;
  const tag = sv('g', cam);
  sv('rect', tag, { x: f1(tagX), y: f1(tagY), width: f1(tagW), height: f1(tagH), rx: f1(tagH / 2), fill: S.accent });
  const chx = tagX + tagH * 0.52, chy = tagY + tagH / 2;
  sv('path', tag, { d: `M${f1(chx - 8)} ${f1(chy - 6)}L${f1(chx)} ${f1(chy + 4)}L${f1(chx + 8)} ${f1(chy - 6)}M${f1(chx)} ${f1(chy + 4)}L${f1(chx)} ${f1(chy - 13)}`, stroke: S.onBand, 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  if (setback) {
    const tt = sv('text', tag, { x: f1(tagX + tagH * 0.92), y: f1(chy + tagSize * 0.36), fill: S.onBand, 'font-family': B.font, 'font-weight': 700, 'font-size': tagSize, 'letter-spacing': '-0.01em' });
    tt.textContent = setback;
  }

  // ---- climber, impact ring, flag
  const ring = sv('circle', cam, { cx: f1(peak[0]), cy: f1(peak[1]), r: 0, fill: 'none', stroke: S.accent, 'stroke-width': 4 * u });
  const flagG = sv('g', cam);
  const pole = sv('path', flagG, { d: `M${f1(peak[0])} ${f1(peak[1])}L${f1(peak[0])} ${f1(peak[1] - fh)}`, stroke: S.ink, 'stroke-width': 5 * u + 0.5, 'stroke-linecap': 'round' });
  const flag = sv('path', flagG, { fill: S.accent });
  const halo = sv('circle', cam, { r: 0, fill: S.accent, opacity: 0.22 });
  const dot = sv('circle', cam, { r: 0, fill: S.accent, stroke: S.bg, 'stroke-width': 5 * u });

  // ---- summit word
  const tx = new KineticText(shell.panel, [{ at: tc + 0.08, text: word, dur: 0.42 }], { family: D.font, weight: D.weight, size: wordSize, ls: D.ls, color: S.ink, x: cx, y: baseline, z: 20, stagger: 0.022, roll: 0.5, blur: 8 });

  return {
    sounds: [...arrive.map(a => ({ t: a - 0.02, s: 'click' })), ...(slipSeg && setback ? [{ t: slipSeg.t0 + 0.12, s: 'pop-dry' }] : []), { t: tc + 0.16, s: 'chime' }].sort((a, b) => a.t - b.t).reduce((a, c) => (a.length && c.t - a[a.length - 1].t < 0.25 ? a : [...a, c]), []), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // a slow push towards the peak, a touch more once it's reached
      const z = 1 + 0.025 * ease.inOutCubic(seg(t, 0, d)) + 0.02 * ease.outCubic(seg(t, tc, d));
      cam.setAttribute('transform', `translate(${f1(peak[0])} ${f1(peak[1])}) scale(${z.toFixed(4)}) translate(${f1(-peak[0])} ${f1(-peak[1])})`);

      reveal(ease.inOutCubic(seg(t, 0.04, 0.4)), ground);
      ridges.forEach((r, i) => reveal(ease.inOutCubic(seg(t, 0.16 + i * 0.06, 0.62 + i * 0.06)), r));
      reveal(ease.inOutQuart(seg(t, 0.08, 0.58)), frontL);
      reveal(ease.inOutQuart(seg(t, 0.12, 0.6)), frontR);
      reveal(ease.outCubic(seg(t, 0.46, 0.7)), snow);
      hatch.forEach((h, i) => reveal(ease.outCubic(seg(t, 0.4 + i * 0.04, 0.6 + i * 0.04)), h));

      // trail dots pop up the mountain, ahead of the climber
      const dotR = 3.6 * u + 0.6;
      dots.forEach((c, i) => {
        const p = ease.outBack(seg(t, 0.3 + (i / nd) * 0.4, 0.42 + (i / nd) * 0.4), 2.5);
        c.setAttribute('r', f1(Math.max(0, p) * dotR));
      });

      const { s, max } = climb(t);
      trail.setAttribute('d', sub(0, s));
      ghost.setAttribute('d', max > s + 0.002 ? sub(s, max) : '');
      const q = at(s).p;
      const dotIn = ease.outBack(seg(t, tA - 0.18, tA + 0.05), 2);
      const atTop = ease.inOutCubic(seg(t, tc, tc + 0.18));
      dot.setAttribute('cx', f1(q[0])); dot.setAttribute('cy', f1(q[1]));
      dot.setAttribute('r', f1(Math.max(0, dotIn) * (15 * u + 2) * (1 - 0.35 * atTop)));
      const breathe = 1 + 0.25 * Math.sin(t * 9);
      halo.setAttribute('cx', f1(q[0])); halo.setAttribute('cy', f1(q[1]));
      halo.setAttribute('r', f1(clamp(dotIn) * (1 - atTop) * (28 * u + 4) * breathe));

      labels.forEach((Lb, i) => {
        const a = arrive[i] - 0.06;
        const pp = ease.outBack(seg(t, a - 0.04, a + 0.16), 2.2);
        Lb.pin.setAttribute('r', f1(Math.max(0, pp) * (9 * u + 2)));
        reveal(ease.outCubic(seg(t, a, a + 0.14)), Lb.lineEl);
        const lp = ease.outCubic(seg(t, a + 0.04, a + 0.3));
        Lb.box.setAttribute('transform', `translate(${f1((1 - lp) * (Lb.left ? 26 : -26))} 0)`);
        Lb.box.style.opacity = clamp(lp * 2.2);
      });

      // setback tag drops in as the dot slips
      const tp = slipSeg ? seg(t, slipSeg.t0 + 0.02, slipSeg.t0 + 0.3) : 0;
      const te = ease.outBack(tp, 2.4);
      tag.setAttribute('transform', `translate(${f1(tagX + tagW / 2)} ${f1(tagY)}) scale(${Math.max(0, te).toFixed(3)}) translate(${f1(-tagX - tagW / 2)} ${f1(-tagY)})`);
      tag.style.opacity = tp > 0 ? 1 : 0;

      // flag plants: the pole drops into the peak, the cloth unfurls and keeps waving
      const pt = seg(t, tc - 0.04, tc + 0.16), pe = ease.inCubic(pt);
      flagG.style.opacity = pt > 0 ? 1 : 0;
      pole.setAttribute('transform', `translate(0 ${f1(-(1 - pe) * fh * 0.9)})`);
      const un = ease.outQuart(seg(t, tc + 0.14, tc + 0.5));
      const fw = fh * 0.72 * un, fhh = fh * 0.44, top0 = peak[1] - fh - (1 - pe) * fh * 0.9, px = peak[0] + 2 * u;
      if (un > 0.01) {
        const N = 10, upE = [], loE = [];
        for (let j = 0; j <= N; j++) {
          const x = j / N, wv = Math.sin(x * 4.2 - t * 7) * fhh * 0.09 * x;
          upE.push([px + x * fw, top0 + wv + x * fhh * 0.04]);
          loE.push([px + x * fw, top0 + fhh + wv - x * fhh * 0.04]);
        }
        flag.setAttribute('d', poly([...upE, ...loE.reverse()]) + 'Z');
      } else flag.setAttribute('d', '');
      const rp = seg(t, tc + 0.12, tc + 0.62);
      ring.setAttribute('r', f1(ease.outCubic(rp) * 70 * u));
      ring.style.opacity = rp > 0 && rp < 1 ? (1 - rp) : 0;

      tx.frame(t);
    },
  };
}
