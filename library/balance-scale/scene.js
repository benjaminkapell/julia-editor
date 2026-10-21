// A precise line-art balance: the beam draws in, the lighter word drops into its pan and the beam tips,
// then the heavier word lands and the beam swings over on a damped spring (or settles dead level).
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
};
let uid = 0;
const cv = document.createElement('canvas').getContext('2d');
const rgb = c => {
  cv.fillStyle = '#000'; cv.fillStyle = c;
  const s = cv.fillStyle;
  if (s[0] === '#') return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  return s.match(/[\d.]+/g).slice(0, 3).map(Number);
};
const mixC = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
const draw = (e, p) => { e.style.strokeDashoffset = 1 - clamp(p); e.style.opacity = p > 0.001 ? 1 : 0; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const left = (ctx.content.left || 'Demut').trim().slice(0, 14);
  const right = (ctx.content.right || 'Ego').trim().slice(0, 14);
  const heavy = ['left', 'right', 'balance'].includes(ctx.content.heavier) ? ctx.content.heavier : 'balance';
  const safe = ctx.region?.safeH ?? H * 0.86;
  const D = S.display, ls = D.ls ?? -0.04;

  // ---- geometry in design units (pivot at 0,0), scaled to fit the safe area
  // wide dishes hang beside the column; longer strings when the frame is tall
  const L = 272, PW = 228, DEPTH = 34, NEEDLE = 124, TICK_R = 150;
  const avail = safe - 80, HANG = clamp(avail - 330, 300, 540), PB = HANG + 150;
  const top = -(TICK_R + 28), bottom = PB + 10, contentH = bottom - top;
  const u = Math.min(1, avail / contentH, W / 1080);
  const cx = W / 2, y0 = Math.max(30, (safe - contentH * u) / 2) - top * u;

  // ---- type: one size for both words, as big as the string triangle allows
  const fit = word => {
    cv.font = `${D.weight} 100px "${D.font}"`;
    const m = cv.measureText(word);
    const wn = (m.width + word.length * ls * 100) / 100, an = m.actualBoundingBoxAscent / 100;
    // the word stands on the dish floor: it must clear the floor's width and the strings at its top
    const tri = Math.min((PW * 0.84 - 10) / (wn / 2), (PW - 14 + PW * (DEPTH - 4) / HANG) / (wn / 2 + PW * an / HANG));
    // long words may reach past the strings (the knockout keeps that clean) to stay readable
    return Math.max(tri, Math.min(PW * 1.84 / wn, 96));
  };
  const fs = clamp(Math.min(fit(left), fit(right)), 40, 150);
  const baseY = HANG + DEPTH - 9;

  // ---- drawing
  const svg = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 10 }, { viewBox: `0 0 ${W} ${H}` });
  const line = (parent, d, w, col, extra = {}) => svgEl('path', parent, { d, fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', ...extra });

  const floor = line(svg, '', 2, S.muted);
  const floorY = y0 + PB * u;
  const root = svgEl('g', svg, { transform: `translate(${cx} ${y0}) scale(${u})` });

  // indicator arc above the pivot: fine ticks, the centre one longer
  const ticks = [];
  for (let i = -4; i <= 4; i++) {
    const a = (i * 6 - 90) * Math.PI / 180, r0 = TICK_R + (i === 0 ? -6 : 4), r1 = TICK_R + (i === 0 ? 28 : 20);
    ticks.push(line(root, `M ${Math.cos(a) * r0} ${Math.sin(a) * r0} L ${Math.cos(a) * r1} ${Math.sin(a) * r1}`, i === 0 ? 5 : 3, i === 0 ? S.ink : S.muted));
  }
  // column + foot
  const post = line(root, `M 0 16 L 0 ${PB - 34}`, 5, S.ink);
  const foot = line(root, `M -44 ${PB} L 0 ${PB - 34} L 44 ${PB}`, 5, S.ink);
  const plinth = line(root, `M -120 ${PB} L 120 ${PB}`, 6, S.ink);
  // needle + beam rotate together about the pivot
  const arm = svgEl('g', root);
  const needle = line(arm, `M 0 -14 L 0 ${-NEEDLE}`, 4, S.ink);
  const beamG = svgEl('g', arm);
  const beamPts = `M ${-L} -3 Q 0 -12 ${L} -3 L ${L} 3 Q 0 12 ${-L} 3 Z`;
  const beam = svgEl('path', beamG, { d: beamPts, fill: S.ink });
  // accent beam for a level finish, revealed from the centre outwards
  const clipId = 'bs-clip-' + (++uid);
  const clip = svgEl('clipPath', svgEl('defs', svg), { id: clipId });
  const clipR = svgEl('rect', clip, { x: 0, y: -20, width: 0, height: 40 });
  const beamAcc = svgEl('path', beamG, { d: beamPts, fill: S.accent, 'clip-path': `url(#${clipId})` });
  const hooks = [-1, 1].map(s => svgEl('circle', arm, { cx: s * L, cy: 0, r: 7, fill: S.bg, stroke: S.ink, 'stroke-width': 4 }));
  const pivot = svgEl('circle', root, { cx: 0, cy: 0, r: 13, fill: S.bg, stroke: S.ink, 'stroke-width': 5 });

  // pans hang from the beam ends, origin at the hook
  const pan = (s, word) => {
    const g = svgEl('g', root);
    const strings = [-1, 1].map(k => line(g, `M 0 0 L ${k * PW} ${HANG}`, 2.5, S.ink));
    const bowl = line(g, `M ${-PW} ${HANG} L ${-PW * 0.86} ${HANG + DEPTH} L ${PW * 0.86} ${HANG + DEPTH} L ${PW} ${HANG}`, 5, S.ink);
    const wg = svgEl('g', g);
    const txt = svgEl('text', wg, { x: 0, y: 0, 'text-anchor': 'middle', fill: S.ink });
    Object.assign(txt.style, { fontFamily: `"${D.font}"`, fontWeight: D.weight, fontSize: fs + 'px', letterSpacing: ls * fs + 'px' });
    // a bg-coloured outline under the glyphs cuts a clean gap where a line passes behind
    txt.setAttribute('stroke', S.bg); txt.setAttribute('stroke-width', 12); txt.setAttribute('stroke-linejoin', 'round'); txt.setAttribute('paint-order', 'stroke');
    txt.textContent = word;
    return { s, g, strings, bowl, wg, txt };
  };
  const pans = [pan(-1, left), pan(1, right)];

  // ---- timing: the lighter word lands first, the heavier one second (left first when balanced)
  const k = clamp((d - 1.8) / 1.6);
  const FALL = 0.26;
  const t1 = 0.4 + 0.12 * k, land1 = t1 + FALL;
  const t2 = land1 + 0.16 + 0.2 * k, land2 = t2 + FALL;
  const first = heavy === 'left' ? 1 : -1;            // side (-1 left, +1 right) that drops first
  const order = { [first]: [t1, land1], [-first]: [t2, land2] };
  const T = 12;                                       // degrees, full tip
  const th1 = first * T;                              // + = clockwise = right end down
  const th2 = heavy === 'balance' ? 0 : heavy === 'left' ? -0.68 * T : 0.68 * T;
  const kick = (dt, dir) => (dt <= 0 ? 0 : dir * Math.exp(-3.4 * dt) * Math.sin(2 * Math.PI * 1.6 * dt));
  const theta = t => th1 * spring(t - land1, 1.35, 0.4) + (th2 - th1) * spring(t - land2, 1.3, 0.42)
    + 0.35 * T * kick(t - land1, first) + 0.3 * T * kick(t - land2, heavy === 'balance' ? -first : th2 > 0 ? 1 : -1);
  const accentAt = land2 + 0.08;

  return {
    sounds: [{ t: land1, s: 'pop-dry' }, { t: land2, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // draw-in: column first, then beam outwards, then the strings fall to the pans
      draw(floor, ease.inOutCubic(seg(t, 0.1, 0.5)));
      floor.setAttribute('d', `M ${cx - W * 0.5 * ease.outCubic(seg(t, 0.1, 0.55))} ${floorY} L ${cx + W * 0.5 * ease.outCubic(seg(t, 0.1, 0.55))} ${floorY}`);
      floor.style.strokeDashoffset = 0; floor.style.opacity = 0.35 * clamp(seg(t, 0.1, 0.2));
      draw(plinth, ease.outCubic(seg(t, 0.1, 0.3)));
      draw(foot, ease.outCubic(seg(t, 0.14, 0.32)));
      // the column grows up from the foot: draw the path in reverse
      const pp = ease.inOutCubic(seg(t, 0.16, 0.36));
      post.style.strokeDashoffset = -(1 - pp); post.style.opacity = pp > 0.001 ? 1 : 0;
      const pv = ease.outBack(seg(t, 0.3, 0.44), 2);
      pivot.setAttribute('r', Math.max(0, 13 * pv));
      const bp = ease.outQuart(seg(t, 0.3, 0.52));
      beam.setAttribute('transform', `scale(${Math.max(0.001, bp)} ${clamp(bp * 3)})`);
      draw(needle, ease.outCubic(seg(t, 0.38, 0.54)));
      ticks.forEach((tk, i) => draw(tk, ease.outCubic(seg(t, 0.4 + Math.abs(i - 4) * 0.025, 0.56 + Math.abs(i - 4) * 0.025))));
      hooks.forEach(h => h.setAttribute('r', Math.max(0, 7 * ease.outBack(seg(t, 0.46, 0.56), 2.5))));

      const th = theta(t), rad = th * Math.PI / 180;
      arm.setAttribute('transform', `rotate(${th})`);
      // pans lag the beam a little: swing from its angular velocity
      const vel = (theta(t + 0.02) - theta(t - 0.02)) / 0.04;
      const phi = clamp(-vel * 0.05, -5, 5);
      const pc = clamp(seg(t, accentAt, accentAt + 0.3));
      for (const P of pans) {
        const ex = P.s * L * Math.cos(rad), ey = P.s * L * Math.sin(rad);
        P.g.setAttribute('transform', `translate(${ex} ${ey}) rotate(${phi})`);
        const sp = P.s < 0 ? 0.5 : 0.56;
        P.strings.forEach(sg => draw(sg, ease.inOutCubic(seg(t, sp, sp + 0.2))));
        // bowl draws from both rims at once: dash centred
        const bw = ease.outCubic(seg(t, sp + 0.12, sp + 0.32));
        P.bowl.style.strokeDasharray = `${bw} 1`; P.bowl.style.strokeDashoffset = -(1 - bw) / 2; P.bowl.style.opacity = bw > 0.001 ? 1 : 0;

        // the word falls under gravity into the pan, then squashes on contact
        const [ts, tl] = order[P.s];
        const f = seg(t, ts, tl), dt = t - tl;
        const y = baseY - 240 * (1 - f * f);
        const sq = dt > 0 ? Math.exp(-9 * dt) * Math.sin(2 * Math.PI * 3.2 * dt) : 0;
        const st = f < 1 ? 0.1 * f : 0; // stretched by speed while falling
        P.wg.setAttribute('transform', `translate(0 ${y}) scale(${1 + 0.07 * sq - st * 0.4} ${1 - 0.13 * sq + st})`);
        P.wg.style.opacity = clamp(f * 4);
        // heavier side goes accent, lighter recedes; balance keeps both in ink
        const isHeavy = heavy === (P.s < 0 ? 'left' : 'right');
        const col = heavy === 'balance' ? S.ink : isHeavy ? mixC(S.ink, S.accent, pc) : mixC(S.ink, S.muted, pc);
        P.txt.setAttribute('fill', col);
        const lc = isHeavy ? mixC(S.ink, S.accent, pc) : S.ink;
        P.bowl.setAttribute('stroke', lc);
        P.strings.forEach(sg => sg.setAttribute('stroke', lc));
      }
      // level finish: the beam, needle and centre tick light up from the pivot out
      const lv = heavy === 'balance' ? ease.inOutCubic(seg(t, accentAt + 0.15, accentAt + 0.55)) : 0;
      clipR.setAttribute('x', -L * lv - 8); clipR.setAttribute('width', 2 * L * lv + 16);
      beamAcc.style.opacity = lv > 0.001 ? 1 : 0;
      beamAcc.setAttribute('transform', beam.getAttribute('transform'));
      const nc = heavy === 'balance' ? mixC(S.ink, S.accent, clamp(seg(t, accentAt + 0.1, accentAt + 0.35))) : S.ink;
      needle.setAttribute('stroke', nc); ticks[4].setAttribute('stroke', nc);
    },
  };
}
