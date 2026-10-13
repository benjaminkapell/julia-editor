// Painted marker strokes: a centre line becomes a filled, tapered polygon,
// so it reads like a brush rather than an SVG outline. draw(p) reveals it along its length.
import { el, clamp, rand } from './util.js';

function catmull(pts, perSeg = 18) {
  const out = [];
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < perSeg; k++) {
      const t = k / perSeg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(d => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export class Stroke {
  constructor(svg, pts, o = {}) {
    this.o = Object.assign({ width: 22, color: '#FF5A1F', taperIn: 0.06, taperOut: 0.22, seed: 1, wobble: 0.1, opacity: 1, smooth: true }, o);
    this.path = el('path', svg, {}, { fill: this.o.color });
    this.pts = this.o.smooth ? catmull(pts) : pts;
    this.len = [0];
    for (let i = 1; i < this.pts.length; i++) this.len.push(this.len[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.L = this.len[this.len.length - 1];
  }
  widthAt(s) {
    const { width, taperIn, taperOut, wobble, seed } = this.o;
    const a = Math.min(1, s / taperIn), b = Math.min(1, (1 - s) / taperOut);
    const n = 1 + wobble * Math.sin(s * 17 + seed * 3.1) + wobble * 0.6 * Math.sin(s * 41 + seed);
    return width * (0.25 + 0.75 * Math.sqrt(a)) * (0.18 + 0.82 * Math.pow(b, 0.7)) * n;
  }
  draw(p, opacity = 1, from = 0) {
    p = clamp(p); from = clamp(from);
    if (p <= from + 0.001 || opacity <= 0) { this.path.setAttribute('d', ''); return; }
    const a = from * this.L, target = p * this.L, L = [], R = [];
    let last = null;
    for (let i = 0; i < this.pts.length; i++) {
      let q = this.pts[i], li = this.len[i];
      if (li < a) continue;
      if (li > target) {
        const pr = this.pts[i - 1], f = (target - this.len[i - 1]) / (li - this.len[i - 1] || 1);
        q = [pr[0] + (q[0] - pr[0]) * f, pr[1] + (q[1] - pr[1]) * f]; li = target;
      }
      const j = Math.min(i + 1, this.pts.length - 1), k = Math.max(i - 1, 0);
      let dx = this.pts[j][0] - this.pts[k][0], dy = this.pts[j][1] - this.pts[k][1];
      const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const w = this.widthAt(li / this.L) / 2;
      L.push([q[0] - dy * w, q[1] + dx * w]); R.push([q[0] + dy * w, q[1] - dx * w]);
      last = { q, dx, dy, w };
      if (li >= target) break;
    }
    if (!L.length) { this.path.setAttribute('d', ''); return; }
    const f = v => v.toFixed(1);
    let d = `M${f(L[0][0])} ${f(L[0][1])}`;
    for (const v of L) d += `L${f(v[0])} ${f(v[1])}`;
    // round head
    const { q, dx, dy, w } = last;
    d += `A${f(w)} ${f(w)} 0 0 0 ${f(R[R.length - 1][0])} ${f(R[R.length - 1][1])}`;
    for (let i = R.length - 1; i >= 0; i--) d += `L${f(R[i][0])} ${f(R[i][1])}`;
    d += `A${f(this.widthAt(from) / 2)} ${f(this.widthAt(from) / 2)} 0 0 0 ${f(L[0][0])} ${f(L[0][1])}Z`;
    this.path.setAttribute('d', d);
    this.path.style.opacity = opacity * this.o.opacity;
  }
}

// --- shape generators (centre lines) ---
export function loop(cx, cy, rx, ry, { turns = 1.18, start = -2.2, seed = 1, jitter = 0.05, tilt = -0.08 } = {}) {
  const pts = [], n = Math.round(28 * turns);
  for (let i = 0; i <= n; i++) {
    const a = start + (i / n) * turns * Math.PI * 2;
    const j = 1 + jitter * Math.sin(i * 1.7 + seed) + (i / n) * 0.07;
    const x = Math.cos(a) * rx * j, y = Math.sin(a) * ry * j;
    pts.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return pts;
}
export function wave(x0, y0, x1, y1, { amp = 10, waves = 1.5, seed = 2 } = {}) {
  const pts = [], n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 2 * waves + seed) * amp]);
  }
  return pts;
}
export const check = (x, y, s) => [[x - s * 0.5, y - s * 0.02], [x - s * 0.25, y + s * 0.2], [x - s * 0.08, y + s * 0.36], [x + s * 0.18, y + s * 0.02], [x + s * 0.55, y - s * 0.42]];
export function sparkle(cx, cy, r, n = 3, a0 = -1.9, spread = 0.9) {
  // short rays as separate strokes
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i - (n - 1) / 2) * spread / Math.max(1, n - 1) * 2;
    out.push([[cx + Math.cos(a) * r, cy + Math.sin(a) * r], [cx + Math.cos(a) * r * 1.9, cy + Math.sin(a) * r * 1.9]]);
  }
  return out;
}
export function star4(cx, cy, r) {
  // a hand-drawn four point twinkle, as one continuous line
  const k = 0.22, pts = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 4, rr = i % 2 ? r * k : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}
