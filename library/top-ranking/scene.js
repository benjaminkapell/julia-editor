// Ranking list: numbered cards swing in from alternating sides, then the winner floods with the accent and earns a star.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Stroke, sparkle } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => { const v = parseInt(String(hex).slice(1, 7), 16) || 0; return (0.2126 * (v >> 16 & 255) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255)) / 255; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const D = { font: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 };
  const raw = Array.isArray(C.items) ? C.items : String(C.items || '').split('\n');
  let items = raw.map(s => String(s).trim()).filter(Boolean).slice(0, 5);
  if (items.length < 2) items = ['Talk to users', 'Ship fast', "Do things that don't scale"];
  const n = items.length, title = String(C.title || '').trim();
  const hi = clamp(Math.round(parseInt(String(C.highlight ?? '').replace(/[^\d]/g, ''), 10) || 1), 1, n) - 1;

  // layout: optional title, then n cards, the whole block centred a touch above the middle
  // in a half the block fits inside the part above TikTok's bottom overlay (safeH) and centres there
  const tall = H / W > 1.2;
  const SH = (ctx.region && ctx.region.safeH) || H;
  const cardW = tall ? 920 : Math.min(W * 0.8, 860), L = (W - cardW) / 2;
  const rowGuess = tall ? 300 : 170;
  // when #1 is the winner its star sits beside the title, so the title leaves room for it
  const tSize = title ? fitSize([title], D.font, D.weight, hi === 0 ? cardW - rowGuess * 0.95 : cardW, (tall ? 128 : 58) * D.k, D.ls) : 0;
  const tGap = tSize * 0.6;
  const head = title ? tSize + tGap : 0;
  const avail = (tall ? H * 0.7 : SH * 0.9) - head;
  const rowH = Math.min(rowGuess, avail / (n + (n - 1) * 0.12)), gap = rowH * 0.12;
  const blockH = head + n * rowH + (n - 1) * gap;
  const cy = tall ? Math.min(H * 0.47, SH - blockH / 2 - 40) : SH * 0.5;
  const top = cy - blockH / 2, rowsTop = top + head;
  const rad = rowH * 0.2;

  // rank numbers: huge, optically centred on the card by their real ink bounds
  const numSize = rowH * 0.92 * D.k;
  const numFont = `${D.weight} ${numSize}px "${D.font}"`;
  mctx.font = numFont;
  const numW = Math.max(...items.map((_, i) => mctx.measureText(String(i + 1)).width));
  const padL = rowH * 0.18;
  const fm = mctx.measureText('0123456789');
  const boxBase = (numSize - (fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent)) / 2 + fm.fontBoundingBoxAscent;
  const numGeo = items.map((_, i) => {
    const m = mctx.measureText(String(i + 1));
    const base = rowH / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    return { top: base - boxBase, cx: padL + numW / 2, w: m.width };
  });

  // item text: one size for every row, wrapped to at most two lines
  const textX = padL + numW + rowH * 0.17, textMax = cardW - textX - rowH * 0.2, tls = D.ls * 0.5;
  let txt = rowH * (tall ? 0.3 : 0.43) * D.k, wrapped = [];
  for (let k = 0; k < 14; k++) {
    wrapped = items.map(s => wrap(s, txt, D.font, D.weight, textMax).split('\n'));
    const ok = wrapped.every(ls => ls.length <= 2 && ls.every(l => textWidth(l, txt, D.font, D.weight) + l.length * tls * txt <= textMax + 2));
    if (ok) break;
    txt *= 0.93;
  }
  const lh = txt * 1.04;

  const dark = lum(S.bg) < 0.5;
  const cardFill = `color-mix(in srgb, ${S.ink} ${dark ? 10 : 5}%, ${S.bg})`;
  const stack = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });

  const content = (parent, i, color) => {
    const num = el('div', parent, { position: 'absolute', left: numGeo[i].cx - numGeo[i].w / 2 + 'px', top: numGeo[i].top + 'px', font: numFont, lineHeight: numSize + 'px', color, whiteSpace: 'pre', willChange: 'transform' });
    num.textContent = String(i + 1);
    const ls = wrapped[i], y0 = rowH / 2 - (ls.length * lh) / 2 + txt * 0.02;
    const lines = ls.map((line, j) => {
      const clip = el('div', parent, { position: 'absolute', left: textX + 'px', top: y0 + j * lh - lh * 0.14 + 'px', width: textMax + rowH * 0.3 + 'px', height: lh * 1.3 + 'px', overflow: 'hidden' });
      const inner = el('div', clip, { position: 'absolute', left: '0', top: lh * 0.14 + 'px', font: `${D.weight} ${txt}px "${D.font}"`, letterSpacing: tls + 'em', lineHeight: lh + 'px', color, whiteSpace: 'pre', willChange: 'transform' });
      inner.textContent = line;
      return inner;
    });
    return { num, lines };
  };

  const rows = items.map((_, i) => {
    const box = el('div', stack, { position: 'absolute', left: '0', top: '0', width: cardW + 'px', height: rowH + 'px', borderRadius: rad + 'px', transformOrigin: '50% 50%', willChange: 'transform' });
    const base = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', overflow: 'hidden', background: cardFill });
    const r = { box, base, a: content(base, i, S.ink), y: rowsTop + i * (rowH + gap), dir: i % 2 ? 1 : -1 };
    if (i === hi) {
      // the accent copy sits on top and is revealed by a growing circle, so the colour swap follows the wipe edge
      r.hiLayer = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', overflow: 'hidden', background: S.accent });
      r.b = content(r.hiLayer, i, S.onBand);
    }
    return r;
  });

  const titleKT = title ? new KineticText(shell.panel, [{ at: 0, text: title, dur: 0.5 }], {
    family: D.font, weight: D.weight, size: tSize, ls: D.ls, color: S.ink, z: 20, stagger: 0.022,
    x: L + (textWidth(title, tSize, D.font, D.weight) + (title.length - 1) * D.ls * tSize) / 2, y: top + tSize * 0.8 }) : null;

  // the star: a filled four-point twinkle with a halo in the background colour, so it reads on the card and off it
  const R = rowH * 0.22;
  const starG = el('g', shell.paint);
  const twinkle = (parent, r) => {
    const c = r * 0.13;
    const g = el('g', parent);
    el('path', g, {}, { d: `M0 ${-r}Q${c} ${-c} ${r} 0Q${c} ${c} 0 ${r}Q${-c} ${c} ${-r} 0Q${-c} ${-c} 0 ${-r}Z`,
      fill: S.paint, stroke: S.bg, 'stroke-width': r * 0.2, 'stroke-linejoin': 'round', 'paint-order': 'stroke' });
    return g;
  };
  const rays = sparkle(0, 0, R * 1.18, 3, -Math.PI / 4, 0.95);
  const rayHalo = rays.map(p => new Stroke(starG, p, { width: R * 0.26 + R * 0.2, color: S.bg, taperIn: 0.3, taperOut: 0.3, wobble: 0.02 }));
  const rayInk = rays.map((p, k) => new Stroke(starG, p, { width: R * 0.26, color: S.paint, taperIn: 0.3, taperOut: 0.5, wobble: 0.06, seed: k + 3 }));
  const bigStar = twinkle(starG, R), smallStar = twinkle(starG, R * 0.42);

  // timing: the entrance compresses for short moments; highlight lands after the last card settles
  const k = Math.min(1, d / 2.8);
  const T0 = 0.3 * k, stg = 0.11 * k, slide = 0.6 * k;
  const tTitle = 0.16;
  const tH = T0 + (n - 1) * stg + slide * 0.9 + 0.06;
  const tStar = tH + 0.2;
  const tOut = d - 0.44;

  return {
    sounds: [{ t: tStar, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const hp = ease.inOutCubic(seg(t, tH, tH + 0.42));
      const hs = spring(t - tH, 2.2, 0.5);
      const dim = ease.outCubic(seg(t, tH + 0.05, tH + 0.45));
      let star = null;

      rows.forEach((r, i) => {
        const st = T0 + i * stg;
        const p = seg(t, st, st + slide), e = ease.outQuint(p);
        // exit: keep travelling the way it came in, staggered
        const q = ease.inCubic(seg(t, tOut + i * 0.04, tOut + i * 0.04 + 0.34));
        const dx = r.dir * (1 - e) * W * 1.02 - r.dir * q * W * 1.05;
        // lean into the motion while it is fast, like a card thrown onto a table
        const sk = -r.dir * (Math.pow(1 - p, 4) * 16 + Math.pow(q, 2) * 12) * (p > 0 ? 1 : 0);
        const isHi = i === hi;
        const s = isHi ? 1 + 0.05 * hs : 1 - 0.03 * dim;
        const dy = isHi ? 0 : Math.sign(i - hi) * rowH * 0.05 * clamp(hs, 0, 1.2);
        r.box.style.display = p <= 0 || q >= 1 ? 'none' : '';
        r.box.style.transform = `translate(${L + dx}px, ${r.y + dy}px) scale(${s}) skewX(${sk}deg)`;
        r.box.style.opacity = isHi ? 1 : 1 - 0.58 * dim;
        r.box.style.zIndex = isHi ? 2 : 1;

        // inner reveals: number rises out of the card, then each line of text
        const nq = spring(t - st - 0.1 * k, 2.1, 0.72);
        const tl = j => ease.outQuart(seg(t, st + 0.17 * k + j * 0.06, st + 0.17 * k + j * 0.06 + 0.42));
        for (const c of [r.a, r.b]) {
          if (!c) continue;
          // the accent copy's number pops as the wipe opens around it
          const pop = c === r.b ? lerp(0.78, 1, spring(t - tH, 2.6, 0.5)) : 1;
          c.num.style.transform = `translateY(${(1 - nq) * rowH * 1.05}px) scale(${pop})`;
          c.lines.forEach((ln, j) => { ln.style.transform = `translateY(${(1 - tl(j)) * lh * 1.2}px)`; });
        }
        if (r.hiLayer) {
          const g = numGeo[i];
          r.hiLayer.style.display = hp > 0 ? '' : 'none';
          r.hiLayer.style.clipPath = hp >= 1 ? 'none' : `circle(${(hp * Math.hypot(cardW, rowH)).toFixed(1)}px at ${g.cx}px ${rowH / 2}px)`;
          r.base.style.background = hp >= 1 ? 'transparent' : cardFill;
          r.box.style.boxShadow = `0 ${30 * hp}px ${70 * hp}px rgba(0,0,0,${(dark ? 0.35 : 0.2) * hp})`;
          // star sits on the card's top-right corner, following the card's scale and exit
          star = { x: L + dx + cardW / 2 + (cardW / 2 - rowH * 0.42) * s, y: r.y + rowH / 2 - (rowH / 2 + rowH * 0.04) * s };
        }
      });

      if (star && t >= tStar) {
        const a = spring(t - tStar, 2.4, 0.45), b = spring(t - tStar - 0.12, 2.8, 0.42);
        const idle = Math.sin((t - tStar) * 2.4) * 4;
        starG.style.display = '';
        starG.setAttribute('transform', `translate(${star.x.toFixed(1)} ${star.y.toFixed(1)})`);
        bigStar.setAttribute('transform', `rotate(${(1 - clamp(a)) * -140 + idle}) scale(${Math.max(0, a)})`);
        smallStar.setAttribute('transform', `translate(${-R * 1.45} ${-R * 0.95}) rotate(${(1 - clamp(b)) * 120 - idle}) scale(${Math.max(0, b)})`);
        const rp = ease.outCubic(seg(t, tStar + 0.08, tStar + 0.34));
        rayHalo.forEach((s, j) => s.draw(clamp(rp * 1.1 - j * 0.05)));
        rayInk.forEach((s, j) => s.draw(clamp(rp * 1.1 - j * 0.05)));
      } else {
        starG.style.display = 'none';
      }

      if (titleKT) {
        const q = ease.inCubic(seg(t, tOut - 0.04, tOut + 0.3));
        titleKT.frame(t - tTitle, { dy: -q * tSize * 0.9, opacity: 1 - q });
      }
    },
  };
}
