// Habit grid: a streak tracker fills day by day, faster and faster, while the streak counter ticks up.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Stroke, loop } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, clamp, spring } from '/engine/src/kit.js';

const DAYS = ['M', 'D', 'M', 'D', 'F', 'S', 'S'];
const mctx = document.createElement('canvas').getContext('2d');
// distance from the top of a line-height:1 box to the baseline, as a fraction of the font size
const baseFrac = (family, weight) => {
  mctx.font = `${weight} 100px "${family}"`;
  const m = mctx.measureText('Hg');
  return ((100 - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent) / 100;
};
const hex = c => { const h = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mixHex = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * p)).join(',')})`; };
const rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content;

  // streak number: keep any prefix/suffix ("100+"), count the digits, German thousands dots
  const rawDays = String(C.days || '365').trim();
  const m = rawDays.replace(/[.,\s](?=\d{3}\b)/g, '').match(/^(\D*)(\d+)(.*)$/);
  const target = m ? Math.min(+m[2], 99999999) : 365, pre = m ? m[1] : '', post = m ? m[3] : '';
  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const finalStr = fmt(target);
  const unit = target === 1 ? 'TAG' : 'TAGE';
  const label = (C.label || 'Jeden Tag trainiert').trim().slice(0, 28);
  const missed = C.missed === 'yes';

  // ---------- layout: stacked (tall frames) or side by side (halves) ----------
  const full = !ctx.place || ctx.place === 'full';
  const safe = ctx.region?.safeH ?? H * 0.86;
  const aTop = full ? Math.max(60, H * 0.08) : Math.max(34, H * 0.06), aBot = safe - (full ? 50 : 34);
  const AH = aBot - aTop;
  const stacked = AH > W * 1.05;

  const lfam = S.display.font, lw = S.display.weight, lls = S.display.ls ?? -0.045;
  const cfam = S.cond.font, cw = S.cond.weight;
  const labelLines = maxSize => {
    let size = fitSize([label], lfam, lw, 920, maxSize, lls);
    if (size >= maxSize * 0.86 || !label.includes(' ')) return { lines: [label], size };
    // wrap at the space nearest the middle
    const sp = [...label].map((c, i) => (c === ' ' ? i : -1)).filter(i => i > 0);
    const cut = sp.reduce((a, b) => (Math.abs(b - label.length / 2) < Math.abs(a - label.length / 2) ? b : a));
    const lines = [label.slice(0, cut), label.slice(cut + 1)];
    return { lines, size: fitSize(lines, lfam, lw, 920, maxSize, lls) };
  };

  let L, rows, pitch, gx, gy, labelY, num;
  if (stacked) {
    L = labelLines(Math.min(132, W * 0.122));
    const lh = L.size * 1.04 * L.lines.length;
    pitch = 900 / 7;
    const dayH = 58, numSize = Math.min(440, AH * 0.26);
    const fixed = lh + 54 + dayH + 74 + numSize * 0.72;
    rows = clamp(Math.floor((AH - fixed + pitch * 0.14) / pitch), 3, 5);
    const total = fixed + rows * pitch - pitch * 0.14;
    const y0 = aTop + (AH - total) / 2;
    labelY = y0 + L.size * 0.8;
    gx = W / 2 - (7 * pitch - pitch * 0.14) / 2;
    gy = y0 + lh + 54 + dayH;
    const nb = gy + rows * pitch - pitch * 0.14 + 74 + numSize * 0.72; // number baseline
    num = { size: numSize, unitSize: numSize * 0.36, side: true, cx: W / 2, base: nb };
  } else {
    L = labelLines(Math.min(104, AH * 0.2));
    const lh = L.size * 1.04 * L.lines.length;
    const GH = AH - lh - 44;
    rows = GH > 340 ? 4 : 3;
    // grow the grid and counter together until the pair fills ~960 px
    let gw, gh, numSize, nw;
    pitch = Math.min(GH / rows, 680 / 7);
    for (let k = 0; k < 40; k++) {
      gw = 7 * pitch - pitch * 0.14; gh = rows * pitch - pitch * 0.14;
      numSize = Math.min(gh * 0.85, 270);
      nw = Math.max(textWidth(pre + finalStr + post, numSize, cfam, cw), textWidth(unit, numSize * 0.3, cfam, cw));
      if (gw + 64 + nw <= 960) break;
      pitch *= 0.97;
    }
    const groupW = gw + 64 + nw;
    const total = lh + 44 + gh;
    const y0 = aTop + (AH - total) / 2;
    labelY = y0 + L.size * 0.8;
    gx = W / 2 - groupW / 2;
    gy = y0 + lh + 44;
    const colX = gx + gw + 64 + nw / 2;
    num = { size: numSize, unitSize: numSize * 0.3, side: false, cx: colX, base: gy + gh / 2 + numSize * 0.18 };
  }
  const gap = pitch * 0.14, cell = pitch - gap, rad = cell * 0.2;
  const N = rows * 7, future = 2, today = N - 1 - future;
  const missIdx = missed ? Math.min(today - 3, Math.floor(N * 0.55)) : -1;

  // ---------- build ----------
  const G = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const title = new KineticText(G, [{ at: 0, text: L.lines.join('\n'), dur: 0.5 }], {
    family: lfam, weight: lw, size: L.size, ls: lls, lh: 1.04, color: S.ink, x: W / 2, y: labelY, z: 20, stagger: 0.012, roll: 0.5, blur: 8 });

  const dayLabels = stacked ? DAYS.map((ch, c) => {
    const e = el('div', G, { position: 'absolute', left: gx + c * pitch + 'px', top: gy - 56 + 'px', width: cell + 'px', textAlign: 'center',
      fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: '34px', lineHeight: '34px', color: S.muted, letterSpacing: '0.12em' });
    e.textContent = ch;
    return e;
  }) : [];

  const cells = [];
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / 7), c = i % 7;
    const x = gx + c * pitch, y = gy + r * pitch;
    const box = el('div', G, { position: 'absolute', left: x + 'px', top: y + 'px', width: cell + 'px', height: cell + 'px', willChange: 'transform' });
    const ring = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', boxShadow: `inset 0 0 0 ${Math.max(2, cell * 0.024)}px ${rgba(S.ink, 0.22)}` });
    const base = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', background: rgba(S.ink, 0.1), opacity: 0 });
    const flash = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', background: S.accent, opacity: 0 });
    cells.push({ i, r, c, x, y, box, ring, base, flash });
  }
  // checks: crisp round-capped strokes on top of the tiles
  const svg = el('svg', G, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const ck = [[0.27, 0.53], [0.43, 0.68], [0.74, 0.35]];
  const ckLen = cell * (Math.hypot(0.16, 0.15) + Math.hypot(0.31, 0.33));
  for (const T of cells) {
    const pts = ck.map(([u, v]) => `${(T.x + u * cell).toFixed(1)},${(T.y + v * cell).toFixed(1)}`).join(' ');
    T.check = el('polyline', svg, {}, { points: pts, fill: 'none', stroke: S.accent, 'stroke-width': (cell * 0.105).toFixed(1), 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'stroke-dasharray': ckLen.toFixed(1), 'stroke-dashoffset': ckLen.toFixed(1) });
  }
  const miss = missed ? cells[missIdx] : null;
  const ring = miss ? new Stroke(svg, loop(miss.x + cell / 2, miss.y + cell / 2, cell * 0.78, cell * 0.74, { turns: 1.2, start: -2.4, seed: 3, jitter: 0.04 }),
    { width: cell * 0.085, color: S.paint, taperIn: 0.05, taperOut: 0.3 }) : null;

  // fill order: every day up to today, except the missed one
  const order = cells.filter(T => T.i <= today && T.i !== missIdx);
  const M = order.length, K = 0.58; // K < 1: gaps shrink, so the fill accelerates
  const fs = 0.5, fe = Math.min(Math.max(fs + 0.5, d - 0.95), 2.3);
  order.forEach((T, k) => { T.at = fs + (fe - fs) * Math.pow(k / (M - 1), K); T.today = T.i === today; });

  // counter: fixed digit slots, unused leading slots show dimmed zeros like a scoreboard clock
  const nb = baseFrac(cfam, cw);
  const numWrap = el('div', G, { position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', zIndex: 20, transformOrigin: '50% 70%' });
  const digW = textWidth('0', num.size, cfam, cw);
  const slots = [];
  const addText = (txt, color) => {
    const e = el('div', numWrap, { position: 'absolute', top: '0', fontFamily: `"${cfam}"`, fontWeight: cw, fontSize: num.size + 'px', lineHeight: '1', color });
    e.textContent = txt; return e;
  };
  let nx = 0;
  const preEl = pre ? addText(pre, S.ink) : null;
  if (preEl) { preEl.style.left = '0'; nx += textWidth(pre, num.size, cfam, cw); }
  for (const ch of finalStr) {
    if (ch === '.') { const e = addText('.', S.ink); e.style.left = nx + 'px'; slots.push({ dot: true, e }); nx += textWidth('.', num.size, cfam, cw); continue; }
    const e = addText('0', S.ink); e.style.left = nx + 'px'; e.style.width = digW + 'px'; e.style.textAlign = 'center';
    slots.push({ e }); nx += digW;
  }
  const postEl = post ? addText(post, S.ink) : null;
  if (postEl) { postEl.style.left = nx + 'px'; nx += textWidth(post, num.size, cfam, cw); }
  const numW = nx;
  const unitEl = el('div', G, { position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', zIndex: 20, fontFamily: `"${cfam}"`, fontWeight: cw,
    fontSize: num.unitSize + 'px', lineHeight: '1', color: S.muted, letterSpacing: '0.04em' });
  unitEl.textContent = unit;
  const unitW = textWidth(unit, num.unitSize, cfam, cw) + num.unitSize * 0.04 * unit.length;
  let numX, unitX, unitBase;
  if (num.side) {
    const gw = numW + num.unitSize * 0.35 + unitW;
    numX = num.cx - gw / 2; unitX = numX + numW + num.unitSize * 0.35; unitBase = num.base;
  } else {
    numX = num.cx - numW / 2; unitX = num.cx - unitW / 2; unitBase = num.base + num.unitSize * 1.2;
  }
  numWrap.style.width = numW + 'px';
  numWrap.style.height = num.size + 'px';
  const digitCount = slots.filter(s => !s.dot).length;
  const contentCy = (labelY - L.size + unitBase) / 2;

  return {
    sounds: [{ t: fe, s: missed ? 'pop-dry' : 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // a slow push-in keeps the hold alive
      G.style.transformOrigin = `50% ${contentCy}px`;
      G.style.transform = `scale(${0.965 + 0.035 * ease.outCubic(seg(t, 0.1, d))})`;

      title.frame(t - 0.2);
      dayLabels.forEach((e, c) => {
        const p = ease.outCubic(seg(t, 0.32 + c * 0.03, 0.62 + c * 0.03));
        e.style.opacity = p; e.style.transform = `translateY(${(1 - p) * 16}px)`;
      });

      for (const T of cells) {
        // tiles pop in on a diagonal sweep
        const pin = seg(t, 0.24 + (T.r + T.c) * 0.028, 0.56 + (T.r + T.c) * 0.028);
        let sc = 0.55 + 0.45 * ease.outBack(pin, 1.6);
        const filled = T.at !== undefined && t >= T.at;
        const dt = filled ? t - T.at : -1;
        if (filled) sc *= 1 + 0.16 * (1 - clamp(spring(dt, 4.2, 0.42))) * (dt < 0.4 ? 1 : 0); // bump on check
        T.box.style.opacity = clamp(pin * 2.2);
        T.box.style.transform = `scale(${sc})`;
        // the fill head flashes accent, then settles to a quiet tile; today stays accent
        const glow = filled ? (T.today && t >= fe ? 1 : 1 - ease.outCubic(seg(dt, 0.04, 0.42))) : 0;
        T.base.style.opacity = filled ? 1 : 0;
        T.flash.style.opacity = glow;
        T.ring.style.opacity = filled ? 0 : 1;
        const draw = filled ? ease.outCubic(seg(dt, 0, 0.14)) : 0;
        T.check.style.display = draw > 0.01 ? '' : 'none';
        T.check.setAttribute('stroke-dashoffset', (ckLen * (1 - draw)).toFixed(1));
        T.check.setAttribute('stroke', glow > 0.5 ? S.onBand : S.accent);
      }
      // the missed day: its outline firms up once the streak passes it, then gets circled
      if (miss) {
        const passed = order.find(T => T.i > missIdx);
        const p = passed ? ease.outCubic(seg(t, passed.at, passed.at + 0.25)) : 0;
        miss.ring.style.boxShadow = `inset 0 0 0 ${Math.max(2, cell * 0.024) + p * cell * 0.012}px ${rgba(S.ink, 0.22 + 0.6 * p)}`;
        ring.draw(ease.inOutCubic(seg(t, fe + 0.08, fe + 0.42)));
      }

      // counter ticks on the same accelerating clock as the grid and lands with today
      const u = seg(t, fs, fe);
      const val = t >= fe ? target : Math.floor(target * Math.pow(u, 1 / K));
      const vs = String(val).padStart(digitCount, '0');
      const lead = Math.max(0, digitCount - String(val).length);
      let di = 0;
      for (const s of slots) {
        if (s.dot) { s.e.style.opacity = val >= 1000 ? 1 : 0.18; continue; }
        if (s.e.textContent !== vs[di]) s.e.textContent = vs[di];
        s.e.style.opacity = di < lead ? 0.18 : 1;
        di++;
      }
      const pin = ease.outCubic(seg(t, 0.36, 0.7));
      const pop = t >= fe ? 1 + 0.08 * Math.sin(seg(t, fe, fe + 0.34) * Math.PI) : 1;
      numWrap.style.opacity = pin;
      numWrap.style.transform = `translate(${numX}px, ${num.base - num.size * nb + (1 - pin) * 40}px) scale(${pop})`;
      const up = ease.outCubic(seg(t, fe - 0.05, fe + 0.3));
      unitEl.style.opacity = clamp(pin * 0.35 + up * 0.65);
      unitEl.style.transform = `translate(${unitX}px, ${unitBase - num.unitSize * nb + (1 - pin) * 40}px)`;
      unitEl.style.color = up > 0.5 ? S.accent : S.muted;
    },
  };
}
