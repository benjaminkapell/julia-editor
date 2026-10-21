// Stadium lights: a dark bowl, floodlight banks slam on one after another, the beams reveal the crowd and the pitch,
// the word rises into the light and the crowd count rolls up under it.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Odometer, cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const hex = c => { const n = parseInt(c.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;
const mixc = (a, b, p) => a.map((v, i) => Math.round(lerp(v, b[i], p)));

// a hard LED on-flicker: hit, drop out, catch, stutter, full
function flick(dt, seed) {
  if (dt < 0) return 0;
  const k = 0.85 + rand(seed) * 0.3;
  const steps = [[0.035, 1], [0.07, 0.04], [0.095, 0.85], [0.13, 0.22]];
  for (const [end, v] of steps) if (dt < end * k) return v;
  return 1;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const BG = hex(S.bg), INK = hex(S.ink), ACC = hex(S.accent);
  // light is ink on a night look; on a bright look dark shafts read as smoke, so the beams glow green instead
  const dayLook = (BG[0] * 0.3 + BG[1] * 0.59 + BG[2] * 0.11) > 128;
  const LIGHT = dayLook ? ACC : INK;
  const text = (ctx.content.text || 'DEBÜT').trim().slice(0, 18);
  const label = (ctx.content.label || '').trim();
  const safe = ctx.region?.safeH ?? H * 0.86;
  const s = clamp(safe / 1000, 0.5, 1); // scene scale: 1 full screen, ~0.6 in a half
  const dpr = window.devicePixelRatio || 1;

  // ---- layout (all from the safe height, so the half reads like the full frame) ----
  const headY = safe * 0.17;                   // pylon lamp heads
  const roofY0 = safe * 0.69;                  // roof rim at the centre of the far stand
  const botY0 = roofY0 + (H - roofY0) * 0.34;  // where the stand meets the pitch
  const bow = 0.00011 / s;                     // the bowl curves toward us at the sides
  const roofY = x => roofY0 - bow * (x - W / 2) ** 2 * 0.55;
  const roofT = 22 * s;
  const botY = x => botY0 + bow * (x - W / 2) ** 2 * 0.45;
  const standTop = x => roofY(x) + 4 * s;

  // ---- type ----
  const size = fitSize([text], S.display.font, S.display.weight, 860, 250 * s, S.display.ls);
  const lblSize = Math.max(44, 58 * s);
  const gapTL = label ? lblSize * 1.55 : 0;
  const textBase = lerp(headY, roofY0, 0.5) + size * 0.36 - gapTL * 0.45;

  // ---- floodlight banks: two corner pylons, six roof strips (outside in) ----
  const k = clamp(d / 2.6, 0.72, 1.1);
  const pylons = [-1, 1].map((side, i) => ({
    side, x: W / 2 + side * W * 0.4, y: headY, t: (0.3 + i * 0.12) * k, seed: 11 + i,
  }));
  const roofX = [0.13, 0.28, 0.43, 0.57, 0.72, 0.87].map(f => W * f);
  const order = [0, 5, 1, 4, 2, 3];
  const strips = roofX.map((x, i) => ({ x, y: roofY(x) + roofT, t: (0.56 + order.indexOf(i) * 0.045) * k, seed: 31 + i }));
  const tText = 0.5 * k, tLabel = tText + 0.38;

  // ---- static layers, drawn once ----
  const off = (draw) => {
    const c = document.createElement('canvas'); c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext('2d'); g.scale(dpr, dpr); draw(g); return c;
  };
  const standPath = g => {
    g.beginPath(); g.moveTo(0, standTop(0));
    for (let x = 0; x <= W; x += 20) g.lineTo(x, standTop(x));
    for (let x = W; x >= 0; x -= 20) g.lineTo(x, botY(x));
    g.closePath();
  };
  // the crowd: tiered rows of tiny dots, aisles, a balcony ring, a sprinkle of green shirts
  const crowd = off(g => {
    g.save(); standPath(g); g.clip();
    g.fillStyle = rgba(INK, 0.07); g.fillRect(0, 0, W, H);
    const colGap = 7.5 * s, aisles = [];
    for (let a = W * 0.06; a < W; a += W * 0.125) aisles.push(a);
    let n = 0;
    for (let x = -colGap; x < W + colGap; x += colGap) {
      const top = standTop(x) + 6 * s, bot = botY(x) - 3 * s, h = bot - top;
      const rows = Math.round(h / (7.8 * s));
      for (let r = 0; r < rows; r++) {
        const v = Math.pow(r / rows, 1.12);
        if (v > 0.43 && v < 0.5) continue; // balcony ring
        const xa = x + (x - W / 2) * 0.05 * v + (rand(++n) - 0.5) * colGap * 0.5;
        if (aisles.some(a => Math.abs(xa - (a + (a - W / 2) * 0.05 * v)) < 5 * s)) continue;
        const y = top + v * h + (rand(n * 3.1) - 0.5) * 2 * s;
        const rr = (1.5 + rand(n * 7.3) * 1.1) * s * (1 + v * 0.45);
        const pick = rand(n * 5.7);
        g.fillStyle = pick < 0.045 ? rgba(ACC, 0.95) : rgba(INK, 0.3 + rand(n * 2.9) * 0.65);
        g.beginPath(); g.arc(xa, y, rr, 0, Math.PI * 2); g.fill();
      }
    }
    // balcony front and aisle stairs
    g.strokeStyle = rgba(INK, 0.35); g.lineWidth = 2 * s;
    g.beginPath();
    for (let x = 0; x <= W; x += 20) { const y = lerp(standTop(x) + 6 * s, botY(x) - 3 * s, 0.5); x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.restore();
  });
  const crowdBox = { top: Math.min(standTop(0), standTop(W)) - 4, bot: Math.max(botY(0), botY(W)) + 4 };

  // ---- live canvas ----
  const wrap = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `50% ${roofY0}px` });
  const cv = el('canvas', wrap, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');

  const glow = `0 0 ${36 * s}px ${rgba(BG, 0.55)}`;
  const word = new KineticText(wrap, [{ at: 0, text, dur: 0.55 }], {
    family: S.display.font, weight: S.display.weight, size, ls: S.display.ls, color: S.ink,
    x: W / 2, y: textBase, z: 20, stagger: 0.035, roll: 0.5, blur: 14, shadow: glow,
  });
  const odo = label ? new Odometer(wrap, label, { size: lblSize, family: S.body.font, weight: 700, color: S.ink, ls: 0, z: 20 }) : null;
  if (odo) odo.root.style.textShadow = glow;

  const lampGrid = (x, y, cols, rows, w, h, on, rot) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = rgba(mixc(BG, INK, 0.22), 1);
    g.fillRect(-w / 2 - 5 * s, -h / 2 - 5 * s, w + 10 * s, h + 10 * s);
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      g.fillStyle = on > 0.5 ? rgba(INK, on) : rgba(mixc(BG, INK, 0.08 + on * 0.6), 1);
      g.fillRect(-w / 2 + c * cw + 1.6 * s, -h / 2 + r * ch + 1.6 * s, cw - 3.2 * s, ch - 3.2 * s);
    }
    g.restore();
  };
  const halo = (x, y, r, a) => {
    if (a <= 0.01) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(LIGHT, 0.55 * a)); gr.addColorStop(0.25, rgba(LIGHT, 0.16 * a)); gr.addColorStop(1, rgba(LIGHT, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // a beam: soft-edged fan from (x0,y0) toward (x1,y1)
  const beam = (x0, y0, x1, y1, w0, w1, a, blur) => {
    if (a <= 0.01) return;
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    const k = dayLook ? 1.5 : 1;
    gr.addColorStop(0, rgba(LIGHT, 0.3 * a * k)); gr.addColorStop(0.35, rgba(LIGHT, 0.12 * a * k)); gr.addColorStop(1, rgba(LIGHT, 0));
    g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x0 + nx * w0 / 2, y0 + ny * w0 / 2); g.lineTo(x1 + nx * w1 / 2, y1 + ny * w1 / 2);
    g.lineTo(x1 - nx * w1 / 2, y1 - ny * w1 / 2); g.lineTo(x0 - nx * w0 / 2, y0 - ny * w0 / 2);
    g.closePath(); g.fill(); g.restore();
  };

  const headW = 150 * s, headH = 92 * s;
  const gauss = (x, m, sd) => Math.exp(-((x - m) ** 2) / (2 * sd * sd));

  return {
    sounds: [{ t: Math.max(0.3, pylons[0].t), s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const P = pylons.map(p => flick(t - p.t, p.seed));
      const R = strips.map(b => flick(t - b.t, b.seed));
      const pOn = (P[0] + P[1]) / 2, rOn = R.reduce((a, b) => a + b, 0) / R.length;
      const lit = x => clamp(P[0] * 0.55 * gauss(x, W * 0.62, W * 0.42) + P[1] * 0.55 * gauss(x, W * 0.38, W * 0.42)
        + strips.reduce((a, b, i) => a + R[i] * 0.55 * gauss(x, b.x, W * 0.1), 0));

      // slow push-in on the whole bowl
      wrap.style.transform = `scale(${1 + 0.045 * ease.outCubic(seg(t, 0.1, d))})`;

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = S.bg; g.fillRect(0, 0, W, H);
      // night sky with a faint city glow on the horizon, lifted by the lights
      const sky = g.createLinearGradient(0, roofY0 - 520 * s, 0, roofY0);
      sky.addColorStop(0, rgba(INK, 0)); sky.addColorStop(1, rgba(INK, 0.07 + 0.07 * pOn + 0.04 * rOn));
      g.fillStyle = sky; g.fillRect(0, 0, W, roofY0 + 10);

      // pylons: tapered poles behind the stand
      for (const [i, p] of pylons.entries()) {
        const foot = roofY(p.x) + 30 * s, sx = p.x + p.side * 18 * s;
        g.fillStyle = rgba(mixc(BG, INK, 0.16 + 0.08 * P[i]), 1);
        g.beginPath();
        g.moveTo(p.x - 7 * s, p.y + headH / 2); g.lineTo(p.x + 7 * s, p.y + headH / 2);
        g.lineTo(sx + 16 * s, foot); g.lineTo(sx - 16 * s, foot); g.closePath(); g.fill();
      }

      // roof fascia and the stand silhouette
      g.fillStyle = S.bg; standPath(g); g.fill();
      g.beginPath();
      for (let x = 0; x <= W; x += 20) x ? g.lineTo(x, roofY(x) - roofT) : g.moveTo(x, roofY(x) - roofT);
      for (let x = W; x >= 0; x -= 20) g.lineTo(x, roofY(x) + roofT * 0.4);
      g.closePath();
      g.fillStyle = rgba(mixc(BG, INK, 0.12 + 0.1 * rOn), 1); g.fill();
      g.strokeStyle = rgba(INK, 0.18 + 0.5 * rOn); g.lineWidth = 2.5 * s;
      g.beginPath();
      for (let x = 0; x <= W; x += 20) x ? g.lineTo(x, roofY(x) + roofT * 0.4) : g.moveTo(x, roofY(x) + roofT * 0.4);
      g.stroke();

      // the crowd, column by column, as bright as the light that reaches it
      const cw = 12;
      for (let x = 0; x < W; x += cw) {
        const a = lit(x + cw / 2);
        if (a < 0.01) continue;
        g.globalAlpha = a;
        g.drawImage(crowd, x * dpr, crowdBox.top * dpr, cw * dpr, (crowdBox.bot - crowdBox.top) * dpr, x, crowdBox.top, cw, crowdBox.bot - crowdBox.top);
      }
      g.globalAlpha = 1;

      // the pitch: dark until the roof banks hit it, then BTA green with mowing stripes and the touchline
      const pl = clamp(rOn * 0.85 + pOn * 0.15);
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 20) g.lineTo(x, botY(x));
      g.lineTo(W, H); g.closePath();
      g.save(); g.clip();
      const pg = g.createLinearGradient(0, botY0, 0, H);
      pg.addColorStop(0, rgba(mixc(BG, ACC, 0.62 * pl), 1)); pg.addColorStop(1, rgba(mixc(BG, ACC, 0.3 * pl), 1));
      g.fillStyle = pg; g.fillRect(0, 0, W, H);
      g.fillStyle = rgba(INK, 0.05 * pl);
      for (let i = 0, y = botY0; y < H; i++) { const h = 14 * s * Math.pow(1.32, i); if (i % 2) g.fillRect(0, y, W, h); y += h; }
      g.strokeStyle = rgba(INK, 0.55 * pl); g.lineWidth = 3 * s;
      g.beginPath();
      for (let x = 0; x <= W; x += 20) { const y = botY(x) + 26 * s + bow * (x - W / 2) ** 2 * 0.25; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      g.beginPath(); g.ellipse(W / 2, H + 40 * s, W * 0.36, (H - botY0) * 0.55, 0, Math.PI, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(W / 2, botY0 + 26 * s); g.lineTo(W / 2, H); g.stroke();
      g.restore();

      // beams: roof strips straight down onto the pitch, pylons cross-lighting the bowl
      for (const [i, b] of strips.entries()) beam(b.x, b.y, b.x + (b.x - W / 2) * 0.35, H + 60, 50 * s, 300 * s, R[i] * 0.8, 10 * s);
      for (const [i, p] of pylons.entries()) {
        const tx = W / 2 - p.side * W * 0.12, ty = botY0 + 120 * s;
        beam(p.x, p.y, tx, ty, headW * 0.9, 760 * s, P[i], 18 * s);
      }
      // lamp heads on top, with a halo
      for (const [i, p] of pylons.entries()) {
        halo(p.x, p.y, 260 * s, P[i]);
        lampGrid(p.x, p.y, 5, 3, headW, headH, P[i], p.side * -0.12);
      }
      for (const [i, b] of strips.entries()) {
        halo(b.x, b.y, 110 * s, R[i] * 0.8);
        lampGrid(b.x, b.y, 6, 1, 84 * s, 13 * s, R[i], 0);
      }

      // type rises into the light
      const rise = ease.outCubic(seg(t, tText, tText + 0.8));
      word.frame(t - tText, { dy: (1 - rise) * 70 * s });
      if (odo) {
        const q = ease.outCubic(seg(t, tLabel, tLabel + 0.45));
        odo.frame(ease.inOutCubic(seg(t, tLabel, tLabel + 0.9)), W / 2, textBase + gapTL + (1 - q) * 30 * s, { opacity: q });
      }
    },
  };
}
