// Split screen: the footage itself shrinks into a card, phrases fill the other half.
// It starts and ends at exactly full frame, so it morphs out of and back into the real video.
import { el, Card, stage } from '../src/util.js';
import { KineticText } from '../src/text.js';
import { bigLines } from './cutaways.js';
import { Stroke, wave, star4 } from '../src/paint.js';
import { faceTools, textWidth, ease, seg, lerp } from '../src/kit.js';

export function pip(ctx) {
  const { style: S, content: C, d, assets } = ctx, W = stage.W, H = stage.H;
  const D = { family: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 };
  const F = faceTools(ctx);
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', background: S.bg, overflow: 'hidden' });
  const paint = el('svg', root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 15 }, { viewBox: `0 0 ${W} ${H}` });
  const card = new Card(root, null, { z: 5 });
  const top = (C.layout || 'top') === 'top';
  const lines = C.lines?.length ? C.lines : ['Phrase'];
  const { size, wrapped } = bigLines(lines, D, 150, 920, 2);
  const at = lines.map((_, i) => 0.36 + i * Math.max(0.3, (d - 0.86) / lines.length));
  const ty = top ? H * 0.78 : H * 0.24;
  const tx = new KineticText(root, [...wrapped.map((text, i) => ({ at: at[i], text, dur: 0.32 })), { at: d - 0.34, text: '', dur: 0.2 }],
    { family: D.family, weight: D.weight, size, ls: D.ls, lh: 1.0, color: S.ink, accent: S.accent, y: ty - (wrapped[0].split('\n').length - 1) * size * 0.5 + size * 0.32, z: 20 });
  const lastLine = wrapped[wrapped.length - 1].split('\n');
  const lastW = textWidth(lastLine[lastLine.length - 1], size, D.family, D.weight) + lastLine[lastLine.length - 1].length * D.ls * size;
  const lb = { x0: W / 2 - lastW / 2, x1: W / 2 + lastW / 2, y: ty + (lastLine.length - 1) * size * 0.5 + size * 0.32 };
  const ul = new Stroke(paint, wave(lb.x0, lb.y + size * 0.2, lb.x1, lb.y + size * 0.15, { amp: 7, waves: 1 }), { width: Math.max(10, size * 0.09), color: S.paint });
  const tw = new Stroke(paint, star4(W * 0.86, top ? H * 0.6 : H * 0.42, 44), { width: 10, color: S.paint, smooth: false, taperIn: 0.02, taperOut: 0.05 });
  const fx = F.avg ? F.avg.cx / W : 0.5, fy = F.avg ? F.avg.cy / H : 0.4;
  const R = { cx: W / 2, cy: top ? H * 0.31 : H * 0.69, w: W * 0.86, h: H * 0.5 };
  return {
    footage: true,
    frame(t) {
      root.style.display = t < 0 || t > d ? 'none' : '';
      const img = assets.footage(t);
      if (img) card.setImage(img, fx, fy, false);
      const p = ease.inOutQuart(seg(t, 0, 0.36)) * (1 - ease.inOutQuart(seg(t, d - 0.36, d)));
      card.set({ cx: lerp(W / 2, R.cx, p), cy: lerp(H / 2, R.cy, p), w: lerp(W, R.w, p), h: lerp(H, R.h, p), r: lerp(0, 44, p), shadow: p * 0.7, fx, fy });
      tx.frame(t);
      const o = 1 - seg(t, d - 0.4, d - 0.25);
      ul.draw(ease.inOutCubic(seg(t, at[lines.length - 1] + 0.25, at[lines.length - 1] + 0.5)), o);
      tw.draw(ease.outCubic(seg(t, 0.5, 0.68)), o);
    },
  };
}
