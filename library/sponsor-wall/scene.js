// Step-and-repeat press wall: fake logotypes tile in a diagonal repeat and drift, one brand turns green,
// lifts off the wall onto a plate and fills the spotlight while the wall dims and camera flashes pop.
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const rgb = hex => { const h = hex.replace('#', ''); const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h; return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16)); };
const rgba = (hex, a) => `rgba(${rgb(hex).join(',')},${clamp(a)})`;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const dpr = window.devicePixelRatio || 1;
  const safeH = ctx.region?.safeH ?? H * 0.86;
  const dark = (([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b)(rgb(S.bg)) < 128;
  const light = dark ? S.ink : S.bg; // the look's "white", for flashes

  let brands = (ctx.content.brands || []).map(s => String(s).trim()).filter(Boolean).slice(0, 6);
  if (!brands.length) brands = ['Mercedes', 'Red Bull', 'Adidas', 'Allianz'];
  const want = String(ctx.content.highlight || '').trim();
  let hero = brands.findIndex(b => b.toLowerCase() === want.toLowerCase());
  if (hero < 0 && want) { brands = [want, ...brands].slice(0, 6); hero = 0; }
  if (hero < 0) hero = 0;
  const n = brands.length;

  // ---- fake logotypes: one treatment per brand, all built from the style fonts ----
  const D = S.display.font, C = S.cond.font;
  const scratch = document.createElement('canvas').getContext('2d');
  const capOf = font => { scratch.font = font; return scratch.measureText('H').actualBoundingBoxAscent; };
  const textW = (g, s, ls) => { g.letterSpacing = ls + 'px'; return g.measureText(s).width - ls; };
  // draws the mark centred on (0,0) when `g` is drawing, always returns its box
  const mark = (g, name, k, s, color, draw) => {
    g.save(); g.fillStyle = color; g.strokeStyle = color; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    let w = 0, h = 0;
    const txt = (str, font, ls, x, skew = 0) => {
      g.font = font; const cap = capOf(font), tw = textW(g, str, ls);
      if (draw) { g.save(); if (skew) g.transform(1, 0, skew, 1, 0, 0); g.letterSpacing = ls + 'px'; g.fillText(str, x, cap / 2); g.restore(); }
      return { tw, cap };
    };
    if (k === 0) { // heavy grotesk, as typed
      const f = `900 ${s}px "${D}"`; g.font = f; const tw = textW(g, name, -0.05 * s);
      ({ cap: h } = txt(name, f, -0.05 * s, -tw / 2)); w = tw;
    } else if (k === 1) { // condensed caps behind a double speed-slash
      const f = `400 ${s * 1.32}px "${C}"`, up = name.toUpperCase(); g.font = f;
      const tw = textW(g, up, 0.04 * s), cap = capOf(f), bw = s * 0.16, gap = s * 0.1, mw = bw * 2 + gap + cap * 0.3;
      w = mw + s * 0.28 + tw; h = cap;
      if (draw) for (let i = 0; i < 2; i++) {
        const x = -w / 2 + i * (bw + gap);
        g.beginPath(); g.moveTo(x + cap * 0.3, -cap / 2); g.lineTo(x + cap * 0.3 + bw, -cap / 2); g.lineTo(x + bw, cap / 2); g.lineTo(x, cap / 2); g.closePath(); g.fill();
      }
      txt(up, f, 0.04 * s, -w / 2 + mw + s * 0.28);
    } else if (k === 2) { // light, widely tracked caps between hairlines
      const f = `300 ${s * 0.62}px "${D}"`, up = name.toUpperCase(); g.font = f;
      const tw = textW(g, up, 0.3 * s * 0.62), cap = capOf(f), lw = Math.max(2, s * 0.04);
      w = tw; h = cap * 3.2;
      txt(up, f, 0.3 * s * 0.62, -tw / 2);
      if (draw) { g.fillRect(-tw / 2, -cap * 1.45 - lw / 2, tw, lw); g.fillRect(-tw / 2, cap * 1.45 - lw / 2, tw, lw); }
    } else if (k === 3) { // forward-leaning heavy caps
      const f = `800 ${s * 0.86}px "${D}"`, up = name.toUpperCase(); g.font = f;
      const tw = textW(g, up, -0.01 * s), cap = capOf(f);
      w = tw + cap * 0.2; h = cap;
      txt(up, f, -0.01 * s, -tw / 2, -0.2);
    } else if (k === 4) { // lowercase with a ring mark
      const f = `700 ${s * 0.96}px "${D}"`, lo = name.toLowerCase(); g.font = f;
      const tw = textW(g, lo, -0.04 * s), cap = capOf(f), r = cap * 0.52, lw = s * 0.12;
      w = r * 2 + lw + s * 0.26 + tw; h = cap * 1.25;
      if (draw) { g.lineWidth = lw; g.beginPath(); g.arc(-w / 2 + r + lw / 2, -cap * 0.02, r, 0, Math.PI * 2); g.stroke(); }
      txt(lo, f, -0.04 * s, -w / 2 + r * 2 + lw + s * 0.26);
    } else { // condensed caps in a keyline badge
      const f = `400 ${s * 1.12}px "${C}"`, up = name.toUpperCase(); g.font = f;
      const tw = textW(g, up, 0.08 * s), cap = capOf(f), px = s * 0.3, py = s * 0.24, lw = Math.max(2, s * 0.055);
      w = tw + px * 2; h = cap + py * 2;
      txt(up, f, 0.08 * s, -tw / 2);
      if (draw) { g.lineWidth = lw; g.strokeRect(-w / 2 + lw / 2, -h / 2 + lw / 2, w - lw, h - lw); }
    }
    g.restore();
    return { w, h };
  };
  const looks = brands.map((b, i) => (i + (n === 2 ? 0 : 0)) % 6);
  const sprite = (i, s, color, res) => {
    const box = mark(scratch, brands[i], looks[i], s, color, false), pad = s * 0.4;
    const c = document.createElement('canvas');
    c.width = Math.ceil((box.w + pad * 2) * res); c.height = Math.ceil((box.h + pad * 2) * res);
    const g = c.getContext('2d'); g.scale(res, res); g.translate(box.w / 2 + pad, box.h / 2 + pad);
    mark(g, brands[i], looks[i], s, color, true);
    return { c, w: box.w, h: box.h, cw: box.w + pad * 2, ch: box.h + pad * 2 };
  };

  // ---- the wall grid ----
  const ts = clamp(Math.min(W, H) * 0.072, 48, 78);      // tile type size
  const cw = ts * 5.5, ch = ts * 2.5;                     // cell size; odd rows offset half a cell = diagonal repeat
  const fitW = cw * 0.78;
  const tiles = brands.map((b, i) => {
    const nat = mark(scratch, b, looks[i], ts, S.ink, false).w;
    const s = ts * Math.min(1, fitW / nat);
    return sprite(i, s, S.ink, dpr);
  });
  const rows = Math.ceil(H / 2 / 0.88 / ch) + 3, cols = Math.ceil(W / 2 / 0.88 / cw) + 3;
  const mod = (a, m) => ((a % m) + m) % m;

  // ---- timeline (scales with the duration) ----
  const pd = clamp(d * 0.19, 0.42, 0.56);                 // push duration
  const P0 = clamp(d * 0.36, 0.62, 1.25), P1 = P0 + pd;  // lift-off .. landed
  const sel = P0 - 0.26;                                   // the tile turns green
  const out = d - 0.22;
  const cx = W / 2, cy = Math.min(H * 0.46, safeH * 0.52); // hero target, centred in the TikTok-safe area
  const pan = t => { const q = clamp(t / d), p = 0.62 * ease.outCubic(q) + 0.38 * q; return [-cw * 0.95 * p, -ch * 0.55 * p]; };
  const wallScale = t => lerp(1.07, 1, ease.outCubic(seg(t, 0, 0.9))) * lerp(1, 0.9, ease.inOutCubic(seg(t, P0, P1 + 0.2)));
  const tilePos = (c, r, t) => { const [px, py] = pan(t), ws = wallScale(t); return [W / 2 + (c * cw + (r & 1) * cw / 2 + px) * ws, H / 2 + (r * ch + py) * ws]; };
  // the highlight tile nearest the hero target at lift-off
  let pick = [0, 0], best = Infinity;
  for (let r = -rows; r <= rows; r++) for (let c = -cols; c <= cols; c++) {
    if (mod(c + r, n) !== hero) continue;
    const [x, y] = tilePos(c, r, P0), dd = Math.hypot(x - cx, (y - cy) * 1.3);
    if (dd < best) { best = dd; pick = [c, r]; }
  }

  // ---- hero: plate + logotype (+ logo) ----
  const plateCol = S.accent, onPlate = S.onBand;
  const natH = mark(scratch, brands[hero], looks[hero], 100, S.ink, false).w;
  const sA = Math.min(Math.min(W, safeH) * 0.17, 100 * W * 0.64 / natH);
  const res = dpr * 1.15;
  const heroOn = sprite(hero, sA, onPlate, res), heroAcc = sprite(hero, sA, S.accent, res);
  const wA = heroOn.w, hA = Math.max(heroOn.h, sA * 0.8);
  const A = { pw: wA + sA * 1.3, ph: hA + sA * 1.5 };
  const tileK = tiles[hero].w / wA;                         // hero scale that matches a wall tile

  // logo: tinted to one colour so it prints on the plate like a real wall logo
  const logoImg = ctx.assets.image('logo');
  const logo = (() => {
    if (!logoImg) return null;
    const iw = logoImg.naturalWidth || logoImg.width, ih = logoImg.naturalHeight || logoImg.height;
    if (!iw || !ih) return null;
    const k = 900 / Math.max(iw, ih), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(logoImg, 0, 0, w, h);
    try {
      const id = g.getImageData(0, 0, w, h), p = id.data, [tr, tg, tb] = rgb(onPlate);
      const at = (x, y) => (y * w + x) * 4, cs = [at(2, 2), at(w - 3, 2), at(2, h - 3), at(w - 3, h - 3)];
      const ca = cs.reduce((s, i) => s + p[i + 3], 0) / 4;
      const bgc = [0, 1, 2].map(j => cs.reduce((s, i) => s + p[i + j], 0) / 4);
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = at(x, y); let a = p[i + 3] / 255;
        // opaque artwork: key out the corner colour
        if (ca > 200) a *= clamp((Math.hypot(p[i] - bgc[0], p[i + 1] - bgc[1], p[i + 2] - bgc[2]) - 28) / 60);
        p[i] = tr; p[i + 1] = tg; p[i + 2] = tb; p[i + 3] = a * 255;
        if (a > 0.06) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 <= x0 || y1 <= y0) return null;
      g.putImageData(id, 0, 0);
      const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
      o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
      return o;
    } catch { return c; }
  })();
  // logo layout: stacked when the stage is tall, side by side in a half
  const tall = safeH > W * 1.1;
  const B = (() => {
    if (!logo) return null;
    const ar = logo.width / logo.height;
    if (tall) {
      const pw = Math.min(W * 0.66, safeH * 0.5), pad = pw * 0.14;
      const L = pw * 0.46, lw = L * Math.min(1, ar), lh = lw / ar;
      const k = Math.min((pw - pad * 2) / wA, 0.62), nh = hA * k, gap = pw * 0.1;
      const ph = pad * 2 + lh + gap + nh;
      return { pw, ph, lx: 0, ly: -ph / 2 + pad + lh / 2, lw, lh, nx: 0, ny: ph / 2 - pad - nh / 2, k };
    }
    const ph = Math.min(safeH * 0.64, 440), pad = ph * 0.19, lh0 = ph - pad * 2;
    const lw = Math.min(lh0 * ar, lh0 * 1.6), lh = lw / ar;
    const k = Math.min(0.78, (W * 0.84 - pad * 3 - lw) / wA), nw = wA * k;
    const pw = pad * 3 + lw + nw;
    return { pw, ph, lx: -pw / 2 + pad + lw / 2, ly: 0, lw, lh, nx: pw / 2 - pad - nw / 2, ny: 0, k };
  })();
  const lQ0 = P0 + pd * 0.55;

  // ---- camera flashes (seeded) ----
  const flashes = [];
  [0.42, 0.66, 0.88].forEach((f, i) => flashes.push({ t: P0 * f, x: W * (0.15 + 0.7 * rand(i * 7 + 3)), y: safeH * (0.12 + 0.76 * rand(i * 11 + 5)), r: 12 + 6 * rand(i * 5 + 1) }));
  const hold = out - P1;
  [0.02, 0.2, 0.34, 0.55, 0.72].forEach((f, i) => {
    const a = -2.4 + i * 1.47 + rand(i * 3 + 9) * 0.5, rr = 0.62 + 0.25 * rand(i * 13 + 2);
    flashes.push({ t: P1 - 0.06 + hold * f, rel: [Math.cos(a) * rr, Math.sin(a) * rr], r: 14 + 8 * rand(i * 17 + 4) });
  });
  const flashAt = (F, t) => { const a = t - F.t; return a < 0 || a > 0.45 ? 0 : a < 0.025 ? a / 0.025 : Math.exp(-(a - 0.025) * 13); };

  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');

  return {
    sounds: [{ t: flashes[0].t, s: 'shutter' }, { t: P0, s: 'pop-soft' }, { t: flashes[6].t, s: 'shutter' }].filter(c => c.t >= 0.3), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ws = wallScale(t), [px, py] = pan(t);
      const flashSum = flashes.reduce((s, F) => s + flashAt(F, t), 0);

      // hero pose
      const lift = t >= P0 ? spring(t - P0, 1.55, 0.68) : 0;
      const [tx0, ty0] = tilePos(pick[0], pick[1], Math.min(t, P0));
      const pop = ease.outBack(seg(t, sel, sel + 0.22), 2.4) * (1 - seg(t, P0, P0 + 0.1));
      const hx = lerp(tx0, cx, lift), hy = lerp(ty0, cy, lift);
      const hs = lerp(tileK * wallScale(Math.min(t, P0)), 1, lift) * (1 + 0.1 * pop) * (1 + 0.035 * ease.inOutCubic(seg(t, P1, d)));
      const heroLive = t >= sel;

      // wall: logotypes rise into their cells in a diagonal wave, then drift
      for (let r = -rows; r <= rows; r++) for (let c = -cols; c <= cols; c++) {
        if (heroLive && c === pick[0] && r === pick[1]) continue;
        const sp = tiles[mod(c + r, n)];
        const bx = c * cw + (r & 1) * cw / 2, by = r * ch;
        const X = W / 2 + (bx + px) * ws, Y = H / 2 + (by + py) * ws;
        if (X < -cw || X > W + cw || Y < -ch || Y > H + ch) continue;
        const q = ease.outQuart(seg(t, 0.06 + clamp((bx * 0.5 + by) / (W * 0.5 + H) + 0.5) * 0.42, 0.06 + clamp((bx * 0.5 + by) / (W * 0.5 + H) + 0.5) * 0.42 + 0.42));
        if (q <= 0) continue;
        const sw = sp.cw * ws, sh = sp.ch * ws;
        if (q < 1) {
          g.save(); g.beginPath(); g.rect(X - cw * ws / 2, Y - ch * ws * 0.42, cw * ws, ch * ws * 0.84); g.clip();
          g.drawImage(sp.c, X - sw / 2, Y - sh / 2 + (1 - q) * ch * 0.75 * ws, sw, sh);
          g.restore();
        } else g.drawImage(sp.c, X - sw / 2, Y - sh / 2, sw, sh);
      }

      // the empty slot the hero left behind
      if (t >= P0) {
        const [sx, sy] = tilePos(pick[0], pick[1], t), a = 0.35 * seg(t, P0, P0 + 0.2);
        g.strokeStyle = rgba(S.ink, a); g.lineWidth = 2; g.setLineDash([8, 8]);
        const bw = tiles[hero].w * ws + 30, bh = tiles[hero].h * ws + 30;
        g.strokeRect(sx - bw / 2, sy - bh / 2, bw, bh); g.setLineDash([]);
      }

      // spotlight: the wall dims around a soft-edged circle that opens on the hero
      const dim = ease.inOutCubic(seg(t, P0 + 0.04, P0 + pd * 0.9)) * (1 - 0.35 * clamp(flashSum));
      if (dim > 0) {
        const curW = (B ? lerp(A.pw, B.pw, 1) : A.pw) * hs, curH = (B ? B.ph : A.ph) * hs;
        const R = Math.max(1, Math.hypot(curW, curH) * 0.6 * spring(t - P0 - 0.12, 1.4, 0.75));
        const Rg = R * 1.25 + 2, gr = g.createRadialGradient(hx, hy, 0, hx, hy, Rg);
        gr.addColorStop(0, rgba(S.bg, 0.66 * dim)); gr.addColorStop(R * 0.84 / Rg, rgba(S.bg, 0.66 * dim)); gr.addColorStop(1, rgba(S.bg, 0.9 * dim));
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        if (dark) {
          const lg = g.createRadialGradient(hx, hy - R * 0.2, 0, hx, hy, R * 1.1);
          lg.addColorStop(0, rgba(S.ink, 0.16 * dim)); lg.addColorStop(1, rgba(S.ink, 0));
          g.fillStyle = lg; g.fillRect(0, 0, W, H);
        }
      }

      // hero
      if (heroLive) {
        const plateA = ease.outCubic(seg(t, P0 - 0.02, P0 + 0.12));
        const q = B ? ease.inOutCubic(seg(t, lQ0, lQ0 + 0.42)) : 0;
        const pw = lerp(A.pw, B ? B.pw : A.pw, q), ph = lerp(A.ph, B ? B.ph : A.ph, q);
        g.save(); g.translate(hx, hy); g.scale(hs, hs);
        if (plateA > 0) {
          const grow = lerp(0.82, 1, ease.outBack(plateA, 1.6));
          g.save(); g.scale(grow, grow);
          g.shadowColor = `rgba(0,0,0,${(dark ? 0.55 : 0.22) * lift})`; g.shadowBlur = 70 * hs * dpr * lift; g.shadowOffsetY = 30 * hs * dpr * lift;
          g.globalAlpha = plateA; g.fillStyle = plateCol;
          g.beginPath(); g.roundRect(-pw / 2, -ph / 2, pw, ph, 12); g.fill();
          g.restore();
          // flashes light up the plate
          if (flashSum > 0.01) { g.globalAlpha = clamp(flashSum) * 0.22 * plateA; g.fillStyle = light; g.beginPath(); g.roundRect(-pw / 2 * grow, -ph / 2 * grow, pw * grow, ph * grow, 12); g.fill(); }
          g.globalAlpha = 1;
        }
        // logotype: green in the wall, then on-plate colour; slides into its slot next to the logo
        const nx = lerp(0, B ? B.nx : 0, q), ny = lerp(0, B ? B.ny : 0, q), nk = lerp(1, B ? B.k : 1, q);
        const draw = (sp, a) => { if (a <= 0) return; g.globalAlpha = a; g.drawImage(sp.c, nx - sp.cw * nk / 2, ny - sp.ch * nk / 2, sp.cw * nk, sp.ch * nk); };
        draw(heroAcc, 1 - plateA); draw(heroOn, plateA);
        g.globalAlpha = 1;
        if (B) {
          const lp = seg(t, lQ0 + 0.1, lQ0 + 0.5), ls = Math.max(0, ease.outBack(lp, 2));
          if (ls > 0) {
            g.save(); g.translate(B.lx, B.ly); g.rotate((1 - ease.outCubic(lp)) * -0.5); g.scale(ls, ls);
            g.drawImage(logo, -B.lw / 2, -B.lh / 2, B.lw, B.lh); g.restore();
          }
        }
        g.restore();
      }

      // camera flashes from the press pit
      for (const F of flashes) {
        const f = flashAt(F, t); if (f <= 0.003) continue;
        const age = t - F.t;
        const x = F.rel ? hx + F.rel[0] * (B ? B.pw : A.pw) * hs : F.x, y = F.rel ? hy + F.rel[1] * (B ? B.ph : A.ph) * hs * 1.3 : F.y;
        const gl = g.createRadialGradient(x, y, 0, x, y, F.r * 9);
        gl.addColorStop(0, rgba(light, 0.6 * f)); gl.addColorStop(0.25, rgba(light, 0.18 * f)); gl.addColorStop(1, rgba(light, 0));
        g.fillStyle = gl; g.fillRect(x - F.r * 9, y - F.r * 9, F.r * 18, F.r * 18);
        g.fillStyle = rgba(light, f); g.beginPath(); g.arc(x, y, F.r * (0.55 + 0.45 * f), 0, Math.PI * 2); g.fill();
        const ra = clamp(age / 0.3);
        if (ra < 1) { g.strokeStyle = rgba(dark ? S.ink : S.ink, (1 - ra) * 0.55); g.lineWidth = 3; g.beginPath(); g.arc(x, y, F.r * (1.2 + ease.outCubic(ra) * 4.5), 0, Math.PI * 2); g.stroke(); }
      }
      if (dark && flashSum > 0.01) { g.fillStyle = rgba(light, 0.05 * clamp(flashSum)); g.fillRect(0, 0, W, H); }
    },
  };
}
