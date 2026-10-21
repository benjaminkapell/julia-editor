// World ranking climb: a rank ladder builds, the athlete's marker climbs it in springy steps while the big
// rank rolls down like an odometer; the threshold line flashes as it's crossed and the last rank lands big, in accent.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => { const v = parseInt(String(hex).slice(1, 7), 16) || 0; return (0.2126 * (v >> 16 & 255) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255)) / 255; };
const NICE_TOP = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 120, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 5000, 10000];
const NICE_STEP = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500];

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const F = S.cond;
  const fnt = s => `${F.weight} ${s}px "${F.font}"`;
  const tw = (s, size, ls = F.ls) => textWidth(s, size, F.font, F.weight) + s.length * ls * size;
  // cap height and where the cap centre sits inside a line box of height lh
  const vm = (size, lh = size) => {
    mctx.font = fnt(size);
    const m = mctx.measureText('0NR');
    return { cap: m.actualBoundingBoxAscent, mid: (lh - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent / 2 };
  };

  // content
  let ranks = (String(C.ranks ?? '').match(/\d+/g) || []).map(Number).filter(r => r >= 1);
  if (ranks.length < 2) ranks = [127, 51, 42];
  ranks = ranks.slice(0, 4);
  const n = ranks.length;
  const name = (String(C.name || '').trim() || 'BERRER').toUpperCase().slice(0, 14);
  const steps = (Array.isArray(C.steps) ? C.steps : String(C.steps || '').split('\n')).map(s => String(s || '').trim().toUpperCase());
  const list = String(C.list ?? 'WELTRANGLISTE').trim().toUpperCase();
  const lineR = parseInt(String(C.line ?? '').replace(/[^\d]/g, ''), 10) || 0;

  // the ladder's scale: 1 at the top, a round number below the lowest rank at the bottom
  const maxR = Math.max(...ranks, lineR);
  const top = NICE_TOP.find(v => v >= maxR * 1.1) || Math.ceil(maxR * 1.1 / 1000) * 1000;
  const major = [...NICE_STEP].reverse().find(v => v <= top / 2.5) || 1;
  const minor = major % 5 === 0 ? major / 5 : major % 2 === 0 ? major / 2 : major;

  // layout: label column | spine | the athlete's group (name tag, time label, big rank)
  const safe = Math.min(H, ctx.region?.safeH ?? H * 0.86);
  const tall = safe > 1000;
  const spineX = 290, groupX = spineX + 84, maxGW = W - 116 - groupX;
  const yA = tall ? safe * 0.17 : safe * 0.1, yB = tall ? safe * 0.86 : safe * 0.84;
  const yr = r => yA + (r - 1) / (top - 1) * (yB - yA);

  // big number: fitted to the widest rank, "NR." sits small at its cap line
  const nd = String(Math.max(...ranks)).length;
  const digitW0 = Math.max(...'0123456789'.split('').map(c => textWidth(c, 100, F.font, F.weight))) / 100 + F.ls;
  const prefEm = tw('NR.', 30) / 100, gapEm = 0.06;
  const big = Math.min(tall ? 400 : safe * 0.4, maxGW / (nd * digitW0 + prefEm + gapEm));
  const digitW = digitW0 * big, ps = big * 0.3, prefW = tw('NR.', ps), numX = prefW + big * gapEm;
  const LH = big * 1.1, NV = vm(big, LH), capH = NV.cap;
  const finalW = numX + String(ranks[n - 1]).length * digitW;
  const sF = clamp(maxGW / finalW, 1, 1.4);

  // name tag + time label share a row above the number, one size fitted to the longest label
  const longest = Math.max(0, ...steps.slice(0, n).map(s => tw(s, 100))) / 100;
  let ts = clamp(big * 0.17, 44, tall ? 64 : 50);
  const rowW = s => tw(name, s, 0.04) + s * 0.64 + (longest ? s * 0.45 + longest * s : 0);
  while (rowW(ts) > maxGW && ts > 36) ts -= 1;
  const pillH = ts * 1.22, pillW = tw(name, ts, 0.04) + ts * 0.64, gapA = Math.max(14, big * 0.07);
  const above = s => capH * s / 2 + gapA + pillH, below = s => capH * s / 2;
  const gyMin = above(sF) + 20, gyMax = safe - below(sF) - 20;

  const dark = lum(S.bg) < 0.5;
  const rule = `color-mix(in srgb, ${S.ink} ${dark ? 34 : 26}%, ${S.bg})`;
  const stack = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${W / 2}px ${safe / 2}px` });
  const txt = (parent, s, size, color, st = {}) => {
    const e = el('div', parent, { position: 'absolute', left: '0', top: '0', font: fnt(size), letterSpacing: F.ls + 'em', lineHeight: size + 'px', color, whiteSpace: 'pre', ...st });
    e.textContent = s;
    return e;
  };

  // timing: the climb compresses on short moments, the final rank always holds >= 0.6 s
  const k = clamp((d - 1.2) / 1.9, 0.6, 1);
  const tG = 0.2 + 0.25 * k, c0 = tG + 0.55 * k + 0.1, room = Math.max(0.3, d - 0.22 - 0.62 - c0);
  let stepT, mv;
  if (n === 2) { stepT = room; mv = Math.min(0.5, room); }
  else { stepT = room / (n - 2 + 0.62); mv = 0.62 * stepT; if (mv > 0.42) { mv = 0.42; stepT = (room - 0.42) / (n - 2); } }
  const tStep = i => c0 + (i - 1) * stepT;          // i = 1..n-1: leaves ranks[i-1] for ranks[i]
  const tLand = tStep(n - 1) + mv;
  const N = t => {
    let v = ranks[0];
    for (let i = 1; i < n; i++) if (t >= tStep(i)) v = lerp(ranks[i - 1], ranks[i], ease.inOutCubic(seg(t, tStep(i), tStep(i) + mv)));
    return v;
  };
  // the marker springs to each stop after a small crouch
  const markY = t => {
    let y = yr(ranks[0]);
    for (let i = 1; i < n; i++) {
      const t0 = tStep(i);
      if (t >= t0 - 0.14) {
        const crouch = Math.sin(Math.PI * seg(t, t0 - 0.14, t0 + 0.04)) * Math.min(14, big * 0.04) * Math.sign(ranks[i - 1] - ranks[i]);
        y = lerp(yr(ranks[i - 1]), yr(ranks[i]), spring(t - t0, 1.9, 0.6)) + crouch;
      }
    }
    return y;
  };
  // when N passes a value during the climb (bisection inside the step that crosses it)
  const crossAt = v => {
    for (let i = 1; i < n; i++) {
      const a = ranks[i - 1], b = ranks[i];
      if ((a - v) * (b - v) > 0 || a === b) continue;
      let lo = tStep(i), hi = tStep(i) + mv;
      for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if ((N(m) - v) * (a - v) > 0) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
    return null;
  };

  // ---- ladder ----
  const lad = el('div', stack, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 });
  const spine = el('div', lad, { position: 'absolute', left: spineX - 3 + 'px', top: yA - 24 + 'px', width: '6px', height: yB - yA + 48 + 'px', background: rule, borderRadius: '3px', transformOrigin: '50% 100%' });
  const ticks = [];
  const tickVals = [1];
  for (let r = minor; r <= top; r += minor) tickVals.push(r);
  for (const r of tickVals) {
    const isMaj = r === 1 || r % major === 0;
    const len = isMaj ? 36 : 18;
    const e = el('div', lad, { position: 'absolute', left: spineX - len + 'px', top: yr(r) - (isMaj ? 2 : 1.5) + 'px', width: len + 'px', height: (isMaj ? 4 : 3) + 'px', background: isMaj ? S.muted : rule, transformOrigin: '100% 50%' });
    ticks.push({ e, r });
  }
  // labels right-aligned left of the spine; the threshold gets a stacked "TOP / 100" instead
  const ls = tall ? 74 : 50, LV = vm(ls);
  const labelX = W - (spineX - 50);
  const labels = [];
  const lineY = lineR ? yr(lineR) : null;
  for (const r of tickVals.filter(r => r === 1 || r % major === 0)) {
    if (lineR && Math.abs(yr(r) - lineY) < ls * 1.25) continue;
    labels.push({ e: txt(lad, String(r), ls, S.muted, { left: 'auto', right: labelX + 'px', top: yr(r) - LV.mid + 'px' }), r });
  }
  let topTag = null;
  if (lineR) {
    const s1 = ls * 0.6, V1 = vm(s1);
    const box = el('div', lad, { position: 'absolute', right: labelX + 'px', top: '0', width: '0', height: '0', zIndex: 3 });
    const num = txt(box, String(lineR), ls, S.muted, { left: 'auto', right: '0', top: -LV.mid + 'px' });
    const word = txt(box, 'TOP', s1, S.muted, { left: 'auto', right: '0', top: -LV.cap / 2 - s1 * 0.32 - V1.cap / 2 - V1.mid + 'px', letterSpacing: '0.12em' });
    box.style.top = lineY + 'px';
    topTag = { box, num, word };
    labels.push({ e: box, r: lineR, tag: true });
  }
  // ranking name runs up the left edge
  let listEl = null;
  if (list) {
    let s = tall ? 50 : 44;
    const span = (yB - yA) * 0.92;
    while (tw(list, s, 0.16) > span && s > 30) s -= 1;
    const w = tw(list, s, 0.16), V = vm(s);
    // rotated about its top-left corner: the cap centre lands on x = 82, the text centred on the ladder
    listEl = txt(lad, list, s, S.muted, { letterSpacing: '0.16em', transformOrigin: '0 0' });
    listEl.style.transform = `translate(${82 - V.mid}px, ${(yA + yB) / 2 + w / 2}px) rotate(-90deg)`;
  }

  // ---- threshold line (svg, broken around the athlete's group) ----
  const svg = el('svg', stack, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 2 }, { viewBox: `0 0 ${W} ${H}` });
  let thr = null;
  if (lineR) {
    const id = 'rc-m-' + Math.round(lineY);
    const defs = el('defs', svg);
    const mask = el('mask', defs, {}, { id, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: W, height: H });
    el('rect', mask, {}, { x: '0', y: '0', width: W, height: H, fill: '#fff' });
    const hole = el('rect', mask, {}, { x: '0', y: '0', width: '0', height: '0', fill: '#000', rx: '8' });
    const g = el('g', svg, {}, { mask: `url(#${id})` });
    const x0 = spineX - 34, x1 = W - 40;
    const flash = el('rect', g, {}, { x: '0', y: lineY, width: W, height: '0', fill: S.accent });
    const dash = el('line', g, {}, { x1: x0, y1: lineY, x2: x1, y2: lineY, stroke: rule, 'stroke-width': 3, 'stroke-dasharray': '14 12' });
    const solid = el('line', g, {}, { x1: x0, y1: lineY, x2: x0, y2: lineY, stroke: S.accent, 'stroke-width': 4, 'stroke-linecap': 'round' });
    thr = { hole, flash, dash, solid, x0, x1, tc: crossAt(lineR + 0.5) };
  }
  const arm = el('path', svg, {}, { fill: 'none', stroke: S.accent, 'stroke-width': tall ? 7 : 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

  // ---- progress fill, stop dots, marker ----
  const fill = el('div', stack, { position: 'absolute', left: spineX - 5 + 'px', top: '0', width: '10px', height: '0', background: S.accent, borderRadius: '4px', zIndex: 3 });
  const dots = ranks.slice(0, -1).map(r => el('div', stack, { position: 'absolute', left: spineX - 12 + 'px', top: yr(r) - 12 + 'px', width: '24px', height: '24px', boxSizing: 'border-box', borderRadius: '50%', background: S.bg, border: `5px solid ${S.accent}`, zIndex: 4 }));
  const mr = tall ? 22 : 16;
  const marker = el('div', stack, { position: 'absolute', left: spineX - mr + 'px', top: -mr + 'px', width: mr * 2 + 'px', height: mr * 2 + 'px', boxSizing: 'border-box', borderRadius: '50%', background: S.accent, border: `5px solid ${S.bg}`, zIndex: 5 });

  // ---- the athlete's group: local origin = cap centre of the big number, at its left edge ----
  const group = el('div', stack, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', zIndex: 6 });
  const row = el('div', group, { position: 'absolute', left: '0', top: -capH / 2 - gapA - pillH + 'px', width: maxGW + 'px', height: pillH + 'px' });
  const pill = el('div', row, { position: 'absolute', left: '0', top: '0', width: pillW + 'px', height: pillH + 'px', borderRadius: ts * 0.14 + 'px', background: S.ink, overflow: 'hidden' });
  txt(pill, name, ts, S.bg, { left: ts * 0.32 + 'px', top: pillH / 2 - vm(ts).mid + 'px', letterSpacing: '0.04em' });
  const labs = steps.slice(0, n).map(s => {
    if (!s) return null;
    const m = el('div', row, { position: 'absolute', left: pillW + ts * 0.45 + 'px', top: -ts * 0.2 + 'px', width: maxGW + 'px', height: pillH + ts * 0.4 + 'px', overflow: 'hidden' });
    const e = txt(m, s, ts, S.muted, { top: pillH / 2 + ts * 0.2 - vm(ts).mid + 'px' });
    return { m, e };
  });
  const numBlock = el('div', group, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', transformOrigin: '0 0' });
  const PV = vm(ps);
  const pref = txt(numBlock, 'NR.', ps, S.muted, { top: -capH / 2 + PV.cap / 2 - PV.mid + 'px' });
  const cols = Array.from({ length: nd }, (_, j) => {
    const kk = nd - 1 - j; // decimal place
    const box = el('div', numBlock, { position: 'absolute', left: '0', top: -LH / 2 + 'px', width: digitW + 'px', height: LH + 'px', overflow: 'hidden',
      maskImage: 'linear-gradient(transparent, #000 13%, #000 87%, transparent)', WebkitMaskImage: 'linear-gradient(transparent, #000 13%, #000 87%, transparent)' });
    const strip = el('div', box, { position: 'absolute', left: '0', top: '0', width: digitW + 'px', textAlign: 'center', font: fnt(big), lineHeight: LH + 'px', color: S.ink, willChange: 'transform' });
    for (let v = 0; v <= 10; v++) el('div', strip, { height: LH + 'px' }).textContent = v % 10;
    return { box, strip, kk, j };
  });
  // a column is shown while the number has that many digits; it folds away as the rank drops below 10^k
  const visTimes = cols.map(c => {
    if (c.kk === 0) return null;
    const p = 10 ** c.kk;
    return { p, tc: crossAt(p - 0.5) };
  });
  const colW = (c, t) => {
    if (c.kk === 0) return 1;
    const { p, tc } = visTimes[c.j];
    const v0 = ranks[0] >= p ? 1 : 0, v1 = ranks[n - 1] >= p ? 1 : 0;
    if (tc === null || v0 === v1) return v0;
    return lerp(v0, v1, ease.inOutCubic(seg(t, tc - 0.04, tc + 0.24)));
  };
  const colPos = (c, v) => {
    if (c.kk === 0) return v;
    const p = 10 ** c.kk, q = Math.floor(v / p), rem = v - q * p;
    return q + Math.max(0, rem - (p - 1));
  };
  const tN = tG + 0.04;
  const pos = (c, t) => {
    const e = ease.outCubic(seg(t, tN + c.j * 0.06, tN + c.j * 0.06 + 0.42 * k));
    return colPos(c, N(t)) + (1 - e) * (4 + 2 * c.j);
  };

  return {
    sounds: [...Array.from({ length: n - 2 }, (_, j) => ({ t: tStep(j + 1) + mv, s: 'click' })), { t: tLand, s: 'ding' }].reduce((a, c) => (a.length && c.t - a[a.length - 1].t < 0.25 ? a : [...a, c]), []), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      stack.style.transform = `scale(${1 + 0.035 * ease.inOutCubic(seg(t, 0, d))})`;

      // ladder builds from the bottom
      spine.style.transform = `scaleY(${ease.inOutCubic(seg(t, 0.08, 0.08 + 0.55 * k))})`;
      for (const T of ticks) {
        const a = 0.12 + 0.5 * k * (1 - (T.r - 1) / (top - 1));
        const p = ease.outQuart(seg(t, a, a + 0.3));
        T.e.style.transform = `scaleX(${p})`;
        T.e.style.opacity = p;
      }
      for (const L of labels) {
        const a = 0.18 + 0.5 * k * (1 - (L.r - 1) / (top - 1));
        const p = ease.outQuart(seg(t, a, a + 0.4));
        L.e.style.opacity = p;
        L.e.style.transform = `translateY(${(1 - p) * ls * 0.5}px)`;
      }
      if (listEl) {
        const p = ease.inOutCubic(seg(t, 0.2, 0.2 + 0.6 * k));
        listEl.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
      }

      // the climb
      const v = N(t), my = markY(t);
      const gin = ease.outQuart(seg(t, tG, tG + 0.45));
      const land = spring(t - tLand, 2.4, 0.5);
      const sc = 1 + (sF - 1) * land;
      const gy = clamp(my, gyMin, gyMax);
      // marker pops onto the spine, the arm draws out to the group
      const mp = spring(t - tG + 0.05, 3, 0.45);
      marker.style.transform = `translateY(${my}px) scale(${Math.max(0, mp)})`;
      const ax0 = spineX + mr + 4, ax1 = groupX - 22;
      const armP = ease.inOutCubic(seg(t, tG, tG + 0.3));
      const gx = groupX - (1 - gin) * 40;
      arm.setAttribute('d', `M${ax0} ${my} L${ax0 + 18} ${my} L${lerp(ax0 + 18, ax1, armP)} ${lerp(my, gy, armP)}`);
      arm.style.opacity = armP > 0 ? 1 : 0;
      // the accent fill climbs the spine behind the marker; passed stops stay as rings
      const fy0 = yr(ranks[0]);
      fill.style.top = Math.min(my, fy0) + 'px';
      fill.style.height = Math.max(0, fy0 - my) + 'px';
      dots.forEach((e, i) => {
        const p = spring(t - tStep(i + 1) - 0.05, 3.2, 0.5);
        e.style.transform = `scale(${Math.max(0, p)})`;
        e.style.opacity = p > 0 ? 1 : 0;
      });

      group.style.transform = `translate(${gx}px, ${gy}px)`;
      group.style.opacity = clamp(gin * 1.6);
      // name tag wipes open, lifted clear of the number as it grows at the end
      const pw = ease.inOutCubic(seg(t, tG + 0.05, tG + 0.4));
      pill.style.clipPath = `inset(0 ${(1 - pw) * 100}% 0 0 round ${ts * 0.14}px)`;
      row.style.transform = `translateY(${-(sc - 1) * capH / 2}px)`;
      // time label of the current stop rises in through its mask, the previous one rises out
      labs.forEach((L, i) => {
        if (!L) return;
        const tin = i === 0 ? tG + 0.3 : tStep(i) + 0.14;
        const tout = i < n - 1 ? tStep(i + 1) + 0.02 : 1e9;
        const pi = ease.outQuart(seg(t, tin, tin + 0.4)), po = ease.inCubic(seg(t, tout, tout + 0.2));
        L.e.style.transform = `translateY(${((1 - pi) - po) * pillH * 1.1}px)`;
        L.m.style.display = pi > 0 && po < 1 ? '' : 'none';
      });

      // the odometer
      numBlock.style.transform = `scale(${sc})`;
      pref.style.opacity = clamp(seg(t, tN, tN + 0.3));
      let x = numX;
      const accentP = ease.inOutCubic(seg(t, tLand - 0.06, tLand + 0.22));
      const col = accentP > 0 ? `color-mix(in srgb, ${S.accent} ${(accentP * 100).toFixed(1)}%, ${S.ink})` : S.ink;
      for (const c of cols) {
        const w = colW(c, t);
        c.box.style.display = w > 0.001 ? '' : 'none';
        c.box.style.transform = `translateX(${x}px) scaleY(${0.6 + 0.4 * w})`;
        c.box.style.opacity = w;
        x += w * digitW;
        const p = pos(c, t), dp = Math.abs(p - pos(c, t - 1 / 60));
        const m = ((p % 10) + 10) % 10;
        c.strip.style.transform = `translateY(${-m * LH}px)`;
        c.strip.style.filter = dp > 0.08 ? `blur(${Math.min(big * 0.02, dp * big * 0.012).toFixed(2)}px)` : 'none';
        c.strip.style.color = col;
      }

      // threshold: the line breaks around the group; when the rank passes it, it flashes and turns accent
      if (thr) {
        const p = ease.outQuart(seg(t, 0.25, 0.25 + 0.5 * k));
        thr.dash.setAttribute('x2', lerp(thr.x0, thr.x1, p));
        const bw = Math.max(pillW + (longest ? ts * 0.45 + longest * ts : 0), numX * sc + (x - numX) * sc) + 32;
        const by0 = gy - above(sc) - 14, by1 = gy + below(sc) + 14;
        thr.hole.setAttribute('x', gx - 20); thr.hole.setAttribute('width', bw);
        thr.hole.setAttribute('y', by0); thr.hole.setAttribute('height', Math.max(0, by1 - by0));
        const tc = thr.tc;
        const f = tc === null ? 0 : seg(t, tc, tc + 0.3);
        thr.solid.setAttribute('x2', lerp(thr.x0, thr.x1, ease.outCubic(f)));
        thr.solid.style.opacity = f > 0 ? 1 : 0;
        thr.solid.setAttribute('stroke-width', 4 + 6 * Math.sin(Math.PI * seg(t, tc ?? 1e9, (tc ?? 1e9) + 0.4)));
        const fl = tc === null ? 0 : seg(t, tc, tc + 0.5);
        const fh = lerp(6, safe * 0.09, ease.outCubic(fl));
        thr.flash.setAttribute('y', lineY - fh / 2); thr.flash.setAttribute('height', fh);
        thr.flash.style.opacity = fl > 0 && fl < 1 ? (1 - fl) * 0.22 : 0;
        if (topTag) {
          const on = tc !== null && t >= tc;
          const pop = tc === null ? 0 : Math.sin(Math.PI * seg(t, tc, tc + 0.35));
          topTag.num.style.color = topTag.word.style.color = on ? S.accent : S.muted;
          topTag.num.style.transform = topTag.word.style.transform = `scale(${1 + 0.18 * pop})`;
          topTag.num.style.transformOrigin = topTag.word.style.transformOrigin = '100% 50%';
        }
      }
    },
  };
}
