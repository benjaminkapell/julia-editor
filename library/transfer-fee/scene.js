// Transfer card: two club tiles slide in, an arrow draws from one to the other, the fee rolls up
// on an odometer in condensed digits (unit stacked beside it), and a slanted stamp hits the corner.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads display + body; the condensed face drives every measurement here
await Promise.all(Object.values(STYLES).map(s => document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`).catch(() => {})));

const lum = hex => {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
// broadcast-style club code: "RB Leipzig" -> RBL, "SSC Neapel" -> SSC, "Hertha" -> HER
const code = name => {
  const w = name.split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
  return w.map(x => (/^[A-ZÄÖÜ0-9]{2,4}$/.test(x) ? x : x[0])).join('').toUpperCase().slice(0, 3);
};
// "12 Mio. €" -> number "12", unit ["MIO.", "€"]; anything without a leading number stays whole
const splitFee = fee => {
  const m = fee.match(/^([\d][\d.,]*)\s*(.*)$/);
  if (!m || !m[2]) return { num: fee, unit: [] };
  const words = m[2].split(/\s+/).filter(Boolean);
  const unit = words.length <= 1 ? words : [words.slice(0, -1).join(' '), words[words.length - 1]];
  return { num: m[1], unit };
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const F = S.cond, D = S.display;
  const tw = (s, size) => textWidth(s, size, F.font, F.weight) + s.length * F.ls * size;
  const from = String(C.from || 'RB Leipzig').trim(), to = String(C.to || 'SSC Neapel').trim();
  const fee = String(C.fee || '12 Mio. €').trim().toUpperCase();
  const stampTxt = String(C.stamp || 'TRANSFER').trim().toUpperCase().slice(0, 14);
  // crests always sit on the light plate, so dark and coloured logos stay readable in every look
  const dark = lum(S.bg) < 0.5;
  const plate = dark ? S.ink : S.bg, plateInk = dark ? S.bg : S.ink;

  // ---- fee block geometry at number size n: big number, unit stacked to its right on the cap height
  const { num, unit } = splitFee(fee);
  const uSize = n => (unit.length > 1 ? n * 0.455 : n * 0.5);
  const feeW = n => tw(num, n) + (unit.length ? n * 0.07 + Math.max(...unit.map(u => tw(u, uSize(n)))) : 0);
  const numMax = Math.min(560, (900 / Math.max(1, feeW(100))) * 100);

  // ---- club names: one line if it reads big enough, else two
  let names = [from, to], nameSize = fitSize(names, F.font, F.weight, 400, 74, F.ls);
  if (nameSize < 54) {
    names = names.map(n => wrap(n, 62, F.font, F.weight, 400));
    nameSize = fitSize(names.flatMap(n => n.split('\n')), F.font, F.weight, 400, 62, F.ls);
  }
  const nLines = Math.max(...names.map(n => n.split('\n').length));

  // ---- one scale k for the stack, found so everything fits the TikTok-safe height (min sizes respected)
  const margin = Math.max(30, safe * 0.05);
  const geo = k => {
    const T = 350 * k, nameS = Math.max(46, nameSize * k), numS = numMax * Math.max(k, 0.45);
    const stampS = Math.max(46, Math.min(120, numS * 0.27));
    const g = { T, nameS, numS, stampS, gapName: Math.max(10, 30 * k), gapFee: Math.max(22, 96 * k ** 1.5), nameBlock: nLines * nameS * 0.95 };
    g.stampH = stampS * 0.78 + stampS * 0.5;
    // short stages (halves) tuck the stamp higher onto the fee, so the tiles and the fee keep their size
    g.drop = lerp(0.55, 0.8, clamp((k - 0.4) / 0.6));
    g.G = T + g.gapName + g.nameBlock + g.gapFee + numS * 0.7 + g.stampH * (g.drop + 0.32);
    return g;
  };
  let k = 1;
  while (k > 0.3 && geo(k).G > safe - 2 * margin) k -= 0.01;
  const { T, nameS, numS, stampS, gapName, gapFee, nameBlock, stampH, drop, G } = geo(k);
  const y0 = Math.max(margin * 0.5, (safe - G) / 2 - safe * 0.01);
  const rowY = y0 + T / 2;
  const gapX = Math.max(170, 230 * k);
  const cxL = W / 2 - T / 2 - gapX / 2, cxR = W / 2 + T / 2 + gapX / 2;
  // names never wider than their column (small halves), never under 40 px
  const nameLS = Math.max(F.ls, 0.03);
  const nameFit = Math.max(40, Math.min(nameS, fitSize(names.flatMap(n => n.split('\n')), F.font, F.weight, T + gapX * 0.9 - 16, nameS, nameLS)));
  const nameTop = y0 + T + gapName;
  const feeBase = nameTop + nameBlock + gapFee + numS * 0.7;

  // everything lives in one group, so the stamp hit can shake it and a slow push keeps the hold alive
  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${(y0 + feeBase) / 2}px` });

  // full-width hairline the tiles and the arrow sit on (the broadcast grid)
  const svg = el('svg', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const rule = el('line', svg, {}, { x1: 0, y1: rowY, x2: W, y2: rowY, stroke: S.ink, 'stroke-width': 2, opacity: 0.16 });

  const tile = (img, name, cx, dir) => {
    const box = el('div', group, { position: 'absolute', left: cx - T / 2 + 'px', top: rowY - T / 2 + 'px', width: T + 'px', height: T + 'px', zIndex: 10, borderRadius: T * 0.13 + 'px', background: plate, overflow: 'hidden',
      boxShadow: dark ? '0 18px 50px rgba(0,0,0,.35)' : '0 0 0 2px rgba(0,0,0,.07), 0 18px 44px rgba(0,0,0,.13)' });
    if (img) {
      const i = img.cloneNode();
      Object.assign(i.style, { position: 'absolute', left: T * 0.15 + 'px', top: T * 0.15 + 'px', width: T * 0.7 + 'px', height: T * 0.7 + 'px', objectFit: 'contain', display: 'block' });
      box.appendChild(i);
    } else {
      const c = code(name) || '—';
      const s = Math.min(T * 0.44, (T * 0.7 / Math.max(1, textWidth(c, 100, D.font, D.weight))) * 100);
      // (font shorthand resets line-height, so it goes first)
      el('div', box, { font: `${D.weight} ${s}px "${D.font}"`, position: 'absolute', left: '0', top: '0', width: T + 'px', height: T + 'px', lineHeight: T + 'px', textAlign: 'center',
        letterSpacing: D.ls + 'em', color: plateInk }).textContent = c;
      // a short green foot marks the fallback as a designed tile, not a missing image
      el('div', box, { position: 'absolute', left: T * 0.38 + 'px', bottom: T * 0.13 + 'px', width: T * 0.24 + 'px', height: Math.max(5, T * 0.025) + 'px', background: S.accent, borderRadius: '4px' });
    }
    const maskW = T + gapX * 0.9, maskH = nameBlock + nameS * 0.3;
    const mask = el('div', group, { position: 'absolute', left: cx - maskW / 2 + 'px', top: nameTop - nameS * 0.12 + 'px', width: maskW + 'px', height: maskH + 'px', overflow: 'hidden', zIndex: 10 });
    const label = el('div', mask, { font: `${F.weight} ${nameFit}px "${F.font}"`, position: 'absolute', left: '0', top: '0', width: maskW + 'px', textAlign: 'center', whiteSpace: 'pre', lineHeight: 0.95,
      letterSpacing: nameLS + 'em', color: S.ink });
    label.textContent = name.toUpperCase();
    return { box, label, dir, maskH };
  };
  const A = tile(ctx.assets.image('fromLogo'), names[0], cxL, -1);
  const B = tile(ctx.assets.image('toLogo'), names[1], cxR, 1);

  // the arrow: a heavy line that draws across the gap, then the chevron snaps on
  const sw = Math.max(8, 14 * k), hw = Math.max(18, 30 * k);
  const ax0 = cxL + T / 2 + gapX * 0.17, ax1 = cxR - T / 2 - gapX * 0.17;
  const shaft = el('path', svg, {}, { d: `M ${ax0} ${rowY} L ${ax1 - sw * 0.4} ${rowY}`, stroke: S.ink, 'stroke-width': sw, 'stroke-linecap': 'round', fill: 'none' });
  const head = el('path', svg, {}, { d: `M ${ax1 - hw} ${rowY - hw} L ${ax1} ${rowY} L ${ax1 - hw} ${rowY + hw}`, stroke: S.ink, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' });
  const shaftL = ax1 - sw * 0.4 - ax0, headL = hw * Math.SQRT2 * 2;
  shaft.setAttribute('stroke-dasharray', `${shaftL} ${shaftL}`);
  head.setAttribute('stroke-dasharray', `${headL} ${headL}`);

  // the fee: number + unit rise out of a baseline mask while the digits spin up
  const fw = feeW(numS), fx0 = W / 2 - fw / 2;
  const feeClip = el('div', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 12,
    // tight to the cap height, so rolling digits are cut cleanly instead of peeking above and below
    clipPath: `inset(${feeBase - numS * 0.76}px 0 ${H - feeBase - numS * 0.05}px 0)` });
  const odo = new Odometer(feeClip, num, { size: numS, family: F.font, weight: F.weight, color: S.ink, ls: F.ls, z: 1 });
  const us = uSize(numS), capN = numS * 0.7;
  const ux = fx0 + odo.w + numS * 0.07;
  const units = unit.map((u, i) => {
    // two lines share the number's cap height; one line sits on the baseline
    const base = unit.length > 1 ? feeBase - capN + us * 0.7 + i * (capN - us * 0.7) : feeBase;
    const e = el('div', feeClip, { font: `${F.weight} ${us}px "${F.font}"`, position: 'absolute', left: ux + 'px', top: base - us * 0.86 + 'px', whiteSpace: 'pre', lineHeight: 'normal',
      letterSpacing: F.ls + 'em', color: S.ink });
    e.textContent = u;
    return e;
  });

  // the stamp: solid accent plate, inset hairline, condensed caps, slanted
  const sLS = 0.09;
  const sTW = textWidth(stampTxt, stampS, F.font, F.weight) + stampTxt.length * sLS * stampS;
  const padX = stampS * 0.42;
  const sw2 = sTW + padX * 2, sh2 = stampH;
  const rot = -7;
  // tucked under the fee, right-aligned to it and just kissing the baseline; clear of TikTok's button strip
  const scx = Math.min(W - 130 - sw2 / 2, fx0 + fw - sw2 * 0.5 + numS * 0.04), scy = feeBase + sh2 * drop;
  const stamp = el('div', group, { position: 'absolute', left: scx - sw2 / 2 + 'px', top: scy - sh2 / 2 + 'px', width: sw2 + 'px', height: sh2 + 'px', zIndex: 20,
    background: S.accent, borderRadius: stampS * 0.08 + 'px', boxShadow: '0 12px 34px rgba(0,0,0,.3)' });
  el('div', stamp, { position: 'absolute', inset: Math.max(6, stampS * 0.1) + 'px', border: `${Math.max(2, stampS * 0.035)}px solid ${S.onBand}`, borderRadius: stampS * 0.04 + 'px', opacity: 0.55 });
  el('div', stamp, { font: `${F.weight} ${stampS}px "${F.font}"`, position: 'absolute', left: '0', top: '0', width: sw2 + 'px', height: sh2 + 'px', lineHeight: sh2 + 'px', textAlign: 'center', paddingLeft: sLS * stampS + 'px', paddingTop: stampS * 0.06 + 'px', boxSizing: 'border-box',
    letterSpacing: sLS + 'em', color: S.onBand, whiteSpace: 'nowrap' }).textContent = stampTxt;
  const ring = el('div', group, { position: 'absolute', left: scx - sw2 / 2 + 'px', top: scy - sh2 / 2 + 'px', width: sw2 + 'px', height: sh2 + 'px', zIndex: 19,
    border: `${Math.max(3, stampS * 0.05)}px solid ${S.accent}`, borderRadius: stampS * 0.08 + 'px', boxSizing: 'border-box' });

  // timeline: one shape, compressed for short moments; the stamp always holds ≥ 0.7 s before the exit
  const f = clamp((d - 1.0) / 1.6, 0.62, 1.05);
  const at = x => x * f;
  const tA = at(0.12), tB = at(0.2), tArr0 = at(0.48), tArr1 = at(0.8), tFee = at(0.7), tImp = at(1.62);

  return {
    sounds: [{ t: tFee + 0.4 * f, s: 'coins' }, { t: tImp, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // impact shake (decays in ~0.25 s) plus a slow push across the whole moment
      const di = t - tImp, sh = di > 0 ? Math.exp(-di * 13) : 0;
      const gx = Math.sin(di * 71) * sh * 11 * k, gy = Math.cos(di * 53) * sh * 8 * k;
      const push = 1 + 0.03 * ease.inOutCubic(seg(t, 0.2, d));
      group.style.transform = `translate(${gx}px, ${gy}px) scale(${push})`;

      const rp = ease.inOutQuart(seg(t, 0.1, at(0.6)));
      rule.setAttribute('x1', W / 2 - rp * W / 2); rule.setAttribute('x2', W / 2 + rp * W / 2);

      for (const [Tl, t0] of [[A, tA], [B, tB]]) {
        const sp = spring(t - t0, 2.3, 0.72);
        const bump = Tl === B && t > tArr1 ? Math.sin((t - tArr1) * 20) * Math.exp(-(t - tArr1) * 9) : 0;
        const sc = lerp(0.86, 1, clamp(sp, 0, 1.2)) * (1 + 0.06 * bump);
        Tl.box.style.transform = `translateX(${(1 - sp) * Tl.dir * 240}px) scale(${sc})`;
        Tl.box.style.opacity = clamp((t - t0) / 0.12);
        const np = ease.outQuart(seg(t, t0 + at(0.2), t0 + at(0.2) + 0.34 * f));
        Tl.label.style.transform = `translateY(${(1 - np) * Tl.maskH * 1.05}px)`;
      }

      const ap = ease.inOutCubic(seg(t, tArr0, tArr1));
      shaft.setAttribute('stroke-dashoffset', shaftL * (1 - ap));
      shaft.style.opacity = ap > 0.001 ? 1 : 0;
      const hp = ease.outCubic(seg(t, tArr1 - 0.05, tArr1 + 0.12));
      head.setAttribute('stroke-dashoffset', headL * (1 - hp));
      head.style.opacity = hp > 0.001 ? 1 : 0;

      const fr = ease.outQuart(seg(t, tFee, tFee + 0.36 * f));
      odo.frame(seg(t, tFee, tFee + 0.85 * f), fx0 + odo.w / 2, feeBase + (1 - fr) * numS * 0.95, { opacity: fr > 0 ? 1 : 0 });
      units.forEach((u, i) => {
        const ur = ease.outQuart(seg(t, tFee + 0.1 * f + i * 0.06, tFee + 0.46 * f + i * 0.06));
        u.style.transform = `translateY(${(1 - ur) * numS * 0.95}px)`;
      });

      // stamp: drops from big and tilted, lands with a short squash
      const q = seg(t, tImp - 0.14, tImp);
      const settle = di > 0 ? 1 - 0.07 * Math.sin(di * 38) * Math.exp(-di * 11) : 1;
      stamp.style.opacity = t < tImp - 0.14 ? 0 : clamp(q * 3);
      stamp.style.transform = `rotate(${lerp(rot - 9, rot, ease.inCubic(q))}deg) scale(${lerp(2.3, 1, ease.inCubic(q)) * settle})`;
      const rr = clamp(di / 0.42);
      ring.style.opacity = di > 0 && rr < 1 ? 0.75 * (1 - rr) : 0;
      ring.style.transform = `rotate(${rot}deg) scale(${1 + 0.3 * ease.outCubic(rr)}, ${1 + 0.8 * ease.outCubic(rr)})`;
    },
  };
}
