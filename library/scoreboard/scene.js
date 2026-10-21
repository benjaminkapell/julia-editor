// Stadium scoreboard: two rows build on a hairline grid, the score tiles clatter through the drum
// one after another, then the winning side blinks to accent and a thin accent line sweeps under it.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, clamp, lerp } from '/engine/src/kit.js';

// the engine preloads display + body only; the board is set in the condensed face, so wait for it
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const DRUM = '0123456789';
const mctx = document.createElement('canvas').getContext('2d');
// baseline offset and cap height of a font at `size`, so caps sit optically centred
function metrics(family, weight, size) {
  mctx.font = `${weight} ${size}px "${family}"`;
  const m = mctx.measureText('H0');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: m.actualBoundingBoxAscent };
}
const mix = (a, b, p) => `color-mix(in srgb, ${b} ${(clamp(p) * 100).toFixed(1)}%, ${a})`;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const up = s => String(s || '').trim().toUpperCase();
  const names = [up(C.home) || 'NAPOLI', up(C.away) || 'JUVENTUS'].map(s => s.slice(0, 18));
  const scoresRaw = [up(C.homeScore) || '1', up(C.awayScore) || '0'].map(s => s.slice(0, 3));
  const winner = C.winner === 'away' ? 1 : C.winner === 'none' ? -1 : 0;
  const nt = Math.max(scoresRaw[0].length, scoresRaw[1].length);
  const scores = scoresRaw.map(s => s.padStart(nt, ' '));
  // label "SERIE A · 90+3'" -> competition left, minute right
  const lab = up(C.label ?? "SERIE A · 90+3'");
  const parts = lab.split(/\s*[·|•]\s*/).filter(Boolean);
  const labL = parts.length > 1 ? parts.slice(0, -1).join(' · ') : parts[0] || '';
  const labR = parts.length > 1 ? parts[parts.length - 1] : '';

  // grid: everything scales with the height we have (a stacked half is ~850 px)
  // and stays above TikTok's caption overlay (safeH)
  const safeH = Math.min(H, (ctx.region && ctx.region.safeH) || H * 0.86);
  const u = clamp(Math.min(H / 880, safeH * 0.88 / 610), 0.6, 1.25);
  const BW = 960 * Math.min(1, u), x0 = (W - BW) / 2, x1 = x0 + BW;
  const rowH = 240 * u, tileH = 214 * u, tileW = 162 * u, tGap = 12 * u;
  const stripH = 100 * u, stripGap = 30 * u, hair = Math.max(1.5, 2 * u);
  const total = rowH * 2 + stripGap + stripH;
  const top = (H > 1400 ? H * 0.48 : Math.min(H * 0.5, safeH - total / 2 - 24 * u)) - total / 2;
  const rowY = [top, top + rowH];
  const tilesW = nt * tileW + (nt - 1) * tGap;
  const chipW = 34 * u, chipH = 34 * u, chipGap = 30 * u;
  const nameX = x0 + chipW + chipGap, nameMax = BW - chipW - chipGap - tilesW - 80 * u;
  const cond = S.cond || { font: 'Bebas Neue', weight: 400, ls: 0.01 };
  const nls = 0.025;
  const nSize = fitSize(names, cond.font, cond.weight, nameMax, 146 * u, nls);
  const nm = metrics(cond.font, cond.weight, nSize);
  const tileBg = mix(S.bg, S.ink, 0.11), rule = mix(S.bg, S.ink, 0.22);

  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `50% ${top + total / 2}px` });
  const box = (style, parent = board) => el('div', parent, Object.assign({ position: 'absolute' }, style));

  // hairlines: above row 1, between the rows, under row 2
  const rules = [rowY[0], rowY[1], rowY[1] + rowH].map(y => box({ left: x0 + 'px', top: y - hair / 2 + 'px', width: BW + 'px', height: hair + 'px', background: rule, transformOrigin: '0 50%' }));

  // flap tiles (same mechanics as the split-flap board, tuned to score digits)
  const fs = tileH * 0.9, tm = metrics(cond.font, cond.weight, fs);
  const dy = (tm.cap + tm.desc - tm.asc) / 2; // centres the digit's caps in the tile
  const rad = tileW * 0.07;
  const half = (parent, isTop) => {
    const b = box({ left: '0', top: isTop ? '0' : tileH / 2 + 'px', width: tileW + 'px', height: tileH / 2 + 'px', overflow: 'hidden', background: tileBg,
      borderRadius: isTop ? `${rad}px ${rad}px 0 0` : `0 0 ${rad}px ${rad}px`, transformOrigin: isTop ? '50% 100%' : '50% 0%', backfaceVisibility: 'hidden' }, parent);
    const g = box({ left: '0', top: (isTop ? 0 : -tileH / 2) + dy + 'px', width: tileW + 'px', height: tileH + 'px', lineHeight: tileH + 'px', textAlign: 'center',
      fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: fs + 'px', color: S.ink, fontVariantNumeric: 'tabular-nums' }, b);
    const shade = box({ inset: '0', background: '#000', opacity: 0 }, b);
    return { b, g, shade };
  };

  const rows = names.map((name, r) => {
    const y = rowY[r], cy = y + rowH / 2;
    const chip = box({ left: x0 + 'px', top: cy - chipH / 2 + 'px', width: chipW + 'px', height: chipH + 'px', borderRadius: chipW * 0.16 + 'px',
      background: r === 0 ? S.accent2 : S.muted, transformOrigin: '50% 50%' });
    const mask = box({ left: nameX + 'px', top: y + 'px', width: nameMax + 40 * u + 'px', height: rowH + 'px', overflow: 'hidden' });
    const base = rowH / 2 + nm.cap / 2; // baseline inside the row
    const label = box({ left: '0', top: base - ((nSize - (nm.asc + nm.desc)) / 2 + nm.asc) + 'px', whiteSpace: 'nowrap', lineHeight: nSize + 'px',
      fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: nSize + 'px', letterSpacing: nls + 'em', color: S.ink }, mask);
    label.textContent = name;
    const tx = x1 - tilesW;
    const tiles = [...scores[r]].map((ch, i) => {
      const t = box({ left: tx + i * (tileW + tGap) + 'px', top: cy - tileH / 2 + 'px', width: tileW + 'px', height: tileH + 'px', perspective: 900 * u + 'px', transformOrigin: '50% 50%' });
      const parts = { topNext: half(t, true), botCur: half(t, false), flapTop: half(t, true), flapBot: half(t, false) };
      box({ left: '0', top: tileH / 2 - hair + 'px', width: tileW + 'px', height: hair * 2 + 'px', background: S.bg, opacity: 0.85, zIndex: 5 }, t);
      // a real drum: count up through the digits and land on the value
      let seq = [' '];
      if (/[0-9]/.test(ch)) {
        const k = 5 + Math.floor(rand(r * 31 + i * 7 + 3) * 3) + i;
        const v = DRUM.indexOf(ch);
        for (let j = k; j >= 0; j--) seq.push(DRUM[(v - j + 100) % 10]);
      } else if (ch !== ' ') seq.push(ch);
      return { t, ...parts, seq, i };
    });
    return { chip, mask, label, tiles };
  });

  // label strip under the board
  const sy = rowY[1] + rowH + stripGap;
  const strip = box({ left: x0 + 'px', top: sy + 'px', width: BW + 'px', height: stripH + 'px', background: mix(S.bg, S.ink, 0.07), borderRadius: 6 * u + 'px', overflow: 'hidden' });
  const lsz = Math.max(44, 46 * Math.min(1.12, u)), bm = metrics(S.body.font, S.body.weight, lsz);
  const rsz = 74 * u, rm = metrics(cond.font, cond.weight, rsz);
  const lText = box({ left: (labR ? 34 * u : 0) + 'px', width: labR ? 'auto' : BW + 'px', textAlign: labR ? 'left' : 'center', top: stripH / 2 + bm.cap / 2 - ((lsz - (bm.asc + bm.desc)) / 2 + bm.asc) + 'px',
    lineHeight: lsz + 'px', whiteSpace: 'nowrap', fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: lsz + 'px', letterSpacing: '0.12em', color: S.muted }, strip);
  lText.textContent = labL;
  const rText = box({ right: 34 * u + 'px', top: stripH / 2 + rm.cap / 2 - ((rsz - (rm.asc + rm.desc)) / 2 + rm.asc) + 'px', lineHeight: rsz + 'px', whiteSpace: 'nowrap',
    fontFamily: `"${cond.font}"`, fontWeight: cond.weight, fontSize: rsz + 'px', letterSpacing: '0.04em', color: S.ink, fontVariantNumeric: 'tabular-nums' }, strip);
  rText.textContent = labR;

  // the deciding accent line
  const wy = winner >= 0 ? rowY[winner] + rowH : 0, lh = 6 * u;
  const sweep = box({ left: x0 + 'px', top: wy - lh / 2 + 'px', width: BW + 'px', height: lh + 'px', background: S.accent, transformOrigin: '0 50%', borderRadius: lh + 'px', zIndex: 3 });
  if (winner < 0) sweep.style.display = 'none';

  // timeline (compresses for short moments)
  const k = clamp((d - 0.6) / 2.1, 0.62, 1), T = x => x * k;
  const fd = 0.052 * Math.max(0.8, k);
  const start = [T(0.5), T(0.74)];
  rows.forEach((R, r) => R.tiles.forEach(t => { t.start = start[r] + t.i * 0.07; }));
  const landed = Math.max(...rows.flatMap(R => R.tiles.map(t => t.start + (t.seq.length - 1) * fd)));
  const tF = landed + 0.1; // the deciding point
  const set = (h, c) => { if (h.g.textContent !== c) h.g.textContent = c; };

  return {
    sounds: [{ t: start[0], s: 'tick' }, ...(winner >= 0 ? [{ t: tF, s: 'ding' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow broadcast push while it holds
      board.style.transform = `scale(${1 + 0.018 * ease.inOutCubic(seg(t, T(0.3), d))})`;
      rules.forEach((e, i) => { e.style.transform = `scaleX(${ease.inOutQuart(seg(t, T(0.14) + i * 0.05, T(0.5) + i * 0.05))})`; });

      // winner blink: on, dip, on (like a stadium board), the loser dims back
      const tw = t - tF;
      const blink = winner < 0 || tw < 0 ? 0 : tw < 0.07 ? 1 : tw < 0.14 ? 0.2 : ease.outCubic(seg(tw, 0.14, 0.24)) * 0.8 + 0.2;
      const dim = winner < 0 ? 0 : ease.outCubic(seg(tw, 0.05, 0.4));

      rows.forEach((R, r) => {
        const win = r === winner;
        const a = seg(t, T(0.22) + r * 0.08, T(0.62) + r * 0.08);
        R.chip.style.transform = `scale(${ease.outBack(clamp(a * 1.4), 1.6)})`;
        R.chip.style.background = win ? mix(r === 0 ? S.accent2 : S.muted, S.accent, blink) : (r === 0 ? S.accent2 : S.muted);
        const nameIn = ease.outQuart(seg(t, T(0.26) + r * 0.08, T(0.7) + r * 0.08));
        R.label.style.transform = `translateY(${(1 - nameIn) * rowH * 0.9}px)`;
        R.label.style.color = !win && winner >= 0 ? mix(S.ink, S.muted, dim) : S.ink;

        const bg = win ? mix(tileBg, S.accent, blink) : tileBg;
        const fg = win ? mix(S.ink, S.onBand, blink) : winner >= 0 ? mix(S.ink, S.muted, dim) : S.ink;
        const pop = win && tw > 0 ? Math.sin(Math.PI * seg(tw, 0, 0.3)) * 0.06 : 0;
        for (const P of R.tiles) {
          const tin = ease.outBack(seg(t, T(0.3) + r * 0.08 + P.i * 0.04, T(0.62) + r * 0.08 + P.i * 0.04), 1.5);
          P.t.style.opacity = clamp(tin * 2);
          P.t.style.transform = `translateY(${(1 - tin) * 26 * u}px) scale(${(0.9 + 0.1 * tin) * (1 + pop)})`;
          for (const h of [P.topNext, P.botCur, P.flapTop, P.flapBot]) { h.b.style.background = bg; h.g.style.color = fg; }
          const last = P.seq.length - 1, x = (t - P.start) / fd;
          const kk = Math.max(0, Math.min(last, Math.floor(x)));
          const f = x < 0 || kk >= last ? 1 : x - kk;
          const cur = P.seq[kk], next = P.seq[Math.min(last, kk + 1)];
          if (f >= 1) {
            set(P.topNext, cur); set(P.botCur, cur);
            P.flapTop.b.style.display = 'none'; P.flapBot.b.style.display = 'none';
            P.topNext.shade.style.opacity = 0;
            continue;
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
        }
      });

      // label strip wipes open from the left once the first score lands
      const sIn = ease.inOutQuart(seg(t, T(0.62), T(1.0)));
      strip.style.clipPath = `inset(0 ${((1 - sIn) * 100).toFixed(2)}% 0 0)`;
      const txIn = ease.outQuart(seg(t, T(0.78), T(1.12)));
      lText.style.transform = `translateY(${(1 - txIn) * stripH * 0.5}px)`; lText.style.opacity = txIn;
      const txR = ease.outQuart(seg(t, T(0.86), T(1.2)));
      rText.style.transform = `translateY(${(1 - txR) * stripH * 0.5}px)`; rText.style.opacity = txR;

      if (winner >= 0) sweep.style.transform = `scaleX(${ease.inOutQuart(seg(tw, 0.04, 0.42))})`;
    },
  };
}
