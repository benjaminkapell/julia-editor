// Career path: a transit-map route draws from stop to stop while the camera rides its head;
// the highlighted stop fills green, rings out, and the camera settles on it.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const parse = line => {
  const s = String(line || '').trim();
  let m = s.match(/^(.+?)\s*[·|•]\s*(.+)$/);
  if (m) return { year: m[1].trim(), name: m[2].trim() };
  m = s.match(/^(\d{4}(?:\s*[–-]\s*\d{2,4})?)\s*[–—:-]?\s+(.+)$/);
  if (m) return { year: m[1].trim(), name: m[2].trim() };
  return { year: '', name: s };
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = S.cond || S.display;
  const fallback = ['2010 · SC Paderborn', '2014 · RB Leipzig', '2020 · SSC Neapel', '2022 · Bochum'];
  const lines = (ctx.content.stops || []).map(s => String(s).trim()).filter(Boolean);
  const stops = (lines.length ? lines : fallback).slice(0, 5).map(parse);
  const n = stops.length;

  // which stop gets the ring: full line, name or year match, default last
  const want = String(ctx.content.highlight || '').trim().toLowerCase();
  let hi = n - 1;
  if (want) {
    const w = parse(want), tests = [
      s => `${s.year} · ${s.name}`.toLowerCase() === want,
      s => s.name.toLowerCase() === w.name.toLowerCase(),
      s => s.name.toLowerCase() === want || (s.year && s.year.toLowerCase() === want),
      s => s.name.toLowerCase().includes(w.name.toLowerCase()) || w.name.toLowerCase().includes(s.name.toLowerCase()),
    ];
    for (const f of tests) { const k = stops.findIndex(f); if (k >= 0) { hi = k; break; } }
  }

  // world layout: nodes zig-zag between two lanes, one stop every `g` px
  const base = Math.min(W, H * 0.9);
  const safe = (ctx.region && ctx.region.safeH) || H * 0.86, camY = safe * 0.5;
  // name size: in a short stage, keep ~3.8 name-heights between the focal stop and the TikTok line
  const nameTop = Math.min(clamp(base * 0.125, 76, 132), Math.max(60, (camY - 12) / 3.8));
  const xL = W * 0.17, xR = W * 0.83, r = clamp(base * 0.016, 12, 17);
  const off = r * 2 + 34;
  const avail = W - 96 - (xL + off);
  // one name size for the whole route (a very long name may shrink on its own)
  const nameMax = Math.max(nameTop * 0.74, fitSize(stops.map(s => s.name), S.display.font, S.display.weight, avail, nameTop, S.display.ls));
  // stop spacing: the stop after the focal one must still sit above the TikTok line
  const g = clamp(Math.min(Math.max(base * 0.4, H * 0.245), safe - camY - nameMax * 0.6 - 12), 200, 480);
  const nodes = stops.map((s, i) => {
    const left = i % 2 === 0;
    const size = Math.max(40, fitSize([s.name], S.display.font, S.display.weight, avail, nameMax, S.display.ls));
    const ySize = Math.round(nameMax * 0.74);
    const nameW = textWidth(s.name, size, S.display.font, S.display.weight) + s.name.length * S.display.ls * size;
    return { ...s, i, left, x: left ? xL : xR, y: i * g, size, ySize, nameW };
  });

  // timing: entrance, one slot per leg, then the hold on the highlight
  const T0 = 0.5, hold = clamp(d * 0.27, 0.7, 1.0), T1 = Math.max(T0 + 0.3, d - 0.22 - hold);
  const slot = n > 1 ? (T1 - T0) / (n - 1) : 0, draw = slot * 0.8;
  const legStart = i => T0 + i * slot;
  const arrive = i => (i === 0 ? 0.18 : legStart(i - 1) + draw);

  const world = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: '1px', transformOrigin: '0 0', zIndex: 10 });
  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: '1px', overflow: 'visible' });
  const lw = clamp(base * 0.0075, 5, 8);

  // legs: vertical out of a stop, a rounded run across, vertical into the next stop
  const legs = [];
  for (let i = 0; i < n - 1; i++) {
    const a = nodes[i], b = nodes[i + 1], m = a.y + g / 2, dir = Math.sign(b.x - a.x), R = Math.min(g * 0.2, 64);
    const dStr = `M${a.x} ${a.y + r}L${a.x} ${m - R}Q${a.x} ${m} ${a.x + dir * R} ${m}L${b.x - dir * R} ${m}Q${b.x} ${m} ${b.x} ${m + R}L${b.x} ${b.y - r}`;
    const ghost = el('path', svg, {}, { d: dStr, fill: 'none', stroke: S.ink, 'stroke-width': lw * 0.6, 'stroke-linecap': 'round', 'stroke-dasharray': `0 ${lw * 2.6}`, opacity: 0.32 });
    const line = el('path', svg, {}, { d: dStr, fill: 'none', stroke: S.ink, 'stroke-width': lw, 'stroke-linecap': 'round' });
    const len = line.getTotalLength();
    line.setAttribute('stroke-dasharray', `${len} ${len + 10}`);
    legs.push({ line, ghost, len });
  }
  const head = el('circle', svg, {}, { r: r * 0.72, fill: S.accent });

  // stops: node + label, grouped at the node so the highlight can scale about it
  const mask = (parent, h) => {
    const box = el('div', parent, { position: 'relative', overflow: 'hidden', height: h + 'px', paddingBottom: '0' });
    const inner = el('div', box, { whiteSpace: 'nowrap', willChange: 'transform' });
    return { box, inner };
  };
  for (const N of nodes) {
    N.g = el('div', world, { position: 'absolute', left: N.x + 'px', top: N.y + 'px', width: '0', height: '0', transformOrigin: '0 0' });
    N.rings = [0, 1].map(() => el('div', N.g, { position: 'absolute', borderRadius: '50%', border: `3px solid ${S.accent}`, boxSizing: 'border-box' }));
    N.halo = el('div', N.g, { position: 'absolute', borderRadius: '50%', border: `${Math.max(3, lw * 0.6)}px solid ${S.accent}`, boxSizing: 'border-box', width: r * 4.4 + 'px', height: r * 4.4 + 'px', left: -r * 2.2 + 'px', top: -r * 2.2 + 'px' });
    N.dot = el('div', N.g, { position: 'absolute', borderRadius: '50%', boxSizing: 'border-box', width: r * 2 + 'px', height: r * 2 + 'px', left: -r + 'px', top: -r + 'px', border: `${lw}px solid ${S.ink}`, background: S.bg });
    const yH = N.year ? N.ySize * 1.0 : 0, nH = N.size * 1.16;
    N.label = el('div', N.g, { position: 'absolute', top: -(yH + nH * 0.5 + N.size * 0.02) + 'px', [N.left ? 'left' : 'right']: off + 'px', textAlign: N.left ? 'left' : 'right', transformOrigin: N.left ? '0 50%' : '100% 50%' });
    if (N.year) {
      N.yr = mask(N.label, yH);
      Object.assign(N.yr.inner.style, { fontFamily: `"${C.font}"`, fontWeight: C.weight, fontSize: N.ySize + 'px', lineHeight: yH + 'px', letterSpacing: (C.ls ?? 0) + 0.02 + 'em', color: N.i === hi ? S.accent : S.muted });
      N.yr.inner.textContent = N.year;
    }
    N.nm = mask(N.label, nH);
    Object.assign(N.nm.inner.style, { fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: N.size + 'px', lineHeight: nH + 'px', letterSpacing: S.display.ls + 'em', color: S.ink });
    N.nm.inner.textContent = N.name;
  }

  // the line head: eased along each leg, parked on a stop between legs
  const headAt = t => {
    for (let i = n - 2; i >= 0; i--) {
      if (t >= legStart(i)) {
        const p = ease.inOutCubic(seg(t, legStart(i), legStart(i) + draw));
        return { i, p, pt: p >= 1 ? nodes[i + 1] : p <= 0 ? nodes[i] : legs[i].line.getPointAtLength(p * legs[i].len) };
      }
    }
    return { i: -1, p: 1, pt: nodes[0] };
  };
  // camera: follows the head (y on its own softer curve), then settles on the highlight
  const hiN = nodes[hi];
  const hiCx = hiN.left ? (hiN.x - r * 2 + hiN.x + off + hiN.nameW) / 2 : (hiN.x + r * 2 + hiN.x - off - hiN.nameW) / 2;
  const camAt = t => {
    let cy = nodes[0].y;
    for (let i = 0; i < n - 1; i++) cy += g * ease.inOutQuart(seg(t, legStart(i) - 0.03, legStart(i) + draw + 0.09));
    const h = headAt(t - 0.05).pt;
    const fx = W / 2 + (h.x - W / 2) * 0.06, fy = cy;
    const q = ease.inOutCubic(seg(t, T1 - 0.04, T1 + Math.min(0.55, hold * 0.62)));
    return { x: lerp(fx, lerp(W / 2, hiCx, 0.7), q), y: lerp(fy, hiN.y, q), s: 1 };
  };

  return {
    sounds: nodes.slice(1).filter(N => slot >= 0.25 || N.i === hi).map(N => ({ t: arrive(N.i), s: N.i === hi ? 'ding' : 'click' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const cam = camAt(t);
      world.style.transform = `translate(${W / 2 - cam.x * cam.s}px, ${camY - cam.y * cam.s}px) scale(${cam.s})`;

      // route
      const H0 = headAt(t);
      legs.forEach((L, i) => {
        const p = i < H0.i ? 1 : i === H0.i ? H0.p : 0;
        L.line.setAttribute('stroke-dashoffset', L.len * (1 - p));
        L.line.style.display = p > 0.001 ? '' : 'none';
        L.ghost.style.opacity = clamp(seg(t, 0.12, 0.4)) * 0.42;
      });
      const moving = H0.i >= 0 && H0.p > 0 && H0.p < 1;
      head.style.display = moving ? '' : 'none';
      if (moving) { head.setAttribute('cx', H0.pt.x); head.setAttribute('cy', H0.pt.y); }

      // stops
      const settle = seg(t, T1, T1 + 0.4);
      for (const N of nodes) {
        const ta = arrive(N.i), dt = t - ta, on = dt >= 0, isHi = N.i === hi;
        // node: a hollow ghost ahead of the head, pops solid on arrival
        const pop = on ? 0.55 + 0.45 * spring(dt, 3.4, 0.42) : 0.6 * clamp(seg(t, 0.15 + N.i * 0.04, 0.4 + N.i * 0.04));
        N.dot.style.transform = `scale(${pop})`;
        N.dot.style.background = on ? (isHi ? S.accent : S.ink) : S.bg;
        N.dot.style.borderColor = on ? (isHi ? S.accent : S.ink) : S.muted;
        // label: year then name rise through their masks
        const ry = ease.outQuart(seg(dt, 0.02, 0.4)), rn = ease.outQuart(seg(dt, 0.07, 0.47));
        if (N.yr) N.yr.inner.style.transform = `translateY(${(1 - ry) * 105}%)`;
        N.nm.inner.style.transform = `translateY(${(1 - rn) * 105}%)`;
        // passed stops step back; at the end everything but the highlight recedes
        const next = N.i < n - 1 ? arrive(N.i + 1) : 1e6;
        const back = isHi ? 0 : ease.outCubic(seg(t, next, next + 0.3));
        const fade = isHi ? 0 : ease.inOutCubic(settle);
        N.label.style.opacity = on ? 1 - back * 0.45 - fade * 0.3 : 0;
        N.label.style.transform = `scale(${1 - back * 0.1 - fade * 0.04})`;
        const grow = isHi ? 1 + 0.08 * ease.inOutCubic(settle) : 1;
        N.g.style.transform = `scale(${grow})`;
        // highlight: steady halo plus two ring pulses, on arrival and again as the camera settles
        if (isHi) {
          const hp = on ? spring(dt - 0.05, 3, 0.5) : 0;
          N.halo.style.transform = `scale(${hp})`;
          N.halo.style.opacity = on ? 1 : 0;
          const pulses = [ta + 0.04, ta + 0.18, Math.max(ta, T1) + 0.28, Math.max(ta, T1) + 0.42];
          N.rings.forEach((ring, k) => {
            const tk = [pulses[k], pulses[k + 2]].filter(p => t >= p).pop();
            const p = tk === undefined ? 1 : seg(t, tk, tk + 0.75);
            const R = r * lerp(2.2, 8, ease.outCubic(p));
            Object.assign(ring.style, { width: R * 2 + 'px', height: R * 2 + 'px', left: -R + 'px', top: -R + 'px', opacity: p >= 1 ? 0 : Math.pow(1 - p, 1.6), borderWidth: lerp(7, 1.5, p) + 'px' });
          });
        } else {
          N.halo.style.display = 'none';
          N.rings.forEach(ring => (ring.style.display = 'none'));
        }
      }
    },
  };
}
