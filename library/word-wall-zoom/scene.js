// Word wall zoom: one word tiled as an outlined wallpaper, rows drifting in alternating directions.
// The camera locks onto the middle instance and pushes hard until it fills the width; it floods
// with accent as it lands, and the rest of the wall parts, recedes and blurs out of focus.
import { el, stage } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');
const rgb = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, p) => (/^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b))
  ? `rgb(${rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], p))).join(',')})` : (p < 0.5 ? a : b);

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const word = (ctx.content.word || '').trim().toUpperCase().slice(0, 14) || 'FOCUS';
  const sub = (ctx.content.sub || '').trim();
  const fam = S.display.font, wt = S.display.weight, ls = S.display.ls ?? -0.03;

  // ink box of the word at 100 px (everything else scales linearly from it)
  mc.font = `${wt} 100px "${fam}"`;
  if ('letterSpacing' in mc) mc.letterSpacing = ls * 100 + 'px';
  const m = mc.measureText(word), mh = mc.measureText('Hg');
  if ('letterSpacing' in mc) mc.letterSpacing = '0px';
  const inkL = -m.actualBoundingBoxLeft / 100, inkW = (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / 100;
  const inkA = m.actualBoundingBoxAscent / 100, inkH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100;
  const bft = ((100 - (mh.fontBoundingBoxAscent + mh.fontBoundingBoxDescent)) / 2 + mh.fontBoundingBoxAscent) / 100;

  // wallpaper scale, and how far the camera has to push for the hero to fill the width
  const fs0 = clamp(270 / inkW, 58, 116), w0 = inkW * fs0, h0 = inkH * fs0;
  const s1 = Math.min(930 / w0, (H * 0.24) / h0, 7);
  const fsH = fs0 * s1, wH = w0 * s1, hH = h0 * s1;
  const sw = Math.max(1.4, fs0 * 0.017); // visible outline width on the wall
  const pitch = w0 + fs0 * 0.5, rowH = h0 * 1.6;
  // sub sized from the short side (stays readable in a half); keep hero + sub above TikTok's overlay
  const subSize = clamp(Math.min(W, H * 0.9) * 0.056, 44, 60);
  const safeH = ctx.region?.safeH ?? H * 0.86;
  const below = hH / 2 + (sub ? subSize * 2.4 : 0) + H * 0.035;
  const C = { x: W / 2, y: Math.min(H * (sub ? 0.465 : 0.5), safeH - below) };

  // timing: lock-on, then a spring push that lands (with a small overshoot) on full width
  const tA = clamp(0.2 * d + 0.05, 0.3, 0.65);
  const hz = clamp(2.6 / d, 1, 1.8), zeta = 0.66;
  const tPeak = tA + Math.PI / (2 * Math.PI * hz * Math.sqrt(1 - zeta * zeta));
  const L1 = Math.log(s1);
  const logS = t => L1 * (0.1 * ease.inOutCubic(seg(t, 0, tA + 0.25)) + 0.9 * spring(t - tA, hz, zeta))
    + 0.05 * ease.inOutCubic(seg(t, tPeak, d - 0.25)) + 0.2 * ease.inCubic(seg(t, d - 0.3, d));

  // rows whip in and settle into a slow drift, alternating direction
  const drift = (r, t) => (Math.abs(r) % 2 ? -1 : 1) * (55 * t + 300 * 0.36 * (1 - Math.exp(-Math.max(0, t) / 0.36)));
  const kH = Math.round(-drift(0, tA) / pitch); // the instance nearest the centre when the camera locks on
  const heroX = t => kH * pitch + drift(0, t);

  const glyph = (parent, fs, stroke, color, x, y) => {
    const e = el('span', parent, { position: 'absolute', left: x - inkL * fs + 'px', top: y + inkA * fs - bft * fs + 'px', whiteSpace: 'pre',
      fontFamily: `"${fam}"`, fontWeight: wt, fontSize: fs + 'px', lineHeight: '1', letterSpacing: ls + 'em',
      color, WebkitTextStroke: `${stroke * 2}px ${color}`, paintOrder: 'stroke fill' });
    e.textContent = word;
    return e;
  };

  // the wall: rows of outlined words (stroke painted under a bg fill, so only the outer edge shows)
  const wrap = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 });
  const wall = el('div', wrap, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', transformOrigin: '0 0' });
  const R = Math.ceil((H * 0.62) / rowH) + 1, K = Math.ceil((W / 2 + 480) / pitch) + 1;
  const rows = [];
  for (let r = -R; r <= R; r++) {
    const row = el('div', wall, { position: 'absolute', left: '0', top: '0' });
    const items = [];
    for (let k = kH - K; k <= kH + K; k++) {
      const g = glyph(row, fs0, sw, S.muted, k * pitch - w0 / 2, -h0 / 2);
      g.style.color = S.bg;
      if (r === 0 && k === kH) g.style.visibility = 'hidden';
      items.push({ g, k });
    }
    rows.push({ row, r, items, stag: (Math.abs(r) % 2) * pitch / 2 });
  }

  // the hero: drawn at its landing size and scaled down, so it is crisp when it fills the frame
  const hero = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: wH + 'px', height: hH + 'px', transformOrigin: '50% 50%', zIndex: 10 });
  const out = glyph(hero, fsH, sw * s1, S.muted, 0, 0);
  out.style.color = S.bg;
  const fillBox = el('div', hero, { position: 'absolute', left: '0', top: '0', width: wH + 'px', height: hH + 'px' });
  const fill = glyph(fillBox, fsH, sw * s1, S.accent, 0, 0);

  const subY = C.y + hH / 2 + subSize * 1.75;
  const label = sub ? new KineticText(shell.panel, [{ at: 0, text: sub, dur: 0.5 }], {
    family: S.body.font, weight: S.body.weight, size: subSize, ls: S.body.ls, color: S.ink, x: W / 2, y: subY, z: 20, stagger: 0.014 }) : null;

  return {
    sounds: [{ t: tA, s: 'swipe-zoom' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const L = logS(t), s = Math.exp(L);
      const v = Math.abs(logS(t + 0.01) - logS(t - 0.01)) / 0.02; // zoom speed, drives motion blur
      const lock = ease.inOutCubic(seg(t, tA - 0.32, tA + 0.28));
      const hx = heroX(t), hsx = C.x + s * hx * (1 - lock), hsy = C.y;
      // once it lands, the wall parts away from the hero, recedes and goes out of focus
      const fall = ease.inOutCubic(seg(t, tPeak - 0.14, tPeak + 0.5));
      const sW = s * (1 - 0.22 * fall);
      wall.style.transform = `translate(${hsx}px, ${hsy}px) scale(${sW}) translate(${-hx}px, 0px)`;
      for (const R of rows) {
        const part = Math.sign(R.r) * fall * H * 0.09 / sW;
        R.row.style.transform = `translate(${R.stag + drift(R.r, t)}px, ${R.r * rowH + part}px)`;
        if (R.r === 0) for (const it of R.items) it.g.style.transform = `translateX(${Math.sign(it.k - kH) * fall * 520 / sW}px)`;
      }
      const blur = Math.min(12, 2.6 * v) + 9 * fall;
      wrap.style.filter = blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : 'none';
      const hl = ease.outCubic(seg(t, tA - 0.4, tA - 0.05)); // the chosen one lights up, the rest steps back
      wrap.style.opacity = lerp(1 - 0.3 * hl, 0.28, fall);

      const k = s / s1;
      hero.style.transform = `translate(${hsx - wH / 2}px, ${hsy - hH / 2}px) scale(${k})`;
      hero.style.filter = v > 0.6 ? `blur(${Math.min(3, 0.5 * v).toFixed(2)}px)` : 'none';
      // outline thickens when picked, then melts back to the true letterforms once it is solid
      const settle = ease.inOutCubic(seg(t, tPeak - 0.2, tPeak + 0.3));
      const st = sw * s1 * 2 * (1 + 0.3 * hl) * (1 - settle);
      out.style.webkitTextStroke = `${st}px ${mixHex(S.muted, S.accent, hl)}`;
      fill.style.webkitTextStroke = `${st}px ${S.accent}`;
      // accent floods up through the letters as the push lands
      const fp = ease.inOutCubic(seg(t, tPeak - 0.3, tPeak + 0.02));
      const sl = wH * 0.06, px = wH * 0.05 + 30, py = hH * 0.2;
      const lvl = lerp(hH + py + sl, -py - sl, fp);
      fillBox.style.display = fp > 0 ? '' : 'none';
      fillBox.style.clipPath = fp >= 1 ? 'none'
        : `polygon(${-px}px ${hH + py}px, ${wH + px}px ${hH + py}px, ${wH + px}px ${lvl - sl}px, ${-px}px ${lvl + sl}px)`;

      label?.frame(t - (tPeak + 0.02), { dy: (hH / 2) * (k - 1) });
    },
  };
}
