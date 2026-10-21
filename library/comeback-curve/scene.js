// Comeback curve: one line climbs, crashes to the floor at the setback, then fights back through the old peak into a new high.
// The camera rides close behind the pen tip and pulls back to the whole chart as the new high lands.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

let uid = 0;
// the career, x left to right and y up, both 0..1: a steady rise, one hard drop, a stepped climb past the old best
const PTS = [[0, 0.2], [0.06, 0.27], [0.11, 0.24], [0.17, 0.37], [0.22, 0.34], [0.28, 0.5], [0.33, 0.47], [0.38, 0.62],
  [0.45, 0.1], [0.51, 0.19], [0.56, 0.16], [0.62, 0.31], [0.67, 0.28], [0.73, 0.45], [0.78, 0.42], [0.84, 0.56], [0.9, 0.8], [0.95, 0.77], [1, 0.97]];
const iPEAK = 7, iLOW = 8, PEAK = PTS[iPEAK], LOW = PTS[iLOW];
const yAt = x => {
  for (let i = 1; i < PTS.length; i++) if (x <= PTS[i][0]) {
    const [a, b] = [PTS[i - 1], PTS[i]];
    return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1));
  }
  return PTS[PTS.length - 1][1];
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, id = 'cc' + (++uid);
  const shell = cutaway(ctx);
  const c = ctx.content || {};
  const lowTxt = (c.low || '').trim() || 'Verletzung', highTxt = (c.high || '').trim() || 'Stärker als vorher', titleTxt = (c.title || '').trim();
  const D = S.display, B = S.body;
  const wOf = (txt, size, f) => textWidth(txt, size, f.font, f.weight) + (txt.length - 1) * f.ls * size;

  // --- layout: headline rows on top, the chart under them, everything inside the TikTok-safe height
  const safe = ctx.region?.safeH ?? H * 0.86;
  // short stages (a half) get one headline row: the title morphs into the new-high label
  const compact = safe < 1100;
  const u = Math.min(W, safe * (compact ? 1.45 : 1.15)) / 1080;
  const X0 = 110, X1 = 970, CW = X1 - X0;
  const hS = Math.min(Math.max(48, 100 * u), fitSize([highTxt], D.font, D.weight, CW, 200, D.ls));
  const tS = titleTxt ? Math.min(Math.max(50, (compact ? 100 : 136) * u), fitSize([titleTxt], D.font, D.weight, CW, 200, D.ls)) : 0;
  const shared = !!titleTxt && compact;
  const m = safe * 0.07, gapT = 18 * u, gapH = 62 * u, padB = 26 * u;
  const head = titleTxt ? (shared ? Math.max(tS, hS) : tS + gapT + hS) : hS;
  const chH = clamp(safe - 2 * m - head - gapH - padB, 160, CW);
  const top = Math.max(m * 0.6, (safe - (head + gapH + chH + padB)) / 2);
  const yTitle = top + 0.74 * tS;
  const yHigh = !titleTxt ? top + 0.74 * hS : shared ? top + 0.74 * Math.max(tS, hS) : top + tS + gapT + 0.74 * hS;
  const CT = top + head + gapH, CB = CT + chH, Cc = (CT + CB) / 2;
  const px = nx => X0 + nx * CW, py = ny => CB - ny * chH;
  const lw = Math.max(7, 12 * u);
  const peakX = px(PEAK[0]), peakY = py(PEAK[1]), lowX = px(LOW[0]), lowY = py(LOW[1]);
  const endX = px(1), endY = py(PTS[PTS.length - 1][1]);

  // --- timing: a base cut of ~2.2 s of motion, stretched or squeezed to the duration with a ≥0.6 s hold on the new high
  const f = clamp((d - 0.86) / 2.2, 0.6, 1.2), T = b => b * f;
  const tRise0 = T(0.22), tRise1 = T(0.78), tCrash0 = T(0.84), tImpact = T(0.99), tClimb0 = T(1.08), tClimb1 = T(1.86);
  const climbE = ease.inOutCubic;
  const tipNX = t => {
    if (t < tCrash0) return lerp(0, PEAK[0], ease.inOutCubic(seg(t, tRise0, tRise1)));
    if (t < tClimb0) return lerp(PEAK[0], LOW[0], ease.inCubic(seg(t, tCrash0, tImpact)));
    return lerp(LOW[0], 1, climbE(seg(t, tClimb0, tClimb1)));
  };
  // where the climb breaks the old peak, and when the tip gets there
  let crossNX = 1;
  for (let i = iLOW + 1; i < PTS.length; i++) if (PTS[i][1] > PEAK[1]) {
    const [a, b] = [PTS[i - 1], PTS[i]]; crossNX = lerp(a[0], b[0], (PEAK[1] - a[1]) / (b[1] - a[1])); break;
  }
  let lo = 0, hi = 1;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (lerp(LOW[0], 1, climbE(mid)) < crossNX) lo = mid; else hi = mid; }
  const tCross = lerp(tClimb0, tClimb1, lo), crossX = px(crossNX);

  // --- chart world: masked below the headline rows so the camera can push in without touching the type
  const wy0 = CT - gapH * 0.62, fade = 34 * u;
  const win = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5,
    clipPath: `inset(${wy0}px 0 0 0)`, maskImage: `linear-gradient(to bottom, transparent ${wy0}px, #000 ${wy0 + fade}px)`,
    webkitMaskImage: `linear-gradient(to bottom, transparent ${wy0}px, #000 ${wy0 + fade}px)` });
  const world = el('div', win, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '0 0', willChange: 'transform' });
  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const defs = el('defs', svg);
  const grad = (gid, col, a, y1, y2) => {
    const g = el('linearGradient', defs, {}, { id: gid, gradientUnits: 'userSpaceOnUse', x1: 0, y1, x2: 0, y2 });
    el('stop', g, {}, { offset: 0, 'stop-color': col, 'stop-opacity': a });
    el('stop', g, {}, { offset: 1, 'stop-color': col, 'stop-opacity': 0 });
  };
  grad(id + 'gi', S.ink, 0.13, CT, CB);
  grad(id + 'ga', S.accent, 0.34, CT, peakY);
  const reveal = el('rect', el('clipPath', defs, {}, { id: id + 'r' }), {}, { x: -50, y: -H, width: 0, height: 3 * H });
  // everything right of the setback and above the old peak is the new territory: it turns accent
  el('rect', el('clipPath', defs, {}, { id: id + 'a' }), {}, { x: lowX, y: -H, width: W, height: H + peakY });

  const line = (parent, x1, y1, x2, y2, col, w, o = 1) => el('line', parent, { opacity: o }, { x1, y1, x2, y2, stroke: col, 'stroke-width': w, 'stroke-linecap': 'butt' });
  const grid = [0, 0.25, 0.5, 0.75, 1].map(k => line(svg, X0, py(k), X0, py(k), S.ink, k ? Math.max(1.5, 2 * u) : Math.max(2, 3 * u), k ? 0.13 : 0.4));
  const ticks = Array.from({ length: 11 }, (_, i) => line(svg, px(i / 10), CB, px(i / 10), CB + 14 * u, S.ink, Math.max(2, 3 * u), 0.4));

  const lineD = PTS.map((p, i) => `${i ? 'L' : 'M'}${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join('');
  const areaD = `M${px(0)} ${CB}` + PTS.map(p => `L${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join('') + `L${px(1)} ${CB}Z`;
  const revealed = el('g', svg, {}, { 'clip-path': `url(#${id}r)` });
  el('path', revealed, {}, { d: areaD, fill: `url(#${id}gi)` });
  const above = el('g', revealed, {}, { 'clip-path': `url(#${id}a)` });
  el('path', above, {}, { d: areaD, fill: `url(#${id}ga)` });
  // the old best: a dashed line from the peak across the chart
  const dash = el('line', svg, {}, { x1: peakX, y1: peakY, x2: peakX, y2: peakY, stroke: S.muted, 'stroke-width': Math.max(2.5, 4 * u), 'stroke-dasharray': `${16 * u} ${11 * u}` });
  const stroke = col => ({ d: lineD, fill: 'none', stroke: col, 'stroke-width': lw, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
  el('path', revealed, {}, stroke(S.ink));
  el('path', el('g', revealed, {}, { 'clip-path': `url(#${id}a)` }), {}, stroke(S.accent));

  const ring = (x, y, col, w, fill = 'none') => el('circle', svg, {}, { cx: x, cy: y, r: 0, fill, stroke: col, 'stroke-width': w });
  const peakDot = ring(peakX, peakY, S.ink, Math.max(3, 4.5 * u), S.bg);
  const lowDot = ring(lowX, lowY, S.ink, Math.max(3, 4.5 * u), S.bg);
  // impact at the low point: a shock ring and a fan of short rays kicked up off the floor
  const shock = ring(lowX, lowY, S.ink, Math.max(2.5, 4 * u));
  const rays = Array.from({ length: 7 }, (_, i) => ({ a: -Math.PI * (0.1 + 0.8 * i / 6), l: line(svg, lowX, lowY, lowX, lowY, S.ink, Math.max(3, 5 * u)) }));
  rays.forEach(r => r.l.setAttribute('stroke-linecap', 'round'));
  const crossRing = ring(crossX, peakY, S.accent, Math.max(3, 5 * u));
  const endRing = ring(endX, endY, S.accent, Math.max(3, 5 * u));
  const tip = ring(0, 0, S.bg, Math.max(3, 5 * u), S.ink);

  // --- type
  const tHigh = tClimb1 - T(0.08);
  const title = !titleTxt ? null : shared
    ? new KineticText(shell.panel, [{ at: 0, text: titleTxt, dur: 0.42, size: tS }, { at: tHigh - T(0.14), text: highTxt, dur: 0.5, size: hS, color: S.accent }], {
      family: D.font, weight: D.weight, size: tS, ls: D.ls, color: S.ink, x: W / 2, y: yHigh, z: 20, stagger: 0.016 })
    : new KineticText(shell.panel, [{ at: 0, text: titleTxt, dur: 0.42 }], {
      family: D.font, weight: D.weight, size: tS, ls: D.ls, color: S.ink, x: X0 + wOf(titleTxt, tS, D) / 2, y: yTitle, z: 20, stagger: 0.022 });
  const high = shared ? null : new KineticText(shell.panel, [{ at: 0, text: highTxt, dur: 0.44 }], {
    family: D.font, weight: D.weight, size: hS, ls: D.ls, color: S.accent, x: X1 - wOf(highTxt, hS, D) / 2, y: yHigh, z: 20, stagger: 0.016 });
  // the setback label hangs left of the low point, in the empty floor under the crash
  const lowRight = lowX - 34 * u;
  const lS = Math.min(Math.max(44, 62 * u), fitSize([lowTxt], B.font, B.weight, lowRight - X0 + 30, 200, B.ls));
  const low = new KineticText(world, [{ at: 0, text: lowTxt, dur: 0.36 }], {
    family: B.font, weight: B.weight, size: lS, ls: B.ls, color: S.ink, x: lowRight - wOf(lowTxt, lS, B) / 2, y: lowY + 0.36 * lS, z: 20, stagger: 0.014 });

  const pop = (t0, len = 0.28) => clamp(ease.outBack(seg(t, t0, t0 + len), 2.2), 0, 1.3);
  let t = 0;
  return {
    sounds: [{ t: tImpact, s: 'thud' }, { t: tClimb1, s: 'ding' }], // lib/sfx.mjs
    frame(time) {
      t = time;
      shell.frame(t, d);
      // grid draws in from the floor up
      grid.forEach((g, k) => g.setAttribute('x2', lerp(X0, X1, ease.inOutCubic(seg(t, T(0.06 + k * 0.05), T(0.46 + k * 0.05))))));
      ticks.forEach((g, i) => g.setAttribute('y2', CB + 14 * u * ease.outCubic(seg(t, T(0.1 + i * 0.025), T(0.3 + i * 0.025)))));

      const nx = tipNX(t), tx = px(nx), ty = py(yAt(nx));
      reveal.setAttribute('width', tx + 50 + lw * 0.5);
      dash.setAttribute('x2', lerp(peakX, X1, ease.outCubic(seg(t, T(0.74), T(1.1)))));
      peakDot.setAttribute('r', 9 * u * pop(T(0.76)));
      lowDot.setAttribute('r', 9 * u * pop(tImpact, 0.3));

      // impact
      const qi = seg(t, tImpact, tImpact + 0.5), ei = ease.outCubic(qi), on = t >= tImpact && qi < 1;
      shock.setAttribute('r', on ? lerp(12, 84, ei) * u : 0);
      shock.style.opacity = Math.pow(1 - qi, 1.4);
      for (const r of rays) {
        const r0 = lerp(20, 60, ei) * u, r1 = r0 + lerp(26, 4, qi) * u;
        r.l.setAttribute('x1', lowX + Math.cos(r.a) * r0); r.l.setAttribute('y1', lowY + Math.sin(r.a) * r0);
        r.l.setAttribute('x2', lowX + Math.cos(r.a) * r1); r.l.setAttribute('y2', lowY + Math.sin(r.a) * r1);
        r.l.style.opacity = on ? 1 - qi : 0;
      }
      // breaking the old peak, and the new high
      const qc = seg(t, tCross, tCross + 0.45);
      crossRing.setAttribute('r', t >= tCross && qc < 1 ? lerp(8, 56, ease.outCubic(qc)) * u : 0);
      crossRing.style.opacity = 1 - qc;
      const qe = seg(t, tClimb1, tClimb1 + 0.6);
      endRing.setAttribute('r', t >= tClimb1 && qe < 1 ? lerp(16, 50, ease.outCubic(qe)) * u : 0);
      endRing.style.opacity = 1 - qe;

      tip.setAttribute('cx', tx); tip.setAttribute('cy', ty);
      tip.setAttribute('r', lerp(12, 17, pop(tClimb1, 0.3)) * u * pop(T(0.14), 0.24));
      tip.setAttribute('fill', nx > crossNX ? S.accent : S.ink);

      // camera: close on the tip (with a little lag), shaken by the impact, then pulled back to the full chart
      const pull = ease.inOutCubic(seg(t, T(1.42), T(1.98)));
      const s = lerp(1.28, 1, pull);
      const lag = (tipNX(t - 0.06) + tipNX(t - 0.18)) / 2;
      let fx = px(lag) + 20 * u, fy = lerp(Cc, py(yAt(lag)), 0.45);
      fx = clamp(fx, W / (2 * s), W - W / (2 * s));
      fy = Math.max(fy, wy0 + (Cc - wy0) / s);
      fx = lerp(fx, W / 2, pull); fy = lerp(fy, Cc, pull);
      const dt = t - tImpact, shake = dt > 0 ? 16 * u * Math.exp(-dt * 10) * Math.sin(dt * Math.PI * 2 * 11) : 0;
      world.style.transform = `translate(${W / 2 - fx * s}px, ${Cc - fy * s + shake}px) scale(${s})`;

      title?.frame(t - T(0.14));
      low.frame(t - (tImpact + 0.03));
      high?.frame(t - tHigh);
    },
  };
}
