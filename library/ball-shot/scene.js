// Ball shot: a ball flies a dotted arc into a line-art target (goal, hoop, court corner or uprights).
// The camera pushes with the ball, the net bulges on a spring, accent rings pop and the word slams in.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const BALLS = ['football', 'basketball', 'tennis', 'americanfootball'];
const WORD = { football: 'TOR!', basketball: 'KORB!', tennis: 'PUNKT!', americanfootball: 'DRIN!' };
const TAU = Math.PI * 2;

const rgb = c => { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixc = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
const lum = c => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

// sphere maths for the ball patterns
const nrm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const slerpish = (a, b, p) => nrm(a.map((v, i) => lerp(v, b[i], p)));
const rotM = (ax, a) => {
  const [x, y, z] = ax, c = Math.cos(a), s = Math.sin(a), C = 1 - c;
  return [x * x * C + c, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, y * y * C + c, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, z * z * C + c];
};
const app = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];

// football: the 12 pentagons of a truncated icosahedron and the hexagon seams between them
const PHI = (1 + Math.sqrt(5)) / 2;
const ICO = [];
for (const a of [-1, 1]) for (const b of [-1, 1]) ICO.push(nrm([0, a, b * PHI]), nrm([a, b * PHI, 0]), nrm([b * PHI, 0, a]));
const PENT = ICO.map(v => {
  const nb = ICO.filter(n => n !== v && dot3(n, v) > 0.4).map(n => slerpish(v, n, 1 / 3));
  const u = nrm(cross(v, Math.abs(v[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cross(v, u);
  nb.sort((p, q) => Math.atan2(dot3(p, w), dot3(p, u)) - Math.atan2(dot3(q, w), dot3(q, u)));
  const ring = [];
  nb.forEach((p, i) => { const q = nb[(i + 1) % nb.length]; for (let k = 0; k < 3; k++) ring.push(slerpish(p, q, k / 3)); });
  return { c: v, ring };
});
const SEAMS = [];
ICO.forEach((a, i) => ICO.forEach((b, j) => {
  if (j <= i || dot3(a, b) < 0.4) return;
  SEAMS.push([0, 1, 2, 3].map(k => slerpish(a, b, 1 / 3 + k / 9)));
}));
// basketball: two great circles and two wavy side seams
const BB = [
  Array.from({ length: 73 }, (_, i) => { const a = i / 72 * TAU; return [Math.cos(a), 0, Math.sin(a)]; }),
  Array.from({ length: 73 }, (_, i) => { const a = i / 72 * TAU; return [0, Math.cos(a), Math.sin(a)]; }),
  ...[-1, 1].map(sg => Array.from({ length: 73 }, (_, i) => {
    const a = i / 72 * TAU, c = 0.66 + 0.2 * Math.cos(2 * a), k = Math.sqrt(1 - c * c);
    return [sg * c, k * Math.cos(a), k * Math.sin(a)];
  })),
];
// tennis: the classic seam curve (a + b = 1 keeps it on the sphere)
const TB = [Array.from({ length: 121 }, (_, i) => {
  const t = i / 120 * TAU, a = 0.7, b = 0.3;
  return [a * Math.cos(t) + b * Math.cos(3 * t), a * Math.sin(t) - b * Math.sin(3 * t), 2 * Math.sqrt(a * b) * Math.sin(2 * t)];
})];

// a damped wobble for nets and posts: 0 at impact, peaks after ~0.1 s, rings out
const wob = (dt, hz = 2.5, k = 3.6) => (dt <= 0 ? 0 : 1.4 * Math.exp(-k * dt) * Math.sin(TAU * hz * dt));

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const kind = BALLS.includes(ctx.content.ball) ? ctx.content.ball : 'football';
  const text = (String(ctx.content.text || '').trim() || WORD[kind]).toUpperCase().slice(0, 14);
  const DF = S.display.font, DW = S.display.weight;
  const light = lum(S.ink) > lum(S.bg) ? S.ink : S.bg, dark = light === S.ink ? S.bg : S.ink;

  // ---- layout: target on top, the word under it, the group centred in the TikTok-safe height
  const TH = { football: 330, basketball: 430, tennis: 400, americanfootball: 500 }[kind];
  const GAP = 70, WS = 250;
  const TW = { football: 640, basketball: 470, tennis: 700, americanfootball: 520 }[kind];
  // the height term keeps some headroom: the camera push toward the target drags the word down in short (half) frames
  const U = clamp(Math.min((safe - 80) / ((TH + GAP + WS * 0.73) * 1.22), (W * 0.88) / TW), 0.4, 1.7);
  const ws = Math.min(WS * U * 1.2, fitSize([text], DF, DW, W * 0.86, 400, S.display.ls));
  const capH = ws * 0.73;
  // tall frames: give some of the spare height to the gap, so the group breathes instead of floating
  const gap = GAP * U + Math.max(0, safe - 100 - ((TH + GAP) * U + capH)) * 0.3;
  const groupH = TH * U + gap + capH;
  const gy = Math.max(20, (safe - groupH * 1.16) / 2 - 8);   // sit a touch high: the push toward the target carries the word downwards
  const cx = W / 2;
  const wordY = gy + TH * U + gap + capH / 2;
  const G = [cx, gy + groupH / 2];

  // ---- timeline
  const tL = 0.32 + (d - 1.8) * 0.06;                     // launch
  const fl = clamp(0.44 + (d - 1.8) * 0.14, 0.44, 0.62);  // flight
  const tI = tL + fl;                                     // impact
  const tW = tI + 0.05, tLand = tW + 0.15;                // word slam

  // ---- canvas
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');

  // partial polyline by length (draw-on)
  const part = (pts, p = 1) => {
    if (p <= 0 || pts.length < 2) return;
    let L = 0; const sl = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); sl.push(l); L += l; }
    let left = L * clamp(p);
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      if (left >= sl[i - 1]) { g.lineTo(pts[i][0], pts[i][1]); left -= sl[i - 1]; continue; }
      const f = left / (sl[i - 1] || 1);
      g.lineTo(lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f));
      break;
    }
  };
  const stroke = (pts, p, color, w, a = 1) => {
    if (p <= 0) return;
    g.globalAlpha = a; g.strokeStyle = color; g.lineWidth = w;
    g.beginPath(); part(pts, p); g.stroke();
  };
  // a line along the ground that fades out at both ends
  const groundLine = (y, x0, x1, a, p) => {
    if (p <= 0) return;
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, mixc(S.ink, S.bg, 1)); gr.addColorStop(0.3, S.ink); gr.addColorStop(0.7, S.ink); gr.addColorStop(1, mixc(S.ink, S.bg, 1));
    const m = (x0 + x1) / 2, h = (x1 - x0) / 2 * ease.outCubic(p);
    g.globalAlpha = a; g.strokeStyle = gr; g.lineWidth = 3 * U;
    g.beginPath(); g.moveTo(m - h, y); g.lineTo(m + h, y); g.stroke();
  };
  const bez = (A, C, B, u) => [0, 1].map(k => (1 - u) * (1 - u) * A[k] + 2 * (1 - u) * u * C[k] + u * u * B[k]);
  const rDepth = (R0, R1, u) => 1 / lerp(1 / R0, 1 / R1, u);   // perspective: radius shrinks like 1/depth
  const S0 = [-0.04 * W, safe - 20 * U];                      // the ball comes in from the bottom-left

  // ---- targets. Each gives: impact point P, ball radius at impact R1, path(u) -> [x, y, r],
  //      after(dt) -> { x, y, r, a, sx, sy }, back/front painters, whether the ball sits between them
  let T;
  if (kind === 'football') {
    const gw = 620 * U, gh = 270 * U, x0 = cx - gw / 2, x1 = cx + gw / 2, y0 = gy + 16 * U, yb = y0 + gh;
    const bx0 = x0 + gw * 0.08, bx1 = x1 - gw * 0.08, by0 = y0 + gh * 0.24, by1 = yb - gh * 0.09;
    const P = [x0 + gw * 0.76, y0 + gh * 0.33], R0 = 80 * U, R1 = 38 * U;
    const C = [lerp(S0[0], P[0], 0.36), P[1] - 120 * U];
    const pd = nrm([P[0] - cx, P[1] - (y0 + gh / 2)]).map(v => v * 26 * U);
    // the net as polylines in rest pose; every point is displaced by the bulge per frame
    const N = 14, M = 8, sub = (a, b, n = 10) => Array.from({ length: n + 1 }, (_, k) => [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
    const net = [];
    for (let i = 0; i <= N; i++) {
      const fx = i / N;
      net.push(sub([lerp(bx0, bx1, fx), by0], [lerp(bx0, bx1, fx), by1]));                // back, vertical
      net.push(sub([lerp(x0, x1, fx), y0], [lerp(bx0, bx1, fx), by0], 4));                // roof, depth
    }
    for (let j = 0; j <= M; j++) {
      const fy = j / M;
      net.push(sub([bx0, lerp(by0, by1, fy)], [bx1, lerp(by0, by1, fy)], 16));            // back, horizontal
      net.push(sub([x0, lerp(y0, yb, fy)], [bx0, lerp(by0, by1, fy)], 3));                // sides, depth
      net.push(sub([x1, lerp(y0, yb, fy)], [bx1, lerp(by0, by1, fy)], 3));
    }
    for (const k of [1 / 3, 2 / 3]) {
      net.push(sub([lerp(x0, bx0, k), lerp(y0, by0, k)], [lerp(x1, bx1, k), lerp(y0, by0, k)], 16));
      net.push(sub([lerp(x0, bx0, k), lerp(y0, by0, k)], [lerp(x0, bx0, k), lerp(yb, by1, k)], 8));
      net.push(sub([lerp(x1, bx1, k), lerp(y0, by0, k)], [lerp(x1, bx1, k), lerp(yb, by1, k)], 8));
    }
    const sig = 105 * U;
    const bulge = (pt, A) => {
      const dx = pt[0] - P[0], dy = pt[1] - P[1], k = Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig)) * A;
      return [pt[0] - dx * 0.4 * k + pd[0] * k, pt[1] - dy * 0.4 * k + pd[1] * k, k];
    };
    T = {
      P, R1, flat: 1, between: (u, t) => u > 0.88 || t >= tI,
      path: u => [...bez(S0, C, P, u), rDepth(R0, R1, u)],
      after(dt) {
        const A = wob(dt);
        let x = P[0] + pd[0] * 0.8 * clamp(A, -0.2, 1), y = P[1] + pd[1] * 0.8 * clamp(A, -0.2, 1);
        // the ball drops out of the pocket onto the floor of the net
        const dd = dt - 0.2;
        if (dd > 0) {
          const f = dd < 0.28 ? (dd / 0.28) ** 2 : 1 - 0.14 * Math.abs(Math.sin(Math.PI * (dd - 0.28) / 0.18)) * Math.exp(-5 * (dd - 0.28));
          y = lerp(y, by1 - R1 * 0.95, f); x -= 30 * U * ease.outCubic(clamp(dd / 0.6));
        }
        return { x, y, r: R1 * (1 - 0.1 * clamp(A)), a: 1 };
      },
      back(p, t) {
        groundLine(yb, cx - W * 0.62, cx + W * 0.62, 0.4, p);
        // six-yard box when there is room for it above the word
        if (gap > 140 * U) {
          const dep = gap * 0.5, a = x0 - gw * 0.1, b = x1 + gw * 0.1, sp = gw * 0.07;
          stroke([[a, yb], [a - sp, yb + dep], [b + sp, yb + dep], [b, yb]], ease.inOutCubic(seg(p, 0.2, 1)), S.ink, 3 * U, 0.4);
        }
        const A = wob(t - tI), mesh = clamp(seg(p, 0.25, 1));
        if (mesh <= 0) return;
        const pts = net.map(l => l.map(q => bulge(q, A)));
        g.globalAlpha = 0.34 * mesh; g.strokeStyle = S.ink; g.lineWidth = 1.7 * U;
        g.beginPath();
        for (const l of pts) part(l, ease.outCubic(mesh));
        g.stroke();
        // where it went in: the mesh around the impact turns accent
        const hot = ease.outCubic(seg(t, tI, tI + 0.12)) * (1 - 0.35 * seg(t, tI + 0.4, d));
        if (hot > 0) {
          g.strokeStyle = S.accent; g.lineWidth = 2.6 * U;
          for (const l of pts) for (let i = 1; i < l.length; i++) {
            const dx = (l[i][0] + l[i - 1][0]) / 2 - P[0], dy = (l[i][1] + l[i - 1][1]) / 2 - P[1];
            const k = Math.exp(-(dx * dx + dy * dy) / (2 * (sig * 0.8) ** 2));
            if (k < 0.08) continue;
            g.globalAlpha = hot * k; g.beginPath(); g.moveTo(l[i - 1][0], l[i - 1][1]); g.lineTo(l[i][0], l[i][1]); g.stroke();
          }
        }
      },
      front(p) {
        g.lineCap = 'butt'; g.lineJoin = 'miter';
        stroke([[x0, yb], [x0, y0], [x1, y0], [x1, yb]], ease.inOutCubic(p), S.ink, 11 * U);
        g.lineCap = 'round'; g.lineJoin = 'round';
      },
    };
  } else if (kind === 'basketball') {
    const bw = 400 * U, bh = 262 * U, bx = cx - bw / 2, by = gy;
    const iw = bw * 0.36, ih = bh * 0.4, iy = by + bh - ih - bh * 0.1;
    const rx = 104 * U, ry = rx * 0.24, rimY = by + bh + 4 * U, nh = 150 * U;
    const P = [cx, rimY - ry * 0.3], R0 = 90 * U, R1 = 56 * U;
    const C = [cx - 210 * U, by - 250 * U];
    const K = 16, V = 6;
    // net node k on row j: rows alternate half a step for the diamond weave; the ball pushes it open
    const node = (k, j, t, ballY) => {
      const dt = t - tI, A = wob(dt, 2.2, 3.4), v = j / V;
      const len = nh * (1 + 0.2 * clamp(A, -0.5, 1) * Math.min(1, dt * 8));
      const vb = (ballY - rimY) / len;
      let r = lerp(rx, rx * 0.56, v);
      r = Math.max(r, (R1 + 6 * U) * Math.exp(-(((v - vb) / 0.28) ** 2)));
      const th = (k + 0.5 * (j % 2)) / K * TAU;
      return [cx + r * Math.cos(th) + 10 * U * A * v * v, rimY + v * len + r * (ry / rx) * Math.sin(th), Math.sin(th)];
    };
    let ballY = -1e9;
    const netSegs = (t, front) => {
      g.beginPath();
      for (let j = 0; j < V; j++) for (let k = 0; k < K; k++) {
        const a = node(k, j, t, ballY);
        for (const b of [node(k, j + 1, t, ballY), node(k + (j % 2 ? 1 : -1), j + 1, t, ballY)]) {
          if ((a[2] + b[2] > 0) !== front) continue;
          g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
        }
      }
      for (let k = 0; k < K; k++) {
        const a = node(k, V, t, ballY), b = node(k + 1, V, t, ballY);
        if ((a[2] + b[2] > 0) !== front) continue;
        g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
      }
      g.stroke();
    };
    T = {
      P, R1, flat: ry / rx, between: () => true,
      path: u => { const q = [...bez(S0, C, P, u), rDepth(R0, R1, u)]; ballY = q[1]; return q; },
      after(dt) {
        const y = P[1] + 420 * U * dt + 2400 * U * dt * dt;
        ballY = y;
        return { x: P[0] + 14 * U * dt, y, r: R1, a: 1 - seg(dt, 0.12, 0.24) };
      },
      back(p, t) {
        g.lineJoin = 'round';
        stroke([[cx, by + bh], [bx, by + bh], [bx, by], [bx + bw, by], [bx + bw, by + bh], [cx, by + bh]], ease.inOutCubic(p), S.ink, 7 * U);
        stroke([[cx - iw / 2, iy + ih], [cx - iw / 2, iy], [cx + iw / 2, iy], [cx + iw / 2, iy + ih]], ease.inOutCubic(seg(p, 0.3, 1)), S.ink, 5 * U);
        const q = clamp(seg(p, 0.4, 1));
        if (q <= 0) return;
        // bracket, back half of the rim, back of the net
        g.globalAlpha = q; g.strokeStyle = S.ink; g.lineWidth = 6 * U;
        g.beginPath(); g.moveTo(cx, by + bh - 2 * U); g.lineTo(cx, rimY - ry); g.stroke();
        g.lineWidth = 6 * U; g.beginPath(); g.ellipse(cx, rimY, rx, ry, 0, Math.PI, TAU); g.stroke();
        g.globalAlpha = 0.28 * q; g.lineWidth = 1.8 * U; netSegs(t, false);
      },
      front(p, t) {
        const q = clamp(seg(p, 0.4, 1));
        if (q <= 0) return;
        g.globalAlpha = 0.62 * q; g.strokeStyle = S.ink; g.lineWidth = 2.4 * U; netSegs(t, true);
        g.globalAlpha = q; g.lineWidth = 8 * U; g.beginPath(); g.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI); g.stroke();
      },
    };
  } else if (kind === 'americanfootball') {
    const cw = 440 * U, barY = gy + 300 * U, groundY = gy + (TH - 8) * U;
    const P = [cx + 22 * U, barY - 140 * U], R0 = 84 * U, R1 = 40 * U;
    const C = [lerp(S0[0], P[0], 0.36), P[1] - 250 * U];
    const vel = [2 * (P[0] - C[0]) / fl, 2 * (P[1] - C[1]) / fl];
    T = {
      P, R1, flat: 1, between: (u, t) => t >= tI,
      path: u => [...bez(S0, C, P, u), rDepth(R0, R1, u)],
      after(dt) {
        const k = ease.outCubic(seg(dt, 0, 0.5));   // sails on into the distance, shrinking toward the horizon
        return { x: P[0] + 60 * U * k, y: P[1] - 70 * U * k, r: R1 * (1 - 0.5 * ease.outCubic(seg(dt, 0, 0.5))), a: 1 - seg(dt, 0.25, 0.45) };
      },
      back(p) { groundLine(groundY, cx - W * 0.62, cx + W * 0.62, 0.4, p); },
      front(p, t) {
        const A = wob(t - tI, 3.2, 3.2), e = ease.inOutCubic(p);
        g.lineCap = 'round';
        // pole and pad
        stroke([[cx, groundY], [cx, barY]], e, S.ink, 13 * U);
        const pad = clamp(seg(p, 0.5, 1));
        if (pad > 0) { g.globalAlpha = pad; g.lineWidth = 4 * U; g.beginPath(); g.roundRect(cx - 17 * U, groundY - 96 * U, 34 * U, 96 * U, 8 * U); g.stroke(); }
        stroke([[cx - cw / 2, barY], [cx + cw / 2, barY]], ease.inOutCubic(seg(p, 0.25, 0.8)), S.ink, 10 * U);
        // uprights bend a touch when it passes, then ring out
        for (const sg of [-1, 1]) {
          const x = cx + sg * cw / 2, q = ease.inOutCubic(seg(p, 0.45, 1));
          if (q <= 0) continue;
          const tip = 7 * U * A * sg, pts = [];
          for (let i = 0; i <= 10; i++) { const f = i / 10 * q; pts.push([x + tip * f * f, lerp(barY, gy, f)]); }
          stroke(pts, 1, S.ink, 8 * U);
        }
      },
    };
  } else {
    // tennis: the far half of a court in broadcast perspective; the winner lands in the corner
    const F = 1490 * U, camH = 9, camX = 0.5;
    const land = [3.85, 0, 26.35];
    const oy = gy + 40 * U - F * camH / 26.77;
    const ox = cx + 200 * U - F * (land[0] - camX) / land[2];
    const proj = (x, y, z) => [ox + F * (x - camX) / z, oy + F * (camH - y) / z];
    const Ps = [-4.6, 1.0, 11.6];
    const pos3 = u => [lerp(Ps[0], land[0], u), lerp(Ps[1], 0, u) + 4 * 2.3 * u * (1 - u), lerp(Ps[2], land[2], u)];
    const R1 = 30 * U, rOf = z => R1 * Math.pow(land[2] / z, 0.9);
    const P = proj(...land);
    const quad = (x0, z0, x1, z1, w) => {
      const vx = x1 - x0, vz = z1 - z0, L = Math.hypot(vx, vz) || 1, nx = -vz / L * w / 2, nz = vx / L * w / 2;
      const Q = [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]].map(([x, z]) => proj(x, 0, z));
      g.beginPath(); Q.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill();
    };
    const NZ = 14.885, FB = 26.77, FS = 21.285, Z0 = NZ;
    const lines = [
      [-5.485, FB, 5.485, FB, 0], [-4.115, FS, 4.115, FS, 0.12], [0, NZ, 0, FS, 0.2],
      ...[-5.485, -4.115, 4.115, 5.485].map((x, i) => [x, Z0, x, FB, 0.05 + i * 0.04]),
    ];
    let shadow = null;
    T = {
      P, R1, flat: 0.32, between: () => false,
      path: u => { const q = pos3(u), s = proj(...q); shadow = [q[0], q[2], q[1]]; return [...s, rOf(q[2])]; },
      after(dt) {
        const x = land[0] + 5 * dt, z = land[2] + 20 * dt, y = Math.max(0, 5.2 * dt - 4.9 * dt * dt);
        shadow = [x, z, y];
        const [sx, sy] = proj(x, y, z), sq = 1 - seg(dt, 0, 0.07);
        return { x: sx, y: sy - rOf(z) * 0.2 * sq, r: rOf(z), a: 1 - seg(dt, 0.2, 0.42), sx: 1 + 0.18 * sq, sy: 1 - 0.3 * sq };
      },
      back(p, t) {
        g.fillStyle = S.ink;
        for (const [x0, z0, x1, z1, s] of lines) {
          const q = ease.inOutCubic(seg(p, s, s + 0.7));
          if (q <= 0) continue;
          // depth lines grow from the far end towards the net, cross lines from their centres
          g.globalAlpha = 0.9;
          if (z0 !== z1) quad(x0, z1, x1, lerp(z1, z0, q), 0.09);
          else { const m = (x0 + x1) / 2; quad(lerp(m, x0, q), z0, lerp(m, x1, q), z1, 0.09); }
        }
        // the corner turns accent: on the line, in
        const hot = ease.outCubic(seg(t, tI, tI + 0.22));
        if (hot > 0) {
          g.fillStyle = S.accent; g.globalAlpha = 1;
          quad(4.115, FB, lerp(4.115, 1.4, hot), FB, 0.16);
          quad(4.115, FB, 4.115, lerp(FB, 22.2, hot), 0.16);
          // ball mark
          const [mx, my] = P, mr = R1 * 0.75 * ease.outBack(seg(t, tI, tI + 0.16));
          g.fillStyle = S.ink; g.globalAlpha = 0.35;
          g.beginPath(); g.ellipse(mx + R1 * 0.2, my, mr * 1.3, mr * 0.32, 0, 0, TAU); g.fill();
        }
        // net: mesh, tape and posts, rising in
        const nr = clamp(ease.outBack(seg(p, 0.3, 0.9), 1.4), 0, 1.2);
        if (nr <= 0) return;
        const top = x => (0.914 + 0.156 * (x / 6.4) ** 2) * nr;
        g.strokeStyle = S.ink; g.globalAlpha = 0.24; g.lineWidth = 1.4 * U;
        g.beginPath();
        for (let x = -6.4; x <= 6.4; x += 0.32) { const [a, b] = proj(x, 0, NZ), [c, e] = proj(x, top(x), NZ); g.moveTo(a, b); g.lineTo(c, e); }
        for (let y = 0.15; y < 0.9; y += 0.15) for (let i = 0; i <= 24; i++) {
          const x = lerp(-6.4, 6.4, i / 24), [a, b] = proj(x, Math.min(y * nr, top(x)), NZ);
          i ? g.lineTo(a, b) : g.moveTo(a, b);
        }
        g.stroke();
        g.globalAlpha = 1; g.lineWidth = 6 * U;
        g.beginPath();
        for (let i = 0; i <= 24; i++) { const x = lerp(-6.4, 6.4, i / 24), [a, b] = proj(x, top(x), NZ); i ? g.lineTo(a, b) : g.moveTo(a, b); }
        g.stroke();
        g.lineWidth = 5 * U;
        for (const x of [-6.4, 6.4]) { const [a, b] = proj(x, 0, NZ), [c, e] = proj(x, 1.07 * nr, NZ); g.beginPath(); g.moveTo(a, b); g.lineTo(c, e); g.stroke(); }
      },
      front() {},
      shadow(a) {
        if (!shadow) return;
        const [x, z, y] = shadow, [sx, sy] = proj(x, 0, z), r = rOf(z);
        g.globalAlpha = a * 0.22 * clamp(1 - y / 3.5); g.fillStyle = S.ink;
        g.beginPath(); g.ellipse(sx, sy, r * 0.95, r * 0.26, 0, 0, TAU); g.fill();
      },
    };
  }

  // ---- the dotted arc, sampled once
  const samples = [];
  for (let i = 0; i <= 240; i++) samples.push(T.path(i / 240));
  const dots = [];
  { let acc = 0, next = 0; const sp = 30 * U;
    for (let i = 1; i < samples.length; i++) {
      acc += Math.hypot(samples[i][0] - samples[i - 1][0], samples[i][1] - samples[i - 1][1]);
      if (acc >= next) { const [x, y, r] = samples[i]; if (x > -10 && y < H + 10) dots.push({ x, y, u: i / 240, s: r / samples[0][2] }); next = acc + sp * (0.55 + 0.45 * samples[i][2] / samples[0][2]); }
    } }

  // ---- the ball
  const AX = { football: nrm([0.45, 0.8, 0.4]), basketball: nrm([0.2, 0.35, 0.92]), tennis: nrm([0.3, 0.25, 0.92]) }[kind];
  const body = kind === 'football' ? light : S.accent;
  const seamCol = kind === 'tennis' ? S.onBand : mixc(S.accent, '#000000', 0.62);
  const drawBall = (x, y, r, spin, a, sx = 1, sy = 1) => {
    if (a <= 0 || r <= 0.5) return;
    g.save(); g.globalAlpha = a; g.translate(x, y);
    if (kind === 'americanfootball') {
      g.rotate(spin); g.scale(sx, sy);
      const L = r * 1.25, b = r * 0.72;
      const shape = () => { g.beginPath(); g.moveTo(-L, 0); g.bezierCurveTo(-L * 0.62, -b * 1.34, L * 0.62, -b * 1.34, L, 0); g.bezierCurveTo(L * 0.62, b * 1.34, -L * 0.62, b * 1.34, -L, 0); g.closePath(); };
      shape(); g.fillStyle = body; g.fill(); g.save(); g.clip();
      g.strokeStyle = S.onBand; g.lineCap = 'butt';
      for (const sg of [-1, 1]) { g.lineWidth = b * 0.16; g.beginPath(); g.ellipse(sg * L * 0.62, 0, b * 0.12, b * 1.2, 0, 0, TAU); g.stroke(); }
      g.lineWidth = b * 0.07; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-L * 0.3, -b * 0.42); g.quadraticCurveTo(0, -b * 0.5, L * 0.3, -b * 0.42); g.stroke();
      for (let i = -3; i <= 3; i++) { const lx = i * L * 0.085; g.beginPath(); g.moveTo(lx, -b * 0.6); g.lineTo(lx, -b * 0.28); g.stroke(); }
      const sh = g.createRadialGradient(-L * 0.3, -b * 0.55, 0, 0, 0, L * 1.1);
      sh.addColorStop(0, 'rgba(255,255,255,0.3)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = sh; g.fillRect(-L, -b * 1.4, 2 * L, b * 2.8);
      g.restore();
      g.restore(); return;
    }
    g.scale(sx, sy);
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = body; g.fill();
    g.save(); g.clip();
    const m = rotM(AX, spin);
    const P2 = v => { const p = app(m, v); if (p[2] >= 0) return [p[0] * r, -p[1] * r, p[2]]; const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l * r, -p[1] / l * r, p[2]]; };
    if (kind === 'football') {
      g.fillStyle = dark;
      for (const pe of PENT) {
        if (app(m, pe.c)[2] < -0.3) continue;
        g.beginPath(); pe.ring.forEach((v, i) => { const [px, py] = P2(v); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); g.fill();
      }
      g.strokeStyle = mixc(light, dark, 0.45); g.lineWidth = r * 0.035;
      g.beginPath();
      for (const sm of SEAMS) {
        const q = sm.map(v => app(m, v));
        if (Math.min(q[0][2], q[3][2]) < 0) continue;
        q.forEach((p, i) => (i ? g.lineTo(p[0] * r, -p[1] * r) : g.moveTo(p[0] * r, -p[1] * r)));
      }
      g.stroke();
    } else {
      g.strokeStyle = seamCol; g.lineWidth = r * (kind === 'tennis' ? 0.1 : 0.06); g.lineCap = 'round';
      g.beginPath();
      for (const curve of kind === 'tennis' ? TB : BB) {
        let on = false;
        for (const v of curve) {
          const p = app(m, v);
          if (p[2] < 0) { on = false; continue; }
          on ? g.lineTo(p[0] * r, -p[1] * r) : g.moveTo(p[0] * r, -p[1] * r); on = true;
        }
      }
      g.stroke();
    }
    // soft studio shading: key from the top left
    const sh = g.createRadialGradient(-r * 0.38, -r * 0.42, 0, -r * 0.1, -r * 0.1, r * 1.25);
    sh.addColorStop(0, 'rgba(255,255,255,0.32)'); sh.addColorStop(0.42, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = sh; g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
    if (body === S.bg) { g.strokeStyle = S.ink; g.lineWidth = Math.max(1.5, r * 0.05); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
    g.restore();
  };

  // impact rings: a disc that pops open into a ring, a second accent ring, a thin ink echo
  const rings = (x, y, flat, dt) => {
    const R = T.R1;
    for (let k = 0; k < 3; k++) {
      const q = seg(dt - k * 0.07, 0, 0.5 + k * 0.12);
      if (q <= 0 || q >= 1) continue;
      const e = ease.outQuart(q), rr = lerp(R * 0.6, R * (2.8 + k * 1.3), e);
      const lw = k === 0 ? Math.min(rr * 1.6, lerp(R * 1.1, 0, ease.outCubic(q))) : lerp(k === 1 ? 10 * U : 3.5 * U, 0, ease.inCubic(q));
      if (lw <= 0.2) continue;
      g.globalAlpha = k === 2 ? 0.55 * (1 - q) : 1 - q ** 4;
      g.strokeStyle = k === 2 ? S.ink : S.accent; g.lineWidth = lw;
      g.beginPath(); g.ellipse(x, y, rr, rr * flat, 0, 0, TAU); g.stroke();
    }
  };

  const ballAt = t => {
    if (t < tL) return null;
    if (t < tI) {
      const p = seg(t, tL, tI), u = lerp(p, 1 - (1 - p) ** 2, 0.3);
      const [x, y, r] = T.path(u);
      return { x, y, r, a: 1, u, spin: u * 9 };
    }
    return { ...T.after(t - tI), u: 1, spin: 9 + (t - tI) * 4 };
  };

  return {
    sounds: [{ t: tI, s: 'impact' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round'; g.lineJoin = 'round';
      const B = ballAt(t);

      // camera: drifts toward the target as the ball flies, punches on impact, pulls back for the word
      const push = ease.inOutCubic(seg(t, tL - 0.12, tI)), back = ease.inOutCubic(seg(t, tI + 0.08, tI + 0.55));
      const kick = dt => (dt > 0 ? Math.sin(Math.min(1, dt / 0.05) * Math.PI / 2) * Math.exp(-9 * dt) : 0);
      const z = 1 + 0.09 * push * (1 - back) + 0.035 * kick(t - tI) + 0.03 * ease.inOutCubic(seg(t, tI + 0.3, d));
      const fx = lerp(G[0], lerp(T.P[0], cx, 0.4), 0.55 * push * (1 - back));
      const fy = lerp(G[1], T.P[1], 0.45 * push * (1 - back));
      const shake = (dt, amp) => (dt > 0 ? amp * U * Math.exp(-15 * dt) : 0);
      const s1 = shake(t - tI, 7), s2 = shake(t - tLand, 5);
      const shx = s1 * Math.sin((t - tI) * 88) + s2 * Math.sin((t - tLand) * 95);
      const shy = s1 * Math.cos((t - tI) * 71) + s2 * Math.cos((t - tLand) * 64);
      g.translate(G[0] + shx, G[1] + shy); g.scale(z, z); g.translate(-fx, -fy);

      // target draws itself in
      const pT = seg(t, 0.05, 0.5);
      T.back(pT, t);

      // dotted arc: pops in ahead of the ball, collapses into the target after impact
      const pa = ease.outCubic(seg(t, 0.2, tL + fl * 0.5));
      const gone = ease.inOutCubic(seg(t, tI - 0.05, tI + 0.32)) * 1.02;
      g.fillStyle = S.ink;
      for (const D of dots) {
        if (D.u > pa || D.u < gone) continue;
        if (B && Math.hypot(D.x - B.x, D.y - B.y) < B.r + 8 * U) continue;
        const pop = ease.outBack(clamp((pa - D.u) / 0.06), 2);
        const passed = B && D.u < B.u;
        g.globalAlpha = passed ? 0.3 : 0.85;
        g.beginPath(); g.arc(D.x, D.y, Math.max(0, 5.6 * U * (0.45 + 0.55 * D.s) * pop), 0, TAU); g.fill();
      }

      const ball = () => {
        if (!B) return;
        T.shadow?.(B.a);
        // speed trail: the ball's own recent path, tapering out
        if (t < tI + 0.02) {
          const pts = [];
          for (let j = 0; j <= 10; j++) { const b = ballAt(t - j * 0.012); if (!b) break; pts.push(b); }
          g.strokeStyle = body === S.bg ? S.ink : body; g.lineCap = 'butt';
          for (let j = 0; j < pts.length - 1; j++) {
            const f = 1 - j / 10;
            g.globalAlpha = 0.22 * f * f; g.lineWidth = pts[j].r * 1.6 * f;
            g.beginPath(); g.moveTo(pts[j].x, pts[j].y); g.lineTo(pts[j + 1].x, pts[j + 1].y); g.stroke();
          }
          g.lineCap = 'round';
        }
        drawBall(B.x, B.y, B.r, kind === 'americanfootball' ? -0.5 + B.spin * 0.9 : B.spin, B.a, B.sx, B.sy);
      };
      const between = B && T.between(B.u, t);
      if (between) ball();
      T.front(pT, t);
      if (!between) ball();
      g.globalAlpha = 1;
      if (t >= tI) rings(T.P[0], T.P[1], T.flat, t - tI);

      // the word slams in from big, lands with a squash, a short echo trails it
      if (t >= tW) {
        const q = seg(t, tW, tLand), dl = t - tLand;
        let sc = lerp(2.3, 1, q * q);
        if (dl > 0) sc *= 1 - 0.07 * Math.exp(-11 * dl) * Math.cos(TAU * 4.2 * dl);
        g.font = `${DW} ${ws}px "${DF}"`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.letterSpacing = `${S.display.ls * ws}px`;
        const drawWord = (s, a) => {
          g.save(); g.globalAlpha = a; g.translate(cx, wordY); g.scale(s, s);
          g.fillStyle = S.ink; g.fillText(text, 0, capH / 2); g.restore();
        };
        const echo = 1 - seg(dl, 0, 0.12);
        if (echo > 0 && dl > -0.06) for (const k of [2, 1]) drawWord(sc * (1 + 0.08 * k * echo), 0.12 * echo / k);
        drawWord(sc, ease.outCubic(seg(t, tW, tW + 0.07)));
        g.letterSpacing = '0px';
      }
      g.globalAlpha = 1;
    },
  };
}
