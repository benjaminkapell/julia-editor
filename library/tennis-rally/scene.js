// Tennis rally: a court in broadcast perspective, a serve and a rally that gets faster, the score
// ticks per point above, and the last shot lands as a winner with a green bounce ring and the closing label.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine preloads only display/body faces: load the condensed one before the first frame, so the score and
// label are measured once in the right face instead of re-measured whenever it happens to arrive
await Promise.all(Object.values(STYLES).map(s => s.cond && document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`).catch(() => {})));

// court in metres: x across, z along (net at z = 0), y up
const DX = 5.485, SX = 4.115, BZ = 11.885, SZ = 6.4, POST = 6.4, HIT = 12.4;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH || H * 0.86;
  let scores = (ctx.content.scores || []).map(s => String(s).trim()).filter(Boolean).slice(0, 4);
  if (!scores.length) scores = ['15:0', '30:0', '40:0'];
  const label = String(ctx.content.label || 'Spiel, Satz, Sieg').toUpperCase();

  // ---- timeline: toss, a serve, a rally that speeds up, the winner bounce, a held label, the exit
  const tToss = 0.3, t0 = 0.5, fb = 0.6;            // fb: share of a shot spent flying to the bounce
  const tW = d - 0.22 - Math.max(0.6, d * 0.22);     // winner bounce
  const wts = [1, 0.84, 0.72, 0.64];
  let n = clamp(scores.length, 2, 4);
  const unitFor = n => (tW - t0) / (wts.slice(0, n - 1).reduce((a, b) => a + b, 0) + wts[n - 1] * fb);
  while (n > 2 && unitFor(n) * wts[n - 1] < 0.42) n--;
  const unit = unitFor(n);
  const sc0 = Math.max(0, scores.length - n);        // short moments skip the earliest scores

  // ---- shot geometry (closed form): hit point -> bounce on the other side -> next hit point
  const shots = [];
  // the winner always lands on the near side (big ring), so odd rallies are served from the far end
  let h = { x: 0.9, y: 2.7, z: n % 2 ? HIT : -HIT }, th = t0;
  const cross = [2.7, 3.1, 2.4];
  for (let k = 0; k < n; k++) {
    const side = Math.sign(h.z), win = k === n - 1;
    const T = unit * wts[k];
    const sgn = h.x === 0 ? 1 : -Math.sign(h.x);
    const b = k === 0 ? { x: -2.3, y: 0, z: -side * 5.3 }
      : { x: sgn * (win ? 3.7 : cross[k % 3]), y: 0, z: -side * (win ? 10.7 : 9.2) };
    // after the bounce the ball keeps its line until the opponent's hitting depth
    const dxz = { x: b.x - h.x, z: b.z - h.z };
    const run = win ? 7 / Math.abs(dxz.z) : (HIT - Math.abs(b.z)) / Math.abs(dxz.z);
    const nx = { x: clamp(b.x + dxz.x * run, -5.2, 5.2), y: win ? 2.4 : 0.95, z: b.z + dxz.z * run };
    const peak = k === 0 ? 0.55 : win ? 1.25 : 2.5 - 0.35 * k;
    shots.push({ h, b, nx, th, tb: th + T * fb, tn: th + T, peak, peak2: win ? 0.7 : 1.35 - 0.15 * k, win, k });
    h = nx; th += T;
  }
  const last = shots[n - 1];
  const tEnd = last.tb + 0.42;                          // winner ball gone

  function ball(t) {
    if (t < tToss) return null;
    if (t < t0) {
      const p = ease.outCubic(seg(t, tToss, t0));
      return { x: shots[0].h.x, y: lerp(1.2, 2.7, p), z: shots[0].h.z, a: clamp(seg(t, tToss, tToss + 0.08)) };
    }
    for (const s of shots) {
      if (t < s.tb) {
        const u = seg(t, s.th, s.tb);
        return { x: lerp(s.h.x, s.b.x, u), y: lerp(s.h.y, 0, u) + 4 * s.peak * u * (1 - u), z: lerp(s.h.z, s.b.z, u), a: 1 };
      }
      if (t < s.tn || (s.win && t < tEnd)) {
        const u = s.win ? seg(t, s.tb, tEnd) : seg(t, s.tb, s.tn);
        const y = s.win ? s.nx.y * (1 - Math.pow(1 - u, 2)) : lerp(0, s.nx.y, u) + 4 * s.peak2 * u * (1 - u);
        return { x: lerp(s.b.x, s.nx.x, u), y, z: lerp(s.b.z, s.nx.z, u), a: s.win ? 1 - ease.inCubic(u) : 1 };
      }
    }
    return null;
  }

  // ---- layout: score on top, the court fitted into the rest; camera height adapts to the box shape
  const fs = clamp(safe * 0.23, 130, 290);
  const scoreY = safe * 0.07 + fs * 0.72;
  const boxY = scoreY + fs * 0.42, boxH = safe - 24 - (scoreY + fs * 0.32);
  // a short box (half screen) would flatten the court into a strip: keep it at least ~0.45 tall:wide
  const boxW = Math.min(W * 1.06, boxH / 0.45);
  const box = { x: (W - boxW) / 2, w: boxW, y: boxY, h: boxH };
  const camZ = -28;
  let cam = null;
  const extent = cy => {
    const pts = [[-DX, 0, -BZ - 0.6], [DX, 0, -BZ - 0.6], [-DX, 0, BZ + 0.6], [DX, 0, BZ + 0.6], [0, 3, BZ]];
    const P = pts.map(([x, y, z]) => [x / (z - camZ), (cy - y) / (z - camZ)]);
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  for (let cy = 4; cy <= 24; cy += 0.25) {
    const e = extent(cy), r = (e.y1 - e.y0) / (e.x1 - e.x0);
    const err = Math.abs(Math.log(r / (box.h / box.w)));
    if (!cam || err < cam.err) cam = { cy, e, err };
  }
  const { e } = cam, camY = cam.cy;
  const k = Math.min(box.w / (e.x1 - e.x0), box.h / (e.y1 - e.y0));
  const ox = box.x + box.w / 2 - k * (e.x0 + e.x1) / 2, oy = box.y + box.h / 2 - k * (e.y0 + e.y1) / 2;
  const proj = (x, y, z) => { const dep = Math.max(0.5, z - camZ); return [ox + k * x / dep, oy + k * (camY - y) / dep, dep]; };
  const depNear = -BZ - camZ;
  const rBall = (k * 12 / depNear) * 0.024;   // ~2 % of the near court width
  const [cxC, cyC] = proj(0, 0, 0);

  // ---- canvas
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  const LW = 0.12;                                     // line width in metres
  const lines = [
    // [x0, z0, x1, z1, start, along-x?]
    [-DX, -BZ, DX, -BZ, 0.1], [-DX, BZ, DX, BZ, 0.16],
    [-DX, -BZ, -DX, BZ, 0.12], [DX, -BZ, DX, BZ, 0.12],
    [-SX, -BZ, -SX, BZ, 0.18], [SX, -BZ, SX, BZ, 0.18],
    [-SX, -SZ, SX, -SZ, 0.24], [-SX, SZ, SX, SZ, 0.27],
    [0, -SZ, 0, SZ, 0.3], [0, -BZ, 0, -BZ + 0.35, 0.3], [0, BZ, 0, BZ - 0.35, 0.3],
  ];
  const quad = (x0, z0, x1, z1, w) => {
    const vx = x1 - x0, vz = z1 - z0, L = Math.hypot(vx, vz) || 1, nx = -vz / L * w / 2, nz = vx / L * w / 2;
    const P = [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]].map(([x, z]) => proj(x, 0, z));
    g.beginPath(); P.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill();
  };
  const ground = (x, z, r, fill, lw) => {
    g.beginPath();
    for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2, [px, py] = proj(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath();
    if (fill) g.fill(); else { g.lineWidth = lw; g.stroke(); }
  };
  const rOf = dep => rBall * Math.pow(depNear / dep, 0.6);

  // ---- score + label
  const keys = [{ at: 0.2, text: scores[sc0], dur: 0.42 }];
  for (let i = 0; i < n - 1; i++) if (scores[sc0 + i + 1]) keys.push({ at: shots[i].tb, text: scores[sc0 + i + 1], dur: 0.3 });
  const lkey = { at: last.tb + 0.02, text: label, dur: 0.42, size: fs };
  lkey.size = fitSize([label], S.cond.font, S.cond.weight, W * 0.88, fs * 0.9, S.cond.ls);
  const labelY = scoreY - (fs - lkey.size) * 0.36;
  keys.push(lkey);
  const score = new KineticText(shell.panel, keys, {
    family: S.cond.font, weight: S.cond.weight, size: fs, ls: S.cond.ls, color: S.ink, x: W / 2, y: scoreY, z: 20, roll: 0.5, blur: 8, stagger: 0.012 });

  return {
    sounds: [...shots.slice(0, -1).filter((_, i) => scores[sc0 + i + 1]).map(s => ({ t: s.tb, s: 'tick' })), { t: last.tb, s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      // gentle push in on entry, a slow drift during the rally, a small punch on the winner
      const punch = t > last.tb ? (1 - spring(t - last.tb, 2.2, 0.45)) * -0.03 : 0;
      const z = 1.06 - 0.06 * ease.outQuart(seg(t, 0, 0.8)) + 0.018 * ease.inOutCubic(seg(t, 0.6, d)) + punch;
      g.translate(cxC, cyC); g.scale(z, z); g.translate(-cxC, -cyC);

      // surface
      const pIn = ease.outCubic(seg(t, 0.3, 0.7));
      g.fillStyle = S.ink; g.globalAlpha = 0.045 * pIn;
      quad(0, -BZ, 0, BZ, DX * 2);
      // court lines draw outward from their centres
      g.globalAlpha = 1;
      for (const [x0, z0, x1, z1, s] of lines) {
        const p = ease.inOutCubic(seg(t, s, s + 0.34));
        if (p <= 0) continue;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        quad(lerp(mx, x0, p), lerp(mz, z0, p), lerp(mx, x1, p), lerp(mz, z1, p), LW);
      }
      // bounce marks of earlier shots
      for (const s of shots) {
        if (t < s.tb || s.win) continue;
        const q = seg(t, s.tb, s.tb + 0.12);
        g.globalAlpha = 0.32 * q; g.fillStyle = S.ink;
        ground(s.b.x, s.b.z, 0.26 * ease.outBack(q), true);
      }
      // winner: accent mark and two rings racing out over the court
      if (t >= last.tb) {
        g.fillStyle = S.accent; g.strokeStyle = S.accent;
        g.globalAlpha = 1;
        ground(last.b.x, last.b.z, 0.34 * ease.outBack(seg(t, last.tb, last.tb + 0.16)), true);
        for (const [i, dl] of [[0, 0], [1, 0.13]]) {
          const q = seg(t, last.tb + dl, last.tb + dl + 0.75);
          if (q <= 0 || q >= 1) continue;
          const [, , dep] = proj(last.b.x, 0, last.b.z);
          g.globalAlpha = (1 - ease.inCubic(q)) * (i ? 0.6 : 1);
          ground(last.b.x, last.b.z, lerp(0.4, i ? 2.4 : 3.2, ease.outQuart(q)), false, k * 0.14 / dep * (1 - q * 0.5));
        }
      }

      const B = ball(t);
      // shadow sits on the ground; far-side shadows go behind the net
      const shadow = () => {
        if (!B) return;
        const [sx, sy, dep] = proj(B.x, 0, B.z), r = rOf(dep) * 1.05;
        g.globalAlpha = B.a * 0.3 * clamp(1 - B.y / 4.5);
        g.fillStyle = S.ink;
        g.beginPath(); g.ellipse(sx, sy, r, r * clamp(camY / dep, 0.18, 1), 0, 0, Math.PI * 2); g.fill();
      };
      if (B && B.z > 0) shadow();

      // net: posts, mesh, white tape; it rises in after the lines
      const nr = clamp(ease.outBack(seg(t, 0.3, 0.62), 1.6), 0, 1.2);
      if (nr > 0) {
        const top = x => (0.914 + 0.156 * Math.pow(Math.abs(x) / POST, 2)) * nr;
        g.globalAlpha = 0.5; g.fillStyle = S.bg;
        g.beginPath();
        for (let i = 0; i <= 24; i++) { const x = lerp(-POST, POST, i / 24), [a, b] = proj(x, top(x), 0); i ? g.lineTo(a, b) : g.moveTo(a, b); }
        for (let i = 24; i >= 0; i--) { const x = lerp(-POST, POST, i / 24), [a, b] = proj(x, 0, 0); g.lineTo(a, b); }
        g.closePath(); g.fill();
        g.strokeStyle = S.ink; g.globalAlpha = 0.2; g.lineWidth = 1;
        g.beginPath();
        for (let x = -POST + 0.3; x < POST; x += 0.3) { const [a, b] = proj(x, 0, 0), [c, e2] = proj(x, top(x), 0); g.moveTo(a, b); g.lineTo(c, e2); }
        for (let y = 0.16; y < 0.9; y += 0.16) {
          for (let i = 0; i <= 24; i++) { const x = lerp(-POST, POST, i / 24), yy = Math.min(y * nr, top(x)), [a, b] = proj(x, yy, 0); i ? g.lineTo(a, b) : g.moveTo(a, b); }
        }
        g.stroke();
        // tape and posts
        g.globalAlpha = 1; g.fillStyle = S.ink;
        g.beginPath();
        for (let i = 0; i <= 24; i++) { const x = lerp(-POST, POST, i / 24), [a, b] = proj(x, top(x), 0); i ? g.lineTo(a, b) : g.moveTo(a, b); }
        for (let i = 24; i >= 0; i--) { const x = lerp(-POST, POST, i / 24), [a, b] = proj(x, top(x) - 0.09 * nr, 0); g.lineTo(a, b); }
        g.closePath(); g.fill();
        g.lineWidth = k * 0.09 / (0 - camZ); g.strokeStyle = S.ink;
        for (const x of [-POST, POST]) { const [a, b] = proj(x, 0, 0), [c, e2] = proj(x, 1.07 * nr, 0); g.beginPath(); g.moveTo(a, b); g.lineTo(c, e2); g.stroke(); }
      }
      if (B && B.z <= 0) shadow();

      // hit flashes: a thin ring off the racket at each contact
      for (const s of shots) {
        const q = seg(t, s.th, s.th + 0.22);
        if (q <= 0 || q >= 1) continue;
        const [hx, hy, dep] = proj(s.h.x, s.h.y, s.h.z), r = rOf(dep);
        g.globalAlpha = (1 - q) * 0.7; g.strokeStyle = S.ink; g.lineWidth = Math.max(1.5, r * 0.18);
        g.beginPath(); g.arc(hx, hy, r * lerp(1.2, 3.4, ease.outCubic(q)), 0, Math.PI * 2); g.stroke();
      }

      if (B) {
        // motion trail: the ball's own recent path, tapering and fading
        const N = 16, span = 0.13, pts = [];
        for (let j = 0; j <= N; j++) {
          const tj = t - (j / N) * span;
          const P = tj >= t0 ? ball(tj) : null;
          if (!P) break;
          pts.push(proj(P.x, P.y, P.z));
        }
        g.strokeStyle = S.accent; g.lineCap = 'butt';
        for (let j = 0; j < pts.length - 1; j++) {
          const f = 1 - j / N;
          g.globalAlpha = B.a * 0.7 * f * f;
          g.lineWidth = rOf(pts[j][2]) * 1.7 * f;
          g.beginPath(); g.moveTo(pts[j][0], pts[j][1]); g.lineTo(pts[j + 1][0], pts[j + 1][1]); g.stroke();
        }
        // the ball: flat accent, a spinning seam
        const [bx, by, dep] = proj(B.x, B.y, B.z), r = rOf(dep) * (t < t0 ? ease.outBack(seg(t, tToss, tToss + 0.14)) : 1);
        g.globalAlpha = B.a; g.fillStyle = S.accent;
        g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill();
        if (r > 7) {
          g.save(); g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.clip();
          g.translate(bx, by); g.rotate(t * 16);
          g.strokeStyle = S.bg; g.globalAlpha = B.a * 0.5; g.lineWidth = r * 0.13;
          g.beginPath(); g.arc(-r * 1.32, 0, r * 0.95, -1.2, 1.2); g.stroke();
          g.beginPath(); g.arc(r * 1.32, 0, r * 0.95, Math.PI - 1.2, Math.PI + 1.2); g.stroke();
          g.restore();
        }
      }
      g.globalAlpha = 1;

      // score: a small pop on each new point, the label settles a touch lower
      let pop = 0;
      for (const kk of keys.slice(1, -1)) if (t >= kk.at) pop = (1 - spring(t - kk.at, 3.2, 0.4)) * -0.06;
      const lp = ease.inOutCubic(seg(t, last.tb, last.tb + 0.4));
      score.frame(t, { scale: 1 + pop, dy: lerp(0, labelY - scoreY, lp) });
    },
  };
}
