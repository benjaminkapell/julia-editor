// Breaking news ticker: a GERÜCHT label snaps in, the headline ribbons wipe across behind an accent leader,
// a +++ crawl runs underneath, then the label flips to OFFIZIELL and slams down like a stamp.
// Adapted from the HyperFrames news-ticker block (Apache-2.0, HeyGen), rebuilt for vertical BTA cutaways.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');

// top offset for a text box (line-height = size) so its capitals sit optically centred in a box `h` tall
function capTop(size, F, h) {
  mc.font = `${F.weight} ${size}px "${F.font}"`;
  const m = mc.measureText('H');
  const base = (size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
  return h / 2 + m.actualBoundingBoxAscent / 2 - base;
}

// best way to break `words` into n lines: the split whose widest line is narrowest
function balance(words, n, w) {
  let best = null;
  const go = (from, left, acc) => {
    if (left === 1) {
      const lines = [...acc, words.slice(from).join(' ')];
      const max = Math.max(...lines.map(w));
      if (!best || max < best.max) best = { lines, max };
      return;
    }
    for (let i = from + 1; i <= words.length - left + 1; i++) go(i, left - 1, [...acc, words.slice(from, i).join(' ')]);
  };
  go(0, n, []);
  return best;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const Cf = S.cond || S.display, Bf = S.body;
  const label = (C.label || 'EILMELDUNG').trim().toUpperCase().slice(0, 14);
  const confirm = (C.confirm || '').trim().toUpperCase().slice(0, 14);
  const headline = (C.headline || 'Buffon wechselt nach Paris').trim().toUpperCase().slice(0, 48);
  const crawl = (Array.isArray(C.crawl) ? C.crawl : String(C.crawl || '').split('\n'))
    .map(s => String(s).trim()).filter(Boolean).slice(0, 3);

  // ---- layout at k = 1, then shrunk to fit the TikTok-safe height (halves)
  const safe = ctx.region?.safeH ?? H * 0.86;
  const half = safe < 1100;
  const X = 60, BW = W - X * 2;
  const condW = (s, size) => textWidth(s, size, Cf.font, Cf.weight) + Cf.ls * size * s.length;
  const PAD = 0.24, CAP = 16; // ribbon side padding (× font size) and the accent cap that stays visible at the left
  const words = headline.split(/\s+/).filter(Boolean);
  // label and crawl keep their size; the headline gets whatever the safe height and the width allow
  const LH = half ? 96 : 160, LF = half ? 76 : 126, G1 = half ? 22 : 34, RGr = 0.07, G2 = half ? 30 : 50;
  const CHh = crawl.length ? (half ? 88 : 128) : 0, CF = half ? 46 : 64;
  const k = half ? 0.64 : 1; // scale for small details (borders, gaps, shake)
  const roomH = safe - (half ? 60 : 240) - LH - G1 - (crawl.length ? G2 + CHh : 0);
  let pick = null;
  for (let n = 1; n <= Math.min(3, words.length); n++) {
    const b = balance(words, n, s => condW(s, 100));
    const size = Math.min(280, (BW - CAP) / (b.max / 100 + PAD * 2), roomH / (n * 0.94 + (n - 1) * RGr * 0.94));
    if (!pick || size > pick.size * 1.12) pick = { ...b, size, n };
  }
  const lines = pick.lines, nL = lines.length;
  const RS = pick.size, RH = RS * 0.94, RG = RH * RGr;
  const gH = LH + G1 + nL * RH + (nL - 1) * RG + (crawl.length ? G2 + CHh : 0);
  const y0 = half ? (safe - gH) / 2 : clamp(H * 0.46 - gH / 2, 80, safe - 60 - gH);

  const grp = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });

  // ---- label block: GERÜCHT (outlined, unconfirmed) → OFFIZIELL (solid accent); without a confirm it's solid from the start
  const lPad = LH * 0.34, dotD = LH * 0.2, dotGap = LH * 0.26;
  const lw = s => lPad * 2 + dotD + dotGap + condW(s, LF);
  const wA = lw(label), wB = confirm ? lw(confirm) : 0;
  const lTop = capTop(LF, Cf, LH);
  const lOuter = el('div', grp, { position: 'absolute', left: X + 'px', top: y0 + 'px', width: Math.max(wA, wB) + 40 + 'px', height: LH + 'px' });
  const lSnap = el('div', lOuter, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', transformOrigin: '0 50%', perspective: 900 * k + 'px' });
  const face = (text, w, solid, mark) => {
    const f = el('div', lSnap, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: LH + 'px', boxSizing: 'border-box', overflow: 'hidden',
      background: solid ? S.accent : 'transparent', border: solid ? 'none' : `${Math.max(3, 4 * k)}px solid ${S.ink}`, transformOrigin: '50% 50%', backfaceVisibility: 'hidden' });
    const ink = solid ? S.onBand : S.ink;
    const bw = solid ? 0 : Math.max(3, 4 * k);
    const cx = lPad + dotD / 2 - bw, cy = LH / 2 - bw;
    let dot = null, ping = null, check = null;
    if (mark) {
      const svg = el('svg', f, { position: 'absolute', left: cx - dotD + 'px', top: cy - dotD + 'px', width: dotD * 2 + 'px', height: dotD * 2 + 'px', overflow: 'visible' }, { viewBox: '-1 -1 2 2' });
      check = el('path', svg, {}, { d: 'M -0.62 0.02 L -0.18 0.46 L 0.66 -0.48', fill: 'none', stroke: ink, 'stroke-width': 0.3, 'stroke-linecap': 'square', 'stroke-linejoin': 'miter', pathLength: 1, 'stroke-dasharray': '1 1' });
    } else {
      ping = el('div', f, { position: 'absolute', left: cx - dotD / 2 + 'px', top: cy - dotD / 2 + 'px', width: dotD + 'px', height: dotD + 'px', borderRadius: '50%', border: `${Math.max(2, 3 * k)}px solid ${solid ? ink : S.accent}`, boxSizing: 'border-box' });
      dot = el('div', f, { position: 'absolute', left: cx - dotD / 2 + 'px', top: cy - dotD / 2 + 'px', width: dotD + 'px', height: dotD + 'px', borderRadius: '50%', background: solid ? ink : S.accent });
    }
    const txt = el('div', f, { position: 'absolute', left: lPad + dotD + dotGap - bw + 'px', top: lTop - bw + 'px', whiteSpace: 'pre', fontFamily: `"${Cf.font}"`, fontWeight: Cf.weight,
      fontSize: LF + 'px', lineHeight: LF + 'px', letterSpacing: Cf.ls + 'em', color: ink, display: 'flex' });
    const chars = [...text].map(ch => { const s = el('span', txt, { display: 'inline-block', whiteSpace: 'pre' }); s.textContent = ch; return s; });
    return { f, dot, ping, check, chars };
  };
  const A = face(label, wA, !confirm, false);
  const B = confirm ? face(confirm, wB, true, true) : null;
  const ring = confirm ? el('div', lSnap, { position: 'absolute', left: '0', top: '0', width: wB + 'px', height: LH + 'px', boxSizing: 'border-box', border: `${Math.max(3, 4 * k)}px solid ${S.accent}`, transformOrigin: '50% 50%' }) : null;
  // hairline that carries the label row across to the frame edge
  const hairX = X + Math.max(wA, wB) + 30 * k;
  const hair = el('div', grp, { position: 'absolute', left: hairX + 'px', top: y0 + LH / 2 - 1 + 'px', width: W - hairX + 'px', height: '2px', background: S.muted, opacity: 0.55, transformOrigin: '0 50%' });

  // ---- headline ribbons: an accent layer wipes across first, the ink ribbon follows and leaves an accent cap
  const capK = CAP * k, padX = RS * PAD;
  const rTop = capTop(RS, Cf, RH);
  const ribbons = lines.map((line, i) => {
    const w = condW(line, RS) + padX * 2 + capK;
    const top = y0 + LH + G1 + i * (RH + RG);
    const acc = el('div', grp, { position: 'absolute', left: X + 'px', top: top + 'px', width: w + 'px', height: RH + 'px', background: S.accent });
    const ink = el('div', grp, { position: 'absolute', left: X + capK + 'px', top: top + 'px', width: w - capK + 'px', height: RH + 'px', background: S.ink, overflow: 'hidden' });
    const txt = el('div', ink, { position: 'absolute', left: padX + 'px', top: rTop + 'px', whiteSpace: 'pre', fontFamily: `"${Cf.font}"`, fontWeight: Cf.weight,
      fontSize: RS + 'px', lineHeight: RS + 'px', letterSpacing: Cf.ls + 'em', color: S.bg });
    txt.textContent = line;
    return { acc, ink, txt, w };
  });

  // ---- crawl: full-bleed strip, +++ separated, scrolling under the headline
  let strip = null, stripBg = null, stripLine = null, track = null, crawlTop = 0;
  if (crawl.length) {
    crawlTop = y0 + LH + G1 + nL * RH + (nL - 1) * RG + G2;
    strip = el('div', grp, { position: 'absolute', left: '0', top: crawlTop + 'px', width: W + 'px', height: CHh + 'px', overflow: 'hidden' });
    stripBg = el('div', strip, { position: 'absolute', inset: '0', background: S.ink, opacity: 0.09, transformOrigin: '0 50%' });
    stripLine = el('div', strip, { position: 'absolute', left: '0', top: '0', width: '100%', height: Math.max(2, 3 * k) + 'px', background: S.ink, transformOrigin: '0 50%' });
    const win = el('div', strip, { position: 'absolute', inset: '0', maskImage: 'linear-gradient(90deg, transparent 0, #000 48px, #000 calc(100% - 90px), transparent)', webkitMaskImage: 'linear-gradient(90deg, transparent 0, #000 48px, #000 calc(100% - 90px), transparent)' });
    track = el('div', win, { position: 'absolute', left: '0', top: '0', height: '100%', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' });
    const sepTop = capTop(CF * 1.1, Cf, CHh);
    for (let r = 0; r < 4; r++) for (const c of crawl) {
      const it = el('span', track, { fontFamily: `"${Bf.font}"`, fontWeight: Bf.weight, fontSize: CF + 'px', letterSpacing: Bf.ls + 'em', color: S.ink, paddingRight: 30 * k + 'px', lineHeight: '1' });
      it.textContent = c;
      const sep = el('span', track, { fontFamily: `"${Cf.font}"`, fontWeight: Cf.weight, fontSize: CF * 1.1 + 'px', color: S.accent, paddingRight: 30 * k + 'px', lineHeight: '1', position: 'relative', top: (sepTop - (CHh - CF * 1.1) / 2) * 0.5 + 'px' });
      sep.textContent = '+++';
    }
  }

  // ---- timing
  const tL = 0.2;
  const tR = i => 0.38 + i * 0.1;
  const tC = tR(nL - 1) + 0.16;
  const tF = confirm ? Math.max(1.05, Math.min(d * 0.5, d - 1.25)) : Infinity; // flip starts
  const tI = tF + 0.26;                                                          // stamp lands
  const tE = d - 0.62;                                                           // exit starts
  const crawlV = half ? 260 : 320;                                        // px/s

  const wipe = (node, p) => { node.style.clipPath = p >= 1 ? 'none' : `inset(-2px ${((1 - p) * 100).toFixed(2)}% -2px 0)`; };
  const wipeOut = (node, q, own = true) => { if (q > 0) node.style.clipPath = `inset(-2px 0 -2px ${(q * 100).toFixed(2)}%)`; else if (own) node.style.clipPath = 'none'; };
  const vis = (node, on) => { node.style.display = on ? '' : 'none'; };

  return {
    sounds: [{ t: tR(0), s: 'glitch' }, ...(confirm ? [{ t: tI, s: 'thud' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // the stamp hit shakes the whole package for a beat
      const hit = t - tI;
      const shake = hit > 0 ? 9 * k * Math.exp(-hit * 11) * Math.sin(hit * 2 * Math.PI * 7) : 0;
      grp.style.transform = `translateY(${shake.toFixed(2)}px)`;

      // label snaps open from the left, characters rise through the block
      const sn = ease.outExpo(seg(t, tL, tL + 0.34));
      lSnap.style.transform = `scaleX(${Math.max(0.001, sn)})`;
      A.chars.forEach((c, j) => {
        const p = ease.outCubic(seg(t, tL + 0.08 + j * 0.022, tL + 0.38 + j * 0.022));
        c.style.transform = `translateY(${((1 - p) * 110).toFixed(1)}%)`;
      });
      const live = t - (tL + 0.3);
      if (A.dot) {
        A.dot.style.transform = `scale(${clamp(spring(live, 4, 0.45), 0, 1.4).toFixed(3)})`;
        const ph = live > 0 ? (live % 0.85) / 0.85 : 0;
        A.ping.style.transform = `scale(${(1 + ph * 1.6).toFixed(3)})`;
        A.ping.style.opacity = live > 0 ? (0.8 * (1 - ease.outCubic(ph))).toFixed(3) : 0;
      }

      // flip: the rumour face tips away, the confirmed face slams down onto the page
      if (B) {
        const pa = ease.inCubic(seg(t, tF, tF + 0.14));
        vis(A.f, pa < 1);
        A.f.style.transform = `rotateX(${(pa * 90).toFixed(2)}deg)`;
        const pb = seg(t, tF + 0.11, tI);
        vis(B.f, pb > 0);
        const sl = ease.inCubic(pb);
        const settle = clamp(spring(hit, 3.2, 0.5), 0, 1.2);
        const rot = hit > 0 ? -2.5 * (1 - settle) : -2.5;
        const sc = hit > 0 ? 1 + 0.035 * Math.exp(-hit * 9) * Math.cos(hit * 30) : lerp(1.55, 1, sl);
        B.f.style.transform = `scale(${sc.toFixed(4)}) rotate(${rot.toFixed(3)}deg)`;
        B.f.style.opacity = clamp(pb * 3).toFixed(3);
        B.check.setAttribute('stroke-dashoffset', (1 - ease.outCubic(seg(t, tI + 0.05, tI + 0.3))).toFixed(3));
        const rp = seg(t, tI, tI + 0.45);
        vis(ring, rp > 0 && rp < 1);
        ring.style.transform = `scale(${(1 + 0.32 * ease.outCubic(rp)).toFixed(3)}, ${(1 + 0.75 * ease.outCubic(rp)).toFixed(3)})`;
        ring.style.opacity = (0.9 * (1 - rp)).toFixed(3);
      }
      hair.style.transform = `scaleX(${ease.outQuart(seg(t, tL + 0.15, tL + 0.75)).toFixed(4)})`;

      // ribbons: accent leads, ink follows, the type is pulled in with the ink
      ribbons.forEach((r, i) => {
        const a = ease.outExpo(seg(t, tR(i), tR(i) + 0.42));
        const b = ease.outExpo(seg(t, tR(i) + 0.08, tR(i) + 0.52));
        wipe(r.acc, a); wipe(r.ink, b);
        r.txt.style.transform = `translateX(${(-(1 - ease.outCubic(seg(t, tR(i) + 0.08, tR(i) + 0.6))) * RS * 0.35).toFixed(2)}px)`;
        // confirmation: the ink ribbons kick right for a beat and show more of their accent cap
        const hb = t - tI - i * 0.04;
        const bump = hb > 0 ? 34 * k * Math.sin(Math.min(Math.PI, hb * 9)) * Math.exp(-hb * 3) : 0;
        r.ink.style.transform = `translateX(${bump.toFixed(2)}px)`;
        // exit: wipe out to the right, ink first
        const qi = ease.inQuart(seg(t, tE + 0.06 + i * 0.05, tE + 0.3 + i * 0.05));
        const qa = ease.inQuart(seg(t, tE + 0.1 + i * 0.05, tE + 0.34 + i * 0.05));
        wipeOut(r.ink, qi, false); wipeOut(r.acc, qa, false);
      });

      // crawl: strip opens, the track glides in and keeps running
      if (strip) {
        const o = ease.outExpo(seg(t, tC, tC + 0.5));
        stripBg.style.transform = `scaleX(${Math.max(0.001, o)})`;
        stripLine.style.transform = `scaleX(${Math.max(0.001, ease.outExpo(seg(t, tC - 0.05, tC + 0.45)))})`;
        const run = Math.max(0, t - tC - 0.15);
        const x = lerp(W, X, ease.outCubic(seg(t, tC + 0.05, tC + 0.75))) - crawlV * run;
        track.style.transform = `translateX(${x.toFixed(1)}px)`;
        wipeOut(strip, ease.inQuart(seg(t, tE, tE + 0.28)));
      }

      // label + hairline leave last
      const ql = ease.inQuart(seg(t, tE + 0.14, tE + 0.38));
      wipeOut(lOuter, ql);
      if (ql > 0) hair.style.transform = `scaleX(${(1 - ql).toFixed(4)})`;
    },
  };
}
