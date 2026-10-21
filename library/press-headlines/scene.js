// Press headlines: a sports page is tossed onto the desk, the main headline slams down onto it
// (scale-down with a three-frame shake), the smaller headlines stack in, and a marker hits one word.
// Motion adapted from HyperFrames "headline-slam" (Apache-2.0, HeyGen).
import { el, stage } from '/engine/src/util.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// the condensed face: make sure it is in before we measure
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const rgba = (hex, a) => {
  const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return `rgba(${parseInt(f.slice(0, 2), 16)},${parseInt(f.slice(2, 4), 16)},${parseInt(f.slice(4, 6), 16)},${a})`;
};
const lum = hex => {
  const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return (0.299 * parseInt(f.slice(0, 2), 16) + 0.587 * parseInt(f.slice(2, 4), 16) + 0.114 * parseInt(f.slice(4, 6), 16)) / 255;
};

// vertical metrics of a face from the canvas: where the baseline sits in a CSS line box, and the cap height
const mc = document.createElement('canvas').getContext('2d');
function metrics(family, weight, size) {
  mc.font = `${weight} ${size}px "${family}"`;
  const m = mc.measureText('HXÄ'), h = mc.measureText('H');
  const asc = m.fontBoundingBoxAscent ?? size * 0.9, desc = m.fontBoundingBoxDescent ?? size * 0.25;
  return { asc, desc, cap: h.actualBoundingBoxAscent ?? size * 0.7 };
}
// a line box of height lh whose baseline lands at y: returns its top
const boxTop = (M, lh, y) => y - ((lh - (M.asc + M.desc)) / 2 + M.asc);

