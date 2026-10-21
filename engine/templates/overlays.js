// Transparent overlays: they sit on the footage and keep clear of the face.
import { el, stage } from '../src/util.js';
import { KineticText, fitSize } from '../src/text.js';
import { Stroke, loop, wave, sparkle } from '../src/paint.js';
import { Odometer, band, faceTools, shadow, ease, seg, lerp, clamp, spring } from '../src/kit.js';

const disp = S => ({ family: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 });
function layer(ctx) {
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px' });
  const paint = el('svg', root, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${stage.W} ${stage.H}` });
  return { root, paint };
}
// last 0.2 s: everything wipes away
const outP = (t, d) => ease.inCubic(seg(t, d - 0.2, d));

export function keyword(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx), z = F.zone();
  const text = C.text || 'Keyword';
  const size = fitSize([text], D.family, D.weight, 860, 150 * D.k, D.ls);
  const y = z.y + size * 0.35;
  const tx = new KineticText(L.root, [{ at: 0.1, text, dur: 0.3 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.onBand, x: W / 2, y, z: 10, stagger: 0.016 });
  const b = tx.subBox(0, '');
  const bd = band(L.paint, b.x0, b.x1, y - size * 0.34, size, S.band, 3);
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      bd.draw(ease.outQuart(seg(t, 0, 0.22)), 1, outP(t, d));
      tx.frame(t);
    },
  };
}

export function highlight(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx);
  const g = el('g', L.paint);
  const f0 = F.at(0) || { w: 300, h: 300, cx: W / 2, cy: H * 0.4 };
  const ring = new Stroke(g, loop(0, 0, f0.w * 0.85, f0.h * 0.95, { turns: 1.12, start: -2.3, seed: 5 }), { width: 18, color: S.paint });
  const avg = F.avg || { cx: f0.cx, cy: f0.cy, bottom: f0.cy + f0.h / 2, top: f0.cy - f0.h / 2 };
  const below = avg.cy < H * 0.55;
  const label = C.label || 'me';
  const size = fitSize([label], D.family, D.weight, 600, 110 * D.k, D.ls);
  const lx = clamp(avg.cx + (avg.cx < W / 2 ? 170 : -170), 320, W - 320);
  const ly = below ? Math.min(H * 0.85, avg.bottom + f0.h * 0.95 + size) : Math.max(H * 0.12 + size, avg.top - f0.h * 0.95);
  const tx = new KineticText(L.root, [{ at: 0.3, text: label, dur: 0.28 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.onBand, x: lx, y: ly, z: 10 });
  const b = tx.subBox(0, '');
  const bd = band(L.paint, b.x0, b.x1, ly - size * 0.34, size, S.band, 7);
  // arrow from the label towards the ring
  const ax0 = lx, ay0 = below ? ly - size * 1.05 : ly + size * 0.45;
  const ax1 = lerp(ax0, avg.cx, 0.62), ay1 = below ? avg.bottom + f0.h * 0.2 : avg.top - f0.h * 0.2;
  const arrow = new Stroke(L.paint, [[ax0, ay0], [lerp(ax0, ax1, 0.5) + 40, lerp(ay0, ay1, 0.5)], [ax1, ay1]], { width: 14, color: S.paint, taperIn: 0.2 });
  const ang = Math.atan2(ay1 - lerp(ay0, ay1, 0.5), ax1 - lerp(ax0, ax1, 0.5) - 40);
  const head = [-0.6, 0.6].map(a => new Stroke(L.paint, [[ax1, ay1], [ax1 - Math.cos(ang + a) * 50, ay1 - Math.sin(ang + a) * 50]], { width: 12, color: S.paint, smooth: false, taperOut: 0.4 }));
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const f = F.at(t) || f0, o = 1 - outP(t, d);
      g.setAttribute('transform', `translate(${f.cx} ${f.cy})`);
      ring.draw(ease.inOutCubic(seg(t, 0, 0.36)), o);
      bd.draw(ease.outQuart(seg(t, 0.22, 0.4)), 1, outP(t, d));
      tx.frame(t);
      arrow.draw(ease.outCubic(seg(t, 0.38, 0.56)), o);
      head.forEach(h => h.draw(ease.outCubic(seg(t, 0.54, 0.62)), o));
    },
  };
}

export function counter(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx), z = F.zone();
  const val = C.value || '1';
  const card = el('div', L.root, { position: 'absolute', left: '0', top: '0', background: S.band, borderRadius: '44px', boxShadow: '0 24px 60px rgba(0,0,0,.25)', transformOrigin: '50% 50%' });
  const odo = new Odometer(card, val, { size: 150 * D.k, family: D.family, weight: D.weight, color: S.onBand, ls: D.ls });
  odo.root.style.position = 'relative';
  const lab = el('div', card, { fontFamily: `"${S.body.font}"`, fontWeight: 600, fontSize: '40px', color: S.onBand, opacity: 0.85, marginTop: '-6px', whiteSpace: 'nowrap', textAlign: 'center' });
  lab.textContent = C.label || '';
  Object.assign(card.style, { padding: '30px 52px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center' });
  const cx = (F.avg && F.avg.cx < W / 2) ? W * 0.68 : W * 0.32;
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const s = spring(t, 2.6, 0.5) * (1 - ease.inBack(seg(t, d - 0.22, d)));
      odo.frame(seg(t, 0.1, Math.min(d - 0.3, 1.2)), odo.w / 2, odo.lh * 0.78);
      odo.root.style.transform = 'none';
      const w = card.offsetWidth, h = card.offsetHeight;
      card.style.transform = `translate(${cx - w / 2}px, ${z.y - h / 2}px) rotate(-5deg) scale(${Math.max(0, s)})`;
    },
  };
}

export function title(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S);
  const L = layer(ctx);
  const text = C.text || 'Title';
  const size = fitSize([text], D.family, D.weight, 960, 120 * D.k, D.ls);
  // always at the top (Ben, 2026-10-21), just under the BTA logo when the clip has one
  const wm = ctx.layout?.wordmark;
  const y = wm ? (wm.y + wm.h) * H + H * 0.035 + size * 0.5 : H * 0.14 + size * 0.5;
  const tx = new KineticText(L.root, [{ at: 0.05, text, dur: 0.38 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.overlayInk, accent: S.accent, x: W / 2, y, z: 10, shadow, stagger: 0.014 });
  const b = tx.subBox(0, '');
  const sw = new Stroke(L.paint, wave(b.x0 + 10, y + size * 0.26, b.x1 - 10, y + size * 0.2, { amp: 10, waves: 1.2 }), { width: Math.max(10, size * 0.11), color: S.paint, taperOut: 0.35 });
  const sp = sparkle(b.x1 + 26, y - size * 0.8, 26, 3, -0.8, 0.9).map((p, i) => new Stroke(L.paint, p, { width: 10, color: S.paint, smooth: false, taperOut: 0.5, seed: i }));
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      tx.frame(t);
      const o = 1 - outP(t, d);
      sw.draw(ease.inOutCubic(seg(t, 0.3, 0.55)), o);
      sp.forEach((s, i) => s.draw(ease.outCubic(seg(t, 0.5 + i * 0.04, 0.62 + i * 0.04)), o));
    },
  };
}
