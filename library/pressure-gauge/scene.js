// Pressure gauge: a precise semicircular instrument draws itself on, the needle is released, overshoots
// against the stop pin with a heavy spring and settles in the danger zone, where it keeps trembling.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads display/body; the numerals and readout are canvas text in the cond face, so load it
// before the first frame, or a fresh render draws a fallback serif (and measures digW with it) that a played-forward one doesn't
await Promise.all(Object.values(STYLES).map(s => s.cond && document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`)));

const rgb = h => { const n = parseInt(String(h).replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const mixc = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
// value 0..100 -> angle: 0 sits at 9 o'clock, 100 at 3 o'clock, over the top
const ang = v => Math.PI + (v / 100) * Math.PI;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);

  const label = (String(C.label || '').trim() || 'DRUCK').toUpperCase().slice(0, 18);
  const lm = String(C.level ?? '').match(/\d+(?:[.,]\d+)?/);
  const level = clamp(lm ? parseFloat(lm[0].replace(',', '.')) : 96, 0, 100);
  const readout = String(C.readout || '').trim().toUpperCase().slice(0, 14);
  const DZ = 80; // danger zone starts here
  const hot = clamp((level - 60) / 36); // how much the needle trembles

  // layout: dial (radius R), label under it; the group is sized from the usable height so halves work
  const safe = Math.min(H, ctx.region?.safeH ?? H * 0.86);
  const R = Math.min(W * 0.44, (safe - 100) / 1.62);
  const cond = S.cond.font, cw = S.cond.weight;
  const disp = S.display.font, dw = S.display.weight;
  const labSize = fitSize([label], disp, dw, Math.min(W * 0.88, R * 2.05), R * 0.5, S.display.ls);
  const labCap = labSize * 0.73;
  const groupH = R * 1.08 + R * 0.2 + labCap;
  const top = Math.max(50, (safe - groupH) / 2 - (H > 1400 ? H * 0.02 : 0));
  const cx = W / 2, P = top + R * 1.08; // pivot
  const labBase = P + R * 0.2 + labCap;

  // big centre readout (number) and the readout word under it
  const numSize = R * 0.46, numCap = numSize * 0.7, numBase = P - R * 0.27;
  const digW = textWidth('0', numSize, cond, cw);
  const wordSize = Math.max(44, R * 0.125), wordBase = P - R * 0.115;
  const wordLs = 0.16;

  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');

  const label$ = new KineticText(shell.panel, [{ at: 0, text: label, dur: 0.5 }], {
    family: disp, weight: dw, size: labSize, ls: S.display.ls, color: S.ink, x: cx, y: labBase, z: 20, stagger: 0.03 });

  // timing
  const tDraw = 0.12, drawDur = d < 2 ? 0.34 : 0.42; // scale sweeps on
  const Tr = tDraw + drawDur * 0.72; // needle released
  const tOut = d - 0.22;

  // needle value: heavy spring, soft-limited by the stop pin just past 100
  const peg = Math.max(level + 2.5, 102);
  const needle = t => {
    const s = spring(t - Tr, 1.55, 0.42);
    let v = level * s;
    if (v > level) v = level + (peg - level) * Math.tanh((v - level) / (peg - level));
    // tremble once it is up: a few incommensurate sines (deterministic), stronger the hotter it runs
    const on = ease.inOutCubic(seg(t, Tr + 0.35, Tr + 0.8));
    const tr = Math.sin(t * 2 * Math.PI * 11.3) * 0.55 + Math.sin(t * 2 * Math.PI * 17.9 + 1.3) * 0.35 + Math.sin(t * 2 * Math.PI * 5.1 + 2.1) * 0.5;
    return v + tr * on * lerp(0.15, 0.85, hot);
  };
  const tReach = (() => { for (let t = Tr; t < Tr + 2; t += 0.005) if (level * spring(t - Tr, 1.55, 0.42) >= level - 0.5) return t; return Tr + 0.3; })();

  // scale geometry
  const rOut = R, rMaj = R * 0.86, rMid = R * 0.905, rMin = R * 0.935, rNum = R * 0.75;
  const ticks = [];
  for (let v = 0; v <= 100; v++) {
    const kind = v % 10 === 0 ? 2 : v % 5 === 0 ? 1 : 0;
    ticks.push({ v, kind, r0: [rMin, rMid, rMaj][kind], w: [1.6, 2.6, 4.2][kind] * (R / 440) + 0.6 });
  }

  function arc(r, v0, v1, w, col) {
    c.beginPath(); c.arc(cx, P, r, ang(v0), ang(v1)); c.lineWidth = w; c.strokeStyle = col; c.stroke();
  }

  function drawDial(t, nv) {
    const sweep = ease.inOutCubic(seg(t, tDraw, tDraw + drawDur)) * 100; // how far the scale has drawn on
    if (sweep <= 0) return;
    const face = ease.outCubic(seg(t, tDraw, tDraw + drawDur));

    // face: a faint semicircle plate and the flat base line it stands on
    c.save();
    c.beginPath(); c.moveTo(cx - R * 1.06, P); c.arc(cx, P, R * 1.06, Math.PI, 2 * Math.PI); c.closePath();
    c.fillStyle = rgba(S.ink, 0.045 * face); c.fill();
    c.restore();
    const bw = R * 0.6 * face;
    c.fillStyle = rgba(S.ink, 0.3); c.fillRect(cx - bw, P - 1, bw * 2, 2);

    // outer hairline and inner reference arc
    arc(rOut + R * 0.02, 0, sweep, 1.5, rgba(S.ink, 0.45));
    arc(R * 0.6, 0, sweep, 1.2, rgba(S.ink, 0.16));

    // danger zone band: dim until the needle runs into it, then full
    const into = clamp((nv - DZ) / 4);
    if (sweep > DZ) {
      arc(rOut + R * 0.055, DZ, Math.min(100, sweep), R * 0.032, rgba(S.accent, 0.35 + 0.65 * into));
    }

    // ticks
    c.lineCap = 'butt';
    for (const k of ticks) {
      const local = clamp((sweep - k.v) / 6);
      if (local <= 0) continue;
      const a = ang(k.v), ca = Math.cos(a), sa = Math.sin(a);
      const len = (rOut - k.r0) * ease.outCubic(local);
      const danger = k.v >= DZ;
      // danger ticks light up as the needle passes them
      const lit = danger ? clamp((nv - k.v + 1.5) / 3) : 0;
      c.strokeStyle = danger ? mixc(S.muted, S.accent, 0.55 + 0.45 * lit) : k.kind ? S.ink : rgba(S.ink, 0.55);
      c.lineWidth = k.w;
      c.beginPath();
      c.moveTo(cx + ca * rOut, P + sa * rOut);
      c.lineTo(cx + ca * (rOut - len), P + sa * (rOut - len));
      c.stroke();
    }

    // numerals, upright, in condensed type
    const ns = R * 0.11;
    c.font = `${cw} ${ns}px "${cond}"`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let v = 0; v <= 100; v += 10) {
      const q = clamp((sweep - v) / 10);
      if (q <= 0) continue;
      const a = ang(v);
      const lit = v >= DZ ? clamp((nv - v + 1.5) / 3) : 0;
      c.globalAlpha = ease.outCubic(q);
      c.fillStyle = v >= DZ ? mixc(S.muted, S.accent, 0.5 + 0.5 * lit) : S.muted;
      const rr = rNum + (1 - ease.outCubic(q)) * R * 0.05;
      const lift = v === 0 || v === 100 ? ns * 0.55 : 0;
      c.fillText(String(v), cx + Math.cos(a) * rr, P + Math.sin(a) * rr + ns * 0.05 - lift);
    }
    c.globalAlpha = 1;

    // stop pin, just past 100
    const pa = ang(peg + 1.5), pr = R * 0.9;
    if (sweep >= 100) {
      c.beginPath(); c.arc(cx + Math.cos(pa) * pr, P + Math.sin(pa) * pr, R * 0.016, 0, Math.PI * 2);
      c.fillStyle = S.muted; c.fill();
    }
  }

  function drawNeedle(t, nv) {
    const show = ease.outBack(seg(t, tDraw + 0.08, tDraw + 0.32), 2);
    if (show <= 0) return;
    const a = ang(nv);
    c.save();
    c.translate(cx, P); c.rotate(a); c.scale(show, show);
    // soft shadow, then the tapered blade
    const blade = () => {
      c.beginPath();
      c.moveTo(-R * 0.15, -R * 0.022);
      c.lineTo(R * 0.93, -R * 0.0045);
      c.lineTo(R * 0.93, R * 0.0045);
      c.lineTo(-R * 0.15, R * 0.022);
      c.closePath();
    };
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = R * 0.04; c.shadowOffsetY = R * 0.012;
    blade(); c.fillStyle = S.ink; c.fill();
    c.restore();
    // hub
    c.beginPath(); c.arc(0, 0, R * 0.062, 0, Math.PI * 2); c.fillStyle = S.ink; c.fill();
    c.beginPath(); c.arc(0, 0, R * 0.024, 0, Math.PI * 2); c.fillStyle = S.bg; c.fill();
    c.restore();
  }

  function drawReadout(t) {
    // peak-hold: the number climbs with the needle, then holds the level (no overshoot or tremble flicker)
    const p = t >= tReach ? 1 : clamp(spring(t - Tr, 1.55, 0.42));
    const enter = ease.outQuart(seg(t, Tr - 0.1, Tr + 0.15));
    if (enter <= 0) return;
    const str = String(Math.round(level * p));
    const into = clamp((level * p - DZ) / 6);
    c.save();
    c.globalAlpha = enter;
    c.font = `${cw} ${numSize}px "${cond}"`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.fillStyle = S.ink;
    const total = str.length * digW, x0 = cx - total / 2;
    const y = numBase + (1 - enter) * numCap * 0.3;
    [...str].forEach((ch, i) => c.fillText(ch, x0 + digW * (i + 0.5), y));
    c.restore();

    // readout word: tracked condensed caps in accent, rolls up once the needle is home
    if (readout) {
      const q = ease.outQuart(seg(t, tReach - 0.04, tReach + 0.3));
      if (q > 0) {
        c.save();
        c.font = `${cw} ${wordSize}px "${cond}"`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        const chs = [...readout], tr = wordSize * wordLs;
        const ws = chs.map(ch => c.measureText(ch).width);
        const tw = ws.reduce((a, b) => a + b, 0) + tr * (chs.length - 1);
        let x = cx - tw / 2;
        c.beginPath(); c.rect(cx - tw / 2 - 20, wordBase - wordSize * 0.78, tw + 40, wordSize * 0.84); c.clip();
        chs.forEach((ch, i) => {
          const qi = ease.outQuart(seg(t, tReach - 0.04 + i * 0.025, tReach + 0.26 + i * 0.025));
          c.fillStyle = mixc(S.muted, S.accent, 0.4 + 0.6 * into);
          c.fillText(ch, x, wordBase + (1 - qi) * wordSize * 0.8);
          x += ws[i] + tr;
        });
        c.restore();
      }
    }
  }

  return {
    sounds: [{ t: tReach, s: 'thud' }, ...(tReach + 0.45 <= d - 0.5 ? [{ t: tReach + 0.45, s: 'heartbeat' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const nv = t < Tr ? 0 : needle(t);
      drawDial(t, nv);
      drawReadout(t);
      drawNeedle(t, nv);
      label$.frame(t - (Tr + 0.05));
    },
  };
}
