// Multiplier: the small amount rises out of a mask on a one-unit sliver, an arc draws up and over to the right,
// the ×N badge spins onto the arc, and the big amount grows out of the arrow tip while N unit slices stack
// into a tall bar behind it, faster and faster, like compound growth.
import { el, stage } from '/engine/src/util.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads display + body; the condensed face drives every measurement here
await Promise.all(Object.values(STYLES).map(s => document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`).catch(() => {})));

// "50.000 €" -> 50000, "2,5 Mio. €" -> 2500000; null if there is no number
const amount = s => {
  const m = String(s).match(/(\d[\d.,]*)\s*(mrd|milliard|bn|mio|million|m\b|tsd|tausend|k\b)?/i);
  if (!m) return null;
  let n = m[1].replace(/[.,]$/, '');
  n = /,\d{1,2}$/.test(n) || (/,/.test(n) && !/,\d{3}/.test(n)) ? n.replace(/\./g, '').replace(',', '.') : n.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.');
  const v = parseFloat(n), u = (m[2] || '').toLowerCase();
  const mul = /^(mrd|milliard|bn)/.test(u) ? 1e9 : /^(mio|million|m)/.test(u) ? 1e6 : /^(tsd|tausend|k)/.test(u) ? 1e3 : 1;
  return isFinite(v) && v > 0 ? v * mul : null;
};
// "x40", "40x", "40-fach" -> "×40"; anything else stays as written
const factorText = s => {
  const t = String(s).trim();
  const m = t.match(/^[×x*]?\s*(\d[\d.,]*)\s*(?:[×x]|-?fach)?$/i);
  return m ? '×' + m[1] : t;
};
const factorNum = s => { const m = String(s).match(/(\d[\d.,]*)/); return m ? parseFloat(m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.')) : null; };
// "2 Mio. €" -> number "2", unit ["MIO.", "€"]; anything without a leading number stays whole
const splitAmt = s => {
  const m = s.match(/^([+\-–]?\d[\d.,]*)\s*(.*)$/);
  if (!m || !m[2]) return { num: s, unit: [] };
  const w = m[2].split(/\s+/).filter(Boolean);
  return { num: m[1], unit: w.length <= 1 ? w : [w.slice(0, -1).join(' '), w[w.length - 1]] };
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const F = S.cond, B = S.body;
  const fromS = String(C.from || '50.000 €').trim().toUpperCase();
  const toS = String(C.to || '2 Mio. €').trim().toUpperCase();
  const label = String(C.label || '').trim();

  // the factor: as given, else worked out from the two amounts
  let fac = String(C.factor || '').trim();
  const a0 = amount(fromS), a1 = amount(toS);
  if (!fac && a0 && a1 && a1 / a0 > 1.05) {
    const r = a1 / a0;
    fac = r >= 10 ? '×' + Math.round(r).toLocaleString('de-DE') : '×' + (Math.round(r * 10) / 10).toLocaleString('de-DE');
  }
  fac = fac ? factorText(fac) : '';
  const N = factorNum(fac) || (a0 && a1 && a1 / a0 > 1 ? a1 / a0 : 10);
  const n = clamp(Math.round(N), 2, 40);

  // cond-face metrics: baseline offset in a line-height:1 box, and cap height
  const mc = document.createElement('canvas').getContext('2d');
  mc.font = `${F.weight} 100px "${F.font}"`;
  const mm = mc.measureText('H0');
  const cap = (mm.actualBoundingBoxAscent || 70) / 100;
  const fa = (mm.fontBoundingBoxAscent || 90) / 100, fd = (mm.fontBoundingBoxDescent || 30) / 100;
  const baseOff = size => ((1 - fa - fd) / 2 + fa) * size; // top of a lineHeight:1 box -> baseline
  const tw = (s, size, ls = F.ls) => textWidth(s, size, F.font, F.weight) + s.length * ls * size;

  // ---- geometry: big amount right of centre, small amount left, bars stand on one baseline
  const m = 64, cxL = W * 0.235, cxR = W * 0.62;
  const { num, unit } = splitAmt(toS);
  const uSize = s => (unit.length > 1 ? s * 0.455 : s * 0.5);
  const toW = s => tw(num, s) + (unit.length ? s * 0.07 + Math.max(...unit.map(u => tw(u, uSize(s)))) : 0);
  // text stays clear of TikTok's button strip on the right (~120 px)
  const tS = Math.min(540, safe * 0.36, (2 * (W - 120 - cxR) / Math.max(1, toW(100))) * 100);
  const fS = Math.max(44, Math.min(clamp(tS * 0.36, 56, 124), ((2 * (cxL - m) - 10) / Math.max(1, tw(fromS, 100))) * 100));
  const lS = clamp(tS * 0.12, 44, 62);
  const mV = Math.max(28, safe * 0.05);
  const tCap = tS * cap, fCap = fS * cap;
  const g1 = Math.max(22, tS * 0.12), lGap = Math.max(26, tS * 0.12);
  const lBlock = label ? lGap + lS * 1.05 : 0;
  const Ht = clamp(safe - 2 * mV - tCap - g1 - lBlock, 140, 740);
  const G = tCap + g1 + Ht + lBlock;
  const y0 = mV + Math.max(0, (safe - 2 * mV - G) / 2);
  const toBase = y0 + tCap, barTop = toBase + g1, base = barTop + Ht;

  const sh = Ht / n, gp = sh > 16 ? 4 : sh > 8 ? 3 : sh > 4 ? 2 : 1;
  const sliver = Math.max(6, Ht / N - gp);
  const bwR = clamp(toW(tS) * 0.82, 240, 420), bwL = clamp(tw(fromS, fS) * 0.62, 130, 230);
  const fBase = base - sliver - Math.max(18, fS * 0.22);

  // one group: a slow push across the hold keeps it alive
  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${(y0 + base) / 2}px` });
  const svg = el('svg', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 4, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });

  // ---- bars: one sliver = one unit; the tall bar is N of them
  const bars = el('div', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2 });
  const fromBar = el('div', bars, { position: 'absolute', left: cxL - bwL / 2 + 'px', width: bwL + 'px', top: base - sliver + 'px', height: sliver + 'px', background: S.muted, transformOrigin: '50% 100%' });
  const slices = Array.from({ length: n }, (_, i) => el('div', bars, { position: 'absolute', left: cxR - bwR / 2 + 'px', width: bwR + 'px', top: base - (i + 1) * sh + gp + 'px', height: sh - gp + 'px',
    background: S.accent, transformOrigin: '50% 100%' }));

  // ---- lines: baseline, a dashed "one unit" level, the arc and its chevron
  const sw = Math.max(5, tS * 0.02);
  const rule = el('line', svg, {}, { x1: m, y1: base + 1.5, x2: W - m, y2: base + 1.5, stroke: S.ink, 'stroke-width': 3 });
  const ux0 = cxL + bwL / 2 + 16, ux1 = cxR - bwR / 2 - 16, uy = base - sliver;
  const unitLine = el('line', svg, {}, { x1: ux0, y1: uy, x2: ux0, y2: uy, stroke: S.muted, 'stroke-width': 2, 'stroke-dasharray': '6 9' });
  const toLeft = cxR - toW(tS) / 2;
  const P0 = [cxL, fBase - fCap - Math.max(22, fS * 0.3)], P1 = [toLeft - Math.max(26, tS * 0.1), toBase - tCap / 2];
  // rises straight off the small amount, then rolls over into the big one
  const C1 = [P0[0], lerp(P0[1], P1[1], 0.62)], C2 = [P0[0], P1[1]];
  const q = u => [0, 1].map(k => (1 - u) ** 3 * P0[k] + 3 * (1 - u) ** 2 * u * C1[k] + 3 * (1 - u) * u * u * C2[k] + u ** 3 * P1[k]);
  let arcL = 0;
  for (let i = 1, p = P0; i <= 60; i++) { const r = q(i / 60); arcL += Math.hypot(r[0] - p[0], r[1] - p[1]); p = r; }
  const arc = el('path', svg, {}, { d: `M ${P0[0]} ${P0[1]} C ${C1[0]} ${C1[1]} ${C2[0]} ${C2[1]} ${P1[0]} ${P1[1]}`, stroke: S.ink, 'stroke-width': sw, 'stroke-linecap': 'round', fill: 'none', 'stroke-dasharray': `${arcL} ${arcL}` });
  const hw = Math.max(16, tS * 0.065), headL = hw * Math.SQRT2 * 2;
  const head = el('path', svg, {}, { d: `M ${P1[0] - hw} ${P1[1] - hw} L ${P1[0]} ${P1[1]} L ${P1[0] - hw} ${P1[1] + hw}`, stroke: S.ink, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', 'stroke-dasharray': `${headL} ${headL}` });

  // ---- small amount: rises out of a mask that sits on its own baseline
  const fMask = el('div', group, { position: 'absolute', left: cxL - (cxL - m) + 'px', width: 2 * (cxL - m) + 'px', top: fBase - fCap - fS * 0.12 + 'px', height: fCap + fS * 0.16 + 'px', overflow: 'hidden', zIndex: 6 });
  const fText = el('div', fMask, { font: `${F.weight} ${fS}px "${F.font}"`, position: 'absolute', left: '0', width: '100%', textAlign: 'center', lineHeight: '1', whiteSpace: 'pre',
    top: fCap + fS * 0.12 - baseOff(fS) + 'px', letterSpacing: F.ls + 'em', color: S.ink });
  fText.textContent = fromS;

  // ---- big amount: number rolls up on an odometer, unit stacked on its cap height; the block grows from the arrow tip
  const toBox = el('div', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 8, transformOrigin: `${P1[0]}px ${P1[1]}px` });
  const toClip = el('div', toBox, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', clipPath: `inset(${toBase - tCap - tS * 0.06}px 0 ${H - toBase - tS * 0.05}px 0)` });
  const odo = new Odometer(toClip, num, { size: tS, family: F.font, weight: F.weight, color: S.ink, ls: F.ls, z: 1 });
  const odoY = toBase + 0.78 * odo.lh - ((odo.lh - (fa + fd) * tS) / 2 + fa * tS);
  const us = uSize(tS), ux = toLeft + odo.w + tS * 0.07;
  unit.forEach((u, i) => {
    const capU = us * cap;
    const ub = unit.length > 1 ? toBase - tCap + capU + i * (tCap - capU) : toBase - tCap + capU;
    el('div', toClip, { font: `${F.weight} ${us}px "${F.font}"`, position: 'absolute', left: ux + 'px', top: ub - baseOff(us) + 'px', lineHeight: '1', whiteSpace: 'pre', letterSpacing: F.ls + 'em', color: S.ink }).textContent = u;
  });

  // ---- factor badge: ink disc (pill if the text is long) on the arc's knee, knocked out of the line by a bg ring
  let K = q(0.5);
  // sits on the rise, a little above half-way, never touching the big amount
  for (let u = 0, best = 1e9; u <= 1; u += 0.01) { const r = q(u), e = Math.abs(r[1] - lerp(P0[1], P1[1], 0.52)); if (e < best) { best = e; K = r; } }
  let badge = null, bW = 0, bH = 0;
  if (fac) {
    bH = clamp(tS * 0.42, 96, 210);
    let bS = bH * 0.56;
    const ft = tw(fac, bS, 0.02);
    bW = Math.max(bH, ft + bH * 0.5);
    if (bW > bH * 2.6) { bS *= (bH * 2.6 - bH * 0.5) / ft; bW = bH * 2.6; }
    badge = el('div', group, { position: 'absolute', left: K[0] - bW / 2 + 'px', top: K[1] - bH / 2 + 'px', width: bW + 'px', height: bH + 'px', zIndex: 9,
      borderRadius: bH / 2 + 'px', background: S.ink, boxShadow: `0 0 0 ${Math.max(8, sw * 1.6)}px ${S.bg}` });
    el('div', badge, { font: `${F.weight} ${bS}px "${F.font}"`, position: 'absolute', left: '0', width: bW + 'px', textAlign: 'center', lineHeight: '1', whiteSpace: 'pre',
      top: bH / 2 + (bS * cap) / 2 - baseOff(bS) + 'px', letterSpacing: '0.02em', color: S.bg }).textContent = fac;
  }

  // ---- label: under the baseline, rising out of a mask
  let lMask = null, lText = null;
  if (label) {
    lMask = el('div', group, { position: 'absolute', left: m + 'px', width: W - 2 * m + 'px', top: base + lGap - lS * 0.1 + 'px', height: lS * 1.3 + 'px', overflow: 'hidden', zIndex: 6 });
    lText = el('div', lMask, { font: `${B.weight} ${lS}px "${B.font}"`, position: 'absolute', left: '0', top: lS * 0.1 + 'px', width: '100%', textAlign: 'center', lineHeight: '1.1', whiteSpace: 'nowrap',
      letterSpacing: B.ls + 'em', color: S.muted });
    lText.textContent = label;
  }

  // timeline: one shape, compressed for short moments; the result always holds ≥ 0.6 s before the exit
  const f = clamp((d - 0.85) / 1.5, 0.62, 1.05);
  const at = x => x * f;
  const tRule = at(0.12), tFrom = at(0.2), tArc0 = at(0.42), tArc1 = at(0.78), tBadge = at(0.6), tTo = at(0.76), tSt0 = at(0.62), tSt1 = at(1.24), tLab = at(1.08);

  return {
    sounds: [...(fac ? [{ t: tBadge, s: 'pop' }] : []), { t: tTo + 0.62 * f, s: /[€$£]|EUR/.test(toS) ? 'coins' : 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      group.style.transform = `scale(${1 + 0.028 * ease.inOutCubic(seg(t, at(0.9), d))})`;

      const rp = ease.inOutQuart(seg(t, tRule, tRule + 0.4 * f));
      rule.setAttribute('x2', lerp(m, W - m, rp));
      rule.style.opacity = rp > 0.001 ? 1 : 0;

      // small amount + its sliver
      const fr = ease.outQuart(seg(t, tFrom, tFrom + 0.36 * f));
      fText.style.transform = `translateY(${(1 - fr) * (fCap + fS * 0.2)}px)`;
      const sp0 = ease.outCubic(seg(t, tFrom + 0.04, tFrom + 0.24 * f));
      fromBar.style.transform = `scaleY(${sp0})`;
      fromBar.style.opacity = sp0 > 0.001 ? 1 : 0;
      const ul = ease.inOutCubic(seg(t, at(0.4), at(0.4) + 0.5 * f));
      unitLine.setAttribute('x2', lerp(ux0, ux1, ul));
      unitLine.style.opacity = ul > 0.001 ? 0.8 : 0;

      // the arc, then its chevron
      const ap = ease.inOutCubic(seg(t, tArc0, tArc1));
      arc.setAttribute('stroke-dashoffset', arcL * (1 - ap));
      arc.style.opacity = ap > 0.001 ? 1 : 0;
      const hp = ease.outCubic(seg(t, tArc1 - 0.04, tArc1 + 0.12));
      head.setAttribute('stroke-dashoffset', headL * (1 - hp));
      head.style.opacity = hp > 0.001 ? 1 : 0;

      // slices stack ever faster (sqrt spacing): growth that compounds
      slices.forEach((s, i) => {
        const s0 = lerp(tSt0, tSt1, Math.sqrt(i / n));
        const p = ease.outCubic(seg(t, s0, s0 + 0.1));
        s.style.transform = `scaleY(${p})`;
        s.style.opacity = p > 0.001 ? 1 : 0;
      });

      // badge spins in on a spring
      if (badge) {
        const b = spring(t - tBadge, 2.1, 0.55);
        badge.style.transform = `rotate(${(1 - b) * -220}deg) scale(${clamp(b, 0, 1.25)})`;
        badge.style.opacity = t > tBadge ? 1 : 0;
      }

      // big amount grows out of the arrow tip and the digits roll
      const g = spring(t - tTo, 2.0, 0.62);
      toBox.style.transform = `scale(${0.18 + 0.82 * g})`;
      toBox.style.opacity = clamp((t - tTo) / 0.06);
      odo.frame(seg(t, tTo, tTo + 0.62 * f), toLeft + odo.w / 2, odoY);

      if (lText) {
        const lr = ease.outQuart(seg(t, tLab, tLab + 0.36 * f));
        lText.style.transform = `translateY(${(1 - lr) * lS * 1.3}px)`;
      }
    },
  };
}