// greedy word wrap
function wrapWords(text, maxW, size, family, weight, ls) {
  const words = text.split(/\s+/).filter(Boolean), lines = [];
  const w = s => textWidth(s, size, family, weight) + s.length * ls * size;
  let cur = '';
  for (const word of words) {
    const tryL = cur ? cur + ' ' + word : word;
    if (!cur || w(tryL) <= maxW) cur = tryL; else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// best stacking of the headline: every way to break the words into 1-4 lines, the one that sets biggest
function stackHeadline(words, maxW, maxH, maxSize, family, weight, ls, capRatio, pitch) {
  const w1 = s => (textWidth(s, 100, family, weight) + s.length * ls * 100) / 100;
  let best = null;
  const n = words.length;
  for (let lines = 1; lines <= Math.min(4, n); lines++) {
    // all break combinations (headlines are short, so this is tiny)
    const combos = [];
    const rec = (start, left, acc) => {
      if (left === 1) { combos.push([...acc, words.slice(start).join(' ')]); return; }
      for (let i = start + 1; i <= n - left + 1; i++) rec(i, left - 1, [...acc, words.slice(start, i).join(' ')]);
    };
    rec(0, lines, []);
    for (const c of combos) {
      const widest = Math.max(...c.map(w1));
      const hUnits = capRatio + (lines - 1) * capRatio * pitch; // cap height of the stack per 1px of font size
      const size = Math.min(maxSize, maxW / widest, maxH / hUnits);
      // tabloids stack big, but a lonely one-word line costs a little
      const score = size * (1 - 0.03 * (lines - 1));
      if (!best || score > best.score) best = { lines: c, size, score };
    }
  }
  return best;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const C = ctx.content;
  const Cf = S.cond || S.display, Df = S.display, Bf = S.body;
  const light = lum(S.bg) > 0.6;
  // dark looks: a white page on the dark desk, printed in the background colour.
  // light look: a white page on a faintly grey desk, printed in ink.
  const paper = light ? S.bg : S.ink, print = light ? S.ink : S.bg;
  const shell = cutaway(ctx, { bg: S.bg });
  if (light) el('div', shell.panel, { position: 'absolute', inset: '0', background: rgba(S.muted, 0.16) });

  const headline = (C.headline || 'Der schwarze Fleck').trim().toUpperCase();
  const more = (Array.isArray(C.more) ? C.more : [C.more]).map(s => (s || '').trim()).filter(Boolean).slice(0, 2);
  const mark = (C.mark || '').trim().toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
  const mast = (C.paper || 'SPORT').trim().toUpperCase().slice(0, 14);
  const date = (C.date || '').trim();

  // ---------- layout
  const safe = ctx.region?.safeH ?? H * 0.86;
  const wide = safe < 1000; // halves and landscape: headline left, smaller headlines stacked beside it
  const outer = wide ? 26 : 70;
  const avail = safe - outer * 2;
  const SW = wide ? W - 76 : W - 120, pad = wide ? 38 : 56, inner = SW - pad * 2;
  const Mc = metrics(Cf.font, Cf.weight, 100), capR = Mc.cap / 100;
  const hls = Math.max(Cf.ls, 0.005), pitch = 1.2;

  const sheet = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: SW + 'px', background: paper, transformOrigin: '50% 50%', willChange: 'transform' });
  const sheetIn = el('div', sheet, { position: 'absolute', left: '0', top: '0', width: SW + 'px', height: '100%' });
  const box = (parent, x, y, w, h, bg, z = 1) => el('div', parent, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', background: bg, zIndex: z });
  const text = (parent, str, { x = 0, base, size, f, color = print, ls = 0, align = 'left', w = null, z = 2 }) => {
    const M = metrics(f.font, f.weight, size), lh = size * 1.3;
    const e = el('div', parent, { position: 'absolute', left: (align === 'center' ? x - (w ?? 0) / 2 : align === 'right' ? x - (w ?? 0) : x) + 'px', top: boxTop(M, lh, base) + 'px', width: w ? w + 'px' : 'auto',
      height: lh + 'px', lineHeight: lh + 'px', whiteSpace: 'nowrap', textAlign: align, font: `${f.weight} ${size}px "${f.font}"`, letterSpacing: ls + 'em', color, zIndex: z });
    e.textContent = str;
    return e;
  };

  // masthead
  const reveals = []; // things that print in after the slam: { e, at, kind }
  let y = pad, mastH;
  const rules = [];
  if (!wide) {
    const ms = Math.min(176, inner / ((textWidth(mast, 100, Cf.font, Cf.weight) + mast.length * 0.08 * 100) / 100));
    rules.push(box(sheetIn, pad, y, inner, 7, print));
    y += 7 + 30;
    text(sheetIn, mast, { x: SW / 2, w: SW, base: y + ms * capR, size: ms, f: Cf, ls: 0.08, align: 'center' });
    y += ms * capR + 30;
    rules.push(box(sheetIn, pad, y, inner, 2, print));
    if (date) {
      text(sheetIn, date, { x: SW / 2, w: SW, base: y + 14 + 30 * 0.72, size: 30, f: Bf, ls: 0.02, align: 'center', color: rgba(print, 0.72) });
      y += 2 + 14 + 30 * 0.72 + 16;
    } else y += 10;
    rules.push(box(sheetIn, pad, y, inner, 5, print));
    y += 5;
  } else {
    const ms = Math.min(80, avail * 0.12);
    text(sheetIn, mast, { x: pad, base: y + ms * capR, size: ms, f: Cf, ls: 0.06 });
    if (date) text(sheetIn, date, { x: SW - pad, w: inner, base: y + ms * capR, size: 24, f: Bf, ls: 0.02, align: 'right', color: rgba(print, 0.72) });
    y += ms * capR + 16;
    rules.push(box(sheetIn, pad, y, inner, 5, print));
    y += 5 + 6;
    rules.push(box(sheetIn, pad, y, inner, 1.5, print));
    y += 1.5;
  }
  mastH = y;
  const gapA = wide ? 30 : 46;
  y += gapA;

  // smaller headlines: sized and wrapped first, the main headline gets the rest of the page
  const subCol = wide ? (more.length ? Math.round(inner * 0.34) : 0) : more.length > 1 ? (inner - 44) / 2 : inner;
  const colGap = wide ? 30 : 44;
  let subSize = wide ? 44 : 58, subs;
  const subLs = Math.min(Df.ls, -0.02);
  for (;;) {
    subs = more.map(s => wrapWords(s, subCol, subSize, Df.font, Df.weight, subLs));
    if (subs.every(l => l.length <= 3) || subSize <= 36) break;
    subSize -= 2;
  }
  const subLead = subSize * 1.08, Ms = metrics(Df.font, Df.weight, subSize), subCap = Ms.cap;
  const subH = l => subCap + (l.length - 1) * subLead;
  const bars = wide ? 0 : 4, barGap = 34, barH = 15;
  let lowerH = 0;
  if (!wide) lowerH = 40 + 2 + 34 + (subs.length ? Math.max(...subs.map(subH)) + 34 : 0) + bars * barGap - (barGap - barH);
  const subStackH = wide ? subs.reduce((a, l, i) => a + subH(l) + (i ? 56 : 0), 0) : 0;

  const hW = wide && more.length ? inner - subCol - colGap * 2 - 2 : inner;
  const hBudget = Math.max(120, avail - mastH - gapA - pad - lowerH);
  const words = headline.split(/\s+/).filter(Boolean);
  const st = stackHeadline(words, hW * 0.94, hBudget, wide ? 240 : 300, Cf.font, Cf.weight, hls, capR, pitch);
  const hs = st.size, hCap = hs * capR, hPitch = hCap * pitch;
  const hBlock = hCap + (st.lines.length - 1) * hPitch;
  const bodyH = wide ? Math.max(hBlock, subStackH) : hBlock;
  const hTop = y + (wide ? (bodyH - hBlock) / 2 : 0);

  // headline: one wrapper that slams; the marker band sits behind the words inside it
  const hl = el('div', sheetIn, { position: 'absolute', left: pad + 'px', top: hTop + 'px', width: hW + 'px', height: hBlock + 'px', transformOrigin: '50% 55%', zIndex: 5, willChange: 'transform' });
  const hsvg = el('svg', hl, { position: 'absolute', left: '0', top: '0', width: hW + 'px', height: hBlock + 'px', overflow: 'visible', zIndex: 0 }, { viewBox: `0 0 ${hW} ${hBlock}` });
  const Mh = metrics(Cf.font, Cf.weight, hs), hlh = hs * 1.2;
  const lw = s => textWidth(s, hs, Cf.font, Cf.weight) + s.length * hls * hs;
  let markBox = null;
  st.lines.forEach((line, i) => {
    const base = hCap + i * hPitch;
    const e = el('div', hl, { position: 'absolute', left: '0', top: boxTop(Mh, hlh, base) + 'px', height: hlh + 'px', lineHeight: hlh + 'px', whiteSpace: 'pre',
      font: `${Cf.weight} ${hs}px "${Cf.font}"`, letterSpacing: hls + 'em', color: print, zIndex: 1 });
    e.textContent = line;
    if (mark && !markBox) {
      const ws = line.split(' ');
      const k = ws.findIndex(w => w.replace(/[^\p{L}\p{N}]/gu, '') === mark);
      if (k >= 0) {
        const pre = ws.slice(0, k).join(' ') + (k ? ' ' : '');
        const x0 = pre ? lw(pre) : 0, x1 = x0 + lw(ws[k]) - hls * hs;
        markBox = { x0, x1, base };
      }
    }
  });
  // the one green moment: a marker band behind the word, or (no word given) a hand-drawn underline under the last line
  let marker;
  if (markBox) {
    const { x0, x1, base } = markBox, cy = base - hCap * 0.5, padX = Math.min(hCap * 0.12, hW * 0.03);
    marker = new Stroke(hsvg, [[x0 - padX, cy + hCap * 0.04], [(x0 + x1) / 2, cy - hCap * 0.03], [x1 + padX, cy + hCap * 0.01]],
      { width: hCap * 1.24, color: S.accent, taperIn: 0.01, taperOut: 0.03, wobble: 0.035, seed: 3 });
  } else {
    const last = st.lines[st.lines.length - 1], base = hCap + (st.lines.length - 1) * hPitch;
    marker = new Stroke(hsvg, wave(0, base + hCap * 0.2, lw(last), base + hCap * 0.14, { amp: hCap * 0.04, waves: 1.2 }), { width: Math.max(10, hCap * 0.1), color: S.accent, taperOut: 0.3 });
  }

  // smaller headlines (and column text) that print in after the slam
  const lineReveal = (parent, str, x, base, w) => {
    const lh = subSize * 1.25, top = boxTop(Ms, lh, base);
    const mask = el('div', parent, { position: 'absolute', left: x + 'px', top: top + 'px', width: w + 40 + 'px', height: lh + 'px', overflow: 'hidden', zIndex: 3 });
    const e = el('div', mask, { position: 'absolute', left: '0', top: '0', height: lh + 'px', lineHeight: lh + 'px', whiteSpace: 'nowrap', font: `${Df.weight} ${subSize}px "${Df.font}"`, letterSpacing: subLs + 'em', color: print });
    e.textContent = str;
    return e;
  };
  const items = []; // { kind: 'line'|'rule'|'vrule'|'bar', e, i }
  if (wide) {
    const sx = pad + hW + colGap;
    if (more.length) {
      const vr = box(sheetIn, sx, y, 2, bodyH, print); vr.style.transformOrigin = '50% 0'; items.push({ kind: 'vrule', e: vr, i: 0 });
    }
    let sy = y + (bodyH - subStackH) / 2, k = 0;
    subs.forEach((lines, j) => {
      if (j) { const r = box(sheetIn, sx + 2 + colGap, sy + 26, subCol, 2, rgba(print, 0.3)); r.style.transformOrigin = '0 50%'; items.push({ kind: 'rule', e: r, i: k++ }); sy += 56; }
      lines.forEach((l, i) => items.push({ kind: 'line', e: lineReveal(sheetIn, l, sx + 2 + colGap, sy + subCap + i * subLead, subCol), i: k++ }));
      sy += subH(lines);
    });
    y += bodyH;
  } else {
    y += hBlock + 40;
    const r = box(sheetIn, pad, y, inner, 2, print); r.style.transformOrigin = '0 50%'; items.push({ kind: 'rule', e: r, i: 0 });
    y += 2 + 34;
    const cols = Math.max(1, Math.min(2, more.length || 2)), cw = cols > 1 ? (inner - colGap) / 2 : inner;
    if (cols > 1) { const vr = box(sheetIn, pad + cw + colGap / 2 - 1, y, 2, lowerH - 76, rgba(print, 0.3)); vr.style.transformOrigin = '50% 0'; items.push({ kind: 'vrule', e: vr, i: 1 }); }
    const subTop = y, maxSub = subs.length ? Math.max(...subs.map(subH)) + 34 : 0;
    for (let c = 0; c < cols; c++) {
      const x = pad + c * (cw + colGap);
      let k = 1 + c * 2;
      (subs[c] || []).forEach((l, i) => items.push({ kind: 'line', e: lineReveal(sheetIn, l, x, subTop + subCap + i * subLead, cw), i: k++ }));
      // column text: grey bars, the last one short
      for (let b = 0; b < bars; b++) {
        const bw = b === bars - 1 ? cw * (0.42 + 0.2 * c) : cw * (b % 2 ? 0.97 : 1);
        const e = box(sheetIn, x, subTop + maxSub + b * barGap, bw, barH, rgba(print, 0.13));
        e.style.borderRadius = '2px'; e.style.transformOrigin = '0 50%';
        items.push({ kind: 'bar', e, i: k + b });
      }
    }
    y += lowerH - 76;
  }
  const SH = y + pad;
  sheet.style.height = SH + 'px';
  const sx0 = (W - SW) / 2, sy0 = outer + (avail - SH) / 2;
  sheet.style.left = sx0 + 'px'; sheet.style.top = sy0 + 'px';

  // ---------- timing
  const T_SHEET = 0.06, T_LAND = 0.5;          // page tossed in
  const T_SLAM = 0.5, SLAM = 0.36, HIT = 0.15; // headline slam; the shake fires when it visually lands
  const hit = T_SLAM + HIT;
  const T_SUB = hit + 0.14;
  const T_MARK = hit + 0.32;
  const T_OUT = d - 0.46;
  const F = 1 / 30;
  const shakeAt = t => {
    // three frames, deterministic: right-up, left-down, home
    const k = Math.floor((t - hit) / F);
    const a = Math.min(W, H) * 0.009;
    return k === 0 ? [a, -a * 0.6] : k === 1 ? [-a * 0.7, a * 0.4] : k === 2 ? [a * 0.25, -a * 0.15] : [0, 0];
  };

  return {
    sounds: [{ t: hit, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // page: tossed in from below with a turn, lands flat-ish, then a slow push-in for the rest of its life
      const pin = ease.outExpo(seg(t, T_SHEET, T_LAND));
      const push = ease.inOutCubic(seg(t, T_LAND, T_OUT));
      const pout = ease.inQuart(seg(t, T_OUT, d - 0.08));
      // the slam pushes the page down into the desk for a moment
      const dent = t > hit ? (1 - spring(t - hit, 4.5, 0.42)) : 0;
      const [shx, shy] = shakeAt(t);
      const ty = (1 - pin) * H * 0.75 - pout * H * 1.25;
      const rot = lerp(9, -1.4, pin) + 0.5 * push - 5 * pout;
      const sc = (lerp(1.06, 1, pin) + 0.035 * push) * (1 - 0.018 * dent);
      sheet.style.transform = `translate(${shx}px, ${ty + shy}px) rotate(${rot}deg) scale(${sc})`;
      sheet.style.opacity = clamp(seg(t, T_SHEET, T_SHEET + 0.08));
      const lift = 1 - pin + pout;
      sheet.style.boxShadow = `0 ${18 + 50 * lift}px ${50 + 80 * lift}px rgba(0,0,0,${light ? 0.16 + 0.1 * lift : 0.45})`;

      // headline: drops from 1.6× onto the page, its shadow tightening as it lands
      const p = seg(t, T_SLAM, T_SLAM + SLAM), s = lerp(1.6, 1, ease.outExpo(p));
      hl.style.transform = `scale(${s})`;
      hl.style.opacity = clamp(seg(t, T_SLAM, T_SLAM + 0.07));
      const fly = clamp((s - 1) / 0.6);
      hl.style.filter = fly > 0.01 ? `drop-shadow(0 ${(fly * 34).toFixed(1)}px ${(6 + fly * 30).toFixed(1)}px ${rgba(light ? S.ink : S.bg, 0.35 * fly)})` : 'none';

      // marker
      marker.draw(ease.inOutCubic(seg(t, T_MARK, T_MARK + 0.3)));

      // masthead rules settle in with the page
      rules.forEach((r, i) => { r.style.transformOrigin = '0 50%'; r.style.transform = `scaleX(${ease.outQuart(seg(t, 0.06 + i * 0.05, 0.5 + i * 0.05))})`; });

      // smaller headlines stack in line by line, rules draw, column text wipes on
      for (const it of items) {
        const a = T_SUB + it.i * 0.055;
        if (it.kind === 'line') {
          const q = ease.outQuart(seg(t, a, a + 0.42));
          it.e.style.transform = `translateY(${(1 - q) * 105}%)`;
        } else if (it.kind === 'rule') it.e.style.transform = `scaleX(${ease.outQuart(seg(t, a - 0.06, a + 0.4))})`;
        else if (it.kind === 'vrule') it.e.style.transform = `scaleY(${ease.outQuart(seg(t, a - 0.04, a + 0.45))})`;
        else it.e.style.transform = `scaleX(${ease.outCubic(seg(t, a + 0.1, a + 0.45))})`;
      }
    },
  };
}
