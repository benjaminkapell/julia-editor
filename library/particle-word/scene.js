// Particle word: a tilted vortex of dust spirals into the word, which lands hot in the accent and cools
// left to right into crisp ink, then disintegrates and blows off frame to the right. Every particle is
// a closed-form function of t (no simulation), drawn with a short motion-blur streak.
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const rgb = c => {
  let h = String(c || '#000').replace('#', '');
  if (h.length === 3) h = [...h].map(x => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const word = String(ctx.content.text || '').trim().slice(0, 10) || 'Dream';
  const dpr = window.devicePixelRatio || 1;
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');

  // type: fit the word's ink to ~920 px and centre it on its ink box (italics overhang, so measure ink, not advance)
  const cx = W / 2, cy = H * 0.5;
  const font = s => `${S.display.weight} ${s}px "${S.display.font}"`;
  const setType = (c, s) => { c.font = font(s); c.letterSpacing = (S.display.ls || 0) * s + 'px'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; };
  const mc = document.createElement('canvas').getContext('2d');
  const measure = s => { setType(mc, s); return mc.measureText(word); };
  let fs = Math.min(400 * (S.display.scale || 1), H * 0.3);
  let m = measure(fs);
  fs *= Math.min(1, 920 / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
  m = measure(fs);
  const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
  const ox = cx - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, oy = cy + (asc - desc) / 2;

  // sample the word on a square grid: one particle per cell, sized so the landed cells tile solid
  const top = Math.floor(oy - asc - 10), bh = Math.ceil(asc + desc + 20);
  const oc = document.createElement('canvas'); oc.width = W; oc.height = bh;
  const og = oc.getContext('2d', { willReadFrequently: true });
  setType(og, fs); og.fillStyle = '#000'; og.fillText(word, ox, oy - top);
  const px = og.getImageData(0, 0, W, bh).data;
  let area = 0;
  for (let k = 3; k < px.length; k += 4) area += px[k] / 255;
  const step = clamp(Math.sqrt(area / 6200), 2.4, 9);
  const tgt = [];
  for (let y = step / 2; y < bh; y += step) for (let x = step / 2; x < W; x += step) if (px[((y | 0) * W + (x | 0)) * 4 + 3] > 110) tgt.push(x, y + top);
  const N = tgt.length / 2;
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, tgt[2 * i]); x1 = Math.max(x1, tgt[2 * i]); y0 = Math.min(y0, tgt[2 * i + 1]); y1 = Math.max(y1, tgt[2 * i + 1]); }
  const wx = Math.max(1, x1 - x0), wy = Math.max(1, y1 - y0);

  // timing, stretched a little with the duration; the dissolve is anchored to the end
  const k = clamp(d / 2.4, 0.72, 1.25);
  const gs = 0.36 * k, spread = 0.3 * k, fly = 0.46 * k, cool = 0.26 * k;
  const bs = d - 0.82 * k, sweep = 0.36 * k;
  const SH = 0.024;      // shutter: streak length in seconds
  const SWIRL = 1.5;     // how far a particle curls round its target on the way in (radians)
  const PERS = 1500;     // perspective distance of the vortex disk
  const R = Math.min(W * 0.62, H * 0.64);

  // per-particle constants
  const F32 = () => new Float32Array(N);
  const r0 = F32(), th0 = F32(), w0 = F32(), yj = F32(), sz = F32(), br = F32(), col = F32();
  const ts = F32(), fl = F32(), tr = F32(), wa = F32(), wb = F32(), ph = F32(), life = F32(), ember = F32();
  for (let i = 0; i < N; i++) {
    const r = j => rand(i * 17.13 + j * 101.7 + 3);
    const xn = (tgt[2 * i] - x0) / wx, yn = (tgt[2 * i + 1] - y0) / wy;
    r0[i] = R * (0.1 + 0.9 * Math.pow(r(1), 0.85));
    const onArm = r(2) < 0.66;
    th0[i] = onArm ? Math.floor(r(3) * 3) * (Math.PI * 2 / 3) + (r0[i] / R) * 3.1 + (r(4) - 0.5) * (0.35 + 0.5 * r0[i] / R) : r(4) * Math.PI * 2;
    w0[i] = 1.25 * Math.pow((R * 0.45) / r0[i], 0.55);
    yj[i] = (r(5) - 0.5) * 70 * (1 - 0.6 * r0[i] / R);
    sz[i] = 0.7 + 0.8 * r(6) * r(6);
    br[i] = 0.82 + 0.18 * r(7);
    col[i] = r(8) < (onArm ? 0.68 : 0.22) ? 0 : 1;          // 0 = accent, 1 = ink
    ts[i] = gs + spread * (0.72 * xn + 0.28 * r(9));
    fl[i] = fly * (0.9 + 0.2 * r(10));
    // the crumbling edge: a coherent ragged front plus chunky cells, so it breaks off in flakes, not speckle
    const ty = tgt[2 * i + 1], cell = rand(Math.floor(tgt[2 * i] / 14) * 7.31 + Math.floor(ty / 14) * 91.7);
    const wob = 0.5 + 0.28 * Math.sin(ty * 0.029 + 1.3) + 0.14 * Math.sin(ty * 0.083 + 4.1) + 0.08 * Math.sin(ty * 0.21 + 2.2);
    tr[i] = bs + sweep * xn + k * (0.07 * wob + 0.045 * cell + 0.02 * r(11) + 0.03 * yn);
    wa[i] = r(12); wb[i] = r(13); ph[i] = r(14) * 6.283;
    life[i] = (0.38 + 0.34 * r(15)) * k;
    ember[i] = r(16) < 0.6 ? 1 : 0;
  }

  // colour ramp accent -> ink, and alpha levels, so a frame is a few dozen fills, not thousands
  const NM = 7, NA = 8;
  const A = rgb(S.accent), I = rgb(S.ink);
  const ramp = Array.from({ length: NM }, (_, j) => `rgb(${A.map((v, c) => Math.round(lerp(v, I[c], j / (NM - 1)))).join(',')})`);

  // the vortex: a thick, tilted, differentially rotating disk that tightens, flattens and spins up
  const globals = t => {
    const q = ease.inOutCubic(seg(t, 0, gs + spread + fly));
    const elv = lerp(1.1, 0.42, q), ro = lerp(-0.24, -0.05, q);
    return { t, k: lerp(1.12, 0.74, q), ce: Math.cos(elv), se: Math.sin(elv), cr: Math.cos(ro), sr: Math.sin(ro), spin: t + 0.5 * t * t };
  };
  const vortex = (i, G, o) => {
    const r = r0[i] * G.k, th = th0[i] + w0[i] * G.spin;
    const X = r * Math.cos(th), Z = r * Math.sin(th), Y = yj[i] * G.k;
    const f = PERS / (PERS - (Z * G.ce - Y * G.se));
    const sx = X * f, sy = (Y * G.ce + Z * G.se) * f;
    o.x = cx + sx * G.cr - sy * G.sr; o.y = cy + sx * G.sr + sy * G.cr; o.f = f;
  };
  const state = (i, G, o) => {
    const t = G.t, tx = tgt[2 * i], ty = tgt[2 * i + 1];
    o.rest = false;
    if (t >= tr[i]) {
      // dust: wind accelerates it right, lifts and curls it, it heats to the accent and burns out
      const u = t - tr[i], v = seg(u, 0, life[i]);
      o.x = tx + (300 + 280 * wa[i]) * u + (820 + 1150 * wa[i]) * u * u;
      o.y = ty - (120 + 300 * wb[i]) * u - (160 + 650 * wb[i] * wb[i]) * u * u + Math.sin(ph[i] + u * 7 + ty * 0.02) * 80 * u;
      o.s = step * 1.04 * lerp(1, 0.38, v);
      o.a = 1 - v * v;
      o.m = 1 - ember[i] * ease.outCubic(seg(u, 0, 0.14));
      return;
    }
    const p = (t - ts[i]) / fl[i];
    if (p >= 1) {
      // landed: hot accent cools to ink
      const h = 1 - ease.inOutCubic(seg(t - ts[i] - fl[i], 0, cool));
      o.x = tx; o.y = ty; o.s = step * 1.04; o.a = 1; o.m = 1 - h; o.rest = h <= 0;
      return;
    }
    vortex(i, G, o);
    const sv = step * sz[i] * o.f, av = clamp(0.8 + (o.f - 0.85) * 1.2, 0.72, 1) * br[i];
    if (p <= 0) { o.s = sv; o.a = av; o.m = col[i]; return; }
    // flight: spiral in on the target (offset shrinks while it rotates), arriving decisively
    const e = 1 - Math.pow(1 - Math.pow(p, 1.5), 4), q = 1 - e;
    const vx = o.x - tx, vy = o.y - ty, c = Math.cos(SWIRL * e), s = Math.sin(SWIRL * e);
    o.x = tx + (vx * c - vy * s) * q; o.y = ty + (vx * s + vy * c) * q;
    o.s = lerp(sv, step * 1.04, ease.inOutCubic(seg(p, 0.35, 1)));
    o.a = lerp(av, 1, ease.outCubic(seg(p, 0, 0.6)));
    o.m = lerp(col[i], 0, ease.inOutCubic(seg(p, 0.55, 1)));
  };

  // a streak from the previous to the current position, or a square when nearly still; same winding as rect()
  const quad = (P, ax, ay, bx, by, s) => {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy), h = s / 2;
    if (len < s * 0.6) { P.rect(bx - h, by - h, s, s); return; }
    const nx = (dy / len) * h, ny = (-dx / len) * h;
    P.moveTo(ax + nx, ay + ny); P.lineTo(bx + nx, by + ny); P.lineTo(bx - nx, by - ny); P.lineTo(ax - nx, ay - ny); P.closePath();
  };

  const now = { x: 0, y: 0, f: 1, s: 0, a: 0, m: 0, rest: false }, prev = { ...now };
  return {
    sounds: [{ t: gs + 0.5 * spread + fly, s: 'pop-soft' }, { t: bs + 0.5 * sweep, s: 'whoosh' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d + 10);   // circle reveal in; the exit is our own wind-blown wipe
      const P = shell.panel.style;
      P.display = t < 0 || t >= d ? 'none' : '';
      const out = ease.inCubic(seg(t, d - 0.36, d));
      if (out > 0) {
        const SL = H * 0.14, base = lerp(-SL, W, out);
        P.clipPath = `polygon(${Math.min(W, base + SL)}px 0, ${W}px 0, ${W}px ${H}px, ${base}px ${H}px)`;
      }

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      const z = lerp(1, 1.05, ease.inOutCubic(seg(t, 0, d)));   // one slow push for the whole shot
      g.setTransform(dpr * z, 0, 0, dpr * z, dpr * cx * (1 - z), dpr * cy * (1 - z));

      // the crisp word covers everything that has cooled (left of cR); cells whose flake has blown off are punched out
      const xc = (t - gs - 0.28 * spread - 1.1 * fly - cool) / (0.72 * spread);
      const cR = xc >= 1 ? W + 50 : x0 + xc * wx;
      if (cR > x0 - step) {
        g.save();
        g.beginPath(); g.rect(-50, 0, cR + 50, H); g.clip();
        setType(g, fs); g.fillStyle = S.ink; g.fillText(word, ox, oy);
        g.restore();
        if (t >= bs) {
          // half a cell wider than the cell each side, so the glyph's anti-aliased fringe goes with it
          const hole = new Path2D(), hs = step + 1.5;
          for (let i = 0; i < N; i++) if (t >= tr[i] && tgt[2 * i] < cR) hole.rect(tgt[2 * i] - hs, tgt[2 * i + 1] - hs, hs * 2, hs * 2);
          g.globalCompositeOperation = 'destination-out'; g.fill(hole); g.globalCompositeOperation = 'source-over';
        }
      }

      const G = globals(t), Gp = globals(t - SH);
      const paths = new Array(NM * NA).fill(null);
      for (let i = 0; i < N; i++) {
        state(i, G, now);
        if (now.a < 0.03 || now.s < 0.3) continue;
        const tx = tgt[2 * i];
        if (now.rest && tx + now.s / 2 <= cR) continue;
        state(i, Gp, prev);
        // motion blur spreads a particle along its streak: long streaks get thinner (and a touch dimmer)
        const len = Math.hypot(now.x - prev.x, now.y - prev.y);
        const a = now.a * clamp((now.s * 4) / (len + now.s * 2), 0.8, 1);
        const s = now.s * lerp(1, 0.48, clamp(len / (now.s * 8)));
        const b = Math.round(a * (NA - 1)) * NM + Math.round(clamp(now.m) * (NM - 1));
        if (b < NM) continue;
        quad(paths[b] || (paths[b] = new Path2D()), prev.x, prev.y, now.x, now.y, s);
      }
      for (let b = 0; b < paths.length; b++) {
        if (!paths[b]) continue;
        g.globalAlpha = Math.floor(b / NM) / (NA - 1);
        g.fillStyle = ramp[b % NM];
        g.fill(paths[b]);
      }
      g.globalAlpha = 1;
    },
  };
}
