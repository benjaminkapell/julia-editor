// Price drop: the old price gets a painted slash and is shoved up into the corner; the new price
// falls in from above, lands with a squash and a heavy bounce, and kicks up a spray of coins.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { Stroke } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');
let uid = 0;

// "€4.50" -> € (small, raised) 4 (big) . (small) 50 (small, raised); text without digits stays whole
function parts(str) {
  const m = str.match(/^(\D*?)(\d[\d,.\s'’]*?)([.,]\d{1,2})?(\D*)$/);
  if (!m) return [{ t: str, k: 'big' }];
  const [, pre, int, dec, suf] = m, out = [];
  if (pre.trim()) out.push({ t: pre.trim(), k: 'pre' });
  out.push({ t: int.trim(), k: 'big' });
  if (dec) out.push({ t: dec[0], k: 'sep' }, { t: dec.slice(1), k: 'cents' });
  if (suf.trim()) out.push({ t: suf.trim(), k: /^[^\w/]{1,3}$/.test(suf.trim()) ? 'pre' : 'suf' });
  return out;
}
const REL = { big: 1, pre: 0.5, sep: 0.5, cents: 0.5, suf: 0.34 };

const lum = hex => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0.5;
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const oldTxt = (C.old || '').trim() || '€12', newTxt = (C.new || '').trim() || '€4.50';
  const labelTxt = (C.label || '').trim(), badgeTxt = (C.badge || '').trim().replace(/^-/, '−');
  const F = S.display.font, FW = S.display.weight, LS = S.display.ls, SC = S.display.scale || 1;

  // font metrics: digit height and where the baseline sits in a line-height:1 box
  mc.font = `${FW} 100px "${F}"`;
  const m0 = mc.measureText('0'), mh = mc.measureText('Hg');
  const CAP = m0.actualBoundingBoxAscent / 100;
  const BASE = ((100 - (mh.fontBoundingBoxAscent + mh.fontBoundingBoxDescent)) / 2 + mh.fontBoundingBoxAscent) / 100;

  const layout = (str, size) => {
    const P = parts(str), gl = [];
    let x = 0;
    P.forEach((p, i) => {
      const sz = size * REL[p.k];
      const raised = p.k === 'pre' || p.k === 'cents';
      if (i && (p.k === 'suf' || P[i - 1].k === 'pre' || p.k === 'pre')) x += size * 0.035;
      mc.font = `${FW} ${sz}px "${F}"`;
      const xs = [...Array(p.t.length + 1)].map((_, j) => mc.measureText(p.t.slice(0, j)).width + j * LS * sz);
      for (let j = 0; j < p.t.length; j++) gl.push({ ch: p.t[j], x: x + xs[j], w: xs[j + 1] - xs[j], sz, dy: raised ? -CAP * (size - sz) : 0 });
      x += xs[p.t.length];
    });
    const w = x - LS * size;
    gl.forEach(g => (g.x -= w / 2));
    return { gl, w, size, cap: CAP * size };
  };
  const fit = (str, maxW, maxSize) => Math.min(maxSize, (maxW / layout(str, 100).w) * 100);

  // a price block: local origin = baseline centre, so scale / squash happen on the "floor"
  const build = (parent, L, color, z, masked) => {
    const ox = L.w / 2 + L.size * 0.4, oy = L.size * 1.15;
    const root = el('div', parent, { position: 'absolute', left: '0', top: '0', width: L.w + L.size * 0.8 + 'px', height: L.size * 1.5 + 'px', zIndex: z, transformOrigin: `${ox}px ${oy}px`, willChange: 'transform' });
    for (const g of L.gl) {
      const pad = g.sz * 0.25;
      const box = el('div', root, { position: 'absolute', left: ox + g.x - pad + 'px', top: oy + g.dy - g.sz * 1.05 + 'px', width: g.w + pad * 2 + 'px', height: g.sz * 1.32 + 'px', overflow: masked ? 'hidden' : 'visible' });
      g.span = el('span', box, { position: 'absolute', left: pad + 'px', top: g.sz * 1.05 - g.sz * BASE + 'px', font: `${FW} ${g.sz}px "${F}"`, lineHeight: '1', whiteSpace: 'pre', color });
      g.span.textContent = g.ch;
    }
    return { root, ox, oy, ...L };
  };

  const content = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${H * 0.5}px` });

  // --- layout: struck price top-left, new price centre, label under it on the same left edge.
  // The badge tucks into the pocket under raised cents, else takes the free top-right slot.
  // Sized from the shorter side, then the whole block is centred in the safe area (full or half).
  const safe = Math.min(H, ctx.region?.safeH || H);
  const pocket = /[.,]\d{1,2}\D*$/.test(newTxt) && /\d/.test(newTxt);
  const geom = s => {
    const newL = layout(newTxt, fit(newTxt, 940, 520 * s * SC));
    const oldL = layout(oldTxt, fit(oldTxt, 880, 380 * s * SC));
    const left = Math.max(70, W / 2 - newL.w / 2 + newL.size * 0.02), right = W / 2 + newL.w / 2;
    const oldK = Math.min(0.62, (205 * s * SC) / oldL.size);
    const R = 140 * s, bxMax = W - R * 1.15 - 30 * s, rowOff = newL.cap + 175 * s; // struck price centre, above the baseline
    const slot = pocket ? 'pocket' : left + oldL.w * oldK + R * 2.4 < W - 30 * s ? 'top' : 'low';
    const labelSize = Math.max(44, 60 * s);
    const top = rowOff + Math.max(oldL.cap * oldK * 0.62, badgeTxt && slot === 'top' ? R * 1.1 : 0);
    const bot = Math.max(labelTxt ? 135 * s + labelSize * 0.6 : 0, badgeTxt && slot !== 'top' ? (slot === 'pocket' ? R * 0.38 : R * 1.2) + R * 1.1 : 0);
    return { s, newL, oldL, left, right, oldK, R, bxMax, rowOff, slot, labelSize, top, bot };
  };
  let G = geom(Math.min(1, Math.min(W, H * 0.9) / 1080));
  for (let i = 0; i < 3 && G.top + G.bot > safe * 0.86; i++) G = geom(G.s * (safe * 0.86) / (G.top + G.bot));
  const { s, newL, oldL, left, right, oldK, R, bxMax, labelSize } = G;
  const newBase = Math.min(H * 0.6, (safe + G.top - G.bot) / 2);
  const rowY = newBase - G.rowOff; // visual centre of the struck price at rest
  const oldFrom = { x: W / 2, y: safe * 0.5 + oldL.cap / 2 };
  const oldTo = { x: left + (oldL.w * oldK) / 2, y: rowY + (oldL.cap * oldK) / 2 };
  const bAt = G.slot === 'pocket' ? { x: Math.min(bxMax, right - R * 0.7), y: newBase + R * 0.38 }
    : G.slot === 'top' ? { x: bxMax, y: rowY }
    : { x: bxMax, y: newBase + R * 1.2 };
  const low = bAt.y > rowY;
  const labelW = labelTxt ? textWidth(labelTxt, labelSize, S.body.font, S.body.weight) + labelTxt.length * S.body.ls * labelSize : 0;
  // label hangs off the price's left edge unless it would run into a low badge, then it centres
  const labelX = !badgeTxt || !low || left + labelW < bAt.x - R * 1.15 ? left + labelW / 2 : W / 2;

  // --- timeline (compresses for short moments, springs keep their natural speed) -------------
  const k = clamp((d - 0.75) / 1.65, 0.62, 1.12), kd = Math.max(0.75, k);
  const tOld = 0.1 * k, tStrike = 0.5 * k, dStrike = 0.2 * kd;
  const tMove = 0.74 * k, dMove = 0.4 * kd;
  const FALL = 0.24, tFall = 0.9 * k, ti = tFall + FALL;
  const tLabel = ti + 0.12, tBadge = ti + 0.22 * kd;

  // --- old price + its slash ----------------------------------------------------------------
  const oldP = build(content, oldL, S.muted, 22, true); // stays on top while the new price falls past it
  const oSvg = el('svg', oldP.root, { position: 'absolute', left: '0', top: '0', width: oldP.ox * 2 + 'px', height: oldP.oy * 2 + 'px', overflow: 'visible' }, { viewBox: `0 0 ${oldP.ox * 2} ${oldP.oy * 2}` });
  const e = oldL.size * 0.08, c = oldL.cap;
  const strike = new Stroke(oSvg, [[oldP.ox - oldL.w / 2 - e, oldP.oy - c * 0.2], [oldP.ox, oldP.oy - c * 0.56], [oldP.ox + oldL.w / 2 + e, oldP.oy - c * 0.84]],
    { width: oldL.size * 0.1, color: S.paint, taperIn: 0.05, taperOut: 0.3, wobble: 0.06, seed: 3 });

  // --- new price, with a vertical motion-blur filter for the fall --------------------------
  const newP = build(content, newL, S.accent, 20, false);
  const fid = `pd-blur-${++uid}`;
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.assign(defs.style, { position: 'absolute', width: '0', height: '0' });
  defs.innerHTML = `<filter id="${fid}" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="0 0"/></filter>`;
  content.appendChild(defs);
  const blurNode = defs.querySelector('feGaussianBlur');


  // coins of light: tossed up from behind the landed price, flipping as they arc back down
  const NC = 18;
  const coins = Array.from({ length: NC }, (_, i) => {
    const f = (i + 0.5) / NC * 2 - 1; // -1..1 across the price
    const size = (24 + 22 * rand(i * 2.3 + 1)) * s;
    const node = el('div', content, { position: 'absolute', left: '0', top: '0', width: size + 'px', height: size + 'px', borderRadius: '50%', zIndex: 6, background: S.accent });
    // a thin inset rim in the background colour makes a dot read as a coin
    if (i % 3 !== 1) el('div', node, { position: 'absolute', inset: size * 0.2 + 'px', borderRadius: '50%', border: `${Math.max(2, size * 0.07)}px solid ${S.bg}`, opacity: 0.45 });
    const fx = f + (rand(i * 7.3) - 0.5) * 0.12;
    return {
      node, size, x0: fx * newL.w * 0.42, y0: -newL.cap * (0.25 + 0.5 * rand(i * 6.1)),
      vx: (fx * 620 + (rand(i * 3.1 + 9) - 0.5) * 260) * s, vy: -(1500 + 1100 * rand(i * 5.7 + 4)) * s,
      spin: 10 + 12 * rand(i * 1.3), ph: rand(i * 9.1) * 6, delay: rand(i * 4.4) * 0.06, life: 0.6 + 0.25 * rand(i * 1.9),
    };
  });

  const label = labelTxt ? new KineticText(content, [{ at: 0, text: labelTxt, dur: 0.45 }], {
    family: S.body.font, weight: S.body.weight, size: labelSize, ls: S.body.ls, color: S.ink, x: labelX, y: newBase + 135 * s, z: 20, stagger: 0.012 }) : null;

  // --- badge sticker ------------------------------------------------------------------------
  let badge = null;
  if (badgeTxt) {
    const ink = [S.bg, S.ink, S.onBand].sort((a, b) => contrast(b, S.accent2) - contrast(a, S.accent2))[0];
    const root = el('div', content, { position: 'absolute', left: bAt.x - R * 1.2 + 'px', top: bAt.y - R * 1.2 + 'px', width: R * 2.4 + 'px', height: R * 2.4 + 'px', zIndex: 25, transformOrigin: '50% 50%' });
    const svg = el('svg', root, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', overflow: 'visible' }, { viewBox: `${-R * 1.2} ${-R * 1.2} ${R * 2.4} ${R * 2.4}` });
    // scalloped seal edge
    let dPath = '';
    for (let i = 0; i <= 192; i++) {
      const a = (i / 192) * Math.PI * 2, r = R * (1 + 0.04 * Math.cos(a * 18));
      dPath += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
    }
    el('path', svg, {}, { d: dPath + 'Z', fill: S.accent2 });
    el('circle', svg, {}, { cx: 0, cy: 0, r: R * 0.8, fill: 'none', stroke: ink, 'stroke-width': Math.max(2, 3 * s), opacity: 0.35 });
    // "-60%" stays one line; "save €400" becomes a small "save" over a big "€400"
    const words = badgeTxt.split(/\s+/), lines = words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : [badgeTxt];
    const wOf = (str, size) => (mc.font = `${FW} ${size}px "${F}"`, mc.measureText(str).width + str.length * LS * size);
    const big = Math.min(R * (lines.length > 1 ? 0.5 : 0.62) * SC, (R * 1.3 / Math.max(1, wOf(lines[lines.length - 1], 100))) * 100);
    const small = Math.min(big * 0.62, (R * 1.1 / Math.max(1, wOf(lines[0], 100))) * 100);
    const txt = el('div', root, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      fontFamily: `"${F}"`, fontWeight: FW, letterSpacing: LS + 'em', color: ink, whiteSpace: 'nowrap', lineHeight: '0.95' });
    lines.forEach((ln, i) => { el('div', txt, { fontSize: (lines.length > 1 && !i ? small : big) + 'px' }).textContent = ln; });
    badge = root;
  }

  // landing: one contact, then decaying hops; squash on every contact, stretch with speed
  const TC = 0.05, P = 0.25, A = 150 * s, LAM = 5.2;
  const hop = u => (u < TC ? 0 : A * Math.exp(-LAM * (u - TC)) * Math.abs(Math.sin((Math.PI * (u - TC)) / P)));
  const pulse = x => (x < 0 ? 0 : (x / 0.03) * Math.exp(1 - x / 0.03));
  const startY = -80 * s;

  return {
    sounds: [{ t: ti, s: 'money-drop' }, ...(badge ? [{ t: Math.max(tBadge, ti + 0.25), s: 'pop' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const u = t - ti;

      // whole frame: a thud on impact, then a slow push while it holds
      const thud = u > 0 ? 12 * s * Math.exp(-u * 11) * Math.sin(u * Math.PI * 2 * 6.5) : 0;
      const push = 1 + 0.025 * ease.inOutCubic(seg(t, ti, d));
      content.style.transform = `translateY(${thud}px) scale(${push})`;

      // old price: rises out of a mask, gets slashed, flinches, then is shoved up-left
      oldL.gl.forEach((g, i) => {
        const q = ease.outExpo(seg(t, tOld + i * 0.045, tOld + i * 0.045 + 0.42 * kd));
        g.span.style.transform = `translateY(${(1 - q) * g.sz * 1.1}px)`;
      });
      const sp = ease.outCubic(seg(t, tStrike, tStrike + dStrike));
      strike.draw(sp);
      const ks = t - (tStrike + dStrike * 0.55);
      const flinch = ks > 0 ? Math.exp(-ks * 9) * Math.sin(ks * Math.PI * 2 * 3.2) : 0;
      const mx = ease.inOutQuint(seg(t, tMove, tMove + dMove)), my = ease.inOutCubic(seg(t, tMove, tMove + dMove * 0.9));
      const ox = lerp(oldFrom.x, oldTo.x, mx), oy = lerp(oldFrom.y, oldTo.y, my) + flinch * 14 * s;
      const osc = lerp(1, oldK, mx) * (1 + 0.04 * (1 - ease.outCubic(seg(t, tOld, tOld + 0.6))));
      oldP.root.style.transform = `translate(${ox - oldP.ox}px, ${oy - oldP.oy}px) rotate(${-2.5 * flinch - 3 * mx}deg) scale(${osc})`;
      oldP.root.style.opacity = 1 - 0.18 * mx;

      // new price: falls (stretched, motion-blurred), squashes, hops, settles
      let y, sx = 1, sy = 1, rot = 0, blur = 0;
      if (t < ti) {
        const p = seg(t, tFall, ti), v = (2 * p * (newBase - startY)) / FALL;
        y = lerp(startY, newBase, p * p);
        const st = 0.16 * clamp(v / 7000);
        sy = 1 + st; sx = 1 - st * 0.55; rot = -5 * (1 - p * 0.4);
        blur = Math.min(16, v / 500) * s;
      } else {
        const h = hop(u), v = (hop(u + 0.004) - hop(u - 0.004)) / 0.008;
        y = newBase - h;
        let sq = 0;
        for (let n = 0; n < 4; n++) sq += 0.2 * Math.exp(-LAM * n * P) * pulse(u - (n ? TC + n * P - 0.01 : 0));
        const st = 0.09 * clamp(Math.abs(v) / 2500);
        sy = 1 - sq + st; sx = 1 + sq * 0.5 - st * 0.5;
        rot = -3 * Math.exp(-6 * u) * Math.cos(u * Math.PI * 2 * 2.2);
      }
      newP.root.style.display = t < tFall ? 'none' : '';
      newP.root.style.transform = `translate(${W / 2 - newP.ox}px, ${y - newP.oy}px) rotate(${rot}deg) scale(${sx}, ${sy})`;
      blurNode.setAttribute('stdDeviation', `0 ${blur.toFixed(2)}`);
      newP.root.style.filter = blur > 0.3 ? `url(#${fid})` : 'none';

      // coins: plain ballistic arcs, popping in at full size and shrinking away at the end
      for (const co of coins) {
        const q = u - co.delay;
        if (q <= 0 || q > co.life) { co.node.style.display = 'none'; continue; }
        const f = q / co.life, g = 5600 * s;
        const x = W / 2 + co.x0 + co.vx * q, yy = newBase + co.y0 + co.vy * q + 0.5 * g * q * q;
        const sc = f < 0.08 ? ease.outBack(f / 0.08) : 1 - ease.inQuart((f - 0.08) / 0.92);
        const flip = 0.2 + 0.8 * Math.abs(Math.cos(co.spin * q + co.ph));
        co.node.style.display = '';
        co.node.style.transform = `translate(${x - co.size / 2}px, ${yy - co.size / 2}px) scale(${sc * flip}, ${sc})`;
      }

      label?.frame(t - tLabel);

      if (badge) {
        const b = spring(t - tBadge, 2.3, 0.5);
        const idle = Math.sin((t - tBadge) * 2.4) * 1.6 * seg(t, tBadge + 0.4, tBadge + 0.9);
        badge.style.display = t < tBadge ? 'none' : '';
        badge.style.transform = `rotate(${-12 + (1 - b) * 75 + idle}deg) scale(${Math.max(0, b)})`;
      }
    },
  };
}
