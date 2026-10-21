// Two-leg tie: a broadcast aggregate table. Team names head two score columns, the HINSPIEL and
// RÜCKSPIEL scores clatter in on flap tiles, then GESAMT rolls the sums up like an odometer.
// The side that goes through fills accent; if the first-leg leader went out, that lead is struck through.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, clamp } from '/engine/src/kit.js';

await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mctx = document.createElement('canvas').getContext('2d');
// baseline offset and cap height of a font at `size`, so caps sit optically centred
function metrics(family, weight, size) {
  mctx.font = `${weight} ${size}px "${family}"`;
  const m = mctx.measureText('H0');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
}
const mix = (a, b, p) => `color-mix(in srgb, ${b} ${(clamp(p) * 100).toFixed(1)}%, ${a})`;
// "4:0", "4-0", "4 – 0" -> [4, 0]
const parse = (s, dflt) => {
  const m = String(s || '').match(/(\d{1,2})\s*[:\-–—]\s*(\d{1,2})/);
  return m ? [+m[1], +m[2]] : dflt;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const up = s => String(s || '').trim().toUpperCase();
  const names = [up(C.home) || 'PARIS', up(C.away) || 'BARCELONA'].map(s => s.slice(0, 16));
  const legs = [parse(C.leg1, [4, 0]), parse(C.leg2, [1, 6])];
  const sum = [legs[0][0] + legs[1][0], legs[0][1] + legs[1][1]];
  const through = C.through === 'home' ? 0 : C.through === 'away' ? 1 : sum[0] > sum[1] ? 0 : sum[1] > sum[0] ? 1 : -1;
  const leader = legs[0][0] > legs[0][1] ? 0 : legs[0][1] > legs[0][0] ? 1 : -1;
  const shock = through >= 0 && leader >= 0 && leader !== through; // the first-leg lead was thrown away
  const label = up(C.label ?? 'CL-ACHTELFINALE 2017');
  const rowNames = ['HINSPIEL', 'RÜCKSPIEL', 'GESAMT'];

  // grid: scales with the height we have (a stacked half is ~850 px), stays above TikTok's overlay
  const safeH = Math.min(H, (ctx.region && ctx.region.safeH) || H * 0.86);
  const units = { head: 112, row: 142, tot: 192, gap: 28, foot: 52 };
  const total0 = units.head + units.row * 2 + units.tot + (label ? units.gap + units.foot : 0);
  const u = clamp(Math.min(H / 860, safeH * 0.86 / total0), 0.6, 1.3);
  const BW = 960, x0 = (W - BW) / 2, x1 = x0 + BW;
  const headH = units.head * u, rowH = units.row * u, totH = units.tot * u, hair = Math.max(1.5, 2 * u);
  const boardH = headH + rowH * 2 + totH, totalH = boardH + (label ? (units.gap + units.foot) * u : 0);
  // full: optical centre; half: centred in the safe band, clear of the captions on the seam
  const top = (H > 1400 ? H * 0.46 : Math.min(H * 0.5, safeH / 2 + 6 * u)) - totalH / 2;
  const rowY = [top + headH, top + headH + rowH, top + headH + rowH * 2];
  const rowHs = [rowH, rowH, totH];
  const cond = S.cond || { font: 'Bebas Neue', weight: 400, ls: 0.01 };
  const tileBg = mix(S.bg, S.ink, 0.11), rule = mix(S.bg, S.ink, 0.22);

  // left column: row labels; right: one score column per team
  const lSize = Math.max(44, Math.min(48, 46 * u)), lTrack = 0.06;
  const lw = Math.max(...rowNames.map(s => textWidth(s, lSize, S.body.font, S.body.weight) + s.length * lTrack * lSize));
  const LW = lw + 36 * u, colW = (BW - LW) / 2;
  const cx = [x0 + LW + colW / 2, x0 + LW + colW * 1.5];
  const nls = 0.03;
  const nSize = fitSize(names, cond.font, cond.weight, colW - 30 * u, 124 * u, nls);
  const nm = metrics(cond.font, cond.weight, nSize);

  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${top + boardH / 2}px` });
  const box = (style, parent = board) => el('div', parent, Object.assign({ position: 'absolute' }, style));
  const capText = (parent, text, { family, weight, size, ls = 0, color, mt, h }) => {
    const e = box({ left: '0', top: h / 2 + mt.cap / 2 - ((size - (mt.asc + mt.desc)) / 2 + mt.asc) + 'px', lineHeight: size + 'px', whiteSpace: 'nowrap',
      fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px', letterSpacing: ls + 'em', color }, parent);
    e.textContent = text;
    return e;
  };

  // hairlines under the header and between rows; an ink rule above GESAMT, a hairline under it
  const lineAt = (y, h, color) => box({ left: x0 + 'px', top: y - h / 2 + 'px', width: BW + 'px', height: h + 'px', background: color, transformOrigin: '0 50%' });
  const rules = [lineAt(rowY[0], hair, rule), lineAt(rowY[1], hair, rule), lineAt(top + boardH, hair, rule)];
  const sumRule = lineAt(rowY[2], Math.max(3, 5 * u), S.ink);

  // team names, centred over their columns, rise out of a mask
  const heads = names.map((n, i) => {
    const w = colW - 10 * u;
    const mask = box({ left: cx[i] - w / 2 + 'px', top: top + 'px', width: w + 'px', height: headH + 'px', overflow: 'hidden' });
    const t = capText(mask, n, { family: cond.font, weight: cond.weight, size: nSize, ls: nls, color: S.ink, mt: nm, h: headH * 0.94 });
    Object.assign(t.style, { width: w + 'px', textAlign: 'center', textIndent: nls + 'em' });
    const nw = textWidth(n, nSize, cond.font, cond.weight) + n.length * nls * nSize;
    // the accent bar under the side that goes through
    const bh = 7 * u;
    const bar = box({ left: cx[i] - nw / 2 + 'px', top: top + headH * 0.94 - bh * 0.3 + 'px', width: nw + 'px', height: bh + 'px', background: S.accent, borderRadius: bh + 'px', transformOrigin: '50% 50%' });
    if (i !== through) bar.style.display = 'none';
    return { mask, t, bar };
  });

  // row labels, sliding out of a mask from the left
  const lm = metrics(S.body.font, S.body.weight, lSize);
  const rowLabels = rowNames.map((n, r) => {
    const mask = box({ left: x0 + 'px', top: rowY[r] + 'px', width: LW + 'px', height: rowHs[r] + 'px', overflow: 'hidden' });
    const t = capText(mask, n, { family: S.body.font, weight: S.body.weight, size: lSize, ls: lTrack, color: r === 2 ? S.ink : S.muted, mt: lm, h: rowHs[r] });
    return { mask, t };
  });

  // flap tiles for the two legs (same drum mechanics as the split-flap board)
  const legDigits = Math.max(...legs.flat().map(v => String(v).length));
  const flapTile = (cxx, cy, tH, nd, value, seed) => {
    const fs = tH * 0.88, tm = metrics(cond.font, cond.weight, fs);
    const tW = tH * 0.8 + (nd - 1) * fs * 0.4;
    const dy = (tm.cap + tm.desc - tm.asc) / 2;
    const rad = tH * 0.06;
    const t = box({ left: cxx - tW / 2 + 'px', top: cy - tH / 2 + 'px', width: tW + 'px', height: tH + 'px', perspective: 900 * u + 'px', transformOrigin: '50% 50%' });
    const half = isTop => {
      const b = box({ left: '0', top: isTop ? '0' : tH / 2 + 'px', width: tW + 'px', height: tH / 2 + 'px', overflow: 'hidden', background: tileBg,
        borderRadius: isTop ? `${rad}px ${rad}px 0 0` : `0 0 ${rad}px ${rad}px`, transformOrigin: isTop ? '50% 100%' : '50% 0%', backfaceVisibility: 'hidden' }, t);
      const g = box({ left: '0', top: (isTop ? 0 : -tH / 2) + dy + 'px', width: tW + 'px', height: tH + 'px', lineHeight: tH + 'px', textAlign: 'center',
        fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: fs + 'px', color: S.ink, fontVariantNumeric: 'tabular-nums' }, b);
      const shade = box({ inset: '0', background: '#000', opacity: 0 }, b);
      return { b, g, shade };
    };
    const parts = { topNext: half(true), botCur: half(false), flapTop: half(true), flapBot: half(false) };
    box({ left: '0', top: tH / 2 - hair / 2 + 'px', width: tW + 'px', height: hair + 'px', background: S.bg, opacity: 0.85, zIndex: 5 }, t);
    // count up through the drum and land on the value
    const k = 4 + Math.floor(rand(seed) * 3);
    const seq = [' '];
    for (let j = k; j >= 0; j--) seq.push(String(value - j >= 0 ? value - j : (value - j + 100) % 10));
    return { t, ...parts, seq, tW, tH };
  };
  const legTiles = legs.map((sc, r) => sc.map((v, i) => flapTile(cx[i], rowY[r] + rowH / 2, 112 * u, legDigits, v, r * 17 + i * 5 + 3)));

  // GESAMT: bigger tiles whose digits roll like an odometer up to the sum
  const totDigits = Math.max(...sum.map(v => String(v).length));
  const tH = 158 * u, tfs = tH * 0.88, ttm = metrics(cond.font, cond.weight, tfs), dW = tfs * 0.42;
  const tW = tH * 0.8 + (totDigits - 1) * dW, tdy = (ttm.cap + ttm.desc - ttm.asc) / 2;
  const totTiles = sum.map((v, i) => {
    const t = box({ left: cx[i] - tW / 2 + 'px', top: rowY[2] + totH / 2 - tH / 2 + 'px', width: tW + 'px', height: tH + 'px', borderRadius: tH * 0.06 + 'px', background: tileBg, overflow: 'hidden', transformOrigin: '50% 50%' });
    const str = String(v).padStart(totDigits, ' ');
    const x0d = tW / 2 - (str.length * dW) / 2;
    const cols = [...str].map((ch, j) => {
      const c = box({ left: x0d + j * dW + 'px', top: '0', width: dW + 'px', height: tH + 'px', overflow: 'hidden' }, t);
      const inner = box({ left: '0', top: tdy + 'px', width: dW + 'px', textAlign: 'center', fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: tfs + 'px', color: S.ink }, c);
      for (let n = 0; n < 30; n++) box({ position: 'relative', height: tH + 'px', lineHeight: tH + 'px' }, inner).textContent = n % 10;
      if (ch === ' ') c.style.display = 'none';
      // more turns on the right-hand digit, like a real counter
      return { inner, target: ch === ' ' ? 0 : 10 * (j === str.length - 1 ? 1 : 0) + +ch, j };
    });
    return { t, cols };
  });

  // the shock: an ink line strikes through the thrown-away first leg
  const sh = Math.max(5, 9 * u);
  const sx0 = cx[0] - legTiles[0][0].tW / 2 - 26 * u, sx1 = cx[1] + legTiles[0][1].tW / 2 + 26 * u;
  const strike = box({ left: sx0 + 'px', top: rowY[0] + rowH / 2 - sh / 2 + 'px', width: sx1 - sx0 + 'px', height: sh + 'px', background: S.ink, borderRadius: sh + 'px', transformOrigin: '0 50%', zIndex: 8 });
  if (!shock) strike.style.display = 'none';

  // competition label under the table
  let foot = null;
  if (label) {
    const fsz = Math.max(44, 46 * u), fm = metrics(S.body.font, S.body.weight, fsz), fh = units.foot * u;
    const mask = box({ left: x0 + 'px', top: top + boardH + units.gap * u + 'px', width: BW + 'px', height: fh + 'px', overflow: 'hidden' });
    foot = capText(mask, label, { family: S.body.font, weight: S.body.weight, size: fsz, ls: 0.14, color: S.muted, mt: fm, h: fh });
    Object.assign(foot.style, { width: BW + 'px', textAlign: 'center', textIndent: '0.14em' });
  }

  // timeline (compresses for short moments)
  const k = clamp((d - 0.6) / 2.6, 0.62, 1), T = x => x * k;
  const fd = 0.05 * Math.max(0.8, k);
  legTiles.forEach((row, r) => row.forEach((P, i) => { P.start = T(0.4 + r * 0.3) + i * 0.08; }));
  const legsDone = Math.max(...legTiles.flat().map(P => P.start + (P.seq.length - 1) * fd));
  const tSum = legsDone + 0.06, rollDur = 0.5 * Math.max(0.8, k);
  const tF = tSum + rollDur + 0.04; // the deciding point
  const set = (h, c) => { if (h.g.textContent !== c) h.g.textContent = c; };

  return {
    sounds: [{ t: legTiles[1][0].start, s: 'tick' }, ...(through >= 0 ? [{ t: tF, s: 'ding' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow broadcast push while it holds
      board.style.transform = `scale(${1 + 0.02 * ease.inOutCubic(seg(t, T(0.3), d))})`;
      rules.forEach((e, i) => { e.style.transform = `scaleX(${ease.inOutQuart(seg(t, T(0.12) + i * 0.05, T(0.5) + i * 0.05))})`; });
      sumRule.style.transform = `scaleX(${ease.inOutQuart(seg(t, legsDone - 0.3, legsDone + 0.05))})`;

      const tw = t - tF;
      const dim = through < 0 ? 0 : ease.outCubic(seg(tw, 0.05, 0.4));
      // through side: blink on, dip, on (like a stadium board)
      const blink = through < 0 || tw < 0 ? 0 : tw < 0.07 ? 1 : tw < 0.14 ? 0.25 : ease.outCubic(seg(tw, 0.14, 0.26)) * 0.75 + 0.25;

      heads.forEach((Hd, i) => {
        const p = ease.outQuart(seg(t, T(0.2) + i * 0.07, T(0.6) + i * 0.07));
        Hd.t.style.transform = `translateY(${(1 - p) * headH}px)`;
        Hd.t.style.color = through >= 0 && i !== through ? mix(S.ink, S.muted, dim) : S.ink;
        if (i === through) Hd.bar.style.transform = `scaleX(${ease.inOutQuart(seg(tw, 0.04, 0.4))})`;
      });
      rowLabels.forEach((L, r) => {
        const a = r < 2 ? T(0.26 + r * 0.3) : legsDone - 0.24;
        const p = ease.outQuart(seg(t, a, a + 0.4));
        L.t.style.transform = `translateX(${(p - 1) * LW}px)`;
      });

      // leg tiles: pop in, then flap through the drum; the struck-through lead dims to muted
      const sp = shock ? ease.inOutCubic(seg(tw, -0.12, 0.2)) : 0;
      legTiles.forEach((row, r) => row.forEach(P => {
        const a = P.start - 0.12;
        const tin = ease.outBack(seg(t, a, a + 0.3), 1.5);
        P.t.style.opacity = clamp(tin * 2);
        P.t.style.transform = `translateY(${(1 - tin) * 24 * u}px) scale(${0.9 + 0.1 * tin})`;
        const fg = r === 0 && shock ? mix(S.ink, S.muted, sp) : S.ink;
        for (const h of [P.topNext, P.botCur, P.flapTop, P.flapBot]) h.g.style.color = fg;
        const last = P.seq.length - 1, x = (t - P.start) / fd;
        const kk = Math.max(0, Math.min(last, Math.floor(x)));
        const f = x < 0 || kk >= last ? 1 : x - kk;
        const cur = P.seq[kk], next = P.seq[Math.min(last, kk + 1)];
        if (f >= 1) {
          set(P.topNext, cur); set(P.botCur, cur);
          P.flapTop.b.style.display = 'none'; P.flapBot.b.style.display = 'none';
          P.topNext.shade.style.opacity = 0;
          return;
        }
        set(P.topNext, next); set(P.botCur, cur); set(P.flapTop, cur); set(P.flapBot, next);
        P.flapTop.b.style.display = f < 0.5 ? '' : 'none';
        P.flapBot.b.style.display = f >= 0.5 ? '' : 'none';
        const ang = f < 0.5 ? ease.inCubic(f / 0.5) * 90 : (1 - ease.outCubic((f - 0.5) / 0.5)) * -90;
        P.flapTop.b.style.transform = `rotateX(${-ang}deg)`;
        P.flapBot.b.style.transform = `rotateX(${-ang}deg)`;
        P.flapTop.shade.style.opacity = f < 0.5 ? (ang / 90) * 0.4 : 0;
        P.flapBot.shade.style.opacity = f >= 0.5 ? (-ang / 90) * 0.4 : 0;
        P.topNext.shade.style.opacity = f < 0.5 ? (1 - ang / 90) * 0.3 : 0;
      }));
      if (shock) strike.style.transform = `rotate(-3deg) scaleX(${sp})`;

      // GESAMT tiles: in, roll, then the through side fills accent and the other dims
      totTiles.forEach((Tt, i) => {
        const a = tSum - 0.14 + i * 0.06;
        const tin = ease.outBack(seg(t, a, a + 0.32), 1.5);
        const win = i === through;
        const pop = win && tw > 0 ? Math.sin(Math.PI * seg(tw, 0, 0.32)) * 0.07 : 0;
        Tt.t.style.opacity = clamp(tin * 2);
        Tt.t.style.transform = `translateY(${(1 - tin) * 30 * u}px) scale(${(0.9 + 0.1 * tin) * (1 + pop)})`;
        Tt.t.style.background = win ? mix(tileBg, S.accent, blink) : tileBg;
        const fg = win ? mix(S.ink, S.onBand, blink) : through >= 0 ? mix(S.ink, S.muted, dim) : S.ink;
        const n = Tt.cols.length;
        for (const c of Tt.cols) {
          const p = ease.outQuart(seg(t, tSum + i * 0.08 + (n - 1 - c.j) * 0.05, tSum + i * 0.08 + rollDur));
          c.inner.style.transform = `translateY(${-c.target * p * tH}px)`;
          c.inner.style.color = fg;
        }
      });

      if (foot) {
        const p = ease.outQuart(seg(t, T(0.7), T(1.1)));
        foot.style.transform = `translateY(${(1 - p) * units.foot * u}px)`;
      }
    },
  };
}
