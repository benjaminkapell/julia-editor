// Freeze frame: the clip stops on a camera-flash beat, the frozen frame shrinks and tilts into a
// photo print on a paper card, two strips of green tape land on its corners, and a big label is
// stamped next to it (the page jolts on impact) with a small caption line underneath.
// Adapted from HyperFrames block freeze-frame-dressing (Apache-2.0, HeyGen).
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const hex = c => { const h = c.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mixC = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
const lum = c => { const [r, g, b] = hex(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx, { inDur: 0.001, outDur: 0.24 });
  const label = String(ctx.content.label || '').trim().toUpperCase().slice(0, 12) || 'MIT 12';
  const caption = String(ctx.content.caption || '').trim();
  const light = lum(S.ink) > lum(S.bg) ? S.ink : S.bg;     // photo paper and the flash
  const paper = mixC(S.bg, S.ink, 0.1);                       // the card the print sits on
  const sH = ctx.region?.safeH ?? H * 0.86;
  const wide = sH / W < 1.05;                                 // half of a stacked clip, or 16:9: side by side

  // timing: the beats compress a little for short moments
  const k = clamp((d - 0.3) / 2.5, 0.72, 1);
  const T = { flash: 0.02, morph: 0.36 * k, morphEnd: 0.98 * k, card: 0.56 * k, tapeA: 0.86 * k, tapeB: 0.98 * k, stamp: 1.08 * k, cap: 1.3 * k };

  // ---- the photo: a frame of the clip, or a drawn stand-in
  const stillT = Array.isArray(ctx.content.shot) ? ctx.content.shot[0] : ctx.content.shot;
  const still = stillT != null ? ctx.assets.still(stillT) : null;
  const src = still || standIn(S, paper);
  const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height;

  // ---- layout
  const fam = S.display.font, wt = S.display.weight, ls = S.display.ls || 0;
  const bfam = S.body.font, bwt = S.body.weight;
  const capFit = (maxW, max) => {
    if (!caption) return { size: 0, lines: [] };
    let size = max;
    const words = caption.split(/\s+/);
    for (; size >= 40; size -= 2) {
      const lines = [];
      for (const w of words) {
        const cur = lines[lines.length - 1];
        if (cur != null && textWidth(cur + ' ' + w, size, bfam, bwt) <= maxW) lines[lines.length - 1] = cur + ' ' + w;
        else lines.push(w);
      }
      if (lines.length <= 2 && lines.every(l => textWidth(l, size, bfam, bwt) <= maxW)) return { size, lines };
    }
    return { size: 40, lines: [caption] };
  };

  let phW, phH, pad, pcx, pcy, rot, lab, cap, labX, labY, align;
  if (!wide) {
    const capL = capFit(900, 60);
    const lsz = fitSize([label], fam, wt, 900, Math.min(290, W * 0.27), ls);
    const below = 74 + lsz * 0.76 + (capL.lines.length ? 46 + capL.lines.length * capL.size * 1.2 : 0);
    const avail = sH - 2 * Math.max(70, sH * 0.06) - below;
    phW = Math.min(680, (avail - 56) * 0.8); phH = phW * 1.25; pad = Math.round(phW * 0.045);
    const groupH = phH + 2 * pad + below;
    const top = Math.max(40, (sH - groupH) / 2);
    pcx = W / 2; pcy = top + pad + phH / 2; rot = -3;
    lab = lsz; cap = capL; align = 'center';
    labX = W / 2; labY = top + phH + 2 * pad + 74;
  } else {
    const m = Math.max(36, sH * 0.08);
    phH = sH - 2 * m - 40; phW = phH * 0.8; pad = Math.round(phW * 0.05);
    const pw = phW + 2 * pad, gap = 64;
    const colW = W - 80 - pw - gap - 60;
    const lsz = fitSize([label], fam, wt, colW, Math.min(230, sH * 0.34), ls);
    const capL = capFit(colW, 48);
    const lw = textWidth(label, lsz, fam, wt) + label.length * ls * lsz;
    const cw = Math.max(lw, ...capL.lines.map(l => textWidth(l, capL.size, bfam, bwt)));
    const x0 = (W - (pw + gap + cw)) / 2;
    pcx = x0 + pw / 2; pcy = sH / 2; rot = -3.5;
    lab = lsz; cap = capL; align = 'left';
    const blockH = lsz * 0.76 + (capL.lines.length ? 36 + capL.lines.length * capL.size * 1.2 : 0);
    labX = x0 + pw + gap; labY = sH / 2 - blockH / 2;
  }
  const pW = phW + 2 * pad, pH = phH + 2 * pad;

  // the crop the print ends on: around the face at the frozen second, else the upper middle of the frame
  const face = (() => {
    const F = ctx.faces || [], fps = ctx.faceFps || 4;
    if (!still || !F.length || stillT == null) return null;
    const r = F[clamp(Math.round(stillT * fps), 0, F.length - 1)];
    return (r?.faces || []).slice().sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
  })();
  const aEnd = phW / phH;
  let cH1, ccx, ccy;
  if (still && iw / ih < 0.8) {
    const cw1 = Math.max(0.56 * iw, face ? face.w * iw * 2.4 : 0);
    cH1 = Math.min(ih, cw1 / aEnd);
    ccx = face ? (face.x + face.w / 2) * iw : 0.42 * iw;
    ccy = face ? (face.y + face.h * 0.7) * ih : 0.27 * ih;
  } else {
    cH1 = Math.min(ih, iw / aEnd) * (still ? 0.92 : 1);
    ccx = face ? (face.x + face.w / 2) * iw : iw / 2;
    ccy = face ? (face.y + face.h * 0.7) * ih : ih * 0.46;
  }
  // full-bleed crop at the start (cover, centred: the same picture the footage was showing)
  const cH0 = Math.min(ih, iw / (W / H));

  // ---- DOM
  const page = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${sH / 2}px` });
  const card = el('div', page, { position: 'absolute', left: '0', top: '0', width: pW + 70 + 'px', height: pH + 64 + 'px', background: paper, borderRadius: '6px',
    boxShadow: '0 30px 60px rgba(0,0,0,.28), 0 4px 10px rgba(0,0,0,.14)', transformOrigin: '50% 50%' });
  card.appendChild(grain(pW + 70, pH + 64, S));
  const print = el('div', page, { position: 'absolute', left: '0', top: '0', background: light, transformOrigin: '50% 50%' });
  const win = el('div', print, { position: 'absolute', overflow: 'hidden', background: S.bg });
  const img = src.cloneNode ? src.cloneNode() : src;
  if (src instanceof HTMLCanvasElement) { const c2 = img.getContext('2d'); c2.drawImage(src, 0, 0); }
  Object.assign(img.style, { position: 'absolute', left: '0', top: '0', width: iw + 'px', height: ih + 'px', transformOrigin: '0 0', display: 'block' });
  win.appendChild(img);
  // a faint inner edge so the photo sits in the paper rather than on it
  const edge = el('div', win, { position: 'absolute', inset: '0', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.18), inset 0 0 60px rgba(0,0,0,.18)' });

  const tape = (sx, sy, ang, seed) => {
    const tw = Math.max(120, pW * 0.34), th = tw * 0.3;
    const wrap = el('div', print, { position: 'absolute', left: sx * pW - tw / 2 + 'px', top: sy * pH - th / 2 + 'px', width: tw + 'px', height: th + 'px',
      filter: 'drop-shadow(0 3px 4px rgba(0,0,0,.28))', transformOrigin: '50% 50%' });
    // torn ends: a deterministic zigzag on the left and right edges
    const n = 7, pts = [];
    for (let i = 0; i <= n; i++) pts.push(`${(i % 2 ? 4 : 0) + rand(seed + i) * 3}% ${(i / n) * 100}%`);
    for (let i = n; i >= 0; i--) pts.push(`${100 - (i % 2 ? 4 : 0) - rand(seed + 20 + i) * 3}% ${(i / n) * 100}%`);
    el('div', wrap, { position: 'absolute', inset: '0', background: S.accent, opacity: 0.86, clipPath: `polygon(${pts.join(',')})`,
      backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,.06) 0 2px, transparent 2px 9px)' });
    return { wrap, ang };
  };
  const tapes = [tape(0.06, 0.04, -38, 3), tape(0.94, 0.96, -38, 41)];

  const labEl = el('div', page, { position: 'absolute', left: '0', top: '0', whiteSpace: 'pre', fontFamily: `"${fam}"`, fontWeight: wt, fontSize: lab + 'px',
    letterSpacing: ls + 'em', lineHeight: '1', color: S.ink, transformOrigin: align === 'center' ? '50% 60%' : '0% 60%' });
  labEl.textContent = label;
  const lw = textWidth(label, lab, fam, wt) + label.length * ls * lab;
  // caption: words rise out of a mask, line by line
  const capWords = [];
  cap.lines.forEach((line, li) => {
    const row = el('div', page, { position: 'absolute', left: '0', top: '0', overflow: 'hidden', whiteSpace: 'pre', fontFamily: `"${bfam}"`, fontWeight: bwt,
      fontSize: cap.size + 'px', letterSpacing: (S.body.ls || 0) + 'em', lineHeight: '1.2', color: S.muted, padding: '0 4px' });
    const rw = textWidth(line, cap.size, bfam, bwt);
    const gapY = wide ? 36 : 46;
    const x = align === 'center' ? labX - rw / 2 : labX;
    row.style.transform = `translate(${x - 4}px, ${labY + lab * 0.76 + gapY + li * cap.size * 1.2}px)`;
    line.split(' ').forEach((w, wi) => {
      const s = el('span', row, { display: 'inline-block' });
      s.textContent = (wi ? ' ' : '') + w;
      capWords.push(s);
    });
  });

  const flash = el('div', shell.panel, { position: 'absolute', inset: '0', background: light, opacity: 0, zIndex: 30, pointerEvents: 'none' });

  // label position (top-left of its box), rotated a touch against the print
  const labRot = wide ? -2 : -2.5;
  const labLeft = align === 'center' ? labX - lw / 2 : labX;

  return {
    sounds: [{ t: T.tapeA, s: 'pop-dry' }, { t: T.stamp + 0.13, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // flash: snaps up as the frame freezes, then bleeds off
      const fl = t < 0.07 ? ease.outCubic(seg(t, 0, 0.07)) * 0.95 : 0.95 * (1 - ease.outCubic(seg(t, 0.07, 0.5)));
      flash.style.opacity = fl.toFixed(3);

      // the frozen frame shrinks into the print
      const p = ease.inOutQuart(seg(t, T.morph, T.morphEnd));
      const w = lerp(W, phW, p), h = lerp(H, phH, p), pd = pad * ease.outCubic(seg(t, T.morph + 0.15, T.morphEnd));
      const r = rot * spring(t - T.morph - 0.1, 1.6, 0.55);
      const cx = lerp(W / 2, pcx, p), cy = lerp(H / 2, pcy, p);
      const push = 1 + 0.035 * ease.outCubic(seg(t, 0, T.morph)) * (1 - p);
      print.style.width = w + 2 * pd + 'px'; print.style.height = h + 2 * pd + 'px';
      print.style.transform = `translate(${cx - w / 2 - pd}px, ${cy - h / 2 - pd}px) rotate(${r}deg)`;
      print.style.boxShadow = p > 0.01 ? `0 ${26 * p}px ${50 * p}px rgba(0,0,0,${0.32 * p}), 0 ${3 * p}px ${8 * p}px rgba(0,0,0,${0.18 * p})` : 'none';
      Object.assign(win.style, { left: pd + 'px', top: pd + 'px', width: w + 'px', height: h + 'px' });
      // source crop: full-bleed cover -> the face crop, always matching the window's aspect
      const q = ease.inOutCubic(seg(t, T.morph, T.morphEnd));
      const shH = Math.exp(lerp(Math.log(cH0), Math.log(cH1), q)) / push, shW = shH * (w / h);
      let sx = lerp(iw / 2, ccx, q) - shW / 2, sy = lerp(ih / 2, ccy, q) - shH / 2;
      sx = clamp(sx, Math.min(0, iw - shW), Math.max(0, iw - shW)); sy = clamp(sy, Math.min(0, ih - shH), Math.max(0, ih - shH));
      const sc = w / shW;
      img.style.transform = `translate(${-sx * sc}px, ${-sy * sc}px) scale(${sc})`;
      // frozen look: overexposed under the flash, then a warm, slightly muted print
      const g = seg(t, 0.2, T.morphEnd);
      img.style.filter = `brightness(${(1 + fl * 0.5).toFixed(3)}) saturate(${(1 - 0.18 * g).toFixed(3)}) sepia(${(0.14 * g).toFixed(3)}) contrast(${(1 + 0.06 * g).toFixed(3)})`;
      edge.style.opacity = p;

      // paper card fans out from behind the print
      const cp = spring(t - T.card, 1.5, 0.62), co = clamp(seg(t, T.card, T.card + 0.15));
      card.style.opacity = co;
      card.style.transform = `translate(${pcx - (pW + 70) / 2 + 10 * cp}px, ${pcy - (pH + 64) / 2 + 14 * cp}px) rotate(${lerp(rot, 3.2, cp)}deg) scale(${lerp(0.9, 1, clamp(cp, 0, 1.05))})`;

      // tape strips land: drop from a little above, scale down onto the corners
      tapes.forEach((tp, i) => {
        const t0 = i ? T.tapeB : T.tapeA, a = seg(t, t0, t0 + 0.22), s = spring(t - t0, 2.6, 0.6);
        tp.wrap.style.opacity = clamp(a * 3);
        tp.wrap.style.transform = `rotate(${tp.ang + (1 - s) * 9}deg) scale(${lerp(1.35, 1, clamp(s, 0, 1.08))})`;
      });

      // the label stamps down; the page jolts on impact
      const st = seg(t, T.stamp, T.stamp + 0.13), hit = T.stamp + 0.13;
      const sl = st < 1 ? lerp(1.7, 1, ease.inCubic(st)) : 1 - 0.03 * Math.sin((t - hit) * 34) * Math.exp(-(t - hit) * 11);
      labEl.style.opacity = clamp(st * 2.5);
      labEl.style.transform = `translate(${labLeft}px, ${labY - lab * 0.12}px) rotate(${labRot + (1 - ease.outCubic(st)) * -6}deg) scale(${sl})`;
      const j = t > hit ? Math.exp(-(t - hit) * 10) : 0;
      const jx = Math.sin((t - hit) * 63) * 7 * j, jy = Math.sin((t - hit) * 51 + 1) * 9 * j;
      // slow push-in while it holds
      const drift = 1 + 0.025 * ease.inOutCubic(seg(t, T.morphEnd, d));
      page.style.transform = `translate(${jx}px, ${jy}px) scale(${drift})`;

      capWords.forEach((s, i) => {
        const a = ease.outCubic(seg(t, T.cap + i * 0.05, T.cap + i * 0.05 + 0.4));
        s.style.transform = `translateY(${(1 - a) * 110}%)`;
      });
    },
  };
}

// fine, deterministic paper grain on the card
function grain(w, h, S) {
  const c = Object.assign(document.createElement('canvas'), { width: Math.ceil(w / 2), height: Math.ceil(h / 2) });
  const g = c.getContext('2d'), im = g.createImageData(c.width, c.height);
  for (let i = 0; i < c.width * c.height; i++) {
    const v = rand(i * 1.37 + 5) * 255;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 22;
  }
  g.putImageData(im, 0, 0);
  Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', borderRadius: '6px', mixBlendMode: 'overlay' });
  return c;
}

// no frame from the clip: a drawn floodlit pitch in the look's colours, so the print still reads as a photo
function standIn(S, paper) {
  const c = Object.assign(document.createElement('canvas'), { width: 960, height: 1200 });
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 1200);
  gr.addColorStop(0, S.bg); gr.addColorStop(0.55, paper); gr.addColorStop(1, S.accent);
  x.fillStyle = gr; x.fillRect(0, 0, 960, 1200);
  // pitch in perspective
  x.strokeStyle = S.ink; x.globalAlpha = 0.5; x.lineWidth = 5;
  const hy = 700, P = (u, v) => [480 + (u - 0.5) * lerp(520, 1900, v), lerp(hy, 1260, v)];
  const line = pts => { x.beginPath(); pts.forEach(([u, v], i) => { const [px, py] = P(u, v); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); };
  line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]);
  line([[0.3, 0], [0.3, 0.22], [0.7, 0.22], [0.7, 0]]);
  line([[0.42, 0], [0.42, 0.08], [0.58, 0.08], [0.58, 0]]);
  x.globalAlpha = 1;
  return c;
}
