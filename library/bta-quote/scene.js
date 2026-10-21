// BTA quote card: an accent quotation mark draws itself in (ball pops, tail sweeps), the quote sets
// line by line, words rising out of line masks, then a hairline draws across the grid and the
// attribution lands under it: round cut-out, name in bold, role in muted, BTA wordmark on the right margin.
// Wide stages (one half of a stacked clip) hang the mark in the left margin instead of above the quote.
import { el, stage } from '/engine/src/util.js';
import { Stroke } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const QUOTES = /^[\s"'„“”‚‘’«»‹›]+|[\s"'„“”‚‘’«»‹›]+$/g;

// line breaks with the least raggedness (no lone short word on the last line, no one-word middle lines
// when a better break exists), so the rag reads deliberate rather than accidental
function setLines(text, size, F, maxW) {
  const wd = s => textWidth(s, size, F.font, F.weight) + s.length * F.ls * size;
  const words = text.split(/\s+/).filter(Boolean), n = words.length;
  const best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0; i--) {
    const w = wd(words.slice(i, j).join(' '));
    if (w > maxW && j - i > 1) break;
    const last = j === n, slack = (maxW - w) / maxW;
    let c = (last ? 0 : slack * slack) + 0.06;
    if (last && j - i === 1 && n > 2 && w < maxW * 0.45) c += 0.6;
    if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; }
  }
  const lines = [];
  for (let j = n; j > 0; j = from[j]) lines.unshift(words.slice(from[j], j));
  return { lines, fits: words.every(w => wd(w) <= maxW), wd };
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const quote = (String(C.quote || 'Ich musste mein Ego beiseitelegen.').replace(QUOTES, '') || 'Ich musste mein Ego beiseitelegen.').slice(0, 110);
  const name = (C.name || '').trim() || 'Behind The Athletes';
  const role = (C.role || '').trim().slice(0, 44);
  const img = ctx.assets.image('image');
  const logo = ctx.assets.logo;
  const safe = ctx.region?.safeH ?? H * 0.86;
  const wide = H < W * 1.25;
  const F = { font: S.display.font, weight: S.display.weight, ls: S.display.ls };
  const k = clamp(d / 3.1, 0.72, 1); // time scale for short slots

  // ---- grid ---------------------------------------------------------------
  const M = wide ? 84 : 80;                       // outer margin, left and right
  const u = wide ? Math.min(1, safe / 620) : 1;    // vertical unit for the half
  const markH = wide ? 100 * u : 230;              // height of the quotation mark
  const hang = wide ? markH * 1.2 + 34 : 0;       // hanging indent for the mark in wide layout
  const colX = M + hang, colW = W - M - colX;
  const avatar = img ? (wide ? Math.round(116 * u) : 176) : 0;
  const nameSize = wide ? Math.max(46, 52 * u) : 66, roleSize = wide ? 44 : 48;
  const attrH = Math.max(avatar, nameSize * 1.1 + (role ? roleSize * 1.25 + 6 : 0));
  const ruleGap = wide ? 34 * u : 96, attrGap = wide ? 30 * u : 64;
  const top = wide ? Math.max(40, safe * 0.09) : 0;
  const lh = 1.04;

  // quote size: the largest that fits the column and the vertical budget, max 5 lines
  const room = wide ? safe - top - 36 - ruleGap - attrGap - attrH : safe - 80 - attrH - attrGap - 150 - markH - 70 - 160;
  let size = wide ? 112 : 150, set;
  for (let i = 0; i < 30; i++) {
    set = setLines(quote, size, F, colW);
    if (set.fits && set.lines.length <= 5 && set.lines.length * size * lh <= room) break;
    size *= 0.95;
  }
  size = Math.max(size, 44);
  const textH = set.lines.length * size * lh;

  // half: one stack centred under the top margin. full: attribution pinned to the bottom of the safe grid,
  // mark + quote optically centred (a touch high) in the field above the hairline
  let markY, textY, ruleY, attrY;
  if (wide) {
    const blockH = textH + ruleGap + attrGap + attrH;
    markY = top + Math.max(0, (safe - top - 36 - blockH) / 2);
    textY = markY + size * 0.04;
    ruleY = textY + textH + ruleGap;
    attrY = ruleY + attrGap;
  } else {
    attrY = safe - 80 - attrH;
    ruleY = attrY - attrGap;
    const field = ruleY - 150, blockH = markH + 70 + textH;
    markY = 150 + Math.max(0, (field - blockH) * 0.5);
    textY = markY + markH + 70;
  }

  const layer = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });

  // ---- quotation mark: two "6" shapes, ball + tapered tail (Stroke) ----------
  const mark = el('svg', layer, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const r = markH * 0.25, gapX = r * 2.55;
  const mx = M + r, my = markY + markH - r;
  const marks = [0, 1].map(i => {
    const cx = mx + i * gapX, cy = my;
    const g = el('g', mark);
    const ball = el('circle', g, {}, { cx, cy, r, fill: S.accent });
    const pts = [[-0.25, -0.15], [-0.78, -1.1], [-0.62, -2.1], [0.05, -2.75], [0.62, -3.0]].map(([x, y]) => [cx + x * r, cy + y * r]);
    const tail = new Stroke(g, pts, { width: r * 1.35, color: S.accent, taperIn: 0.001, taperOut: 0.9, wobble: 0, seed: i + 1 });
    tail.path.style.transform = ''; // drawn in place
    return { g, ball, tail, cx, cy };
  });

  // ---- quote lines: each line is a mask, words rise inside it ---------------
  const words = [];
  set.lines.forEach((line, li) => {
    const pad = size * 0.22;
    const mask = el('div', layer, { position: 'absolute', left: colX - 20 + 'px', top: textY + li * size * lh - pad + 'px', width: colW + 60 + 'px', height: size * lh + pad * 2 + 'px', overflow: 'hidden' });
    let x = 20;
    line.forEach(w => {
      const s = el('div', mask, { position: 'absolute', left: x + 'px', top: pad + 'px', whiteSpace: 'pre', lineHeight: size * lh + 'px', fontFamily: `"${F.font}"`, fontWeight: F.weight, fontSize: size + 'px', letterSpacing: F.ls + 'em', color: S.ink, willChange: 'transform' });
      s.textContent = w;
      words.push({ s, li, h: size * lh + pad });
      x += set.wd(w + ' ');
    });
  });

  // ---- hairline + attribution ------------------------------------------------
  const rule = el('div', layer, { position: 'absolute', left: M + 'px', top: ruleY + 'px', width: W - 2 * M + 'px', height: '3px', background: S.ink, opacity: 0.22, transformOrigin: '0 50%' });
  const accentRule = el('div', layer, { position: 'absolute', left: M + 'px', top: ruleY - 1.5 + 'px', width: (wide ? 70 : 96) + 'px', height: '6px', background: S.accent, transformOrigin: '0 50%' });

  let ax = M;
  let disc = null, face = null, ring = null, framed = false;
  if (img) {
    disc = el('div', layer, { position: 'absolute', left: M + 'px', top: attrY + (attrH - avatar) / 2 + 'px', width: avatar + 'px', height: avatar + 'px', borderRadius: '50%', overflow: 'hidden', transformOrigin: '50% 50%' });
    el('div', disc, { position: 'absolute', inset: '0', background: S.ink, opacity: 0.1 });
    // a photo with a known face: the face fills the disc's middle (headroom above, chin and collar below);
    // else the cut-out at the old fixed framing (head assumed top-centre)
    const photo = ctx.assets.photo?.('image');
    let src = img, fw, fh, left, top;
    if (photo?.img && photo.face) {
      src = photo.img; framed = true;
      const iw = src.naturalWidth || src.width || 1, ih = src.naturalHeight || src.height || 1, f = photo.face;
      fh = Math.max(avatar * 0.46 / f.h, avatar * ih / iw, avatar); // face ≈ 46 % of the disc, never smaller than the disc
      fw = fh * iw / ih;
      if (fw < avatar) { fw = avatar; fh = fw * ih / iw; }
      left = clamp(avatar / 2 - (f.x + f.w / 2) * fw, avatar - fw, 0);
      top = clamp(avatar * 0.5 - (f.y + f.h * 0.5) * fh, avatar - fh, 0);
    } else {
      const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
      fw = avatar * 1.5; fh = fw * ih / iw; left = avatar / 2 - fw * 0.47; top = avatar * 0.07;
    }
    face = src.cloneNode();
    Object.assign(face.style, { position: 'absolute', left: left + 'px', top: top + 'px', width: fw + 'px', height: fh + 'px', display: 'block', willChange: 'transform',
      transformOrigin: `${avatar / 2 - left}px ${avatar / 2 - top}px` });
    disc.appendChild(face);
    ring = el('svg', layer, { position: 'absolute', left: M - 6 + 'px', top: attrY + (attrH - avatar) / 2 - 6 + 'px', width: avatar + 12 + 'px', height: avatar + 12 + 'px', overflow: 'visible' }, { viewBox: `0 0 ${avatar + 12} ${avatar + 12}` });
    ring = el('circle', ring, {}, { cx: avatar / 2 + 6, cy: avatar / 2 + 6, r: avatar / 2 + 3, fill: 'none', stroke: S.accent, 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(-90 ${avatar / 2 + 6} ${avatar / 2 + 6})`, pathLength: 1, 'stroke-dasharray': '1 1' });
    ax = M + avatar + (wide ? 28 : 36);
  }
  const textBlockH = nameSize * 1.1 + (role ? roleSize * 1.25 + 6 : 0);
  const nameY = attrY + (attrH - textBlockH) / 2;
  const lineMask = (y, h) => el('div', layer, { position: 'absolute', left: ax - 10 + 'px', top: y + 'px', width: W - ax + 'px', height: h + 'px', overflow: 'hidden' });
  const nameMask = lineMask(nameY - 8, nameSize * 1.1 + 16);
  const logoW = logo ? (wide ? 118 * Math.max(0.85, u) : 176) : 0;
  const nameMaxW = W - M - ax - (logoW ? logoW + 30 : 0);
  let ns = nameSize;
  while (ns > 40 && textWidth(name, ns, F.font, F.weight) > nameMaxW) ns -= 2;
  const nameEl = el('div', nameMask, { position: 'absolute', left: '10px', top: 8 + (nameSize - ns) * 0.55 + 'px', whiteSpace: 'nowrap', lineHeight: nameSize * 1.1 + 'px', fontFamily: `"${F.font}"`, fontWeight: F.weight, fontSize: ns + 'px', letterSpacing: '-0.025em', color: S.ink });
  nameEl.textContent = name;
  let roleEl = null;
  if (role) {
    const roleMask = lineMask(nameY + nameSize * 1.1 + 6 - 6, roleSize * 1.25 + 12);
    let rs = roleSize;
    while (rs > 36 && textWidth(role, rs, S.body.font, S.body.weight) > nameMaxW) rs -= 2;
    roleEl = el('div', roleMask, { position: 'absolute', left: '10px', top: '6px', whiteSpace: 'nowrap', lineHeight: roleSize * 1.25 + 'px', fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: rs + 'px', letterSpacing: S.body.ls + 'em', color: S.muted });
    roleEl.textContent = role;
  }
  let logoEl = null;
  if (logo) {
    const lw = logoW, lhgt = lw * (logo.naturalHeight || 724) / (logo.naturalWidth || 964);
    logoEl = logo.cloneNode();
    Object.assign(logoEl.style, { position: 'absolute', left: W - M - lw + 'px', top: attrY + attrH - lhgt + Math.min(0, (lhgt - attrH) / 2) + 'px', width: lw + 'px', height: lhgt + 'px', display: 'block' });
    // bottom-align the wordmark with the attribution row, unless it is taller: then centre it on the row
    if (lhgt > attrH) logoEl.style.top = attrY + (attrH - lhgt) / 2 + 'px';
    layer.appendChild(logoEl);
  }

  // ---- timing ----------------------------------------------------------------
  const T = x => x * k;
  const tMark = T(0.16);
  const nW = words.length, stag = Math.min(0.085, 0.62 / Math.max(1, nW)) * k;
  const tWords = T(0.4), wDur = T(0.62);
  const tRule = tWords + nW * stag + T(0.18);
  const tAttr = tRule + T(0.14);
  const tOut = d - Math.max(0.42, 0.5 * k);

  return {
    sounds: [{ t: tAttr + 0.05, s: 'pop-soft' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // exit: everything lifts up and out of its masks just before the panel leaves
      const out = ease.inCubic(seg(t, tOut, d - 0.12));
      const drift = -seg(t, 0, d) * 10;
      layer.style.transform = `translateY(${drift}px)`;

      // quotation mark: balls pop on a spring, tails sweep up from them
      marks.forEach((m, i) => {
        const a = t - tMark - i * T(0.07);
        const sp = spring(a, 2.6, 0.55);
        m.ball.setAttribute('r', Math.max(0, r * sp));
        m.tail.draw(ease.outCubic(seg(a, T(0.06), T(0.42))));
        const lift = ease.inCubic(seg(t, tOut - 0.04 + i * 0.03, tOut + 0.26 + i * 0.03));
        m.g.style.transform = `translateY(${-lift * markH * 0.9}px)`;
        m.g.style.opacity = 1 - lift;
      });

      // words: rise out of their line mask, line by line
      words.forEach((w, i) => {
        const p = ease.outExpo(seg(t, tWords + i * stag, tWords + i * stag + wDur));
        const ld = Math.min(0.035, 0.12 / Math.max(1, set.lines.length - 1)) * w.li;
        const q = ease.inCubic(seg(t, tOut + ld, tOut + ld + 0.24));
        w.s.style.opacity = q >= 1 ? 0 : 1;
        w.s.style.transform = `translateY(${(1 - p) * w.h - q * (w.h + size * 0.35)}px) rotate(${(1 - p) * 4}deg)`;
        w.s.style.transformOrigin = '0 100%';
      });

      // hairline draws across the grid, accent tick leads it
      const rp = ease.inOutQuart(seg(t, tRule, tRule + T(0.5)));
      const ro = ease.inCubic(seg(t, tOut + 0.08, tOut + 0.36));
      rule.style.transform = `scaleX(${rp * (1 - ro)})`;
      rule.style.transformOrigin = ro > 0 ? '100% 50%' : '0 50%';
      const ap = ease.outQuart(seg(t, tRule + T(0.1), tRule + T(0.42)));
      accentRule.style.transform = `scaleX(${ap * (1 - ro)})`;

      // attribution: the cut-out pops inside its disc, the ring draws round, name and role rise
      if (disc) {
        const sp = spring(t - tAttr, 2.2, 0.62);
        disc.style.transform = `scale(${Math.max(0, sp) * (1 - ro)})`;
        // a full photo settles in (a slide would open a gap at the disc's edge); the cut-out slides up
        face.style.transform = framed ? `scale(${1 + (1 - clamp(sp)) * 0.18})` : `translateY(${(1 - clamp(sp)) * avatar * 0.4}px)`;
        ring.setAttribute('stroke-dashoffset', 1 - ease.inOutCubic(seg(t, tAttr + T(0.08), tAttr + T(0.55))) * (1 - ro));
      }
      const np = ease.outExpo(seg(t, tAttr + T(0.08), tAttr + T(0.6)));
      const no = ease.inCubic(seg(t, tOut + 0.1, tOut + 0.38));
      nameEl.style.transform = `translateY(${((1 - np) - no) * nameSize * 1.2}px)`;
      if (roleEl) {
        const rp2 = ease.outExpo(seg(t, tAttr + T(0.16), tAttr + T(0.68)));
        roleEl.style.transform = `translateY(${((1 - rp2) - no) * roleSize * 1.4}px)`;
      }
      if (logoEl) {
        const lp = ease.outQuart(seg(t, tAttr + T(0.22), tAttr + T(0.7)));
        logoEl.style.opacity = lp * (1 - no);
        logoEl.style.transform = `translateY(${(1 - lp) * 24}px)`;
      }
    },
  };
}
