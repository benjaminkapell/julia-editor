// Penalty-shootout tracker: a broadcast bug on a hairline grid. The kicks resolve one by one,
// alternating rows (accent dot + net flash for a goal, struck-out ring for a miss). A focus ring
// walks the slots; the decisive kick is held back for a beat, then the winning row lights up.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, clamp, lerp } from '/engine/src/kit.js';

await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mctx = document.createElement('canvas').getContext('2d');
function metrics(family, weight, size) {
  mctx.font = `${weight} ${size}px "${family}"`;
  const m = mctx.measureText('H0');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
}
const measure = (s, family, weight, size, ls = 0) => { mctx.font = `${weight} ${size}px "${family}"`; return mctx.measureText(s).width + s.length * ls * size; };
const mix = (a, b, p) => (p <= 0 ? a : p >= 1 ? b : `color-mix(in srgb, ${b} ${(p * 100).toFixed(1)}%, ${a})`);
const parseKicks = s => [...String(s || '').toLowerCase()].filter(c => /[xo10✓✗+\-]/.test(c)).map(c => /[x1✓+]/.test(c)).slice(0, 8);

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const up = s => String(s || '').trim().toUpperCase();
  const names = [up(C.home) || 'BRASILIEN', up(C.away) || 'DEUTSCHLAND'].map(s => s.slice(0, 14));
  let kicks = [parseKicks(C.homeKicks), parseKicks(C.awayKicks)];
  if (!kicks[0].length && !kicks[1].length) kicks = [[1, 1, 1, 1, 1], [1, 1, 1, 1, 0]].map(r => r.map(Boolean));
  const goals = kicks.map(r => r.filter(Boolean).length);
  const winner = goals[0] === goals[1] ? -1 : goals[0] > goals[1] ? 0 : 1, loser = winner < 0 ? -1 : 1 - winner;
  const first = C.first === 'away' ? 1 : 0;
  // result: "5:4 i.E." -> big score + small suffix; empty = counted from the kicks
  const res = String(C.result ?? '').trim() || `${Math.max(...goals)}:${Math.min(...goals)} i.E.`;
  const rm = res.match(/^(\S*\d\S*)\s*(.*)$/);
  const resMain = rm ? rm[1] : res, resTail = rm ? rm[2] : '';
  const label = up(C.label ?? 'OLYMPIA-FINALE · RIO 2016');

  // kick order: alternate, the side that kicked first opens every round
  const cols = Math.max(5, kicks[0].length, kicks[1].length);
  const order = [];
  for (let c = 0; c < cols; c++) for (const r of [first, 1 - first]) if (c < kicks[r].length) order.push({ r, c, goal: kicks[r][c] });
  const F = order.length - 1;
  // the losing side's decisive miss: its last miss
  let L = -1;
  if (loser >= 0) for (let i = 0; i <= F; i++) if (order[i].r === loser && !order[i].goal) L = i;
  const slowL = L >= 0 && L >= F - 1;

  // ---------- grid ----------
  const safeH = Math.min(H, (ctx.region && ctx.region.safeH) || H * 0.86);
  // full screen: each team gets a name line with a running tally, markers big on their own line underneath.
  // a half (~850 px): one compact line per team, markers right of the name
  const stacked = H > 1200;
  const uh = stacked ? 1 : clamp(Math.min(H / 900, (safeH - 60) / 520), 0.66, 1.3);
  const BW = 968, x0 = (W - BW) / 2, x1 = x0 + BW;
  const nameH = stacked ? 156 : 0, markH = 196;
  const headH = stacked ? 0 : 64 * uh, rowH = stacked ? nameH + markH : 158 * uh, gapS = (stacked ? 34 : 26) * uh, stripH = (stacked ? 150 : 112) * uh;
  const total = headH + rowH * 2 + gapS + stripH;
  const top = (stacked ? Math.min(H * 0.45, safeH - total / 2 - 40) : Math.min(H * 0.5, safeH - total / 2 - 18)) - total / 2;
  const rowY = [top + headH, top + headH + rowH];
  const hair = Math.max(1.5, 2 * uh);
  const pitch = stacked ? BW / cols : Math.min(100, (BW * 0.5) / cols);
  const mx0 = x1 - pitch * cols; // marker block (right, inline layout)
  const R = stacked ? Math.min(74, pitch * 0.34) : Math.min(pitch * 0.37, rowH * 0.29);
  const slotX = c => stacked ? x0 + R + 4 + c * (BW - 2 * R - 8) / Math.max(1, cols - 1) : mx0 + pitch * (c + 0.5);
  const slotY = r => stacked ? rowY[r] + nameH + markH / 2 - 14 : rowY[r] + rowH / 2;
  const nameCY = r => stacked ? rowY[r] + nameH / 2 + 8 : rowY[r] + rowH / 2;
  const chipW = (stacked ? 30 : 26) * uh, chipGap = (stacked ? 30 : 26) * uh;
  const tallyW = stacked ? 120 : 0;
  const nameX = x0 + chipW + chipGap, nameMax = stacked ? x1 - tallyW - nameX - 30 : mx0 - nameX - 26;
  const cond = S.cond || { font: 'Bebas Neue', weight: 400, ls: 0.01 };
  const nls = 0.03;
  const nSize = fitSize(names, cond.font, cond.weight, nameMax, stacked ? 150 : 118 * uh, nls);
  const nm = metrics(cond.font, cond.weight, nSize);
  const rule = mix(S.bg, S.ink, 0.24), soft = mix(S.bg, S.ink, 0.07);
  const chipCol = [S.accent2 || S.accent, S.muted];

  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${top + total / 2}px` });
  const box = (style, parent = board) => el('div', parent, Object.assign({ position: 'absolute' }, style));
  const textAt = (parent, family, weight, size, baseline, style = {}) => {
    const m = metrics(family, weight, size);
    return box(Object.assign({ top: baseline - ((size - (m.asc + m.desc)) / 2 + m.asc) + 'px', lineHeight: size + 'px', whiteSpace: 'nowrap', fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px' }, style), parent);
  };

  // winning row band (under everything)
  const band = winner >= 0 ? box({ left: x0 + 'px', top: rowY[winner] + hair + 'px', width: BW + 'px', height: rowH - hair * 2 + 'px', background: S.accent, borderRadius: 8 * uh + 'px', transformOrigin: '0 50%', zIndex: 1 }) : null;

  // column numbers
  const hm = metrics(cond.font, cond.weight, 44 * Math.max(1, uh));
  const heads = Array.from({ length: stacked ? 0 : cols }, (_, c) => {
    const h = textAt(board, cond.font, cond.weight, 44 * Math.max(1, uh), top + headH / 2 + hm.cap / 2 - 4 * uh, { left: slotX(c) - pitch / 2 + 'px', width: pitch + 'px', textAlign: 'center', color: S.muted, letterSpacing: '0.04em', zIndex: 3 });
    h.textContent = c + 1;
    return h;
  });
  const rules = [rowY[0], rowY[1], rowY[1] + rowH].map(y => box({ left: x0 + 'px', top: y - hair / 2 + 'px', width: BW + 'px', height: hair + 'px', background: rule, transformOrigin: '0 50%', zIndex: 2 }));

  const rows = names.map((name, r) => {
    const y = rowY[r], cy = nameCY(r), mh = stacked ? nameH : rowH, my = cy - mh / 2;
    const chip = box({ left: x0 + 'px', top: cy - chipW / 2 + 'px', width: chipW + 'px', height: chipW + 'px', borderRadius: chipW * 0.18 + 'px', background: chipCol[r], zIndex: 3 });
    const mask = box({ left: nameX + 'px', top: my + 'px', width: nameMax + 30 + 'px', height: mh + 'px', overflow: 'hidden', zIndex: 3 });
    const lab = textAt(mask, cond.font, cond.weight, nSize, mh / 2 + nm.cap / 2, { left: '0', letterSpacing: nls + 'em', color: S.ink });
    lab.textContent = name;
    // running tally (stacked only): the goal count ticks up as each goal lands
    let tally = null, tdig = null;
    if (stacked) {
      tally = box({ left: x1 - tallyW + 'px', top: my + 'px', width: tallyW + 'px', height: mh + 'px', overflow: 'hidden', zIndex: 3 });
      tdig = textAt(tally, cond.font, cond.weight, nSize, mh / 2 + nm.cap / 2, { right: '0', color: S.ink, fontVariantNumeric: 'tabular-nums' });
      tdig.textContent = '0';
    }
    return { chip, lab, tally, tdig };
  });

  // ---------- markers (one SVG) ----------
  const svg = el('svg', board, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 2 }, { viewBox: `0 0 ${W} ${H}` });
  const sw = Math.max(2, 3 * uh);
  const circ = 2 * Math.PI * R, sk = R * 0.95, skLen = Math.hypot(2 * sk, 2 * sk);
  const slots = [0, 1].map(r => Array.from({ length: cols }, (_, c) => {
    const g = el('g', svg, {}, { transform: `translate(${slotX(c)} ${slotY(r)})` });
    const base = el('circle', g, { fill: 'none', stroke: rule, strokeWidth: hair * 1.25 }, { r: R, cx: 0, cy: 0 });
    const ripple = el('circle', g, { fill: 'none', stroke: S.accent, display: 'none' }, { r: R, cx: 0, cy: 0 });
    const dotG = el('g', g, { display: 'none' });
    const dot = el('circle', dotG, { fill: S.accent }, { r: R, cx: 0, cy: 0 });
    // net mesh: diamond lines clipped to the dot by hand (chords)
    const mesh = el('g', dotG, { stroke: S.bg, strokeWidth: Math.max(1.2, 1.8 * uh), fill: 'none' });
    const step = R / 2.6, rr = R * 0.9;
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
      for (let o = -rr + step / 2; o < rr; o += step) {
        const h = Math.sqrt(rr * rr - o * o);
        el('line', mesh, {}, { x1: o * nx - h * dx, y1: o * ny - h * dy, x2: o * nx + h * dx, y2: o * ny + h * dy });
      }
    }
    const ring = el('circle', g, { fill: 'none', strokeLinecap: 'round', display: 'none' }, { r: R, cx: 0, cy: 0, transform: 'rotate(-90)', 'stroke-dasharray': circ });
    const strike = el('line', g, { strokeLinecap: 'round', display: 'none' }, { x1: -sk, y1: sk, x2: sk, y2: -sk, 'stroke-dasharray': skLen });
    return { g, base, ripple, dotG, dot, mesh, ring, strike, r, c, kick: null };
  }));
  const cursor = el('circle', svg, { fill: 'none', stroke: S.ink, display: 'none' }, { r: R * 1.3, cx: 0, cy: 0 });

  // ---------- footer strip: label left, result slides in right ----------
  const sy = rowY[1] + rowH + gapS;
  const strip = box({ left: x0 + 'px', top: sy + 'px', width: BW + 'px', height: stripH + 'px', background: soft, borderRadius: 8 * uh + 'px', overflow: 'hidden', zIndex: 3 });
  const pad = 34 * uh;
  const rSize = (stacked ? 124 : 92) * uh, tSize = Math.max(44, (stacked ? 54 : 46) * uh);
  const rmet = metrics(cond.font, cond.weight, rSize);
  const rBase = stripH / 2 + rmet.cap / 2;
  const mainW = measure(resMain, cond.font, cond.weight, rSize, 0.02), tailW = resTail ? measure(resTail, S.body.font, S.body.weight, tSize, 0) : 0;
  const resW = mainW + (resTail ? 14 * uh + tailW : 0);
  const resBox = box({ left: BW - pad - resW + 'px', top: '0', width: resW + 'px', height: stripH + 'px' }, strip);
  const rMain = textAt(resBox, cond.font, cond.weight, rSize, rBase, { left: '0', letterSpacing: '0.02em', color: S.ink, fontVariantNumeric: 'tabular-nums' });
  rMain.textContent = resMain;
  if (resTail) textAt(resBox, S.body.font, S.body.weight, tSize, rBase, { left: mainW + 14 * uh + 'px', color: S.muted, letterSpacing: '0' }).textContent = resTail;
  const lMax = BW - pad * 2 - resW - 30 * uh;
  const lSize = Math.max(40, Math.min((stacked ? 66 : 58) * uh, fitSize([label], cond.font, cond.weight, lMax, (stacked ? 66 : 58) * uh, 0.07)));
  const lmet = metrics(cond.font, cond.weight, lSize);
  const lText = textAt(strip, cond.font, cond.weight, lSize, stripH / 2 + lmet.cap / 2, { left: pad + 'px', letterSpacing: '0.07em', color: S.muted });
  lText.textContent = label;

  // ---------- timeline (compresses for short moments) ----------
  const k = clamp((d - 0.45) / 3.3, 0.68, 1.12), T = x => x * k;
  const tK0 = T(0.56);
  const nReg = order.length - 1 - (slowL && L !== F ? 1 : 0);
  const dt = Math.min(T(0.105), T(0.95) / Math.max(1, nReg - 1));
  let cur = tK0;
  order.forEach((o, i) => {
    if (i > 0) cur += i === F ? (slowL && L === F - 1 ? T(0.8) : T(0.55)) : (slowL && i === L) ? T(0.28) : dt;
    o.t = cur;
    o.slow = slowL && i === L;
    o.decisive = i === L;
    slots[o.r][o.c].kick = o;
  });
  const tF = order[F].t;
  const tLit = tF + (order[F].goal ? T(0.08) : T(0.42));
  const tRes = tLit + T(0.16);

  const showE = (e, on) => { const v = on ? '' : 'none'; if (e.style.display !== v) e.style.display = v; };

  return {
    sounds: [...(L >= 0 ? [{ t: order[L].t, s: 'thud' }] : []), { t: tLit, s: 'whistle' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      board.style.transform = `scale(${1 + 0.02 * ease.inOutCubic(seg(t, T(0.3), d))})`;

      // build
      rules.forEach((e, i) => { e.style.transform = `scaleX(${ease.inOutQuart(seg(t, T(0.12) + i * 0.05, T(0.5) + i * 0.05))})`; });
      heads.forEach((h, c) => {
        const p = ease.outCubic(seg(t, T(0.3) + c * 0.03, T(0.55) + c * 0.03));
        h.style.opacity = p; h.style.transform = `translateY(${(1 - p) * 18}px)`;
      });
      const lit = winner < 0 ? 0 : ease.inOutCubic(seg(t, tLit + T(0.08), tLit + T(0.38)));
      const dim = loser < 0 ? 0 : ease.outCubic(seg(t, tLit, tLit + T(0.5)));
      if (band) band.style.transform = `scaleX(${ease.inOutQuart(seg(t, tLit, tLit + T(0.42)))})`;

      rows.forEach((Rw, r) => {
        const a = seg(t, T(0.2) + r * 0.07, T(0.56) + r * 0.07);
        Rw.chip.style.transform = `scale(${ease.outBack(clamp(a * 1.3), 1.8)})`;
        Rw.lab.style.transform = `translateY(${(1 - ease.outQuart(a)) * rowH * 0.9}px)`;
        const win = r === winner, lose = r === loser;
        Rw.lab.style.color = win ? mix(S.ink, S.onBand, lit) : lose ? mix(S.ink, S.muted, dim) : S.ink;
        Rw.chip.style.background = win ? mix(chipCol[r], S.onBand, lit) : lose ? mix(chipCol[r], S.muted, dim * 0.6) : chipCol[r];
        if (Rw.tdig) {
          let n = 0, tc = -1;
          for (const o of order) if (o.r === r && o.goal && o.t <= t) { n++; tc = o.t; }
          if (Rw.tdig.textContent !== String(n)) Rw.tdig.textContent = n;
          const q = tc < 0 ? ease.outQuart(a) : ease.outCubic(seg(t, tc, tc + 0.16));
          Rw.tdig.style.transform = `translateY(${(1 - q) * nSize * 0.7}px)`;
          Rw.tdig.style.color = win ? mix(S.ink, S.onBand, lit) : lose ? mix(S.ink, S.muted, dim) : S.ink;
        }
      });

      // markers
      for (const row of slots) for (const s of row) {
        const win = s.r === winner, lose = s.r === loser;
        const pin = ease.outBack(seg(t, T(0.32) + s.c * 0.035 + s.r * 0.05, T(0.6) + s.c * 0.035 + s.r * 0.05), 1.6);
        const o = s.kick, p = o ? t - o.t : -1;
        s.base.style.stroke = win ? mix(rule, S.onBand, lit * 0.5) : rule;
        s.base.style.opacity = o ? 1 - seg(p, 0, 0.08) : 1;
        s.base.setAttribute('r', R * Math.max(0, pin));
        if (!o || p < 0) { showE(s.dotG, false); showE(s.ripple, false); showE(s.ring, false); showE(s.strike, false); continue; }
        if (o.goal) {
          showE(s.dotG, true);
          const big = o === order[F];
          const sc = lerp(0.25, 1, ease.outBack(seg(p, 0, big ? 0.3 : 0.22), big ? 2.6 : 2.1));
          s.dotG.setAttribute('transform', `scale(${sc})`);
          s.dot.style.fill = win ? mix(S.accent, S.onBand, lit) : lose ? mix(S.accent, S.muted, dim) : S.accent;
          s.mesh.style.opacity = 0.55 * (1 - seg(p, 0.06, big ? 0.5 : 0.34));
          const q = seg(p, 0.02, big ? 0.7 : 0.42);
          showE(s.ripple, q > 0 && q < 1);
          s.ripple.setAttribute('r', R * (1 + (big ? 1.5 : 0.75) * ease.outCubic(q)));
          s.ripple.style.opacity = (1 - q) * 0.85;
          s.ripple.style.strokeWidth = sw * (1 - q * 0.6);
          showE(s.ring, false); showE(s.strike, false);
        } else {
          const dr = o.slow ? 0.36 : 0.16, ds = o.slow ? 0.6 : 0.15, s0 = o.slow ? 0.3 : 0.1;
          const q1 = ease.inOutCubic(seg(p, 0, dr)), q2 = ease.inOutCubic(seg(p, s0, s0 + ds));
          const col = o.decisive ? S.ink : mix(S.ink, S.muted, lose ? dim : 0);
          const w = o.decisive ? sw * 1.5 : sw;
          showE(s.ring, true); showE(s.strike, q2 > 0);
          s.ring.style.stroke = col; s.ring.style.strokeWidth = w;
          s.ring.setAttribute('stroke-dashoffset', circ * (1 - q1));
          s.strike.style.stroke = col; s.strike.style.strokeWidth = w;
          s.strike.setAttribute('stroke-dashoffset', skLen * (1 - q2));
          showE(s.dotG, false); showE(s.ripple, false);
        }
      }

      // focus ring: walks to the next kick, holds and tightens before the decisive one
      const next = order.findIndex(o => o.t > t);
      const cIn = seg(t, tK0 - T(0.22), tK0 - T(0.02));
      if (cIn <= 0 || t > tF + 0.3) showE(cursor, false);
      else {
        showE(cursor, true);
        let x, y, rad = 1.32, op = ease.outCubic(cIn), w = sw * 0.8;
        if (next < 0) {
          const q = ease.outCubic(seg(t, tF, tF + 0.3));
          x = slotX(order[F].c); y = slotY(order[F].r); rad = lerp(1.16, 1.9, q); op = 1 - q;
        } else {
          const o = order[next], pv = order[next - 1];
          if (!pv) { x = slotX(o.c); y = slotY(o.r); rad = lerp(2, 1.32, ease.outCubic(cIn)); }
          else {
            const m0 = pv.t + (pv.slow ? T(0.5) : 0.02), m1 = m0 + Math.min(T(0.14), (o.t - m0) * 0.6);
            const mv = ease.inOutCubic(seg(t, m0, m1));
            x = lerp(slotX(pv.c), slotX(o.c), mv); y = lerp(slotY(pv.r), slotY(o.r), mv);
            if (next === F) { rad = lerp(1.32, 1.14, ease.inOutCubic(seg(t, m1, o.t))); w = lerp(sw * 0.8, sw * 1.2, seg(t, m1, o.t)); }
          }
        }
        cursor.setAttribute('cx', x); cursor.setAttribute('cy', y); cursor.setAttribute('r', R * rad);
        cursor.style.opacity = op; cursor.style.strokeWidth = w;
      }

      // strip + result
      const st = ease.inOutQuart(seg(t, T(0.3), T(0.66)));
      strip.style.clipPath = st >= 1 ? 'none' : `inset(0 ${(1 - st) * 100}% 0 0 round ${8 * uh}px)`;
      const lp = ease.outQuart(seg(t, T(0.45), T(0.8)));
      lText.style.transform = `translateY(${(1 - lp) * stripH * 0.8}px)`;
      const rp = ease.outQuart(seg(t, tRes, tRes + T(0.45)));
      resBox.style.transform = `translateX(${(1 - rp) * (resW + pad + 20)}px)`;
      resBox.style.opacity = clamp(rp * 2);
    },
  };
}
