// Then and now: the low point holds, a divider wipes the payoff over it, and the year rolls
// through every season in between. The gap rides on the divider as a flag.
import { el, Card, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const rgb = hex => {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
const luma = hex => { const [r, g, b] = rgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

// greedy word wrap into at most `max` lines; returns null when it doesn't fit
function wrap(text, fs, family, weight, maxW, max) {
  const words = text.split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (!cur || textWidth(next, fs, family, weight) <= maxW) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length <= max && lines.every(l => textWidth(l, fs, family, weight) <= maxW) ? lines : null;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const dark = luma(S.bg) < 0.45;

  const thenYear = String(C.thenYear || '2016').trim().slice(0, 9);
  const nowYear = String(C.nowYear || '2024').trim().slice(0, 9);
  const thenText = String(C.thenText || 'Rio: „Verschwendung von Steuergeld“').trim();
  const nowText = String(C.nowText || 'Paris: Olympiagold').trim();
  const numeric = /^\d{1,5}$/.test(thenYear) && /^\d{1,5}$/.test(nowYear) && thenYear.length === nowYear.length && +nowYear > +thenYear;
  const autoGap = numeric ? `${+nowYear - +thenYear} ${+nowYear - +thenYear === 1 ? 'Jahr' : 'Jahre'} später` : '';
  const gap = String(C.gap || autoGap).trim().toUpperCase();

  // timing: THEN holds, the wipe lands, NOW holds until the shell slides away
  const wipeAt = 1.0 + Math.max(0, d - 2.8) * 0.3, wipeDur = 0.82 + Math.max(0, d - 2.8) * 0.12, wipeEnd = wipeAt + wipeDur;

  // ---- layout (full and half): one left-aligned block, centred in the safe height
  const restX = Math.round(W * 0.085);           // the divider rests here; a sliver of THEN stays visible
  const x0 = restX + 64, maxW = W - 130 - x0;     // keep clear of TikTok's buttons on the right
  const yF = S.cond.font, yW = S.cond.weight, dF = S.display.font, dW = S.display.weight;
  const m = document.createElement('canvas').getContext('2d');
  m.font = `${yW} 100px "${yF}"`;
  const mz = m.measureText('0');
  const capF = (mz.actualBoundingBoxAscent || 70) / 100;
  const fontA = (mz.fontBoundingBoxAscent || 90) / 100, fontD = (mz.fontBoundingBoxDescent || 30) / 100;
  const colF = Math.max(...'0123456789'.split('').map(c => m.measureText(c).width)) / 100;
  const yearStrW = (s, Y) => [...s].reduce((w, c) => w + (/\d/.test(c) ? colF * Y : textWidth(c, Y, yF, yW)), 0);
  const yearW1 = Math.max(yearStrW(thenYear, 100), yearStrW(nowYear, 100)) / 100;

  const lay = k => {
    const Y = Math.min(470 * k, maxW / yearW1), cap = Y * capF;
    const flagFs = Math.max(48, 84 * k), flagH = flagFs * 1.34;
    const fit = text => {
      for (let fs = Math.round(88 * k); fs >= 44; fs -= 2) { const l = wrap(text, fs, dF, dW, maxW, 2); if (l) return { fs, lines: l }; }
      return { fs: 44, lines: wrap(text, 44, dF, dW, maxW, 3) || [text] };
    };
    const tl = fit(thenText), nl = fit(nowText);
    const lineH = Math.max(tl.lines.length * tl.fs, nl.lines.length * nl.fs) * 1.12;
    const g1 = 46 * k, g2 = 52 * k;
    return { Y, cap, flagFs, flagH, tl, nl, g1, g2, blockH: (gap ? flagH + g1 : 0) + cap + g2 + lineH };
  };
  const avail = safe - Math.max(60, safe * 0.1);
  let L = lay(1);
  if (L.blockH > avail) L = lay(Math.max(0.5, avail / L.blockH));
  const top = Math.max(24, Math.min(safe * 0.5, H * 0.46) - L.blockH / 2);
  const flagTop = top, yearTop = top + (gap ? L.flagH + L.g1 : 0), lineTop = yearTop + L.cap + L.g2;
  const lh = L.cap * 1.3;                         // odometer step: a digit plus clear air above and below

  // ---- one panel per moment; THEN is the base, NOW is clipped by the divider
  const panel = (kind) => {
    const isNow = kind === 'now';
    const p = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden', zIndex: isNow ? 3 : 2, background: S.bg });
    const img = ctx.assets.image(isNow ? 'nowImg' : 'thenImg');
    const photo = img ? new Card(p, img, { z: 1 }) : null;
    if (photo) {
      const i = photo.plate.querySelector('img');
      if (i) i.style.filter = isNow ? 'saturate(1.1) contrast(1.05)' : `grayscale(1) contrast(1.12) brightness(${dark ? 0.8 : 1.05})`;
    }
    // shade: keeps the type readable on any photo; the fallback is type only on a quiet texture
    const shade = photo
      ? (isNow
        ? `linear-gradient(90deg, ${rgba(S.bg, dark ? 0.82 : 0.86)} 0%, ${rgba(S.bg, dark ? 0.5 : 0.62)} 72%, ${rgba(S.bg, dark ? 0.4 : 0.55)} 100%)`
        : `linear-gradient(90deg, ${rgba(S.bg, dark ? 0.86 : 0.88)} 0%, ${rgba(S.bg, dark ? 0.62 : 0.72)} 100%)`)
      : (isNow
        ? `radial-gradient(120% 70% at 85% 105%, ${rgba(S.accent, dark ? 0.3 : 0.18)} 0%, ${rgba(S.accent, 0)} 70%)`
        : `repeating-linear-gradient(135deg, ${rgba(S.muted, dark ? 0.12 : 0.1)} 0 2px, ${rgba(S.muted, 0)} 2px 26px), ${rgba(S.muted, 0.08)}`);
    el('div', p, { position: 'absolute', inset: '0', background: shade, zIndex: 2 });

    // year: odometer columns (numeric) or the panel's own year (anything else)
    const yearCol = isNow ? S.accent : S.muted;
    const yr = el('div', p, { position: 'absolute', left: x0 + 'px', top: yearTop - (lh - L.cap) / 2 + 'px', height: lh + 'px', display: 'flex', zIndex: 5,
      fontFamily: `"${yF}"`, fontWeight: yW, fontSize: L.Y + 'px', color: yearCol, lineHeight: lh + 'px' });
    // puts the digit's cap height in the middle of its lh-tall slot
    const shift = ((fontA - fontD) * L.Y - L.cap) / 2;
    const cols = [];
    const src = numeric ? thenYear : (isNow ? nowYear : thenYear);
    [...src].forEach((ch, i) => {
      const isD = numeric && /\d/.test(ch);
      const box = el('div', yr, { position: 'relative', width: (isD ? colF * L.Y : textWidth(ch, L.Y, yF, yW)) + 'px', height: lh + 'px', overflow: 'hidden' });
      // box masks the rise-in, slot shows exactly one digit of the strip
      const slot = el('div', box, { position: 'absolute', left: '0', top: '0', width: '100%', height: lh + 'px', overflow: 'hidden', willChange: 'transform' });
      const inner = el('div', slot, { position: 'absolute', left: '0', top: '0', width: '100%', textAlign: 'center', willChange: 'transform' });
      const digits = isD ? '01234567890' : ch;
      for (const c of digits) el('div', inner, { height: lh + 'px', position: 'relative', top: -shift + 'px', whiteSpace: 'pre' }).textContent = c;
      cols.push({ slot, inner, isD, q: src.length - 1 - i, i });
    });

    // line: words rise out of a mask; the place before ":" sits back in muted
    const spec = isNow ? L.nl : L.tl;
    const words = [];
    let afterColon = !/:/.test(isNow ? nowText : thenText);
    spec.lines.forEach((line, li) => {
      const row = el('div', p, { position: 'absolute', left: x0 + 'px', top: lineTop + li * spec.fs * 1.12 - spec.fs * 0.12 + 'px', height: spec.fs * 1.34 + 'px', overflow: 'hidden', whiteSpace: 'nowrap', zIndex: 5,
        fontFamily: `"${dF}"`, fontWeight: dW, fontSize: spec.fs + 'px', letterSpacing: S.display.ls + 'em', lineHeight: spec.fs * 1.34 + 'px', color: S.ink });
      line.split(' ').forEach((w, wi, arr) => {
        const s = el('span', row, { display: 'inline-block', whiteSpace: 'pre', color: afterColon ? S.ink : S.muted, willChange: 'transform' });
        s.textContent = w + (wi < arr.length - 1 ? ' ' : '');
        if (/:$/.test(w)) afterColon = true;
        words.push(s);
      });
    });
    return { p, photo, cols, words };
  };
  const THEN = panel('then'), NOW = panel('now');

  // the divider and the gap flag it carries
  const lineW = Math.max(5, Math.round(8 * Math.min(1, H / 1400)));
  const divider = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: lineW + 'px', height: H + 'px', background: S.ink, zIndex: 8,
    boxShadow: `0 0 28px ${rgba('#000000', dark ? 0.55 : 0.18)}` });
  const flag = gap ? el('div', shell.panel, { position: 'absolute', left: '0', top: flagTop + 'px', height: L.flagH + 'px', zIndex: 7, background: S.ink, color: S.bg,
    fontFamily: `"${yF}"`, fontWeight: yW, fontSize: L.flagFs + 'px', letterSpacing: '0.035em', lineHeight: L.flagH + 'px', whiteSpace: 'nowrap',
    paddingLeft: x0 - restX + 'px', paddingRight: L.flagFs * 0.45 + 'px', boxSizing: 'border-box' }) : null;
  if (flag) { const s = el('span', flag, { display: 'inline-block', position: 'relative', top: L.flagFs * 0.05 + 'px' }); s.textContent = gap; }

  // ---- motion
  const steps = numeric ? +nowYear - +thenYear : 0;
  const rollA = wipeAt + wipeDur * 0.12, rollB = wipeAt + wipeDur * 0.95;
  const value = t => {
    if (!numeric) return 0;
    const P = ease.inOutCubic(seg(t, rollA, rollB)) * steps;
    if (steps > 14) return +thenYear + P;
    // a ratchet: every year clicks over, eased in and out, never fully stopping in between
    const i = Math.min(steps - 1, Math.floor(P)), f = P - i;
    return +thenYear + i + 0.45 * f + 0.55 * ease.inOutCubic(f);
  };
  const wheel = (v, q) => {
    const p = Math.pow(10, q), base = Math.floor(v / p) % 10;
    if (q === 0) return v % 10;
    return base + clamp((v % p) - (p - 1));
  };
  const poseYear = (cols, t, v, vb, va) => {
    for (const c of cols) {
      const enter = ease.outQuart(seg(t, 0.16 + c.i * 0.055, 0.62 + c.i * 0.055));
      const y = (1 - enter) * lh * 0.9;
      c.slot.style.transform = `translateY(${y}px)`;
      if (!c.isD) continue;
      const w = wheel(v, c.q), speed = Math.abs(wheel(va, c.q) - wheel(vb, c.q)) % 10;
      const blur = Math.min(9, speed * lh * 0.012);
      c.inner.style.transform = `translateY(${-w * lh}px)`;
      c.inner.style.filter = blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : 'none';
    }
  };
  const poseWords = (words, t0, t, out = 1) => words.forEach((s, i) => {
    const e = ease.outQuart(seg(t, t0 + i * 0.045, t0 + 0.5 + i * 0.045));
    s.style.transform = `translateY(${(1 - e) * 115}%)`;
  });

  return {
    sounds: [{ t: wipeAt + wipeDur * 0.5, s: 'sweep' }, ...(numeric ? [{ t: rollB, s: 'tick' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const pw = ease.inOutCubic(seg(t, wipeAt, wipeEnd));
      const X = lerp(W + 40, restX, pw);
      const drift = seg(t, 0, d);
      // THEN: slow push-in that keeps going under the wipe; NOW: lands with a little parallax
      THEN.photo?.set({ cx: W / 2 - pw * 60, cy: H / 2, w: W + 160, h: H, zoom: lerp(1.12, 1.02, ease.outCubic(drift)) });
      NOW.photo?.set({ cx: W / 2 + (X - restX) * 0.14, cy: H / 2, w: W + 160, h: H, zoom: lerp(1.16, 1.04, ease.outCubic(seg(t, wipeAt, d))) });
      NOW.p.style.clipPath = `inset(0 0 0 ${Math.max(0, X).toFixed(1)}px)`;
      NOW.p.style.visibility = X >= W ? 'hidden' : 'visible';

      const v = value(t), va = value(t - 1 / 60), vb = value(t + 1 / 60);
      poseYear(THEN.cols, t, v, vb, va);
      poseYear(NOW.cols, t, v, vb, va);
      poseWords(THEN.words, 0.3, t);
      poseWords(NOW.words, wipeAt + wipeDur * 0.55, t);

      // divider fades in as it leaves the edge (a half-clipped line at the edge reads as a glitch)
      divider.style.opacity = ease.outCubic(seg(t, wipeAt, wipeAt + 0.18));
      divider.style.transform = `translateX(${(X - lineW / 2).toFixed(1)}px)`;
      if (flag) {
        flag.style.transform = `translateX(${X.toFixed(1)}px)`;
        flag.style.visibility = X >= W ? 'hidden' : 'visible';
      }
    },
  };
}
