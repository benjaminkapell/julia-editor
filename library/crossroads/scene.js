// Crossroads: a road seen from above runs up into a fork. A puck rides in, pauses at the split,
// commits to one branch, which floods with the accent while the other fades; the chosen word grows at its end.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const rgb = c => { let h = String(c).replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const smooth = p => p * p * (3 - 2 * p);
// width at 100px of condensed caps: real metrics once the face is loaded, else Bebas-like estimates
const condW = (t, f) => document.fonts?.check(`${f.weight} 100px "${f.font}"`) ? textWidth(t, 100, f.font, f.weight) * (1 + f.ls)
  : [...t].reduce((w, ch) => w + (/[MW]/.test(ch) ? 55 : /[IJ1]/.test(ch) ? 22 : /\s/.test(ch) ? 17 : /[.,'\-]/.test(ch) ? 16 : 40), 0) * (1 + f.ls);

// a polyline on the ground plane with arc length and right-hand normals
function mkPath(pts) {
  let s = 0;
  const out = pts.map((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); return { x: p.x, z: p.z, s }; });
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.nx = (b.z - a.z) / l; p.nz = -(b.x - a.x) / l;
  });
  return { pts: out, len: s };
}
function at(path, s) {
  const P = path.pts;
  if (s <= 0) return P[0];
  let i = 1;
  while (i < P.length - 1 && P[i].s < s) i++;
  const a = P[i - 1], b = P[i], f = clamp((s - a.s) / ((b.s - a.s) || 1));
  return { x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f), nx: lerp(a.nx, b.nx, f), nz: lerp(a.nz, b.nz, f), s };
}
const cubic = (p0, p1, p2, p3, n) => Array.from({ length: n + 1 }, (_, i) => {
  const u = i / n, v = 1 - u;
  return { x: v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0], z: v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1] };
});

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const left = (C.left || 'College').trim().toUpperCase(), right = (C.right || 'Profi werden').trim().toUpperCase();
  const sg = String(C.chosen || 'right').toLowerCase().startsWith('l') ? -1 : 1; // side of the chosen branch
  const chosenText = sg < 0 ? left : right, otherText = sg < 0 ? right : left;
  // condensed caps read like road signage and fit two options side by side at a big size
  const fam = S.cond.font, wgt = S.cond.weight, ls = S.cond.ls;
  const fit = (texts, maxW, max) => Math.min(max, (maxW / Math.max(...texts.map(x => condW(x, S.cond)))) * 100);

  // ---- type sizes and the vertical plan (labels on top, fork above the TikTok overlay)
  const safe = ctx.region?.safeH ?? H * 0.86;
  // each option fits its own column; the shorter may be at most 1.3x the longer so neither looks pre-chosen
  const capB = Math.min(124, safe * 0.17), fC = fit([chosenText], W * 0.42, capB), fO = fit([otherText], W * 0.42, capB);
  const LbC = Math.round(Math.max(44, Math.min(fC, fO * 1.3))), LbO = Math.round(Math.max(44, Math.min(fO, fC * 1.3)));
  const Lb = Math.max(LbC, LbO);
  const Lc = Math.round(Math.max(LbC * 1.4, fit([chosenText], W * 0.84, clamp(safe * 0.3, 130, 240))));
  const gap = Math.round(Lb * 0.12 + 8);
  const top0 = safe * (ctx.place && ctx.place !== 'full' ? 0.13 : 0.1), labelArea = Lc * 0.95 + gap;
  const room = safe - top0 - labelArea - safe * 0.2;
  const span = Math.min(room, H * 0.3);
  const yEnd = top0 + labelArea + (room - span) * 0.5;
  const hx = W * 0.31, Xe = 3, Zf = 0, D = 4.5, e = 0.05;

  // ---- camera: pitch follows the shape of the available area, branch length solves the exact span
  const ratio = span / (2 * hx);
  const phi = (lerp(36, 58, clamp((ratio - 0.4) / 0.7)) * Math.PI) / 180;
  const cam = { x: 0, y: 0, z: 0, sin: Math.sin(phi), cos: Math.cos(phi), F: 1, cx: 0, cy: 0, zT: 0 };
  const setCam = (push, pan) => { cam.y = D * cam.sin; cam.z = cam.zT - D * cam.cos + push; cam.x = pan; };
  const P = (x, z) => {
    const rx = x - cam.x, ry = -cam.y, rz = z - cam.z;
    const dep = Math.max(0.15, -ry * cam.sin + rz * cam.cos), up = ry * cam.cos + rz * cam.sin;
    return [cam.cx + (cam.F * rx) / dep, cam.cy - (cam.F * up) / dep, dep];
  };
  const ratioOf = L => { cam.zT = Zf + 0.55 * L; setCam(0, 0); const q = P(Xe, Zf + L), f = P(0, Zf); return (f[1] - q[1]) / (2 * q[0]); };
  let lo = 2.5, hi = 16;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (ratioOf(m) < ratio) lo = m; else hi = m; }
  const L = (lo + hi) / 2;
  ratioOf(L);
  { const q = P(Xe, Zf + L); cam.F = hx / q[0]; cam.cy = yEnd - cam.F * q[1]; cam.cx = W / 2; }
  // trunk starts well below the frame, even with the camera pulled back
  setCam(-0.4, 0);
  let z0 = Zf - 1;
  while (z0 > cam.z - cam.y * Math.tan(phi) * 0.85 && P(0, z0)[1] < H + 80) z0 -= 0.25;
  setCam(0, 0);

  const trunk = mkPath(Array.from({ length: 13 }, (_, i) => ({ x: 0, z: lerp(z0, Zf, i / 12) })));
  const branch = s => mkPath(cubic([0, Zf], [0, Zf + 0.36 * L], [s * Xe, Zf + 0.46 * L], [s * Xe, Zf + L], 90));
  const mine = branch(sg), other = branch(-sg);
  const route = mkPath([...trunk.pts, ...mine.pts.slice(1)]);
  const Lt = trunk.len, Lbr = mine.len;
  // where the two inner edges meet (the gore of the Y)
  let sGore = Lbr * 0.3;
  for (const p of mine.pts) if (sg * (p.x - sg * 0.5 * p.nx) >= 0) { sGore = p.s; break; }
  let sVis = 0;
  for (let s = 0; s < Lt; s += 0.1) if (P(0, at(trunk, s).z)[1] < H + 10) { sVis = s; break; }

  // ---- drawing surface
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  const BG = rgb(S.bg), INK = rgb(S.ink), AC = rgb(S.accent);
  const mix = (p, to = INK) => `rgb(${BG.map((v, i) => Math.round(lerp(v, to[i], p))).join(',')})`;
  const accent = S.accent;

  const poly = pts => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
  // a strip along a path between lateral offsets a and b (world units), s0..s1
  const bandPts = (path, s0, s1, a, b) => {
    const mid = path.pts.filter(p => p.s > s0 && p.s < s1);
    const ps = [at(path, s0), ...mid, at(path, s1)];
    return [...ps.map(p => P(p.x + p.nx * a, p.z + p.nz * a)), ...ps.reverse().map(p => P(p.x + p.nx * b, p.z + p.nz * b))];
  };
  const band = (path, s0, s1, a, b, color) => {
    if (s1 - s0 < 0.005) return;
    if (typeof color === 'string') { g.fillStyle = color; poly(bandPts(path, s0, s1, a, b)); g.fill(); return; }
    // colour that changes along the path: short overlapping chunks
    for (let s = s0; s < s1; s += 0.3) {
      g.fillStyle = color(s + 0.15); poly(bandPts(path, s, Math.min(s1, s + 0.33), a, b)); g.fill();
    }
  };
  const disc = (x, z, r0, r1, color) => {
    g.beginPath();
    for (const [r, dir] of [[r1, 1], [r0, -1]]) {
      if (r <= 0) continue;
      for (let i = 0; i <= 48; i++) {
        const a = (dir * i / 48) * Math.PI * 2, q = P(x + Math.cos(a) * r, z + Math.sin(a) * r);
        i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]);
      }
      g.closePath();
    }
    g.fillStyle = color; g.fill('evenodd');
  };
  const dashes = (path, s0, s1, upto, color) => {
    for (let s = s0; s < s1; s += 0.95) {
      const a = s, b = Math.min(s + 0.5, s1, upto);
      if (b > a) band(path, a, b, -0.035, 0.035, typeof color === 'string' ? color : color(a));
    }
  };

  // ---- labels (DOM type, crisp at the final size)
  const mkLabel = (text, size) => {
    const w = (condW(text, S.cond) * size) / 100 + size * 0.16, h = size * 1.04;
    const box = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: h + 'px', overflow: 'hidden', transformOrigin: '50% 100%', zIndex: 20 });
    const tx = el('div', box, { position: 'absolute', left: '0', top: '0', width: '100%', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: h + 'px', letterSpacing: ls + 'em', color: S.ink });
    tx.textContent = text;
    return { box, tx, w, h };
  };
  const labC = mkLabel(chosenText, Lc), labO = mkLabel(otherText, LbO);
  const place = (lab, x, yb, sc, op, rise) => {
    const s = lab.box.style;
    s.display = op > 0.004 ? '' : 'none';
    s.opacity = op;
    s.transform = `translate(${x - lab.w / 2}px, ${yb - lab.h}px) scale(${sc})`;
    lab.tx.style.transform = `translateY(${(1 - rise) * 108}%)`;
  };

  // ---- timeline (compresses for short slots, the hold absorbs long ones)
  const k = clamp((d - 0.3) / 2.4, 0.72, 1.15);
  const T = { rev0: 0.06 * k, rev1: 0.62 * k, dot0: 0.14 * k, arrive: 0.86 * k, commit: 1.1 * k, end: 1.58 * k, w0: 1.4 * k, w1: 1.8 * k };
  const labIn = sg < 0 ? [0.42 * k, 0.5 * k] : [0.5 * k, 0.42 * k]; // [chosen, other]: left label always lands first
  const sEnd = Lt + Lbr - 0.45;

  return {
    sounds: [{ t: Math.min(labIn[0], labIn[1]), s: 'pop-dry' }, { t: T.arrive, s: 'click' }, { t: Math.min(T.w0 + 0.1 * k, d - 0.45), s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const push = lerp(-0.35, 0.45, 0.5 - 0.5 * Math.cos(Math.PI * clamp(t / d)));
      const pan = sg * 0.45 * ease.inOutCubic(seg(t, T.commit, T.w1 + 0.3));
      setCam(push, pan);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);

      // ground grid, fading out towards the labels
      const yF = P(0, Zf)[1], yE = P(Xe, Zf + L)[1];
      const gr = g.createLinearGradient(0, yE - Lc * 0.6, 0, yF);
      const ga = 0.16 * ease.outCubic(seg(t, 0.02, 0.4 * k));
      gr.addColorStop(0, `rgba(${INK},0)`); gr.addColorStop(1, `rgba(${INK},${ga})`);
      g.strokeStyle = gr; g.lineWidth = 1.5;
      g.beginPath();
      const zFar = Zf + L + 6;
      for (let x = -14; x <= 14; x += 1.5) { const a = P(x, z0), b = P(x, zFar); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      for (let z = Math.ceil(z0 / 1.5) * 1.5; z <= zFar; z += 1.5) { const a = P(-14, z), b = P(14, z); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      g.stroke();

      // the road draws up from the bottom and splits
      const r = lerp(sVis, Lt + Lbr, ease.outCubic(seg(t, T.rev0, T.rev1)));
      const rt = Math.min(r, Lt), rb = clamp(r - Lt, 0, Lbr);
      const fade = ease.inOutCubic(seg(t, T.commit, T.commit + 0.45));
      const fadeAt = s => fade * smooth(seg(s, 0, 1.6));
      const fading = (a, b) => s => mix(lerp(a, b, fadeAt(s)));
      const surf = mix(0.075), edge = mix(0.95), dash = mix(0.42);

      band(other, 0, rb, -0.5, 0.5, fading(0.075, 0.03));
      band(trunk, 0, rt, -0.5, 0.5, surf);
      band(mine, 0, rb, -0.5, 0.5, surf);
      const tStart = Lt - 0.4 - Math.floor((Lt - 0.4) / 0.95) * 0.95;
      dashes(trunk, tStart, Lt - 0.4, rt, dash);
      dashes(other, sGore + 0.5, Lbr - 0.4, rb, fading(0.42, 0.1));
      dashes(mine, sGore + 0.5, Lbr - 0.4, rb, dash);

      // the travelling puck and its lit trail
      let ds;
      if (t < T.commit) ds = lerp(sVis - 1, Lt, ease.outCubic(seg(t, T.dot0, T.arrive)));
      else ds = lerp(Lt, sEnd, ease.inOutCubic(seg(t, T.commit, T.end)));
      const front = lerp(ds, Lt + Lbr - 0.12, ease.outCubic(seg(t, T.end - 0.08, T.end + 0.25)));
      const hw = lerp(0.045, 0.5 - e * 0.6, ease.inOutCubic(seg(t, T.commit, T.commit + 0.42)));
      if (t >= T.dot0) band(route, 0, Math.min(front, r), -hw, hw, accent);

      // crisp edges: outer edges run on, inner edges start at the gore
      band(trunk, 0, rt, -0.5, -0.5 + e, edge); band(trunk, 0, rt, 0.5 - e, 0.5, edge);
      const ed = fading(0.95, 0.2);
      band(other, 0, rb, -sg * 0.5, -sg * (0.5 - e), ed);
      band(other, Math.min(sGore, rb), rb, sg * 0.5, sg * (0.5 - e), ed);
      band(mine, 0, rb, sg * 0.5, sg * (0.5 - e), edge);
      band(mine, Math.min(sGore, rb), rb, -sg * 0.5, -sg * (0.5 - e), edge);
      // decision pulses at the fork
      for (const [i, t0] of [T.arrive - 0.08, T.arrive + 0.1].entries()) {
        const q = seg(t, t0, t0 + 0.5);
        if (q <= 0 || q >= 1) continue;
        const rr = lerp(0.4, 1.5 - i * 0.25, ease.outCubic(q)), w = lerp(0.07, 0.02, q);
        g.globalAlpha = (1 - q) * (1 - q);
        disc(0, Zf, rr - w, rr, accent);
        g.globalAlpha = 1;
      }
      if (t >= T.dot0) {
        const p = at(route, ds);
        disc(p.x, p.z, 0.27, 0.36, accent);
        disc(p.x, p.z, 0.2, 0.27, S.bg);
        disc(p.x, p.z, 0, 0.2, S.ink);
      }

      // labels stand at the branch ends
      const eC = P(sg * Xe, Zf + L), eO = P(-sg * Xe, Zf + L), m = W * 0.05;
      const grow = ease.outBack(seg(t, T.w0, T.w1), 1.25);
      const sc = lerp(LbC / Lc, 1, grow);
      const xC = clamp(eC[0], m + (labC.w * sc) / 2, W - m - (labC.w * sc) / 2);
      const scO = lerp(1, 0.9, fade), xO = clamp(eO[0], m + (labO.w * scO) / 2, W - m - (labO.w * scO) / 2);
      // the other word steps aside if the chosen one grows into it
      const ov = (labC.w * sc) / 2 + (labO.w * scO) / 2 + 36 - Math.abs(xC - xO);
      const opO = lerp(1, 0.3, fade) * clamp(1 - ov / 60);
      place(labC, xC, eC[1] - gap, sc, 1, ease.outCubic(seg(t, labIn[0], labIn[0] + 0.34)));
      place(labO, xO, eO[1] - gap, scO, opO, ease.outCubic(seg(t, labIn[1], labIn[1] + 0.34)));
    },
  };
}
