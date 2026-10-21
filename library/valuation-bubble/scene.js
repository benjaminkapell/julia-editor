// Valuation bubble: a crisp ring inflates in steps while the valuation inside rolls up, wobbling more each time;
// a pin pricks it, the ring bursts into clean arc fragments and the number falls flat onto the real word.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const TAU = Math.PI * 2;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const values = String(C.values || '10 Mio. | 100 Mio. | 1 Mrd. €').split('|').map(s => s.trim()).filter(Boolean).slice(0, 4);
  if (!values.length) values.push('1 Mrd. €');
  const after = String(C.after || 'HEISSE LUFT').trim();
  const label = String(C.label || '').trim();
  const n = values.length;

  // layout: the bubble lives in the TikTok-safe height, centred; sizes come from the shorter usable side
  const safe = ctx.region?.safeH ?? H * 0.86;
  const R = Math.min(W * 0.4, safe * 0.43);
  const cx = W / 2, cy = Math.min(H * 0.46, safe * 0.5);
  const radii = values.map((_, k) => R * (n === 1 ? 1 : lerp(0.56, 1, Math.pow(k / (n - 1), 0.9))));
  const ringW = Math.max(5, R * 0.018);

  // timing: steps up to the prick, then ≥ 0.7 s for the word before the exit
  const tp = d - 0.98;                                   // pop
  const t0 = 0.3, stepDur = Math.max(0.24, (tp - t0 - 0.3) / n);
  const tStep = values.map((_, k) => t0 + k * stepDur);

  // --- SVG layer: bubble, highlight, pin, fragments
  const svg = shell.paint;
  const fill = el('path', svg, { fill: S.accent, opacity: 0.07 });
  const ring = el('path', svg, { fill: 'none', stroke: S.accent, strokeWidth: ringW, strokeLinejoin: 'round' });
  const hl = el('path', svg, { fill: 'none', stroke: S.ink, strokeWidth: ringW * 1.5, strokeLinecap: 'round' });
  const hlDot = el('circle', svg, { fill: S.ink });
  const pin = el('g', svg, {});
  const needle = el('line', pin, { stroke: S.ink, strokeWidth: Math.max(3, R * 0.012), strokeLinecap: 'round' });
  const head = el('circle', pin, { fill: S.ink });
  const NF = 9;
  const frags = Array.from({ length: NF }, (_, i) => ({
    p: el('path', svg, { fill: 'none', stroke: S.accent, strokeWidth: ringW, strokeLinecap: 'round' }),
    dist: 0.28 + rand(i * 7 + 3) * 0.3, spin: (rand(i * 11 + 5) - 0.5) * 0.5, span: 0.5 + rand(i * 5 + 1) * 0.25,
  }));
  const burst = Array.from({ length: 6 }, (_, i) => ({ l: el('line', svg, { stroke: S.ink, strokeWidth: ringW * 0.9, strokeLinecap: 'round' }), a: (i - 2.5) * 0.42, len: 0.6 + rand(i * 3 + 9) * 0.5 }));
  const strike = el('line', svg, { stroke: S.accent, strokeWidth: Math.max(6, R * 0.022), strokeLinecap: 'round' });

  // --- type
  const cond = S.cond || S.display;
  const numSize = values.map((v, k) => fitSize([v.toUpperCase()], cond.font, cond.weight, radii[k] * 1.26, radii[k] * 0.6, cond.ls));
  const num = new KineticText(shell.panel, values.map((v, k) => ({ at: tStep[k] + (k ? 0.04 : 0.08), text: v, size: numSize[k], dur: k ? 0.36 : 0.4 })),
    { family: cond.font, weight: cond.weight, ls: cond.ls, color: S.ink, x: cx, y: cy, z: 20, stagger: 0.022, roll: 0.5, blur: 6 });
  const labSize = Math.max(44, R * 0.13);
  const lab = label ? new KineticText(shell.panel, [{ at: t0 + 0.12, text: label }, { at: tp, text: '', dur: 0.2 }],
    { family: S.body.font, weight: S.body.weight, ls: S.body.ls, size: labSize, color: S.muted, x: cx, y: cy, z: 21, stagger: 0.012 }) : null;
  const D = S.display;
  const afterSize = fitSize([after], D.font, D.weight, Math.min(900, W * 0.84), Math.min(W, safe) * 0.16, D.ls);
  const oldSize = Math.max(56, afterSize * 0.62);
  const word = new KineticText(shell.panel, [{ at: tp + 0.14, text: after, enter: 'drop', dur: 0.5 }],
    { family: D.font, weight: D.weight, ls: D.ls, size: afterSize, color: S.ink, x: cx, y: cy + afterSize * 0.28, z: 22, stagger: 0.02 });
  const peak = values[n - 1];
  const oldY = cy - afterSize * 0.62 - oldSize * 0.55;
  const old = new KineticText(shell.panel, [{ at: tp + 0.28, text: peak.toUpperCase(), dur: 0.3 }],
    { family: cond.font, weight: cond.weight, ls: cond.ls, size: oldSize, color: S.muted, x: cx, y: oldY, z: 21, stagger: 0.015 });
  const oldW = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `${cond.weight} ${oldSize}px "${cond.font}"`; return c.measureText(peak.toUpperCase()).width + peak.length * cond.ls * oldSize; })();

  const thP = -0.9;                                       // where the pin strikes (upper right)
  // radius and wobble at time t
  const shape = t => {
    let r = 0, w2 = 0, w3 = 0;
    for (let k = 0; k < n; k++) {
      const dt = t - tStep[k];
      if (dt < 0) break;
      const from = k ? radii[k - 1] : 0;
      r = lerp(from, radii[k], spring(dt, k ? 3.4 : 2.6, k ? 0.42 : 0.5));
      // each inflation leaves the skin a little more nervous
      const amp = 0.025 + 0.022 * k;
      const decay = Math.exp(-dt * 3.2);
      w2 += amp * decay * Math.sin(dt * TAU * 4.2 + k);
      w3 += amp * 0.45 * decay * Math.sin(dt * TAU * 5.7 + k * 2);
    }
    // the top value trembles as the pin closes in
    const nerv = seg(t, tStep[n - 1] + 0.25, tp);
    w2 += 0.016 * nerv * Math.sin(t * TAU * 7.3);
    w3 += 0.011 * nerv * Math.sin(t * TAU * 9.1 + 1);
    // dent where the pin pushes in
    const dent = ease.inCubic(seg(t, tp - 0.1, tp)) * 0.07;
    return { r, w2, w3, dent, phi: 0.35 + t * 0.6 };
  };
  const rAt = (s, a) => s.r * (1 + s.w2 * Math.cos(2 * (a - s.phi)) + s.w3 * Math.cos(3 * (a + s.phi)) - s.dent * Math.exp(-Math.pow((((a - thP + Math.PI) % TAU + TAU) % TAU - Math.PI) / 0.2, 2)));
  const blob = (s, k = 1, a0 = 0, a1 = TAU, closed = true) => {
    const N = Math.max(8, Math.round(120 * (a1 - a0) / TAU));
    let p = '';
    for (let i = 0; i <= N; i++) {
      const a = a0 + (a1 - a0) * i / N, rr = rAt(s, a) * k;
      p += (i ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1);
    }
    return closed ? p + 'Z' : p;
  };
  const arc = (r, a0, a1, ox = 0, oy = 0) => {
    const N = 16;
    let p = '';
    for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; p += (i ? 'L' : 'M') + (cx + ox + Math.cos(a) * r).toFixed(1) + ' ' + (cy + oy + Math.sin(a) * r).toFixed(1); }
    return p;
  };
  const show = (e, on) => { e.style.display = on ? '' : 'none'; };

  return {
    sounds: [...tStep.slice(1).filter(x => x >= 0.3 && x <= tp - 0.25).map(x => ({ t: x, s: 'tick' })), { t: tp, s: 'pop' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const popped = t >= tp;
      const s = shape(Math.min(t, tp));
      const live = !popped && s.r > 1;

      // bubble
      show(fill, live); show(ring, live); show(hl, live); show(hlDot, live);
      if (live) {
        const path = blob(s);
        ring.setAttribute('d', path); fill.setAttribute('d', path);
        hl.setAttribute('d', blob(s, 0.84, Math.PI * 1.16, Math.PI * 1.38, false));
        const ad = Math.PI * 1.46, rd = rAt(s, ad) * 0.84;
        hlDot.setAttribute('cx', cx + Math.cos(ad) * rd); hlDot.setAttribute('cy', cy + Math.sin(ad) * rd); hlDot.setAttribute('r', ringW * 0.8);
      }

      // readout follows the skin: its size breathes with the spring overshoot
      const k = Math.max(0, tStep.filter(x => t >= x).length - 1);
      const breathe = s.r > 0 ? clamp(s.r / radii[k], 0.6, 1.12) : 1;
      const labOn = !!lab;
      const numDy = labOn ? -numSize[k] * 0.14 : 0;
      if (!popped) num.frame(t, { scale: breathe, dy: numDy * breathe });
      else {
        // the number loses its air: squashes and drops out
        const q = seg(t, tp, tp + 0.22);
        num.frame(t, { scale: lerp(1, 0.55, ease.inCubic(q)), dy: numDy + ease.inCubic(q) * R * 0.5, opacity: 1 - q });
      }
      if (lab) {
        const ns = lerp(k ? numSize[k - 1] : numSize[0], numSize[k], ease.inOutQuart(seg(t, tStep[k] + 0.04, tStep[k] + 0.4)));
        lab.frame(t, { dy: (ns * 0.36 + labSize * 0.55) * breathe, scale: breathe });
      }

      // pin: glides in from the upper right, hovers, jabs, then retreats
      const dir = [Math.cos(thP), Math.sin(thP)];
      const inP = ease.outCubic(seg(t, tp - 0.5, tp - 0.14)), jab = ease.inExpo(seg(t, tp - 0.14, tp)), back = ease.inOutCubic(seg(t, tp + 0.12, tp + 0.55));
      const edge = rAt(s, thP);
      const gap = lerp(lerp(R * 1.6, R * 0.12, inP), -R * 0.06, jab) + back * R * 1.6;
      show(pin, t > tp - 0.5 && back < 1);
      const tip = [cx + dir[0] * (edge + gap), cy + dir[1] * (edge + gap)];
      const L = R * 0.42, tail = [tip[0] + dir[0] * L, tip[1] + dir[1] * L];
      needle.setAttribute('x1', tip[0]); needle.setAttribute('y1', tip[1]); needle.setAttribute('x2', tail[0]); needle.setAttribute('y2', tail[1]);
      head.setAttribute('cx', tail[0]); head.setAttribute('cy', tail[1]); head.setAttribute('r', R * 0.045);
      pin.style.opacity = 1 - back;

      // pop: the skin splits into arcs that fly out and shrink to nothing
      const pp = seg(t, tp, tp + 0.6);
      const sp = s.r;
      frags.forEach((f, i) => {
        const on = popped && pp < 1;
        show(f.p, on);
        if (!on) return;
        const mid = thP + Math.PI / NF + (i / NF) * TAU;
        const e = ease.outCubic(pp), span = (TAU / NF) * f.span * (1 - pp * pp);
        const a = mid + f.spin * e;
        const off = sp * f.dist * e;
        f.p.setAttribute('d', arc(sp * (1 + 0.05 * e), a - span / 2, a + span / 2, Math.cos(mid) * off, Math.sin(mid) * off));
        f.p.setAttribute('stroke-width', ringW * (1 - 0.5 * pp));
      });
      const bp = seg(t, tp, tp + 0.28);
      burst.forEach(b => {
        const on = popped && bp < 1;
        show(b.l, on);
        if (!on) return;
        const a = thP + b.a, o = sp * (1.02 + 0.08 * ease.outCubic(bp)), len = R * 0.16 * b.len;
        const a0 = o + len * ease.outCubic(bp) * 0.2 + len * ease.inCubic(bp), a1 = o + len * ease.outCubic(bp);
        b.l.setAttribute('x1', cx + Math.cos(a) * a0); b.l.setAttribute('y1', cy + Math.sin(a) * a0);
        b.l.setAttribute('x2', cx + Math.cos(a) * Math.max(a0, a1)); b.l.setAttribute('y2', cy + Math.sin(a) * Math.max(a0, a1));
      });

      // after the pop: the real word drops in, the old peak sits above it, struck out
      word.frame(t);
      old.frame(t);
      const sk = ease.inOutCubic(seg(t, tp + 0.45, tp + 0.68));
      show(strike, sk > 0);
      const x0 = cx - oldW / 2 - oldSize * 0.12;
      strike.setAttribute('x1', x0); strike.setAttribute('y1', oldY + oldSize * 0.03);
      strike.setAttribute('x2', x0 + (oldW + oldSize * 0.24) * sk); strike.setAttribute('y2', oldY - oldSize * 0.03);
    },
  };
}
