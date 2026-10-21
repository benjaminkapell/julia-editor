// Tennis score bug: a broadcast board wipes on, the set columns roll up game by game (the set winner's
// digit thickens as it lands), the leader gets the accent rail, then the points box ticks over to the live score.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, clamp, lerp } from '/engine/src/kit.js';

// the engine preloads display + body only; the names are set in the condensed face, so wait for it
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mctx = document.createElement('canvas').getContext('2d');
function metrics(family, weight, size) {
  mctx.font = `${weight} ${size}px "${family}"`;
  const m = mctx.measureText('H0');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
}
// top offset for a line box of `size` px so the caps are optically centred on cy
const capTop = (m, size, cy) => cy + m.cap / 2 - ((size - (m.asc + m.desc)) / 2 + m.asc);
const mix = (a, b, p) => `color-mix(in srgb, ${b} ${(clamp(p) * 100).toFixed(1)}%, ${a})`;

const LADDER = ['0', '15', '30', '40', 'AD'];
const ptIdx = s => { s = String(s).trim().toUpperCase(); if (s === 'A' || s === 'AD' || s === 'V') return 4; if (s === '00') return 0; return LADDER.indexOf(s); };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const up = s => String(s || '').trim().toUpperCase();
  const names = [up(C.p1) || 'BERRER', up(C.p2) || 'NADAL'].map(s => s.slice(0, 14));
  const games = (s, def) => (String(s ?? '').trim() ? String(s) : def).split(/[\s,;/]+/).filter(Boolean).map(x => x.replace(/[^0-9]/g, '').slice(0, 2)).filter(Boolean);
  let g1 = games(C.sets1, '0 0'), g2 = games(C.sets2, '6 5');
  const nSets = clamp(Math.max(g1.length, g2.length, 1), 1, 5);
  g1 = Array.from({ length: nSets }, (_, i) => g1[i] ?? '0');
  g2 = Array.from({ length: nSets }, (_, i) => g2[i] ?? '0');
  const server = C.server === 'p1' ? 0 : 1;

  // live points: "15:30" -> target, plus up to two earlier states so the box can tick over
  const pp = String(C.points ?? '').trim().split(/\s*[:\-–/ ]\s*/).filter(Boolean);
  const hasPts = pp.length === 2;
  let states = [];
  if (hasPts) {
    let a = ptIdx(pp[0]), b = ptIdx(pp[1]);
    if (a < 0 || b < 0) states = [[up(pp[0]).slice(0, 3), up(pp[1]).slice(0, 3)]];
    else {
      const path = [[a, b]];
      for (let k = 0; k < 2 && (a > 0 || b > 0); k++) {
        if (a === 4) a = 3; else if (b === 4) b = 3; else if (b >= a) b--; else a--;
        path.unshift([a, b]);
      }
      states = path.map(([x, y]) => [LADDER[x], LADDER[y]]);
    }
  }

  // which sets are done, who won them, who leads
  const done = g1.map((_, i) => {
    if (i < nSets - 1) return true;
    if (hasPts) return false;
    const a = +g1[i], b = +g2[i], m = Math.max(a, b);
    return (m >= 6 && Math.abs(a - b) >= 2) || m === 7;
  });
  const setWin = g1.map((_, i) => (done[i] && +g1[i] !== +g2[i] ? (+g1[i] > +g2[i] ? 0 : 1) : -1));
  const won = [0, 1].map(r => setWin.filter(w => w === r).length);
  const last = nSets - 1;
  const leader = won[0] !== won[1] ? (won[0] > won[1] ? 0 : 1) : +g1[last] !== +g2[last] ? (+g1[last] > +g2[last] ? 0 : 1) : -1;

  // label "MONTE CARLO · NACH 41 MIN" -> tournament left, time right
  const lab = up(C.label ?? 'MONTE CARLO · NACH 41 MIN');
  const parts = lab.split(/\s*[·|•]\s*/).filter(Boolean);
  const labL = parts.length > 1 ? parts.slice(0, -1).join(' · ') : parts[0] || '';
  const labR = parts.length > 1 ? parts[parts.length - 1] : '';
  const mins = +(labR.match(/(\d+)\s*MIN/) || [])[1] || 0;

  // grid: scale with the height we have (a stacked half is ~850 px), stay above TikTok's overlay
  const safeH = Math.min(H, ctx.region?.safeH || H * 0.86);
  const u = clamp(Math.min(H / 880, safeH * 0.9 / 560), 0.6, 1.3);
  const BW = 960, x0 = (W - BW) / 2, x1 = x0 + BW;
  const rowH = 196 * u, tabH = labL || labR ? 86 * u : 0, tabGap = tabH ? 12 * u : 0;
  const PW = hasPts ? Math.min(220, 200 * u) : 0;
  const SW = Math.min(140, 132 * u, (BW * 0.52 - PW) / nSets);
  const railW = 10 * u, padL = 36 * u, hair = Math.max(1.5, 2 * u), rad = 12 * u;
  const total = tabH + tabGap + rowH * 2;
  const top = (H > 1400 ? H * 0.47 : Math.min(H * 0.5, safeH - total / 2 - 20 * u)) - total / 2;
  const by = top + tabH + tabGap; // board top
  const rowY = [by, by + rowH];
  const setX = i => x1 - PW - (nSets - i) * SW;

  const cond = S.cond || { font: 'Bebas Neue', weight: 400, ls: 0.01 };
  const nls = 0.03, ballR = Math.min(18, 15 * u);
  const nameMax = setX(0) - (x0 + railW + padL) - ballR * 2 - 40 * u;
  const nSize = fitSize(names, cond.font, cond.weight, nameMax, 150 * u, nls);
  const nm = metrics(cond.font, cond.weight, nSize);
  const dSize = Math.min(150, 124 * u), dm = metrics(S.display.font, 800, dSize);
  const pSize = Math.min(120, 104 * u), pm = metrics(S.display.font, 800, pSize);
  const card = mix(S.bg, S.ink, 0.09), rule = mix(S.bg, S.ink, 0.2), curCol = mix(S.bg, S.ink, 0.15);

  // a faint tennis court in perspective behind the board: the bug sits on the court like a broadcast frame
  const court = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1, overflow: 'visible', transformOrigin: `50% ${top + total / 2}px` }, { viewBox: `0 0 ${W} ${H}` });
  const L = 23.77, z0 = 9.8, yT = H * 0.1, yB = H * 0.97, sN = 1 / z0, sF = 1 / (L + z0);
  const A = (yB - yT) / (sN - sF), B = 1300 / 10.97 / sN;
  const P = (x, z) => { const s = 1 / (z + z0); return `${(W / 2 + x * B * s).toFixed(1)} ${(yB - A * (sN - s)).toFixed(1)}`; };
  const courtLines = [[[-5.485, 0], [5.485, 0]], [[-5.485, L], [5.485, L]], [[-5.485, 0], [-5.485, L]], [[5.485, 0], [5.485, L]],
    [[-4.115, 0], [-4.115, L]], [[4.115, 0], [4.115, L]], [[-4.115, 5.485], [4.115, 5.485]], [[-4.115, 18.285], [4.115, 18.285]],
    [[0, 5.485], [0, 18.285]], [[0, 0], [0, 0.3]], [[0, L], [0, L - 0.3]]].map(([a, b], i) =>
    el('path', court, {}, { d: `M ${P(...a)} L ${P(...b)}`, fill: 'none', stroke: mix(S.bg, S.ink, 0.13), 'stroke-width': 3, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }));
  const net = el('path', court, {}, { d: `M ${P(-6.4, L / 2)} L ${P(6.4, L / 2)}`, fill: 'none', stroke: mix(S.bg, S.ink, 0.24), 'stroke-width': 5, 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });

  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${top + total / 2}px` });
  const box = (style, parent = board) => el('div', parent, Object.assign({ position: 'absolute' }, style));

  // ---- board card
  const bcard = box({ left: x0 + 'px', top: by + 'px', width: BW + 'px', height: rowH * 2 + 'px', background: card, borderRadius: rad + 'px', overflow: 'hidden' });
  const curBg = box({ left: setX(last) - x0 + 'px', top: '0', width: SW + 'px', height: rowH * 2 + 'px', background: curCol, transformOrigin: '50% 100%' }, bcard);
  if (!hasPts && done[last]) curBg.style.display = 'none';
  const midRule = box({ left: '0', top: rowH - hair / 2 + 'px', width: BW + 'px', height: hair + 'px', background: rule, transformOrigin: '0 50%' }, bcard);
  const colRules = Array.from({ length: nSets }, (_, i) => box({ left: setX(i) - x0 - hair / 2 + 'px', top: rowH * 0.18 + 'px', width: hair + 'px', height: rowH * 1.64 + 'px', background: rule, transformOrigin: '50% 0' }, bcard));
  const rail = box({ left: '0', top: (leader >= 0 ? leader * rowH : 0) + 'px', width: railW + 'px', height: rowH + 'px', background: S.accent, transformOrigin: '50% 50%' }, bcard);
  if (leader < 0) rail.style.display = 'none';

  // a rolling digit cell: a masked stack (blank, 0, 1, … value) that rolls up to the value
  const roller = (parent, x, y, w, h, seq, { size, m, color }) => {
    const mask = box({ left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', overflow: 'hidden' }, parent);
    const stack = box({ left: '0', top: '0', width: w + 'px' }, mask);
    const items = seq.map((v, j) => {
      const it = box({ left: '0', top: j * h + 'px', width: w + 'px', height: h + 'px' }, stack);
      const g = box({ left: '0', width: w + 'px', top: capTop(m, size, h / 2) + 'px', lineHeight: size + 'px', textAlign: 'center', whiteSpace: 'nowrap',
        fontFamily: `"${S.display.font}"`, fontWeight: 800, fontSize: size + 'px', letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color }, it);
      g.textContent = v;
      return g;
    });
    return { mask, stack, items, h, pos: p => { stack.style.transform = `translateY(${(-p * h).toFixed(2)}px)`; } };
  };

  // ---- rows: name, serve ball, set digits
  const rows = names.map((name, r) => {
    const y = rowY[r] - by, cy = y + rowH / 2;
    const mask = box({ left: railW + padL + 'px', top: y + 'px', width: nameMax + ballR * 2 + 60 * u + 'px', height: rowH + 'px', overflow: 'hidden' }, bcard);
    const label = box({ left: '0', top: capTop(nm, nSize, rowH / 2) + 'px', whiteSpace: 'nowrap', lineHeight: nSize + 'px',
      fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: nSize + 'px', letterSpacing: nls + 'em', color: S.ink }, mask);
    label.textContent = name;
    mctx.font = `${cond.weight} ${nSize}px "${cond.font}"`;
    const nw = mctx.measureText(name).width + name.length * nls * nSize;
    // serve ball: accent disc with the seam, beside the server's name
    let ball = null;
    if (r === server) {
      const s = ballR * 2;
      ball = el('svg', bcard, { position: 'absolute', left: railW + padL + nw + 22 * u + 'px', top: cy - ballR + 'px', width: s + 'px', height: s + 'px', overflow: 'visible', transformOrigin: '50% 50%' }, { viewBox: '-10 -10 20 20' });
      el('circle', ball, {}, { cx: 0, cy: 0, r: 10, fill: S.accent });
      el('path', ball, {}, { d: 'M -7.2 -7 C -2.5 -3, -2.5 3, -7.2 7 M 7.2 -7 C 2.5 -3, 2.5 3, 7.2 7', fill: 'none', stroke: S.bg, 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.85 });
    }
    const vals = r ? g2 : g1;
    const cells = vals.map((v, i) => {
      const seq = [' ', ...Array.from({ length: +v + 1 }, (_, k) => String(k))];
      if (String(+v) !== v) seq[seq.length - 1] = v;
      const cell = roller(bcard, setX(i) - x0, y, SW, rowH, seq, { size: dSize, m: dm, color: S.ink });
      const fin = done[i] ? (setWin[i] === r ? 'win' : 'lose') : 'cur';
      return { ...cell, n: seq.length - 1, fin, i };
    });
    return { mask, label, ball, cells };
  });

  // ---- points box: inverted (ink) block at the end of the board, rows tick over
  let pts = null;
  if (hasPts) {
    const pbox = box({ left: BW - PW + 'px', top: '0', width: PW + 'px', height: rowH * 2 + 'px', background: S.ink, transformOrigin: '100% 50%' }, bcard);
    const prule = box({ left: 22 * u + 'px', top: rowH - hair / 2 + 'px', width: PW - 44 * u + 'px', height: hair + 'px', background: S.bg, opacity: 0.18 }, pbox);
    const cols = [0, 1].map(r => {
      // collapse repeats: the stack only holds the values this row actually passes through
      const vals = [' '], at = [];
      states.forEach(st => { if (vals[vals.length - 1] !== st[r]) vals.push(st[r]); at.push(vals.length - 1); });
      const cell = roller(pbox, 0, r * rowH, PW, rowH, vals, { size: pSize * (vals.some(v => v.length > 2) ? 0.8 : 1), m: pm, color: S.bg });
      const flash = box({ left: PW / 2 - 34 * u + 'px', top: (r + 1) * rowH - 30 * u + 'px', width: 68 * u + 'px', height: 7 * u + 'px', borderRadius: 4 * u + 'px', background: S.accent, transformOrigin: '50% 50%' }, pbox);
      return { ...cell, at, flash };
    });
    pts = { pbox, prule, cols };
  }

  // ---- label tab above the board: tournament left, clock + time right
  let tab = null;
  if (tabH) {
    const tb = box({ left: x0 + 'px', top: top + 'px', width: BW + 'px', height: tabH + 'px', overflow: 'hidden' });
    const fill = box({ inset: '0', background: card, borderRadius: rad + 'px' }, tb);
    const lsz = 44, lm = metrics(S.body.font, S.body.weight, lsz);
    const rsz = Math.min(70, 64 * u), rm = metrics(cond.font, cond.weight, rsz);
    const inner = box({ inset: '0' }, tb);
    const lt = box({ left: padL + railW + 'px', top: capTop(lm, lsz, tabH / 2) + 'px', lineHeight: lsz + 'px', whiteSpace: 'nowrap',
      fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: lsz + 'px', letterSpacing: '0.1em', color: S.muted }, inner);
    lt.textContent = labL;
    const rt = box({ right: 32 * u + 'px', top: capTop(rm, rsz, tabH / 2) + 'px', lineHeight: rsz + 'px', whiteSpace: 'nowrap',
      fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: rsz + 'px', letterSpacing: '0.05em', color: S.ink, fontVariantNumeric: 'tabular-nums' }, inner);
    rt.textContent = labR;
    // a small stopwatch whose hand sweeps round to the minute
    let hand = null;
    if (mins && labR) {
      mctx.font = `${cond.weight} ${rsz}px "${cond.font}"`;
      const rw = mctx.measureText(labR).width + labR.length * 0.05 * rsz, cs = 38 * u;
      const clock = el('svg', inner, { position: 'absolute', left: BW - 32 * u - rw - 18 * u - cs + 'px', top: tabH / 2 - cs / 2 + 'px', width: cs + 'px', height: cs + 'px', overflow: 'visible' }, { viewBox: '-12 -12 24 24' });
      el('circle', clock, {}, { cx: 0, cy: 0, r: 10.5, fill: 'none', stroke: S.ink, 'stroke-width': 2.2 });
      hand = el('path', clock, { transformOrigin: '0px 0px', transformBox: 'view-box' }, { d: 'M 0 1.5 L 0 -7', stroke: S.accent, 'stroke-width': 2.6, 'stroke-linecap': 'round' });
      el('circle', clock, {}, { cx: 0, cy: 0, r: 1.8, fill: S.accent });
    }
    tab = { tb, fill, lt, rt, hand };
  }

  // ---- timeline (compresses for short moments)
  const k = clamp((d - 0.6) / 2.3, 0.6, 1), T = x => x * k;
  const tSet = i => T(0.5) + i * T(0.3);
  const roll = T(0.45);
  const setsDone = tSet(last) + roll;
  const tPin = setsDone - T(0.12);
  const tick = j => tPin + T(0.34) + (j - 1) * T(0.25);
  const tLast = hasPts ? tick(states.length - 1) : setsDone;

  return {
    sounds: (() => { const c = hasPts ? Array.from({ length: states.length - 1 }, (_, j) => ({ t: tick(j + 1), s: 'tick' })) : [{ t: setsDone, s: 'click' }], out = []; for (const x of c) if (x.t >= 0.3 && x.t <= d - 0.35 && (!out.length || x.t - out[out.length - 1].t >= 0.25)) out.push(x); return out.slice(-5); })(), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow broadcast push while it holds
      board.style.transform = `scale(${1 + 0.02 * ease.inOutCubic(seg(t, T(0.3), d))})`;

      court.style.transform = `scale(${1 + 0.05 * ease.inOutCubic(seg(t, 0, d))})`;
      courtLines.forEach((e, i) => e.setAttribute('stroke-dashoffset', (1 - ease.inOutCubic(seg(t, 0.05 + (i % 6) * 0.04, 0.6 + (i % 6) * 0.04))).toFixed(4)));
      net.setAttribute('stroke-dashoffset', (1 - ease.inOutQuart(seg(t, T(0.3), T(0.8)))).toFixed(4));

      // card wipes on left to right, structure draws in
      const wipe = ease.inOutQuart(seg(t, T(0.12), T(0.55)));
      bcard.style.clipPath = `inset(0 ${((1 - wipe) * 100).toFixed(2)}% 0 0 round ${rad}px)`;
      midRule.style.transform = `scaleX(${ease.inOutQuart(seg(t, T(0.3), T(0.7)))})`;
      colRules.forEach((e, i) => { e.style.transform = `scaleY(${ease.outQuart(seg(t, tSet(i) - T(0.12), tSet(i) + T(0.2)))})`; });
      curBg.style.transform = `scaleY(${ease.outQuart(seg(t, tSet(last) - T(0.1), tSet(last) + T(0.25)))})`;

      rows.forEach((R, r) => {
        const nameIn = ease.outQuart(seg(t, T(0.26) + r * 0.07, T(0.7) + r * 0.07));
        R.label.style.transform = `translateY(${((1 - nameIn) * rowH * 0.85).toFixed(2)}px)`;
        if (R.ball) {
          const b = seg(t, T(0.62), T(0.92));
          R.ball.style.transform = `scale(${Math.max(0, ease.outBack(b, 2.2))})`;
        }
        for (const P of R.cells) {
          const t0 = tSet(P.i) + r * 0.04;
          P.pos(P.n * ease.outQuart(seg(t, t0, t0 + roll * (0.55 + 0.45 * Math.min(1, P.n / 7)))));
          // a finished set settles: the winner's digit thickens, the loser's steps back
          const s = ease.outCubic(seg(t, t0 + roll * 0.8, t0 + roll + T(0.25)));
          const g = P.items[P.n];
          if (P.fin === 'win') { g.style.fontWeight = Math.round(lerp(600, 900, s)); g.style.color = S.ink; }
          else if (P.fin === 'lose') { g.style.fontWeight = Math.round(lerp(600, 400, s)); g.style.color = mix(S.ink, S.muted, s); }
          else g.style.fontWeight = 800;
        }
      });
      if (leader >= 0) rail.style.transform = `scaleY(${ease.outQuart(seg(t, setsDone - T(0.2), setsDone + T(0.2)))})`;

      if (pts) {
        const pin = ease.inOutQuart(seg(t, tPin, tPin + T(0.34)));
        pts.pbox.style.clipPath = `inset(0 0 0 ${((1 - pin) * 100).toFixed(2)}%)`;
        pts.cols.forEach((c, r) => {
          // first state drops in with the box, then each change rolls up
          let p = c.at[0] * ease.outQuart(seg(t, tPin + T(0.12) + r * 0.05, tPin + T(0.4) + r * 0.05));
          let fl = 0;
          for (let j = 1; j < c.at.length; j++) {
            const step = c.at[j] - c.at[j - 1];
            if (!step) continue;
            p += step * ease.outBack(seg(t, tick(j), tick(j) + T(0.26)), 1.3);
            const lastTick = j === c.at.length - 1;
            const a = seg(t, tick(j), tick(j) + T(0.12)), z = lastTick ? 0 : seg(t, tick(j) + T(0.22), tick(j) + T(0.34));
            fl = Math.max(fl, ease.outCubic(a) * (1 - ease.inCubic(z)));
          }
          c.pos(p);
          c.flash.style.transform = `scaleX(${fl.toFixed(3)})`;
          c.flash.style.opacity = fl > 0.01 ? 1 : 0;
        });
      }

      if (tab) {
        const ti = ease.inOutQuart(seg(t, T(0.4), T(0.78)));
        tab.tb.style.clipPath = `inset(${((1 - ti) * 100).toFixed(2)}% 0 0 0)`;
        const tx = ease.outQuart(seg(t, T(0.5), T(0.9)));
        tab.lt.style.transform = `translateY(${((1 - tx) * tabH * 0.6).toFixed(2)}px)`;
        const tr = ease.outQuart(seg(t, T(0.58), T(0.98)));
        tab.rt.style.transform = `translateY(${((1 - tr) * tabH * 0.6).toFixed(2)}px)`;
        if (tab.hand) tab.hand.style.transform = `rotate(${(ease.inOutCubic(seg(t, T(0.6), T(0.6) + Math.max(0.6, tLast - T(0.6)) * 0.8)) * mins * 6).toFixed(2)}deg)`;
      }
    },
  };
}
