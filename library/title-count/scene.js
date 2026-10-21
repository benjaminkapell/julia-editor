// Title count: N line-art trophies (or medals, rings, stars) drop onto a shelf one by one with a weighty
// bounce and a tick of light; the row lifts and a huge "N×" rises through a mask line with its label.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const SVGNS = 'http://www.w3.org/2000/svg';

// line-art icons in a 100 × 120 box, standing on y = 116, drawn in order:
// a = accent fill + ink line, b = bg fill + ink line (occludes), l = ink line, c = engraved line in bg colour (on accent)
const ICONS = {
  trophy: [
    ['a', 'M24 16H76V40C76 57 65 68 50 68C35 68 24 57 24 40Z'], ['c', 'M36 26V42C36 48 39 53 43 56'],
    ['l', 'M18 16H82'], ['l', 'M24 23H13C11 23 9 25 9 28C9 41 16 48 27 51'], ['l', 'M76 23H87C89 23 91 25 91 28C91 41 84 48 73 51'],
    ['l', 'M45 68L46 86H54L55 68'], ['b', 'M38 86H62V98H38Z'], ['b', 'M28 98H72V116H28Z'],
  ],
  medal: [
    ['b', 'M84 4H64L42 46H60Z'], ['b', 'M16 4H36L58 46H40Z'], ['b', 'M38 44H62V54H38Z'],
    ['a', 'M50 50A33 33 0 1 1 49.99 50Z'], ['c', 'M50 61A22 22 0 1 1 49.99 61Z'],
    ['c', 'M50 71L53.5 78.5L61 79.5L55.5 85L57 92.5L50 89L43 92.5L44.5 85L39 79.5L46.5 78.5Z'],
  ],
  ring: [
    ['l', 'M50 46A35 35 0 1 1 49.99 46'], ['l', 'M34 63A22 22 0 1 0 66 63'], ['l', 'M22 44L14 64'], ['l', 'M78 44L86 64'],
    ['a', 'M28 22H72L78 30V48L72 56H28L22 48V30Z'], ['c', 'M50 27L66 39L50 51L34 39Z'], ['c', 'M34 39H66'],
  ],
  star: [
    ['a', 'M50 14L61.5 46.5L96 47L68.5 67.5L78.5 100.5L50 81L21.5 100.5L31.5 67.5L4 47L38.5 46.5Z'],
    ['c', 'M50 22V60'], ['c', 'M88 49L50 60'], ['c', 'M74 94L50 60'], ['c', 'M26 94L50 60'], ['c', 'M12 49L50 60'],
  ],
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const n = clamp(parseInt(String(ctx.content.count ?? '').replace(/[^0-9]/g, ''), 10) || 3, 1, 7);
  const label = (ctx.content.label || 'Ironman-Weltmeister').trim().slice(0, 30);
  const kind = ICONS[ctx.content.icon] ? ctx.content.icon : 'trophy';
  const ic = ICONS[kind];

  // ---- layout: one unit for full (1080 × 1920) and half (1080 × ~850)
  // fit the whole block (≈ 758 u + label tall) inside the TikTok-safe height and centre it there
  const sH = (ctx.region && ctx.region.safeH) || H * 0.86, cy = sH / 2;
  const labMin = 58, u = Math.min(1.3, H / 1040, (sH * 0.92 - labMin) / 758);
  const gapF = 0.2;
  const s = Math.min(225 * u, (W * 0.84) / (n + gapF * (n - 1)));    // icon width
  const ih = s * 1.2, gap = s * gapF, rowW = n * s + (n - 1) * gap;
  const numF = 520 * u, numH = numF * 0.74;                             // Bebas cap height ≈ 0.7 em
  let labF = Math.round(Math.max(labMin, 72 * u));
  while (labF > 44 && textWidth(label, labF, S.display.font, S.display.weight) > W * 0.86) labF -= 2;
  const g1 = 64 * u, g2 = 40 * u;
  const blockH = ih + g1 + numH + g2 + labF;
  const top = cy - blockH / 2 + 10 * u;
  const shelfA = cy + ih / 2 + 10 * u;   // row alone, centred
  const shelfB = top + ih;                   // row lifted above the number
  const numTop = shelfB + g1;
  const labTop = numTop + numH + g2;

  // ---- timing: drops fit before the number, the number always holds ≥ 0.75 s
  const fall = 0.2, t0 = 0.3;
  const stg0 = n > 4 ? 0.13 : 0.2;
  const tNum = Math.min(t0 + fall + (n - 1) * stg0 + 0.2, d - 0.98);
  const stg = n > 1 ? clamp((tNum - 0.2 - fall - t0) / (n - 1), 0.05, stg0) : 0;
  const land = i => t0 + i * stg + fall;

  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '50% 50%' });
  const svg = el('svg', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const rowG = el('g', svg);

  // shelf: a thin ink rule the icons land on, with an accent flash under each landing
  const shelfW = rowW + s * 0.9;
  const shelf = el('line', rowG, {}, { x1: -shelfW / 2, x2: shelfW / 2, y1: 0, y2: 0, stroke: S.ink, 'stroke-width': Math.max(3, 4 * u), 'stroke-linecap': 'round', opacity: 0.4 });
  const sw = 4.6;                             // icon stroke in icon units
  const items = Array.from({ length: n }, (_, i) => {
    const x = -rowW / 2 + i * (s + gap) + s / 2;
    const flash = el('line', rowG, {}, { y1: 0, y2: 0, stroke: S.accent, 'stroke-width': Math.max(5, 7 * u), 'stroke-linecap': 'round' });
    const ticks = [-1, 0, 1].map(() => el('line', rowG, {}, { stroke: S.accent, 'stroke-width': Math.max(3, 4.5 * u), 'stroke-linecap': 'round' }));
    const g = el('g', rowG);
    const add = (dd, o) => el('path', g, {}, Object.assign({ d: dd, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }, o));
    const strokePx = Math.max(3.5, sw * s / 100);
    for (const [r, p] of ic) add(p, r === 'c' ? { fill: 'none', stroke: S.bg, 'stroke-width': strokePx * 0.8, opacity: 0.85 }
      : { fill: r === 'a' ? S.accent : r === 'b' ? S.bg : 'none', stroke: S.ink, 'stroke-width': strokePx });
    return { x, g, flash, ticks, i };
  });

  // ---- the number and its label, each rising through its own mask line
  const mask = (y, h, z) => el('div', group, { position: 'absolute', left: '0', top: y + 'px', width: W + 'px', height: h + 'px', overflow: 'hidden', zIndex: z });
  const numOff = numTop - numF * 0.1 - shelfB, numDrop = numOff + numF * 0.9;
  const numBox = mask(shelfB + 2, numOff + numF * 0.9, 5);
  const numRow = el('div', numBox, { position: 'absolute', left: '0', top: numOff - 2 + 'px', width: W + 'px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
    fontFamily: `"${S.cond.font}"`, fontWeight: S.cond.weight, fontSize: numF + 'px', lineHeight: numF * 0.9 + 'px', letterSpacing: '0' });
  const digits = el('span', numRow, { display: 'inline-block', color: S.ink, paddingTop: numF * 0.02 + 'px' });
  digits.textContent = String(n);
  const times = el('span', numRow, { display: 'inline-block', color: S.accent, marginLeft: numF * 0.02 + 'px', paddingTop: numF * 0.02 + 'px' });
  times.textContent = '×';
  const labBox = mask(labTop - labF * 0.2, labF * 1.45, 5);
  const lab = el('div', labBox, { position: 'absolute', left: '0', top: '0', width: W + 'px', textAlign: 'center', whiteSpace: 'nowrap', color: S.ink,
    fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: labF + 'px', lineHeight: labF * 1.45 + 'px', letterSpacing: S.display.ls + 'em' });
  lab.textContent = label;

  return {
    sounds: [{ t: land(0), s: 'thud' }, { t: tNum + 0.2, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow, constant push: the camera never stops
      group.style.transform = `scale(${1 + 0.035 * ease.inOutCubic(seg(t, 0.2, d))})`;

      // row lifts once the last icon has landed, as the number arrives
      const lift = ease.inOutQuart(seg(t, tNum - 0.3, tNum + 0.2));
      const sy = lerp(shelfA, shelfB, lift);
      // the masks travel with the row, so the number rises out from under the shelf
      numBox.style.transform = labBox.style.transform = `translateY(${(sy - shelfB).toFixed(1)}px)`;
      rowG.setAttribute('transform', `translate(${W / 2} ${sy.toFixed(1)})`);
      const sp = ease.outQuart(seg(t, 0.14, 0.5));
      shelf.setAttribute('x1', (-shelfW / 2 * sp).toFixed(1)); shelf.setAttribute('x2', (shelfW / 2 * sp).toFixed(1));

      for (const it of items) {
        const L = land(it.i), dt = t - (L - fall);
        // free fall from above the frame, then two shrinking bounces with squash
        let y, sqY = 1, rot = 0;
        if (dt < 0) y = -(sy + ih + 40);
        else if (dt < fall) { const p = dt / fall; y = -(sy + ih + 40) * (1 - p * p); }
        else {
          const tau = dt - fall, b1 = 0.17, b2 = 0.09;
          y = tau < b1 ? -ih * 0.11 * 4 * (tau / b1) * (1 - tau / b1)
            : tau < b1 + b2 ? -ih * 0.03 * 4 * ((tau - b1) / b2) * (1 - (tau - b1) / b2) : 0;
          sqY = 1 - 0.16 * Math.exp(-tau * 34) - (tau > b1 ? 0.05 * Math.exp(-(tau - b1) * 40) : 0);
          rot = (it.i % 2 ? -1 : 1) * 3.2 * Math.exp(-tau * 9) * Math.sin(tau * 34);
        }
        if (dt >= 0 && dt < fall) sqY = 1 + 0.08 * (dt / fall);   // stretch on the way down
        const sc = s / 100, sx = 1 + (1 - sqY) * 0.7;
        it.g.style.display = dt < 0 ? 'none' : '';
        it.g.setAttribute('transform', `translate(${it.x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(2)}) scale(${(sc * sx).toFixed(4)} ${(sc * sqY).toFixed(4)}) translate(-50 -116)`);

        // tick of light on impact: a shelf flash spreading out and three short sparks above
        const k = t - L, on = k >= 0 && k < 0.42;
        const fp = ease.outCubic(seg(k, 0, 0.3)), fo = 1 - ease.inCubic(seg(k, 0.05, 0.42));
        it.flash.style.display = on ? '' : 'none';
        it.ticks.forEach(l => (l.style.display = on ? '' : 'none'));
        if (!on) continue;
        const fw = s * (0.35 + 0.5 * fp);
        it.flash.setAttribute('x1', (it.x - fw / 2).toFixed(1)); it.flash.setAttribute('x2', (it.x + fw / 2).toFixed(1));
        it.flash.style.opacity = fo;
        it.ticks.forEach((l, j) => {
          const a = -Math.PI / 2 + (j - 1) * 0.62, cy = -ih * 1.0;
          const r0 = s * (0.12 + 0.36 * ease.outCubic(seg(k, 0.04, 0.34))), r1 = s * (0.2 + 0.3 * ease.outCubic(seg(k, 0, 0.2)));
          const ra = Math.min(r0, r1), rb = Math.max(r0, r1);
          l.setAttribute('x1', (it.x + Math.cos(a) * ra).toFixed(1)); l.setAttribute('y1', (cy + Math.sin(a) * ra).toFixed(1));
          l.setAttribute('x2', (it.x + Math.cos(a) * rb).toFixed(1)); l.setAttribute('y2', (cy + Math.sin(a) * rb).toFixed(1));
          l.style.opacity = clamp((rb - ra) / (s * 0.1));
        });
      }

      // "N×" drops out from under the shelf, × a beat behind, then the label rises
      const rise = (p) => (1 - p) * 105;
      const pn = ease.outQuint(seg(t, tNum, tNum + 0.5)), px = ease.outQuint(seg(t, tNum + 0.08, tNum + 0.56));
      digits.style.transform = `translateY(${(-(1 - pn) * numDrop).toFixed(1)}px)`;
      times.style.transform = `translateY(${(-(1 - px) * numDrop).toFixed(1)}px)`;
      const pl = ease.outQuint(seg(t, tNum + 0.18, tNum + 0.62));
      lab.style.transform = `translateY(${rise(pl)}%)`;
    },
  };
}
