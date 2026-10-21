// Photo inside the word: one huge word is a window onto a still from the video. The word pulls
// back while the photo inside pushes in, then the letters swell outwards (an accent outline
// riding the edge) until the window becomes a rounded photo card, and the word lands on it as a solid label.
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const sine = p => (1 - Math.cos(Math.PI * p)) / 2;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx, { outDur: 0.24 });
  const word = String(ctx.content.word || '').trim().toUpperCase().slice(0, 10) || 'CITY';
  const fam = S.display.font, wt = S.display.weight, lsk = S.display.ls || 0;
  const dpr = window.devicePixelRatio || 1;

  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  layer.width = canvas.width; layer.height = canvas.height;
  const lg = layer.getContext('2d');

  // the photo: a still from the video, or a soft two-tone stand-in in the look's colours
  const stillT = ctx.content.stills?.[0];
  const photo = (stillT != null && ctx.assets.still(stillT)) || standIn(S);
  const iw = photo.naturalWidth || photo.width, ih = photo.naturalHeight || photo.height;

  // the card the letters open into: portrait on 9:16, landscape on 16:9
  // kept above TikTok's bottom overlay (safeH), so in a half it centres in the visible part
  const sH = ctx.region?.safeH || H * 0.86;
  const cw = W * 0.88, ch = Math.min(H * 0.68, cw * 1.4, sH * 0.84), cx = W / 2;
  const cy = Math.min(H * 0.475, sH - ch / 2 - sH * 0.05), cr = Math.min(cw, ch) * 0.06;

  // type, measured on its ink so the word is optically centred
  const mg = document.createElement('canvas').getContext('2d');
  const setFont = (c, sz) => { c.font = `${wt} ${sz}px "${fam}"`; c.letterSpacing = lsk * sz + 'px'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; };
  const ink = sz => { setFont(mg, sz); const m = mg.measureText(word); return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent }; };
  const DRIFT = 1.14; // how much the word is still shrinking once it reads
  const SW = 0.075; // how far the letters swell, as a fraction of the font size
  const m100 = ink(100);
  const F = Math.min((cw - 44) / ((m100.l + m100.r) / 100 + 2 * SW), Math.min(ch * 0.4, W * 0.36) / ((m100.a + m100.d) / 100));
  const m = ink(F);
  const inkW = m.l + m.r, inkH = m.a + m.d;
  const ox = (m.l - m.r) / 2, oy = (m.a - m.d) / 2; // draw point that puts the ink centre at 0,0

  // photo scales: it covers the frame-high letters at the start, pushes in 15 %, then pulls back to fit the card
  const kc = Math.max(cw / iw, ch / ih);
  const kpref = Math.max(W / iw, (kc * 1.12) / 1.15);
  const s0 = clamp(Math.min(H, kpref * ih * 0.98) / inkH, 4, 9);
  const kA0 = Math.max(kpref, Math.min(H, inkH * s0) / (ih * 0.98)), kA1 = kA0 * 1.15, kEnd = kc * 1.03;

  // start on the stretch of the word that is about 60 % letter, close to the middle: pure texture
  const ax = (() => {
    const pw = 360, ps = pw / inkW, ph = Math.max(8, Math.ceil(inkH * ps));
    const pc = Object.assign(document.createElement('canvas'), { width: pw, height: ph }).getContext('2d', { willReadFrequently: true });
    pc.setTransform(ps, 0, 0, ps, pw / 2, ph / 2); setFont(pc, F); pc.fillText(word, ox, oy);
    const px = pc.getImageData(0, 0, pw, ph).data, col = new Float32Array(pw);
    for (let x = 0; x < pw; x++) { let a = 0; for (let y = 0; y < ph; y++) a += px[(y * pw + x) * 4 + 3]; col[x] = a / (255 * ph); }
    const win = Math.max(2, Math.min(pw - 1, Math.round((W / s0) * ps)));
    let best = pw / 2, bestScore = 1e9;
    for (let x0 = 0; x0 + win <= pw; x0++) {
      let a = 0; for (let x = x0; x < x0 + win; x++) a += col[x];
      const c = x0 + win / 2, score = Math.abs(a / win - 0.6) + 0.45 * Math.abs(c - pw / 2) / pw;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return (best - pw / 2) / ps;
  })();

  // timeline, scaled to the slot
  const tZ = 0.42 * d, tR = 0.5 * d, rd = clamp(0.24 * d, 0.42, 0.7);
  const tL = tR + 0.62 * rd;
  const lsc = Math.min(0.7, (cw * 0.66) / inkW, (ch * 0.3) / inkH);
  const ly = cy + ch / 2 - Math.max(ch * 0.085, 26) - (inkH * lsc) / 2;

  // word mask (+ swell + card), optionally grown by `grow` px for the accent outline
  const mask = (c, s, X, Y, dil, rect, grow) => {
    c.setTransform(dpr * s, 0, 0, dpr * s, dpr * X, dpr * Y);
    setFont(c, F);
    c.fillText(word, ox, oy);
    const lw = 2 * (dil + grow / s);
    if (lw > 0.2) { c.lineJoin = 'round'; c.lineWidth = lw; c.strokeText(word, ox, oy); }
    if (rect) {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.beginPath(); c.roundRect(rect.x - grow, rect.y - grow, rect.w + 2 * grow, rect.h + 2 * grow, Math.min(rect.r + grow, (rect.h + 2 * grow) / 2)); c.fill();
    }
  };

  return {
    sounds: [{ t: tR, s: 'shutter' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // 1. the pull back: constant-speed zoom in log space, drifting from the texture spot to the centre
      // plus a slow drift that keeps the word easing back through the hold, landing as the card opens
      const p = seg(t, 0, tZ), e = 0.85 * ease.inOutQuart(p) + 0.15 * ease.outCubic(p);
      const e2 = 1 - Math.pow(1 - seg(t, 0, tR + 0.3 * rd), 1.6);
      const s = Math.exp(Math.log(s0 / DRIFT) * (1 - e) + Math.log(DRIFT) * (1 - e2));
      const X = W / 2 - s * ax * (1 - e), Y = cy;
      // photo: slow push in against the pull back, then a pull back of its own to reveal the full frame
      const kp = t < tR ? lerp(kA0, kA1, sine(seg(t, 0, tR)))
        : lerp(kA1, kEnd, ease.inOutCubic(seg(t, tR, tR + rd * 1.15))) * (1 - 0.025 * sine(seg(t, tR + rd, d)));
      // 2. the swell: letters thicken until they merge, the card opens out of them on a soft spring
      const dil = F * SW * ease.outCubic(seg(t, tR, tR + 0.55 * rd));
      const rp = spring(t - (tR + 0.2 * rd), 0.78 / rd, 0.78);
      const rect = rp > 0.001 ? (() => {
        const w = lerp(inkW * 0.6, cw, rp), h = lerp(inkH * 0.5, ch, rp);
        return { x: cx - w / 2, y: cy - h / 2, w, h, r: lerp(inkH * 0.25, cr, clamp(rp)) };
      })() : null;
      const rim = 11 * ease.outCubic(seg(t, tR, tR + 0.14)) * (1 - ease.inOutCubic(seg(t, tR + 0.55 * rd, tR + rd + 0.12)));
      // 3. the label: settles into the lower part of the card
      const lp = spring(t - tL, 1.5, 0.74);
      const scrim = clamp(lp);

      // photo through the mask (offscreen), with a scrim under where the label lands
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalCompositeOperation = 'source-over';
      lg.clearRect(0, 0, layer.width, layer.height);
      lg.fillStyle = '#000';
      mask(lg, s, X, Y, dil, rect, 0);
      lg.globalCompositeOperation = 'source-in';
      lg.setTransform(dpr, 0, 0, dpr, 0, 0);
      lg.drawImage(photo, W / 2 - (iw * kp) / 2, cy - (ih * kp) / 2, iw * kp, ih * kp);
      if (scrim > 0.01) {
        lg.globalCompositeOperation = 'source-atop';
        const gr = lg.createLinearGradient(0, cy, 0, cy + ch / 2);
        gr.addColorStop(0, 'rgba(8,8,12,0)'); gr.addColorStop(1, `rgba(8,8,12,${0.5 * scrim})`);
        lg.fillStyle = gr; lg.fillRect(cx - cw / 2 - 40, cy, cw + 80, ch / 2 + 40);
      }
      lg.globalCompositeOperation = 'source-over';

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      if (rim > 0.2) { g.fillStyle = g.strokeStyle = S.accent; mask(g, s, X, Y, dil, rect, rim); }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.save();
      g.shadowColor = 'rgba(12,12,20,0.24)'; g.shadowBlur = 46 * dpr; g.shadowOffsetY = 18 * dpr;
      g.drawImage(layer, 0, 0);
      g.restore();

      // the solid word fills bottom-up behind one slanted edge as the swell starts, then glides down as the label
      const f = ease.inOutCubic(seg(t, tR, tR + 0.24));
      if (f > 0) {
        const k = lerp(s, lsc, clamp(lp)) + (lp - clamp(lp)) * 0.15 * lsc;
        const LX = X, LY = lerp(Y, ly, lp);
        g.save();
        g.setTransform(dpr * k, 0, 0, dpr * k, dpr * LX, dpr * LY);
        const hh = inkH * 0.62, tilt = inkH * 0.5, x0 = -inkW * 0.62, x1 = inkW * 0.62;
        const lvl = lerp(hh, -hh - tilt, f); // edge height at the left; the right side trails by `tilt`
        g.beginPath(); g.moveTo(x0, hh); g.lineTo(x0, lvl); g.lineTo(x1, lvl + tilt); g.lineTo(x1, hh); g.closePath();
        g.clip();
        setFont(g, F);
        g.shadowColor = `rgba(0,0,0,${0.32 * scrim})`; g.shadowBlur = 34 * dpr * scrim; g.shadowOffsetY = 6 * dpr * scrim;
        g.fillStyle = S.overlayInk || '#FFFFFF';
        g.fillText(word, ox, oy);
        g.restore();
      }
    },
  };
}

// deterministic stand-in photo for when no still is set: accent to accent2 with soft light pools
function standIn(S) {
  const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1440 });
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 1080, 1440);
  gr.addColorStop(0, S.accent); gr.addColorStop(1, S.accent2);
  x.fillStyle = gr; x.fillRect(0, 0, 1080, 1440);
  for (let i = 0; i < 9; i++) {
    const px = rand(i * 7 + 1) * 1080, py = rand(i * 7 + 2) * 1440, r = 160 + rand(i * 7 + 3) * 360;
    const rg = x.createRadialGradient(px, py, 0, px, py, r);
    rg.addColorStop(0, i % 2 ? S.ink : S.bg); rg.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalAlpha = 0.28; x.fillStyle = rg; x.fillRect(0, 0, 1080, 1440);
  }
  x.globalAlpha = 1;
  return c;
}
