// Shard reveal: the word draws on as a hairline wireframe, then faceted low-poly shards tumble in
// from off-frame and lock into the letters, left to right; a light sweep finishes the solid word.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const rgb = h => { const v = parseInt(h.replace('#', '').slice(0, 6), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const lum = h => { const [r, g, b] = rgb(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const mix = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const text = (ctx.content.text || '').trim().slice(0, 10) || 'LAUNCH';
  const R = window.devicePixelRatio || 1;
  const fam = S.display.font, wt = S.display.weight, ls = S.display.ls ?? -0.03;
  const light = lum(S.bg) > lum(S.ink) ? S.bg : S.ink, dark = light === S.bg ? S.ink : S.bg;

  // --- type layout: per-letter x from prefix widths, so kerning survives letter-by-letter drawing
  const size = Math.min(fitSize([text], fam, wt, 940, 420, ls), H * 0.3);
  const font = `${wt} ${size}px "${fam}"`;
  const mc = document.createElement('canvas').getContext('2d');
  mc.font = font;
  const xs = [...text].map((_, i) => mc.measureText(text.slice(0, i)).width + i * ls * size);
  const wl = mc.measureText(text).width + (text.length - 1) * ls * size;
  const m = mc.measureText(text);
  const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
  const cy = H * 0.475, x0 = W / 2 - wl / 2, base = cy + (asc - desc) / 2;
  const pad = size * 0.16;
  const bx0 = x0 - pad, by0 = base - asc - pad, bw = wl + pad * 2, bh = asc + desc + pad * 2;
  const letters = [...text].map((ch, i) => ({ ch, x: x0 + xs[i] })).filter(l => l.ch.trim());

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * R)); c.height = Math.max(1, Math.ceil(h * R)); return c; };
  // the word as an alpha mask, in stage units offset by the bbox
  const mask = canvas(bw, bh), mg = mask.getContext('2d');
  mg.scale(R, R); mg.translate(-bx0, -by0); mg.font = font; mg.fillStyle = '#000';
  for (const l of letters) mg.fillText(l.ch, l.x, base);

  // --- low-poly mesh: jittered grid with a height per vertex, so facets shade like a real relief
  const cell = size * 0.27;
  const cols = Math.max(2, Math.round(bw / cell)), rows = Math.max(2, Math.round(bh / cell));
  const V = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const edgeX = c === 0 || c === cols, edgeY = r === 0 || r === rows, k = r * 131 + c * 17;
    V.push([bx0 + (c + (edgeX ? 0 : (rand(k) - 0.5) * 0.75)) * bw / cols, by0 + (r + (edgeY ? 0 : (rand(k + 5) - 0.5) * 0.75)) * bh / rows, rand(k + 9) * cell * 0.85]);
  }
  const vi = (r, c) => V[r * (cols + 1) + c];
  const tris = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = vi(r, c), b = vi(r, c + 1), e = vi(r + 1, c + 1), f = vi(r + 1, c);
    if (rand(r * 53 + c * 7 + 2) < 0.5) tris.push([a, b, e], [a, e, f]); else tris.push([a, b, f], [b, e, f]);
  }
  const L = (() => { const v = [-0.5, -0.7, 0.75], n = Math.hypot(...v); return v.map(x => x / n); })();
  const facetLight = ([a, b, c]) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (n[2] < 0) n = n.map(x => -x);
    const k = Math.hypot(...n) || 1;
    return (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / k;
  };

  // --- one sprite per shard: triangle ∩ letters, plus light/dark silhouettes for glints while tumbling
  const sprite = (tri, fill, x, y, w, h) => {
    const c = canvas(w, h), g = c.getContext('2d');
    g.scale(R, R); g.translate(-x, -y);
    g.beginPath(); g.moveTo(tri[0][0], tri[0][1]); g.lineTo(tri[1][0], tri[1][1]); g.lineTo(tri[2][0], tri[2][1]); g.closePath();
    g.fillStyle = fill; g.fill();
    g.lineJoin = 'round'; g.lineWidth = 1.4; g.strokeStyle = fill; g.stroke(); // overlap neighbours: no hairline seams
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, bx0, by0, bw, bh);
    return c;
  };
  const tint = (src, col) => {
    const c = canvas(src.width / R, src.height / R), g = c.getContext('2d');
    g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
    return c;
  };
  let shards = tris.map((tri, i) => {
    const x = Math.min(tri[0][0], tri[1][0], tri[2][0]) - 2, y = Math.min(tri[0][1], tri[1][1], tri[2][1]) - 2;
    const w = Math.max(tri[0][0], tri[1][0], tri[2][0]) + 2 - x, h = Math.max(tri[0][1], tri[1][1], tri[2][1]) + 2 - y;
    const probe = sprite(tri, '#000', x, y, w, h);
    const px = probe.getContext('2d').getImageData(0, 0, probe.width, probe.height).data;
    let cov = 0;
    for (let k = 3; k < px.length; k += 4) cov += px[k];
    return { tri, i, x, y, w, h, cov: cov / 255 / (R * R), s: facetLight(tri), cx: (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy: (tri[0][1] + tri[1][1] + tri[2][1]) / 3 };
  }).filter(s => s.cov > 3);

  // two-sided shards: the face is accent, shaded by its facet and lit from the top; the back is accent2,
  // so tumbling shards flicker between the two and the locked word reads as one colour
  const rankBy = (key, out) => shards.slice().sort((a, b) => key(a) - key(b)).forEach((s, k, A) => { s[out] = A.length > 1 ? k / (A.length - 1) : 0.5; });
  rankBy(s => s.s, 'rf');
  rankBy(s => 0.7 * s.rf + 0.3 * (1 - (s.cy - by0) / bh), 'r');
  const sat = h => Math.max(...rgb(h)) - Math.min(...rgb(h));
  const shadow = sat(dark) < 60 ? dark : S.accent2; // a chromatic ground (Pop's blue) would muddy the accent
  for (const s of shards) {
    const r = s.r;
    const face = r > 0.94 ? mix(S.accent, light, 0.3) : r < 0.5 ? mix(S.accent, shadow, (0.5 - r) * 0.44) : mix(S.accent, light, (r - 0.5) * 0.36);
    const back = r < 0.5 ? mix(S.accent2, dark, (0.5 - r) * 0.4) : mix(S.accent2, light, (r - 0.5) * 0.3);
    s.img = sprite(s.tri, face, s.x, s.y, s.w, s.h);
    s.back = sprite(s.tri, back, s.x, s.y, s.w, s.h);
    s.lit = tint(s.img, light);
  }

  // the mesh as hairlines clipped to the letters: the blueprint the shards fill
  const meshImg = canvas(bw, bh), hg = meshImg.getContext('2d');
  hg.scale(R, R); hg.translate(-bx0, -by0); hg.strokeStyle = S.ink; hg.lineWidth = 1.6; hg.lineJoin = 'round';
  hg.beginPath();
  for (const s of shards) { const [a, b, c] = s.tri; hg.moveTo(a[0], a[1]); hg.lineTo(b[0], b[1]); hg.lineTo(c[0], c[1]); hg.closePath(); }
  hg.stroke(); hg.globalCompositeOperation = 'destination-in'; hg.drawImage(mask, bx0, by0, bw, bh);

  // --- timeline: the build compresses for short cuts; the solid word always holds before the exit
  const T0 = 0.1, tDone = clamp(d - 0.85, 0.85, 1.5), k = (tDone - T0) / 1.35;
  const OD = 0.5 * k, oStag = Math.min(0.06, 0.3 / Math.max(1, letters.length)) * k;
  const SH0 = T0 + 0.35 * k, FL = 0.52 * k;
  const wx = W / 2;
  for (const s of shards) {
    const o = clamp(0.72 * (s.cx - bx0) / bw + 0.28 * rand(s.i * 7 + 3));
    s.ts = SH0 + o * (tDone - SH0 - FL);
    // fly in from beyond the frame edge, roughly away from the word's centre
    const a = Math.atan2(s.cy - cy, (s.cx - wx) * 0.55) + (rand(s.i * 11 + 1) - 0.5) * 2.4;
    const dx = Math.cos(a), dy = Math.sin(a);
    const tx = dx > 0 ? (W - s.cx) / dx : dx < 0 ? -s.cx / dx : 1e9, ty = dy > 0 ? (H - s.cy) / dy : dy < 0 ? -s.cy / dy : 1e9;
    const dist = Math.min(tx, ty) + 220 + rand(s.i * 5 + 8) * 380;
    s.sx = s.cx + dx * dist; s.sy = s.cy + dy * dist;
    s.rot0 = (rand(s.i * 3 + 4) < 0.5 ? -1 : 1) * (0.7 + rand(s.i * 13 + 6) * 1.3) * Math.PI;
    s.flip0 = (rand(s.i * 17 + 2) < 0.5 ? -1 : 1) * (1 + rand(s.i * 19 + 5) * 1.5) * Math.PI;
    s.sc0 = 2 + rand(s.i * 23 + 7) * 2.2;
  }
  const pose = (s, t) => {
    const u = seg(t, s.ts, s.ts + FL);
    const p = ease.outQuart(u), q = ease.outQuart(clamp(u * 1.18));
    return { u, x: lerp(s.sx, s.cx, p), y: lerp(s.sy, s.cy, p), rot: s.rot0 * (1 - q), flip: s.flip0 * (1 - q), sc: lerp(s.sc0, 1, q) };
  };

  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  cv.width = Math.round(W * R); cv.height = Math.round(H * R);
  const g = cv.getContext('2d');
  const capY = base - mc.measureText('H').actualBoundingBoxAscent;
  const Ld = size * 6;

  const drawShard = (s, P, alpha, t) => {
    const cf = Math.cos(P.flip), sf = Math.sin(P.flip);
    g.save();
    g.translate(P.x, P.y); g.rotate(P.rot); g.scale(P.sc, P.sc * (Math.abs(cf) < 0.04 ? 0.04 * Math.sign(cf || 1) : cf));
    const ox = s.x - s.cx, oy = s.y - s.cy;
    g.globalAlpha = alpha; g.drawImage(cf < 0 ? s.back : s.img, ox, oy, s.w, s.h);
    // a glint as a tumbling facet turns edge-on to the light
    const glint = P.u < 1 ? 0.6 * Math.pow(Math.max(0, sf), 4) : 0;
    // the lock: a short flash as the shard seats
    const tl = s.ts + FL * 0.8, flash = t >= tl ? 0.7 * Math.pow(clamp(1 - (t - tl) / 0.22), 3) : 0;
    if (glint + flash > 0.01) { g.globalAlpha = alpha * clamp(glint + flash); g.drawImage(s.lit, ox, oy, s.w, s.h); }
    g.restore();
  };

  return {
    sounds: [{ t: SH0 + FL * 0.4, s: 'whoosh' }, { t: tDone, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cv.width, cv.height);
      // a slow push-in keeps the hold alive
      const z = 1 + 0.04 * ease.inOutCubic(seg(t, 0.2, d));
      g.setTransform(R * z, 0, 0, R * z, R * wx * (1 - z), R * cy * (1 - z));

      // shards: landed first, then the ones in flight (bigger = nearer = on top)
      const live = [];
      for (const s of shards) { const P = pose(s, t); if (P.u > 0) live.push([s, P]); }
      live.sort((a, b) => (a[1].u >= 1) === (b[1].u >= 1) ? a[1].sc - b[1].sc : a[1].u >= 1 ? -1 : 1);
      for (const [s, P] of live) {
        if (P.u < 0.75) for (const [dt, a] of [[0.04, 0.14], [0.02, 0.28]]) { const Q = pose(s, t - dt); if (Q.u > 0) drawShard(s, Q, a, t - dt); }
        drawShard(s, P, 1, t);
      }

      // light sweep across the solid word (only where shards are)
      const sw = seg(t, tDone - 0.08, Math.min(tDone + 0.58, d - 0.28));
      if (sw > 0 && sw < 1) {
        const sx = lerp(bx0 - size * 0.9, bx0 + bw + size * 0.9, ease.inOutCubic(sw));
        g.save(); g.globalCompositeOperation = 'source-atop';
        g.translate(sx, cy); g.transform(1, 0, -0.42, 1, 0, 0);
        const bandW = size * 0.8, gr = g.createLinearGradient(-bandW, 0, bandW, 0);
        const lc = rgb(light).join(',');
        gr.addColorStop(0, `rgba(${lc},0)`); gr.addColorStop(0.42, `rgba(${lc},0.5)`); gr.addColorStop(0.5, `rgba(${lc},0.85)`);
        gr.addColorStop(0.56, `rgba(${lc},0.3)`); gr.addColorStop(0.68, `rgba(${lc},0.55)`); gr.addColorStop(0.74, `rgba(${lc},0)`); gr.addColorStop(1, `rgba(${lc},0)`);
        g.fillStyle = gr; g.fillRect(-bandW, -bh, bandW * 2, bh * 2);
        g.restore();
      }

      // everything below sits behind the shards
      g.globalCompositeOperation = 'destination-over';
      // wireframe outline, drawn on letter by letter, gone once the word is solid
      const oa = 1 - seg(t, tDone - 0.25, tDone + 0.05);
      if (oa > 0) {
        g.save(); g.font = font; g.lineJoin = 'round'; g.lineWidth = Math.max(2.6, size * 0.014); g.strokeStyle = S.ink; g.globalAlpha = oa;
        letters.forEach((l, i) => {
          const p = ease.inOutCubic(seg(t, T0 + 0.04 + i * oStag, T0 + 0.04 + i * oStag + OD));
          if (p <= 0) return;
          g.setLineDash([Ld, Ld]); g.lineDashOffset = Ld * (1 - p);
          g.strokeText(l.ch, l.x, base);
        });
        g.restore();
      }
      // the facet mesh: a faint blueprint of where every shard will land, revealed left to right
      const ma = 0.3 * seg(t, T0 + 0.18 * k, T0 + 0.45 * k) * (1 - seg(t, tDone - 0.3, tDone));
      if (ma > 0) {
        const rx = lerp(bx0, bx0 + bw, ease.inOutCubic(seg(t, T0 + 0.12 * k, T0 + 0.62 * k)));
        g.save(); g.beginPath(); g.rect(bx0, by0, rx - bx0, bh); g.clip();
        g.globalAlpha = ma; g.drawImage(meshImg, bx0, by0, bw, bh);
        g.restore();
      }
      // type construction guides: cap height and baseline, out from the centre, then retract
      const gin = ease.outQuart(seg(t, T0, T0 + 0.5 * k)), gout = ease.inOutCubic(seg(t, tDone - 0.2, tDone + 0.25));
      if (gin > 0 && gout < 1) {
        g.save(); g.strokeStyle = S.muted; g.lineWidth = 2; g.globalAlpha = 0.55 * (1 - gout);
        const half = (W / 2 + 40) * gin, inner = (wl / 2 + size * 0.2) * gout;
        for (const y of [capY, base]) {
          g.beginPath();
          g.moveTo(wx - half, y); g.lineTo(wx - Math.max(inner, 0), y);
          g.moveTo(wx + Math.max(inner, 0), y); g.lineTo(wx + half, y);
          g.stroke();
        }
        g.restore();
      }
      g.globalCompositeOperation = 'source-over';
    },
  };
}
