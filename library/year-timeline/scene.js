// Timeline slam: the camera rides a ruler line; each year slams up onto its tick with a spring flip,
// the line kicks under the impact like a taut string, the caption rises beneath, the last year gets circled.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Stroke, loop } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const FALLBACK = ['2019: First idea', '2022: First customer', '2026: Launch'];
// "2019: Started", "2019 – Started" or just "Today"
const parse = s => {
  const m = String(s).match(/^\s*(.+?)\s*(?::|\s[–—-]\s)\s*(.*)$/);
  return m ? { year: m[1].trim(), cap: m[2].trim() } : { year: String(s).trim(), cap: '' };
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  let raw = ctx.content.items;
  if (typeof raw === 'string') raw = raw.split('\n');
  raw = (raw || []).map(s => String(s || '').trim()).filter(Boolean);
  const items = (raw.length ? raw : FALLBACK).slice(0, 5).map(parse);
  const n = items.length;

  const u = clamp(H / 1920, 0.55, 1);
  const lw = 9 * u, tickLen = 40 * u, R = 18 * u;
  const safeH = ctx.region?.safeH ?? H * 0.86, capMax0 = Math.min(86, H * 0.09);
  // in a short half the line rises so the captions stay clear of TikTok's bottom overlay
  const Ly = Math.min(H * 0.565, safeH - tickLen - capMax0 * 2 - 64 * u), SP = W * 0.96;
  const df = S.display.font, dw = S.display.weight, dls = S.display.ls ?? -0.03;
  const bf = S.body.font, bw = S.body.weight, bls = S.body.ls ?? 0;
  const yMax = Math.min(420, H * 0.27) * (S.display.scale || 1);
  const capMax = capMax0;

  // timing: first slam, then even beats, and the last year gets the longest hold
  const T0 = 0.38, exitAt = d - 0.22;
  let gap = n > 1 ? clamp((exitAt - Math.max(0.8, Math.min(1.3, (exitAt - T0) * 0.36)) - T0) / (n - 1), 0.34, 0.95) : 0;
  if (n > 1 && exitAt - (T0 + gap * (n - 1)) < 0.5) gap = Math.max(0.24, (exitAt - 0.5 - T0) / (n - 1));
  const T = items.map((_, i) => T0 + i * gap), TL = T[n - 1];
  // whip pan between years: the next one is already flipping up as the camera lands on it
  const tr = Math.min(0.3, gap * 0.62), arrive = 0.12;
  // time from release until the flip first hits upright
  const FHZ = 3.2, FZ = 0.45;
  let impDt = 0; while (spring(impDt, FHZ, FZ) < 1 && impDt < 0.5) impDt += 0.002;

  const cam = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${Ly}px` });
  const svg = (z) => el('svg', cam, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: z }, { viewBox: `0 0 ${W} ${H}` });
  const lineSvg = svg(2);
  // faint year gridlines shoot out of the ruler as the line passes them
  const gridPath = el('path', lineSvg, {}, { fill: 'none', stroke: S.ink, 'stroke-opacity': 0.09, 'stroke-width': (2.5 * u).toFixed(1) });
  const ticksPath = el('path', lineSvg, {}, { fill: 'none', stroke: S.muted, 'stroke-width': (lw * 0.6).toFixed(1), 'stroke-linecap': 'round' });
  const linePath = el('path', lineSvg, {}, { fill: 'none', stroke: S.ink, 'stroke-width': lw.toFixed(1), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const nodes = items.map(() => el('circle', lineSvg, {}, { r: 0, fill: S.bg, stroke: S.ink, 'stroke-width': (lw * 0.85).toFixed(1) }));
  const headDot = el('circle', lineSvg, {}, { r: 0, fill: S.accent });
  const paintSvg = svg(20);

  const g2 = document.createElement('canvas').getContext('2d');
  const rows = items.map((it, i) => {
    const size = fitSize([it.year], df, dw, W * (i === n - 1 ? 0.72 : 0.78), yMax, dls); // the last one leaves room for its circle
    g2.font = `${dw} ${size}px "${df}"`;
    const m = g2.measureText(it.year);
    const base = (size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    const capH = m.actualBoundingBoxAscent, inkDesc = Math.max(0, m.actualBoundingBoxDescent);
    const w = textWidth(it.year, size, df, dw) + (it.year.length - 1) * dls * size;
    const lift = size * 0.1 + inkDesc + R; // glyph bottom sits this far above the line
    const root = el('div', cam, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', zIndex: 10, transformOrigin: '0 0', willChange: 'transform' });
    const persp = el('div', root, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', perspective: 1300 * u + 'px', perspectiveOrigin: `0px ${-lift - capH / 2}px` });
    const yr = el('div', persp, { position: 'absolute', left: -W / 2 + (dls * size) / 2 + 'px', width: W + 'px', top: -(base + lift) + 'px', height: size + 'px', lineHeight: size + 'px',
      textAlign: 'center', whiteSpace: 'nowrap', fontFamily: `"${df}"`, fontWeight: dw, fontSize: size + 'px', letterSpacing: dls + 'em', color: S.ink,
      transformOrigin: `50% ${base + lift}px`, backfaceVisibility: 'hidden', willChange: 'transform' });
    yr.textContent = it.year;
    let capIn = null;
    if (it.cap) {
      const cs = fitSize([it.cap], bf, bw, W * 0.84, capMax, bls), lh = cs * 1.4;
      const wrap = el('div', root, { position: 'absolute', left: -W / 2 + 'px', width: W + 'px', top: tickLen + cs * 0.55 + 'px', height: lh + 'px', overflow: 'hidden' });
      capIn = el('div', wrap, { width: W + 'px', textAlign: 'center', whiteSpace: 'nowrap', fontFamily: `"${bf}"`, fontWeight: bw, fontSize: cs + 'px', letterSpacing: bls + 'em', lineHeight: lh + 'px', color: S.muted });
      capIn.textContent = it.cap;
    }
    const t0 = T[i] - (i ? Math.min(0.09, tr * 0.32) : 0.03);
    return { X: i * SP, root, yr, capIn, size, w, capH, lift, t0, imp: t0 + impDt };
  });

  // ruler ticks: one per year between dated stops, four otherwise
  const num = items.map(it => (/^\d{3,4}$/.test(it.year) ? +it.year : null));
  const sub = i => (n > 1 && num[i] != null && num[i + 1] != null ? clamp(Math.abs(num[i + 1] - num[i]), 1, 12) : 4);
  const ticks = [];
  for (let j = 1, k = sub(0); j <= 2 * k && j * SP / k < W; j++) ticks.push(-j * SP / k);
  for (let i = 0; i < n - 1; i++) for (let j = 1, k = sub(i); j < k; j++) ticks.push(rows[i].X + j * SP / k);
  for (let j = 1, k = sub(Math.max(0, n - 2)); j <= k; j++) ticks.push(rows[n - 1].X + j * SP / k);

  const camAt = t => { let c = 0; for (let i = 1; i < n; i++) c += SP * ease.inOutQuart(seg(t, T[i] - tr, T[i] + arrive)); return c; };
  // the line's leading edge: draws in to the first tick, creeps ahead after each slam, races to the next stop
  const headAt = t => {
    let h = -W * 0.8 * (1 - ease.outCubic(seg(t, 0.04, T0 - 0.04)));
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const creep = SP * (last ? 0.24 : 0.14) * ease.outCubic(seg(t, T[i] + 0.06, T[i] + (last ? 0.8 : 0.5)));
      if (last) { h += creep; break; }
      const race = ease.inOutCubic(seg(t, T[i + 1] - tr - 0.1, T[i + 1] - 0.08));
      h += creep * (1 - race) + SP * race;
    }
    return h;
  };

  // last year: a painted loop around it
  const L = rows[n - 1];
  const rx = Math.min(W / 2 - 66, L.w / 2 + 52 * u), ry = L.capH / 2 + 78 * u;
  const circle = new Stroke(paintSvg, loop(W / 2, Ly - L.lift - L.capH / 2, rx, ry, { turns: 1.14, start: -2.5, seed: 3, jitter: 0.035, tilt: -0.07 }),
    { width: Math.max(10, L.size * 0.05), color: S.paint, taperIn: 0.05, taperOut: 0.18, wobble: 0.08 });

  const A = 26 * u, sig = 170 * u, w0 = 2 * Math.PI * 4.2;
  return {
    sounds: rows.reduce((a, r) => (a.length && r.imp - a[a.length - 1].t < 0.25 ? a : [...a, { t: r.imp, s: 'tick' }]), []), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const cx = camAt(t), vel = (camAt(t + 0.008) - camAt(t - 0.008)) / 0.016;
      const head = headAt(t), sx = X => W / 2 + X - cx;
      // impacts press the line down, then it rings out
      const dip = x => {
        let y = 0;
        for (const r of rows) {
          const k = t - r.imp;
          if (k > 0 && k < 1.4) y += A * Math.exp(-k * 6.5) * Math.sin(k * w0) * Math.exp(-(((x - sx(r.X)) / sig) ** 2));
        }
        return y;
      };
      // slow push-in while the last year holds
      cam.style.transform = `scale(${1 + 0.045 * ease.outCubic(seg(t, TL + 0.1, d))})`;

      const hx = sx(head), x1 = Math.min(W + 30, hx);
      let p = '';
      if (x1 > -30) for (let x = -30; ; x += 12) { const xx = Math.min(x, x1); p += (p ? 'L' : 'M') + xx.toFixed(1) + ' ' + (Ly + dip(xx)).toFixed(1); if (xx >= x1) break; }
      linePath.setAttribute('d', p);
      let tp = '', gp = '';
      for (const X of ticks) {
        const x = sx(X), grow = clamp((head - X) / (60 * u));
        if (grow <= 0 || x < -20 || x > W + 20) continue;
        const y = Ly + dip(x);
        tp += `M${x.toFixed(1)} ${(y + lw).toFixed(1)}L${x.toFixed(1)} ${(y + lw + tickLen * ease.outCubic(grow)).toFixed(1)}`;
      }
      ticksPath.setAttribute('d', tp);
      for (const X of [...ticks, ...rows.map(r => r.X)]) {
        const x = sx(X), g = ease.outCubic(clamp((head - X) / (420 * u)));
        if (g <= 0 || x < -10 || x > W + 10) continue;
        gp += `M${x.toFixed(1)} ${(Ly - g * Ly).toFixed(1)}L${x.toFixed(1)} ${(Ly + g * (H - Ly)).toFixed(1)}`;
      }
      gridPath.setAttribute('d', gp);
      headDot.setAttribute('cx', hx.toFixed(1)); headDot.setAttribute('cy', (Ly + dip(hx)).toFixed(1));
      headDot.setAttribute('r', hx > -20 && hx < W + 20 ? (R * 0.72).toFixed(1) : 0);

      rows.forEach((r, i) => {
        const x = sx(r.X), k = t - r.imp;
        const appear = ease.outBack(clamp((head - r.X) / (70 * u) + 1), 2.4);
        const nd = nodes[i];
        nd.setAttribute('cx', x.toFixed(1)); nd.setAttribute('cy', (Ly + dip(x)).toFixed(1));
        nd.setAttribute('r', Math.max(0, R * appear * (1 + (k > 0 ? 0.55 * Math.exp(-k * 11) : 0))).toFixed(1));
        nd.setAttribute('fill', k > 0 ? S.accent : S.bg);

        const dt = t - r.t0, on = dt > 0 && x > -W && x < 2 * W;
        r.root.style.display = on ? '' : 'none';
        if (!on) return;
        // previous stops recede: smaller and quieter as they slide out left
        const past = ease.outCubic(clamp((cx - r.X) / SP));
        const skew = clamp(-vel / SP * 1.3, -12, 12);
        r.root.style.transform = `translate(${x.toFixed(1)}px, ${(Ly + dip(x) * 0.6).toFixed(1)}px) skewX(${skew.toFixed(2)}deg) scale(${lerp(1, 0.5, past).toFixed(4)})`;
        r.root.style.opacity = lerp(1, 0.4, past);
        r.yr.style.transform = `rotateX(${(-90 * (1 - spring(dt, FHZ, FZ))).toFixed(2)}deg)`;
        r.yr.style.opacity = clamp(dt * 30);
        if (r.capIn) r.capIn.style.transform = `translateY(${((1 - ease.outQuart(seg(t, r.imp - 0.02, r.imp + 0.32))) * 105).toFixed(1)}%)`;
      });
      circle.draw(ease.inOutCubic(seg(t, L.imp + 0.22, L.imp + 0.66)));
    },
  };
}
