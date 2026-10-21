// Athlete stat card: a broadcast lower-third blown up to a full card. The cut-out rises into a pitch-lined
// window, the name lands in two weights (surname heavy), then each stat counts up while a hairline bar fills.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, clamp, lerp, spring } from '/engine/src/kit.js';

// the engine preloads display + body only; the numbers are set in the condensed face, so wait for it
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mix = (a, b, p) => `color-mix(in srgb, ${b} ${(clamp(p) * 100).toFixed(1)}%, ${a})`;

// "Bundesliga-Spiele 245" -> label + value; the value is the last run that starts with a number
function parseStat(line) {
  const s = String(line || '').trim();
  const m = s.match(/^(.*\S)\s+([^\s\d]{0,2}\d[\s\S]*)$/);
  const label = m ? m[1] : s, value = m ? m[2] : '';
  const nm = value.match(/\d[\d.,]*/);
  if (!nm) return { label, value, num: null };
  const raw = nm[0].replace(/[.,]+$/, '');
  const [int, frac] = raw.split(',');
  return {
    label, value, pre: value.slice(0, nm.index), post: value.slice(nm.index + raw.length),
    num: parseFloat(int.replace(/\./g, '') + (frac ? '.' + frac : '')), dec: frac ? frac.length : 0, group: int.includes('.'),
  };
}
// German number format, so "36.000" and "2,5" count up the way they are written
const fmt = (v, dec, group) => {
  let [i, f] = v.toFixed(dec).split('.');
  if (group) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return f ? i + ',' + f : i;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const D = S.display, B = S.body, K = S.cond || { font: 'Bebas Neue', weight: 400, ls: 0.01 };

  const parts = String(C.name || 'Diego Demme').trim().split(/\s+/);
  const surname = parts.pop().toUpperCase(), first = parts.join(' ');
  const role = C.role || '';
  const stats = (Array.isArray(C.stats) && C.stats.length ? C.stats : ['Bundesliga-Spiele 245', 'Länderspiele 1', 'Meistertitel 1'])
    .filter(Boolean).slice(0, 4).map(parseStat);
  const n = Math.max(1, stats.length);
  const img = ctx.assets?.image?.('image') || null;

  // bars: each stat's share of the biggest one, on a log scale so a "1" next to "245" still reads
  const nums = stats.map(s => s.num).filter(v => v != null && v > 0);
  const top = nums.length ? Math.max(...nums) : 1;
  stats.forEach(s => { s.prop = s.num == null ? 1 : top <= 1 ? 1 : 0.14 + 0.86 * Math.log(1 + s.num) / Math.log(1 + top); });

  const tw = (txt, size, f) => textWidth(txt, size, f.font, f.weight) + Math.max(0, txt.length - 1) * (f.ls || 0) * size;
  const fit = (txt, size, f, maxW, min = 10) => { while (size > min && tw(txt, size, f) > maxW) size *= 0.96; return size; };

  // ---- layout: tall card for full screen, photo-left card for a half ----
  const tall = H > W * 1.25;
  // everything that must be read stays above TikTok's own caption overlay
  const safe = Math.min(H, ctx.region?.safeH || H * (tall ? 0.86 : 0.7));
  let cw, ch, cardX, cardY, pad, colX, colW, s, f, rs, rowH, firstBase, surBase, roleBase, statsT, win;
  if (tall) {
    cw = Math.min(912, W - 144); ch = Math.min(safe - 100, 1660);
    cardX = (W - cw) / 2; cardY = (safe - ch) / 2;
    pad = 60; colX = pad; colW = cw - 2 * pad;
    s = fit(surname, 236, D, colW); f = clamp(Math.round(s * 0.36), 56, 84); f = fit(first, f, B, colW, 44);
    rs = fit(role, 48, B, colW, 34); rowH = n > 3 ? 132 : 150;
    const statsB = ch - pad + 4;
    statsT = statsB - n * rowH;
    roleBase = statsT - 62;
    surBase = roleBase - rs * 0.73 - 40;
    firstBase = surBase - s * 0.727 - 26;
    win = { x: 0, y: 0, w: cw, h: surBase + s * 0.2, fade: firstBase - f * 2.6, solid: firstBase - f * 0.6 };
  } else {
    const m = clamp(safe * 0.06, 20, 48);
    cw = W - 96; ch = safe - m - 10; cardX = 48; cardY = m;
    pad = clamp(ch * 0.065, 26, 52);
    const ww = Math.round(cw * 0.3);
    colX = ww + 52; colW = cw - colX - 46;
    s = fit(surname, Math.min(150, ch * 0.19), D, colW); f = clamp(Math.round(s * 0.42), 44, 70); f = fit(first, f, B, colW, 36);
    rs = fit(role, clamp(ch * 0.056, 34, 44), B, colW, 30);
    firstBase = pad + f * 0.73;
    surBase = firstBase + 16 + s * 0.727;
    roleBase = surBase + 28 + rs * 0.73;
    statsT = roleBase + 22;
    rowH = (ch - pad + 4 - statsT) / n;
    win = { x: 0, y: 0, w: ww, h: ch, fade: ch * 0.8 };
  }
  const vs = Math.min(rowH * 0.76, 120);
  const valW = Math.max(...stats.map(st => tw(st.value || '0', vs, K)), vs * 0.5);
  const ls = Math.min(...stats.map(st => fit(st.label, Math.min(52, rowH * (tall ? 0.36 : 0.5)), B, colW - valW - 28, 30)));

  // ---- build ----
  const cardFill = mix(S.bg, S.ink, 0.045);
  const line = mix(cardFill, S.ink, 0.3);
  const wrap = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', perspective: '1800px', zIndex: 5 });
  const card = el('div', wrap, { position: 'absolute', left: cardX + 'px', top: cardY + 'px', width: cw + 'px', height: ch + 'px', overflow: 'hidden',
    borderRadius: (tall ? 34 : 28) + 'px', background: cardFill, boxShadow: `inset 0 0 0 2px ${mix(cardFill, S.ink, 0.13)}, 0 40px 90px rgba(0,0,0,.22)`, transformOrigin: '50% 100%' });

  // photo window: studio light, a half pitch in hairlines, the person, a fade into the card
  const wEl = el('div', card, { position: 'absolute', left: win.x + 'px', top: win.y + 'px', width: win.w + 'px', height: win.h + 'px', overflow: 'hidden',
    background: `radial-gradient(ellipse 70% 55% at 50% 34%, ${mix(cardFill, S.ink, 0.09)}, ${cardFill} 100%)` });
  if (!tall) el('div', wEl, { position: 'absolute', right: '0', top: '0', width: '2px', height: '100%', background: mix(cardFill, S.ink, 0.13), zIndex: 6 });
  const ww = win.w, wh = win.h, inset = Math.min(ww, wh) * 0.07;
  const svg = el('svg', wEl, { position: 'absolute', left: '0', top: '0', width: ww + 'px', height: wh + 'px', overflow: 'visible' }, { viewBox: `0 0 ${ww} ${wh}` });
  const L = ww - 2 * inset, py0 = inset, hy = wh * (tall ? 0.8 : 0.84), cr = L * 0.22;
  const pbW = L * 0.62, pbH = wh * 0.17, gbW = L * 0.28, gbH = wh * 0.06, spot = py0 + pbH * 0.68;
  const arcR = cr, arcDy = py0 + pbH - spot, arcDx = Math.sqrt(Math.max(0, arcR * arcR - arcDy * arcDy));
  const pitch = [
    `M${inset} ${wh + 20} V${py0} H${ww - inset} V${wh + 20}`,
    `M${ww / 2 - pbW / 2} ${py0} V${py0 + pbH} H${ww / 2 + pbW / 2} V${py0}`,
    `M${ww / 2 - gbW / 2} ${py0} V${py0 + gbH} H${ww / 2 + gbW / 2} V${py0}`,
    `M${ww / 2 - arcDx} ${py0 + pbH} A${arcR} ${arcR} 0 0 0 ${ww / 2 + arcDx} ${py0 + pbH}`,
    `M${inset} ${hy} H${ww - inset}`,
    `M${ww / 2} ${hy - cr} A${cr} ${cr} 0 1 0 ${ww / 2} ${hy + cr} A${cr} ${cr} 0 1 0 ${ww / 2} ${hy - cr}`,
  ].map(dd => el('path', svg, {}, { d: dd, fill: 'none', stroke: line, 'stroke-width': 3, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }));
  const dots = [[ww / 2, spot], [ww / 2, hy]].map(([x, y]) => el('circle', svg, {}, { cx: x, cy: y, r: 7, fill: line }));

  // the person (or a big two-letter monogram) stands in the window, cropped at its foot
  let fig, figH;
  if (img) {
    const ar = (img.naturalWidth || 3) / (img.naturalHeight || 4);
    figH = wh * (tall ? 0.98 : 0.96);
    let fw = figH * ar;
    const maxW = ww * (tall ? 0.94 : 1.2);
    if (fw > maxW) { fw = maxW; figH = fw / ar; }
    figH = Math.max(figH, wh * 0.86); fw = figH * ar;
    const i = img.cloneNode();
    fig = el('div', wEl, { position: 'absolute', left: ww / 2 - fw / 2 + 'px', top: wh * (tall ? 0.05 : 0.07) + 'px', width: fw + 'px', height: figH + 'px', transformOrigin: '50% 30%', zIndex: 2 });
    Object.assign(i.style, { width: '100%', height: '100%', display: 'block', objectFit: 'contain', objectPosition: '50% 0%' });
    fig.appendChild(i);
  } else {
    const ini = [...(first ? [first[0]] : []), surname[0]].join('').toUpperCase();
    // cap-centred in the clear part of the window (above the name on the tall card)
    const cy = tall ? win.fade * 0.62 : wh * 0.4;
    let ms = fit(ini, Math.min((tall ? win.fade : wh) * 0.72, 900), D, ww * (tall ? 0.82 : 0.88));
    const mc = document.createElement('canvas').getContext('2d');
    mc.font = `${D.weight} ${ms}px "${D.font}"`;
    const mm = mc.measureText('H'), base = cy + mm.actualBoundingBoxAscent / 2;
    figH = ms;
    fig = el('div', wEl, { position: 'absolute', left: '0', top: base - ((ms * 1.3 - mm.fontBoundingBoxAscent - mm.fontBoundingBoxDescent) / 2 + mm.fontBoundingBoxAscent) + 'px', width: ww + 'px', height: ms * 1.3 + 'px', lineHeight: ms * 1.3 + 'px', textAlign: 'center',
      whiteSpace: 'nowrap', fontFamily: `"${D.font}"`, fontWeight: D.weight, fontSize: ms + 'px', letterSpacing: '-0.06em', zIndex: 2, transformOrigin: '50% 60%' });
    [...ini].forEach((ch, k) => el('span', fig, k === ini.length - 1 ? { color: S.accent } : { color: 'transparent', WebkitTextStroke: `${Math.max(3, ms * 0.012)}px ${S.ink}` }).textContent = ch);
  }
  el('div', wEl, { position: 'absolute', left: '0', top: '0', width: ww + 'px', height: wh + 'px', zIndex: 4,
    background: tall ? `linear-gradient(to bottom, transparent ${(win.fade / wh * 100).toFixed(1)}%, ${mix('transparent', cardFill, 0.75)} ${((win.fade + win.solid) / 2 / wh * 100).toFixed(1)}%, ${cardFill} ${(win.solid / wh * 100).toFixed(1)}%)` : `linear-gradient(to bottom, transparent 78%, ${mix(cardFill, S.bg, 0.5)} 100%)` });

  // masked type: a line rises out of a slot at its baseline
  const slot = (parent, x, base, size, style, text, w = colW) => {
    const box = el('div', parent, { position: 'absolute', left: x + 'px', top: base - size * 1.02 + 'px', width: w + 'px', height: size * 1.3 + 'px', overflow: 'hidden', zIndex: 8 });
    const inner = el('div', box, { position: 'absolute', left: '0', top: '0', width: '100%', height: size * 1.3 + 'px', lineHeight: size * 1.3 + 'px', fontSize: size + 'px', whiteSpace: 'nowrap', ...style });
    // put the baseline at size * 1.02 inside the box (lineHeight centring: half-leading + ascent)
    inner.style.top = '0'; inner.textContent = text;
    return { box, inner, size };
  };
  const baseFix = (size, f) => { // offset so the text's baseline sits at size*1.02 in the slot
    const c = document.createElement('canvas').getContext('2d');
    c.font = `${f.weight} ${size}px "${f.font}"`;
    const m = c.measureText('H'), A = m.fontBoundingBoxAscent, De = m.fontBoundingBoxDescent;
    return size * 1.02 - ((size * 1.3 - (A + De)) / 2 + A);
  };
  const place = (o, f) => { o.dy = baseFix(o.size, f); o.inner.style.top = o.dy + 'px'; return o; };

  const firstEl = first ? place(slot(card, colX, firstBase, f, { fontFamily: `"${B.font}"`, fontWeight: 500, letterSpacing: '-0.025em', color: S.ink }, first), { font: B.font, weight: 500 }) : null;
  // surname: one span per letter so it can land with a stagger
  const sur = place(slot(card, colX, surBase, s, { fontFamily: `"${D.font}"`, fontWeight: D.weight, letterSpacing: D.ls + 'em', color: S.ink }, ''), D);
  const letters = [...surname].map(chr => { const sp = el('span', sur.inner, { display: 'inline-block', whiteSpace: 'pre' }); sp.textContent = chr; return sp; });
  const roleEl = role ? place(slot(card, colX, roleBase, rs, { fontFamily: `"${B.font}"`, fontWeight: B.weight, letterSpacing: B.ls + 'em', color: S.muted }, role), B) : null;

  // stat rows: label left, condensed value right, a hairline track and an accent bar under them
  const rows = stats.map((st, i) => {
    const y0 = statsT + i * rowH, base = y0 + rowH - 34, barY = y0 + rowH - 14;
    const track = el('div', card, { position: 'absolute', left: colX + 'px', top: barY + 'px', width: colW + 'px', height: '2px', background: mix(cardFill, S.ink, 0.18), transformOrigin: '0 50%', zIndex: 7 });
    const bar = el('div', card, { position: 'absolute', left: colX + 'px', top: barY - 2 + 'px', width: colW + 'px', height: '6px', background: S.accent, transformOrigin: '0 50%', zIndex: 8 });
    const lab = place(slot(card, colX, base, ls, { fontFamily: `"${B.font}"`, fontWeight: B.weight, letterSpacing: B.ls + 'em', color: S.ink }, st.label, colW - valW - 20), B);
    const val = place(slot(card, colX + colW - valW - 40, base + vs * 0.02, vs, { fontFamily: `"${K.font}"`, fontWeight: K.weight, letterSpacing: (K.ls || 0) + 'em', color: S.ink,
      textAlign: 'right', fontVariantNumeric: 'tabular-nums' }, st.value, valW + 40), K);
    return { st, track, bar, lab, val };
  });

  // short moments play the same choreography, a bit tighter
  const k = clamp((d - 0.6) / 2.3, 0.68, 1), T = x => x * k;
  const rise = (o, p, dist = 1.3) => { o.inner.style.visibility = p > 0 ? '' : 'hidden'; o.inner.style.transform = `translateY(${((1 - p) * o.size * dist).toFixed(2)}px)`; };

  return {
    sounds: [{ t: T(1.02), s: 'tick' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // card swings up from the floor and settles
      const cp = spring(t - T(0.04), 1.6, 0.8);
      card.style.transform = `translateY(${((1 - cp) * H * 0.07).toFixed(2)}px) rotateX(${((1 - cp) * 14).toFixed(2)}deg) scale(${(0.93 + 0.07 * cp).toFixed(4)})`;
      card.style.opacity = clamp(seg(t, T(0.04), T(0.18)));

      // pitch lines draw in, outer frame first
      pitch.forEach((p, i) => p.setAttribute('stroke-dashoffset', (1 - ease.inOutCubic(seg(t, T(0.16 + i * 0.07), T(0.7 + i * 0.07)))).toFixed(4)));
      dots.forEach((c, i) => c.setAttribute('r', (7 * ease.outBack(seg(t, T(0.6 + i * 0.1), T(0.8 + i * 0.1)))).toFixed(2)));

      // the figure rises into the window from below, then keeps a slow push-in
      const fp = spring(t - T(0.26), 1.35, 0.86);
      const push = 1 + 0.03 * ease.outCubic(seg(t, T(0.4), d));
      fig.style.transform = `translateY(${((1 - fp) * wh * 0.8).toFixed(2)}px) scale(${push.toFixed(4)})`;

      // name: first name, then the surname letter by letter
      if (firstEl) rise(firstEl, ease.outQuint(seg(t, T(0.52), T(0.98))));
      letters.forEach((sp, i) => {
        const p = ease.outQuint(seg(t, T(0.6 + i * 0.03), T(1.08 + i * 0.03)));
        sp.style.transform = `translateY(${((1 - p) * s * 1.05).toFixed(2)}px)`;
      });
      if (roleEl) {
        const p = ease.outQuart(seg(t, T(0.86), T(1.3)));
        roleEl.inner.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(2)}% 0 0)`;
        roleEl.inner.style.transform = `translateX(${((1 - p) * -24).toFixed(2)}px)`;
      }

      // stats: track draws, label and value rise, the number counts up while its bar fills
      rows.forEach((r, i) => {
        const a = T(1.02 + i * 0.14);
        r.track.style.transform = `scaleX(${ease.outCubic(seg(t, a, a + T(0.4))).toFixed(4)})`;
        rise(r.lab, ease.outQuint(seg(t, a + T(0.04), a + T(0.44))));
        rise(r.val, ease.outQuint(seg(t, a, a + T(0.36))));
        const cnt = ease.outCubic(seg(t, a + T(0.02), a + T(0.82)));
        if (r.st.num != null) {
          const txt = r.st.pre + fmt(r.st.num * cnt, r.st.dec, r.st.group) + r.st.post;
          if (r.val.inner.textContent !== txt) r.val.inner.textContent = txt;
        }
        r.bar.style.transform = `scaleX(${(r.st.prop * ease.outQuart(seg(t, a + T(0.08), a + T(0.9)))).toFixed(4)})`;
      });
    },
  };
}
