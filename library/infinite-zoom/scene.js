// Infinite zoom: nested rounded frames, one word each. The camera dives through every window
// into the next (exponential, self-similar, a slight corkscrew) until the last word lands
// full screen; then a window opens in it and the push carries straight back into the footage.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { ease, seg, clamp, spring } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0.5;
  const n = parseInt(hex.slice(1), 16);
  return [16, 8, 0].reduce((a, sh, i) => {
    const c = ((n >> sh) & 255) / 255;
    return a + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rot = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const herm = (s, p0, p1, m0, m1) => {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * p1 + (s3 - s2) * m1;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const given = (ctx.content.lines || []).map(s => String(s).trim()).filter(Boolean).slice(0, 5);
  const words = given.length ? given : ['Desk', 'Laptop', 'Code', 'Idea'];
  const N = words.length;

  // geometry: every frame holds the next one at 1/R scale, tilted by TH, all converging on F
  const R = 2.2, TH = -5 * Math.PI / 180, LR = Math.log(R);
  const F = [W / 2, H * 0.7];
  const off = rot([0, (H / 2 - F[1]) / R], TH);
  const win = [F[0] + off[0], F[1] + off[1]];        // centre of the inner window, frame coords
  const winTop = win[1] - H / (2 * R);
  const rad = W * 0.06;

  // colours: outermost is the page, the innermost (the payoff) is the accent
  const cycle = [S.accent, S.ink, S.accent2];
  const fills = words.map((_, k) => (k === 0 ? S.bg : cycle[(N - 1 - k) % 3]));
  for (let k = 1; k < N; k++) {
    if (fills[k].toLowerCase() !== fills[k - 1].toLowerCase()) continue;
    const next = fills[k + 1]?.toLowerCase();
    fills[k] = [S.bg, S.ink, S.accent, S.accent2, S.muted].find(c => c.toLowerCase() !== fills[k - 1].toLowerCase() && c.toLowerCase() !== next);
  }
  const inkOn = fill => {
    if (fill.toLowerCase() === S.accent.toLowerCase()) return S.onBand;  // the look's own pairing
    const opts = [S.bg, S.ink, S.onBand];
    return opts.find(c => contrast(c, fill) >= 4.5) || opts.sort((a, b) => contrast(b, fill) - contrast(a, fill))[0];
  };
  const dark = lum(S.bg) < 0.2;

  const font = S.display.font, wt = S.display.weight, ls = S.display.ls ?? -0.03, dsc = S.display.scale || 1;
  mctx.font = `${wt} 100px "${font}"`;
  const fm = mctx.measureText('H'), capFrac = fm.actualBoundingBoxAscent / 100;
  const fa = fm.fontBoundingBoxAscent / 100, fd = fm.fontBoundingBoxDescent / 100;

  const panel = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden' });
  const box = (z, extra = {}) => el('div', panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '0 0', zIndex: z, ...extra });
  const frames = words.map((w, k) => {
    const last = k === N - 1, fill = fills[k];
    const card = box(k * 2 + 1, {
      background: fill, borderRadius: rad + 'px',
      boxShadow: `0 ${H * 0.014}px ${H * 0.045}px rgba(0,0,0,${dark ? 0.55 : 0.2}), 0 ${H * 0.002}px ${H * 0.006}px rgba(0,0,0,${dark ? 0.4 : 0.1})`,
    });
    // the payoff word is centred and huge; the others sit above their window
    const size = last
      ? fitSize([w], font, wt, W * 0.84, Math.min(H * 0.36, W * 0.42) * dsc, ls)
      : fitSize([w], font, wt, W * 0.84, Math.min(winTop * 0.5, W * 0.3) * dsc, ls);
    const cy = last ? H * 0.5 : winTop * 0.5;
    const base = cy + (capFrac * size) / 2;                       // optical centre on cap height
    const top = base - ((size - (fa + fd) * size) / 2 + fa * size);
    const layer = box(k * 2 + 2, { pointerEvents: 'none' });
    const txt = el('div', layer, {
      position: 'absolute', left: (ls * size) / 2 + 'px', top: top + 'px', width: W + 'px', textAlign: 'center', whiteSpace: 'nowrap',
      fontFamily: `"${font}"`, fontWeight: wt, fontSize: size + 'px', lineHeight: size + 'px', letterSpacing: ls + 'em', color: inkOn(fill),
    });
    txt.textContent = w;
    return { card, layer, last };
  });

  // camera depth u: u = k means frame k fills the screen. Keyframes with Hermite velocities give a
  // continuous push that breathes: it slows on each word, surges between, and lands with a settle.
  const exitDur = clamp(d * 0.13, 0.24, 0.36), hold = clamp(d * 0.25, 0.6, 0.9);
  const tX = d - exitDur, tLand = tX - hold;
  const U0 = 3.2, tA = N > 1 ? clamp(tLand * 0.21, 0.18, 0.3) : tLand;
  const uRest = N - 1 + Math.log(1.045) / LR;                    // a hair past full so no corners show
  const uOver = uRest + 0.075;
  const weights = Array.from({ length: N - 1 }, (_, i) => (i === N - 2 ? 1.35 : 1));
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const vDip = N > 1 ? (0.35 * (N - 1)) / (tLand - tA) : 0;
  const keys = [{ t: 0, u: -U0, v: (1.5 * U0) / tA }];
  if (N > 1) {
    keys.push({ t: tA, u: 0, v: vDip });
    let acc = 0;
    for (let i = 0; i < N - 1; i++) {
      acc += weights[i];
      keys.push({ t: tA + ((tLand - tA) * acc) / wsum, u: i + 1, v: vDip });
    }
  } else keys.push({ t: tLand, u: 0, v: 0 });
  const lastKey = keys[keys.length - 1];
  lastKey.u = uOver; lastKey.v = 0;

  const camAt = t => {
    let u;
    if (t <= 0) u = -U0;
    else if (t < tLand) {
      let i = 0;
      while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
      const a = keys[i], b = keys[i + 1], dt = b.t - a.t;
      u = herm((t - a.t) / dt, a.u, b.u, a.v * dt, b.v * dt);
    } else u = uRest + (uOver - uRest) * (1 - spring(t - tLand, 1.7, 0.8)) + 0.05 * Math.min(t - tLand, hold); // never fully stops
    return u + (N + 0.3 - uRest) * ease.inCubic(seg(t, tX, d));
  };

  // the exit: a window opens in the last frame (where the next one would sit) and the push goes through it
  const holePath = g => {
    const hw = (W / R / 2) * g, hh = (H / R / 2) * g, r = Math.min((rad / R) * g, hw, hh);
    const P = (x, y) => { const p = rot([x, y], TH); return `${(win[0] + p[0]).toFixed(1)} ${(win[1] + p[1]).toFixed(1)}`; };
    const A = (x, y) => `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${P(x, y)}`;
    return `M0 0H${W}V${H}H0Z M${P(-hw + r, -hh)} L${P(hw - r, -hh)} ${A(hw, -hh + r)} L${P(hw, hh - r)} ${A(hw - r, hh)} L${P(-hw + r, hh)} ${A(-hw, hh - r)} L${P(-hw, -hh + r)} ${A(-hw + r, -hh)}Z`;
  };

  const place = (node, s, phi) => {
    const a = s * Math.cos(phi), b = s * Math.sin(phi);
    node.style.transform = `matrix(${a}, ${b}, ${-b}, ${a}, ${F[0] - (a * F[0] - b * F[1])}, ${F[1] - (b * F[0] + a * F[1])})`;
  };

  return {
    sounds: [{ t: Math.max(0.3, (keys[keys.length - 2].t + tLand) / 2), s: 'swipe-zoom' }], // lib/sfx.mjs
    frame(t) {
      const on = t >= 0 && t < d;
      panel.style.display = on ? '' : 'none';
      if (!on) return;
      const u = camAt(t);
      const e = 1 / 240, rate = (Math.abs(camAt(t + e) - camAt(t - e)) / (2 * e)) * LR; // log-zoom per second
      const blur = clamp((rate - 1.1) * 1.8, 0, 8);
      panel.style.filter = blur > 0.3 ? `blur(${blur.toFixed(2)}px)` : 'none';
      panel.style.opacity = clamp(t / 0.05);
      const exiting = t >= tX;
      const g = ease.outCubic(seg(t, tX, tX + exitDur * 0.55));
      frames.forEach((fr, k) => {
        const s = Math.pow(R, u - k), phi = TH * (k - u);
        // hide frames buried two levels behind the camera, specks, and parents once the window opens
        const vis = s > 0.004 && u < k + 2 && !(exiting && !fr.last);
        fr.card.style.display = vis ? '' : 'none';
        fr.layer.style.display = vis ? '' : 'none';
        if (!vis) return;
        place(fr.card, s, phi);
        // words float slightly in front of their frame: a touch of parallax depth
        // on the way out the payoff word rushes up past the camera, clearing the opening window
        place(fr.layer, s * Math.pow(clamp(s, 0.25, 4), 0.15) * (fr.last ? 1 + 2.4 * g : 1), phi);
        if (fr.last) fr.card.style.clipPath = g > 0.001 ? `path(evenodd, "${holePath(g)}")` : 'none';
      });
    },
  };
}
