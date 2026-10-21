// Fine ticket: a penalty slip feeds down out of a printer slot in short jerks, the referee-whistle badge
// pops in its header, then a painted ring circles the amount. Paper = ink, print = background colour.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Stroke, loop } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// the condensed face isn't preloaded by the engine: measure only once it is in
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const rgba = (hex, a) => {
  const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return `rgba(${parseInt(f.slice(0, 2), 16)},${parseInt(f.slice(2, 4), 16)},${parseInt(f.slice(4, 6), 16)},${a})`;
};

// split a phrase into two lines at the space nearest the middle
const split2 = s => {
  const sp = [...s].map((c, i) => (c === ' ' ? i : -1)).filter(i => i > 0);
  if (!sp.length) return [s];
  const i = sp.reduce((a, b) => (Math.abs(b - s.length / 2) < Math.abs(a - s.length / 2) ? b : a));
  return [s.slice(0, i), s.slice(i + 1)];
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content;
  const amount = (C.amount || '36.000 $').trim();
  const reason = (C.reason || 'Regelverstoß').trim().slice(0, 32);
  const label = (C.label || 'STRAFE').trim().toUpperCase().slice(0, 12);
  const Df = S.display, Bf = S.body, Cf = S.cond || S.display;
  const paper = S.ink, prn = S.bg; // the slip is the inverse of the background, printed in background ink

  // ---- layout in ticket units
  const safe = ctx.region?.safeH ?? H * 0.86;
  const compact = safe < 1100;
  const TW = compact ? 820 : 680, PX = compact ? 60 : 54, inner = TW - PX * 2;
  const badgeD = compact ? 108 : 122;
  const ls = fitSize([label], Cf.font, Cf.weight, inner - badgeD - 40, compact ? 116 : 150, Cf.ls);
  let y = compact ? 28 : 46;
  const headY = y; y += Math.max(ls * 0.72, badgeD) + (compact ? 14 : 22);
  const ruleY = y; y += compact ? 32 : 36;
  const rows = compact ? [] : [['BELEG-NR.', '0473-B'], ['KATEGORIE', 'REGELVERSTOSS'], ['STATUS', 'FÄLLIG']];
  const rowY = rows.map((_, i) => y + i * 48); y += rows.length * 48 + (rows.length ? 18 : 0);
  const dash1 = y; if (!compact) y += 32;
  const grundY = y; if (!compact) y += 40;
  let rs = fitSize([reason], Df.font, Df.weight, inner, compact ? 64 : 60, Df.ls), rl = [reason];
  if (rs < 46) { rl = split2(reason); rs = fitSize(rl, Df.font, Df.weight, inner, compact ? 64 : 60, Df.ls); }
  const reasonY = y; y += rl.length * rs * 1.08 + (compact ? 18 : 30);
  const perfY = y; y += compact ? 46 : 44;
  const betragY = y; y += compact ? 30 : 76;
  const as = fitSize([amount], Cf.font, Cf.weight, inner - (compact ? 170 : 140), compact ? 196 : 236, Cf.ls);
  const amtCy = y + as * 0.42; y += as * 0.86 + (compact ? 40 : 64);
  const contentEnd = y;
  const barY = y, barH = compact ? 0 : 78; if (!compact) y += barH + 50;
  const TH = y + (compact ? 70 : 24); // includes the torn teeth; in a half, plain paper may run under TikTok's overlay

  // fit: slot + slip (its printed part) inside the safe height, centred
  const slotH = 44;
  const fitH = compact ? contentEnd : TH;
  const k = Math.min(compact ? 1.1 : 1.32, (W * 0.88) / TW, (safe - (compact ? 40 : 140) - slotH) / fitH);
  const tw = TW * k, th = TH * k;
  const slotY = Math.max(compact ? 26 : 60, (safe - fitH * k - slotH * 0.5) / 2 - (compact ? 0 : 10));
  const x0 = (W - tw) / 2;

  // ---- the stage: a slow push on everything
  const cam = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${slotY + th / 2}px`, zIndex: 5 });
  // printer slot: a soft housing, a dark mouth, the slip slides out from under its lip
  const hw = tw + 96 * k;
  const housing = el('div', cam, { position: 'absolute', left: (W - hw) / 2 + 'px', top: slotY - slotH / 2 + 'px', width: hw + 'px', height: slotH + 'px', borderRadius: slotH / 2 + 'px',
    background: rgba(paper, 0.16), boxShadow: `inset 0 0 0 2px ${rgba(paper, 0.22)}`, zIndex: 20, transformOrigin: '50% 50%' });
  const mouth = el('div', housing, { position: 'absolute', left: 30 * k + 'px', right: 30 * k + 'px', top: slotH / 2 - 5 + 'px', height: '10px', borderRadius: '5px', background: rgba(prn, 0.85), boxShadow: `0 0 0 2px ${rgba(paper, 0.22)}` });

  const clip = el('div', cam, { position: 'absolute', left: '0', top: slotY + 'px', width: W + 'px', height: H - slotY + 'px', overflow: 'hidden', zIndex: 10 });
  const shade = el('div', clip, { position: 'absolute', left: x0 + 24 + 'px', top: '0', width: tw - 48 + 'px', height: th + 'px', background: 'rgba(0,0,0,.42)', filter: 'blur(26px)', transformOrigin: '50% 0' });
  const holder = el('div', clip, { position: 'absolute', left: x0 + 'px', top: '0', width: tw + 'px', height: th + 'px', transformOrigin: '50% 0' });

  // torn bottom edge: a zigzag clip
  const teeth = Math.round(TW / 34), zig = [];
  for (let i = 0; i <= teeth * 2; i++) zig.push(`${((TW - TW * i / (teeth * 2))).toFixed(1)}px ${(i % 2 ? TH - 22 : TH).toFixed(1)}px`);
  const ticket = el('div', holder, { position: 'absolute', left: '0', top: '0', width: TW + 'px', height: TH + 'px', background: paper, transformOrigin: '0 0', transform: `scale(${k})`,
    clipPath: `polygon(0 -40px, ${TW}px -40px, ${zig.join(', ')})`, overflow: 'hidden' });
  // the slip is a touch darker where it just left the printer
  el('div', ticket, { position: 'absolute', left: '0', top: '0', width: TW + 'px', height: '90px', background: `linear-gradient(${rgba(prn, 0.16)}, ${rgba(prn, 0)})` });

  const txt = (s, x, yy, { font = Bf.font, weight = Bf.weight, size = 30, ls = Bf.ls, color = prn, align = 'left', w = inner, op = 1 } = {}) => {
    const e = el('div', ticket, { position: 'absolute', left: x + 'px', top: yy + 'px', width: w + 'px', textAlign: align, fontFamily: `"${font}"`, fontWeight: weight, fontSize: size + 'px',
      letterSpacing: ls + 'em', lineHeight: '1', whiteSpace: 'pre', color, opacity: op });
    e.textContent = s;
    return e;
  };
  // header: big condensed label, whistle badge in the corner
  const capH = ls * 0.7, headMid = headY + Math.max(capH, badgeD) / 2;
  txt(label, PX, headMid - ls * 0.5, { font: Cf.font, weight: Cf.weight, size: ls, ls: Cf.ls + 0.02 });
  el('div', ticket, { position: 'absolute', left: PX + 'px', top: ruleY + 'px', width: inner + 'px', height: '7px', background: prn });
  el('div', ticket, { position: 'absolute', left: PX + 'px', top: ruleY + 13 + 'px', width: inner + 'px', height: '2px', background: prn });
  // small print rows: key left, value right, dotted leader between
  for (let i = 0; i < rows.length; i++) {
    const [a, b] = rows[i];
    txt(a, PX, rowY[i], { size: 26, ls: 0.1, op: 0.72 });
    txt(b, PX, rowY[i], { size: 26, ls: 0.06, align: 'right', weight: 700 });
    const l0 = PX + textWidth(a, 26, Bf.font, Bf.weight) * 1.25 + 14, l1 = PX + inner - textWidth(b, 26, Bf.font, 700) * 1.15 - 14;
    if (l1 > l0) el('div', ticket, { position: 'absolute', left: l0 + 'px', top: rowY[i] + 19 + 'px', width: l1 - l0 + 'px', height: '3px',
      backgroundImage: `radial-gradient(circle, ${rgba(prn, 0.45)} 1.4px, transparent 1.6px)`, backgroundSize: '9px 3px' });
  }
  const dashed = yy => el('div', ticket, { position: 'absolute', left: PX + 'px', top: yy + 'px', width: inner + 'px', height: '2px',
    backgroundImage: `linear-gradient(90deg, ${prn} 55%, transparent 55%)`, backgroundSize: '14px 2px', opacity: 0.55 });
  if (!compact) dashed(dash1);
  if (!compact) txt('GRUND', PX, grundY, { size: 24, ls: 0.16, op: 0.62 });
  rl.forEach((line, i) => txt(line, PX, reasonY + i * rs * 1.08, { font: Df.font, weight: Df.weight, size: rs, ls: Df.ls }));
  // perforation: a row of punched holes with half-moon notches at the edges
  const nh = Math.floor((TW - 70) / 26);
  for (let i = 0; i < nh; i++) el('div', ticket, { position: 'absolute', left: (TW - (nh - 1) * 26) / 2 + i * 26 - 5 + 'px', top: perfY + 15 + 'px', width: '10px', height: '10px', borderRadius: '50%', background: prn, opacity: 0.9 });
  for (const nx of [0, TW]) el('div', ticket, { position: 'absolute', left: nx - 20 + 'px', top: perfY + 'px', width: '40px', height: '40px', borderRadius: '50%', background: prn });
  if (!compact) txt('BETRAG', PX, betragY, { size: 24, ls: 0.16, op: 0.62 });
  const amt = txt(amount, PX, amtCy - as * 0.5, { font: Cf.font, weight: Cf.weight, size: as, ls: Cf.ls, align: 'center' });
  // barcode
  if (barH) {
    let bx = PX; const bars = el('div', ticket, { position: 'absolute', left: '0', top: barY + 'px', width: TW + 'px', height: barH + 'px' });
    for (let i = 0; bx < PX + inner - 6; i++) {
      const bw = 3 + Math.floor(rand(i * 7 + 3) * 3) * 3, gap = 4 + Math.floor(rand(i * 11 + 5) * 3) * 3;
      if (bx + bw > PX + inner) break;
      el('div', bars, { position: 'absolute', left: bx + 'px', top: '0', width: bw + 'px', height: barH + 'px', background: prn });
      bx += bw + gap;
    }
  }

  // painted ring around the amount, and the badge, live in the slip's space
  const paint = el('svg', ticket, { position: 'absolute', left: '0', top: '0', width: TW + 'px', height: TH + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${TW} ${TH}` });
  const aw = Math.min(inner, textWidth(amount, as, Cf.font, Cf.weight));
  const ring = new Stroke(paint, loop(TW / 2, amtCy, Math.min(aw / 2 + 58, inner / 2 + 36), as * 0.44 + 28, { turns: 1.14, start: -2.5, seed: 3, jitter: 0.035, tilt: -0.05 }),
    { width: compact ? 16 : 15, color: S.paint, taperIn: 0.04, taperOut: 0.16, wobble: 0.08, seed: 4 });

  // referee whistle in a green disc, drawn simply: chamber, mouthpiece, pea hole, lanyard ring
  const badge = el('div', ticket, { position: 'absolute', left: PX + inner - badgeD + 'px', top: headMid - badgeD / 2 + 'px', width: badgeD + 'px', height: badgeD + 'px', borderRadius: '50%',
    background: S.accent, zIndex: 6, transformOrigin: '50% 50%' });
  const wsv = el('svg', badge, { position: 'absolute', inset: '0', width: '100%', height: '100%' }, { viewBox: '0 0 100 100' });
  const g = el('g', wsv, {}, { transform: 'translate(-2 -4) rotate(-8 50 50)' });
  // flat-topped body: the mouthpiece runs left off the round chamber, an air slot is cut into its top
  el('path', g, {}, { d: 'M20 37 H60 A23 23 0 1 1 37 60 V55 H20 a4 4 0 0 1 -4 -4 V41 a4 4 0 0 1 4 -4 Z', fill: S.onBand });
  el('rect', g, {}, { x: 41, y: 35, width: 9, height: 8, fill: S.accent });
  el('circle', g, {}, { cx: 60, cy: 60, r: 9, fill: 'none', stroke: S.accent, 'stroke-width': 3, opacity: 0.55 });
  el('circle', g, {}, { cx: 85, cy: 43, r: 6, fill: 'none', stroke: S.onBand, 'stroke-width': 4 });
  // three short blasts out of the air slot
  const blasts = [-0.5, 0, 0.5].map(a => {
    const ax = 45.5 + Math.sin(a) * 9, ay = 29 - Math.cos(a) * 1, L = 10;
    return el('path', g, { opacity: 0 }, { d: `M${ax.toFixed(1)} ${ay.toFixed(1)} l${(Math.sin(a) * L).toFixed(1)} ${(-Math.cos(a) * L).toFixed(1)}`, stroke: S.onBand, 'stroke-width': 4.5, 'stroke-linecap': 'round', fill: 'none' });
  });

  // ---- timing (compresses for short moments)
  const s = clamp((d - 0.3) / 2.3, 0.7, 1);
  const F0 = 0.2, F1 = F0 + 0.8 * s, N = 7;
  const tBadge = F1 - 0.04, R0 = F1 + 0.1, R1 = R0 + 0.42 * s;
  const feed = t => {
    const x = seg(t, F0, F1) * N, i = Math.min(N - 1, Math.floor(x)), f = x - i;
    return (i + ease.outCubic(clamp(f / 0.6))) / N; // the printer advances in short pushes
  };
  const yStart = -th - 12, yEnd = 4;
  badge.style.transform = 'scale(0)';

  return {
    sounds: [{ t: tBadge + 0.2, s: 'whistle' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [W / 2, slotY + th * 0.4]);
      cam.style.transform = `scale(${1 + 0.035 * ease.inOutCubic(seg(t, 0.2, d))})`;
      // slot opens out from the centre
      const so = ease.outQuart(seg(t, 0.06, 0.32));
      housing.style.transform = `scaleX(${0.2 + 0.8 * so})`;
      housing.style.opacity = clamp(so * 2);
      // the feed, then a little hang-swing as the slip settles
      const dt = t - F1;
      const settle = dt > 0 ? Math.exp(-6 * dt) * Math.sin(2 * Math.PI * 2.6 * dt) * 10 : 0;
      const yy = lerp(yStart, yEnd, feed(t)) + settle;
      const sw = dt > 0 ? Math.exp(-3.6 * dt) * Math.sin(2 * Math.PI * 1.3 * dt) * 1.3 : 0;
      holder.style.transform = `translateY(${yy}px) rotate(${sw}deg)`;
      shade.style.transform = `translateY(${yy + 26}px) rotate(${sw}deg)`;
      shade.style.opacity = 0.9;
      // whistle badge: pops, overshoots, a short blow-wiggle
      const bt = t - tBadge, bp = spring(bt, 3.2, 0.42);
      const wig = bt > 0.18 ? Math.exp(-7 * (bt - 0.18)) * Math.sin((bt - 0.18) * 2 * Math.PI * 5) * 9 : 0;
      badge.style.transform = `scale(${Math.max(0, bp)}) rotate(${(1 - clamp(bp)) * -40 + wig}deg)`;
      blasts.forEach((b, i) => {
        const q = seg(bt, 0.2 + i * 0.03, 0.38 + i * 0.03);
        b.style.opacity = q > 0 && bt < 0.9 ? clamp(q * 3) * (1 - seg(bt, 0.6, 0.9)) : 0;
        b.style.transform = `translate(0, ${-ease.outCubic(q) * 5}px)`;
      });
      // the ring
      ring.draw(ease.inOutCubic(seg(t, R0, R1)));
      const pulse = Math.sin(clamp(seg(t, R0 + 0.12, R1 + 0.1)) * Math.PI);
      amt.style.transform = `scale(${1 + pulse * 0.035})`;
    },
  };
}
