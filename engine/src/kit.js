// Building blocks shared by the templates.
import { el, clamp, lerp, seg, ease, spring, stage } from './util.js';
import { Stroke } from './paint.js';

const mctx = document.createElement('canvas').getContext('2d');

// Odometer: digits spin up to their value, everything else stays put.
export class Odometer {
  constructor(parent, text, { size = 300, family, weight = 800, color = '#111', ls = -0.04, z = 10 } = {}) {
    this.text = text; this.size = size;
    this.root = el('div', parent, { position: 'absolute', left: '0', top: '0', whiteSpace: 'nowrap', zIndex: z, fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px', color, lineHeight: '1', display: 'flex' });
    mctx.font = `${weight} ${size}px "${family}"`;
    this.lh = size * 1.12;
    this.cols = [];
    let w = 0;
    for (const ch of text) {
      const isD = /[0-9]/.test(ch);
      const cw = isD ? mctx.measureText('0').width : mctx.measureText(ch).width;
      const box = el('div', this.root, { position: 'relative', width: cw + ls * size + 'px', height: this.lh + 'px', overflow: isD ? 'hidden' : 'visible' });
      if (isD) {
        const inner = el('div', box, { position: 'absolute', left: '0', top: '0', width: cw + 'px', textAlign: 'center' });
        for (let k = 0; k < 30; k++) el('div', inner, { height: this.lh + 'px', lineHeight: this.lh + 'px' }).textContent = k % 10;
        this.cols.push({ inner, d: +ch, idx: this.cols.length });
      } else {
        el('div', box, { height: this.lh + 'px', lineHeight: this.lh + 'px', whiteSpace: 'pre' }).textContent = ch;
      }
      w += cw + ls * size;
    }
    this.w = w;
  }
  // p: 0..1 spin progress; place centred at (x, baseline-ish y)
  frame(p, x, y, { scale = 1, opacity = 1, rot = 0 } = {}) {
    const n = this.cols.length;
    for (const c of this.cols) {
      const local = ease.outQuart(clamp((p - (n - 1 - c.idx) * 0.06) / (1 - (n - 1) * 0.06 || 1)));
      const v = (c.d + 10 * (1 + (c.idx % 2))) * local;
      c.inner.style.transform = `translateY(${-v * this.lh}px)`;
    }
    const s = this.root.style;
    s.opacity = opacity;
    s.transformOrigin = '50% 50%';
    s.transform = `translate(${x - this.w / 2}px, ${y - this.lh * 0.78}px) rotate(${rot}deg) scale(${scale})`;
  }
}

// A wide marker stroke laid down behind a word.
export function band(svg, x0, x1, y, size, color, seed = 1) {
  const pad = size * 0.22;
  return new Stroke(svg, [[x0 - pad, y + size * 0.02], [(x0 + x1) / 2, y - size * 0.05], [x1 + pad, y - size * 0.02]],
    { width: size * 1.12, color, taperIn: 0.015, taperOut: 0.04, wobble: 0.04, seed });
}

export const textWidth = (t, size, family, weight) => { mctx.font = `${weight} ${size}px "${family}"`; return mctx.measureText(t).width; };

// Cutaway shell: a full-frame panel that circles in and slides out.
export function cutaway(ctx, { bg = ctx.style.bg, inDur = 0.26, outDur = 0.22 } = {}) {
  const panel = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px', overflow: 'hidden', background: bg });
  const paint = el('svg', panel, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px', zIndex: 15, overflow: 'visible' }, { viewBox: `0 0 ${stage.W} ${stage.H}` });
  return {
    panel, paint,
    frame(t, d, origin = [stage.W / 2, stage.H / 2]) {
      const pin = ease.outQuart(seg(t, 0, inDur)), pout = ease.inQuart(seg(t, d - outDur, d));
      const R = Math.hypot(stage.W, stage.H) * pin;
      panel.style.clipPath = pin >= 1 ? 'none' : `circle(${R}px at ${origin[0]}px ${origin[1]}px)`;
      panel.style.transform = `translateY(${-pout * stage.H}px)`;
      panel.style.display = t < 0 || t > d ? 'none' : '';
    },
  };
}

// Overlay helpers: where the face is, and where there is room.
export function faceTools(ctx) {
  const F = ctx.faces || [];
  const at = tl => {
    const t = ctx.start + tl;
    if (!F.length) return null;
    const i = clamp(Math.floor(t * ctx.faceFps), 0, F.length - 1), j = Math.min(F.length - 1, i + 1);
    const pick = r => (r.faces || []).slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const a = pick(F[i]) || pick(F[j]), b = pick(F[j]) || a;
    if (!a) return null;
    const f = clamp(t * ctx.faceFps - i);
    const box = ['x', 'y', 'w', 'h'].reduce((o, k) => (o[k] = lerp(a[k], b[k], f), o), {});
    return { x: box.x * stage.W, y: box.y * stage.H, w: box.w * stage.W, h: box.h * stage.H, cx: (box.x + box.w / 2) * stage.W, cy: (box.y + box.h / 2) * stage.H };
  };
  // average face over the moment, so placement doesn't jitter
  const avg = (() => {
    let n = 0, cy = 0, cx = 0, bot = 0, top = 0;
    for (let t = 0; t <= ctx.d; t += 0.25) { const f = at(t); if (f) { n++; cy += f.cy; cx += f.cx; bot += f.y + f.h; top += f.y; } }
    return n ? { cx: cx / n, cy: cy / n, bottom: bot / n, top: top / n } : null;
  })();
  // a free horizontal band for an overlay, `size` px tall: clear of every face during the moment,
  // the burned-in captions, the wordmark and any other on-screen text (hook box, subscribe pill)
  const zone = (size = stage.H * 0.12) => {
    const H = stage.H;
    const pref = !avg ? H * 0.74 : avg.cy < H * 0.55 ? clamp(avg.bottom + H * 0.2, H * 0.62, H * 0.8) : clamp(avg.top - H * 0.12, H * 0.16, H * 0.35);
    if (ctx.place && ctx.place !== 'full') return { y: pref, side: pref > H / 2 ? 'bottom' : 'top' };
    const hard = [], soft = [], fixed = [];
    const L = ctx.layout;
    // captions: where they are during this moment (engine clips move them per shot: on the seam in the split,
    // under the face in close-ups); otherwise the clip's one caption band
    const bands = (L?.captionBands || []).filter(b => b.s < ctx.start + ctx.d && b.e > ctx.start);
    if (bands.length) for (const b of bands) fixed.push([(b.y - 0.065) * H, (b.y + 0.065) * H]);
    else if (L?.caption) fixed.push([L.caption.top * H, L.caption.bottom * H]);
    if (L?.wordmark) fixed.push([(L.wordmark.y - 0.01) * H, (L.wordmark.y + L.wordmark.h + 0.01) * H]);
    hard.push(...fixed);
    for (let t = 0; t <= ctx.d; t += 0.25) {
      for (const f of (F[clamp(Math.floor((ctx.start + t) * ctx.faceFps), 0, F.length - 1)]?.faces || [])) if (f.h > 0.04) hard.push([(f.y - f.h * 0.15) * H, (f.y + f.h * 1.1) * H]);
    }
    for (const r of ctx.text || []) if (r.t >= ctx.start - 0.5 && r.t <= ctx.start + ctx.d + 0.5) for (const b of r.boxes || []) if (b.h > 0.015) soft.push([b.y * H, (b.y + b.h) * H]);
    const clear = (y, list) => list.every(([a, b]) => y + size / 2 + 12 < a || y - size / 2 - 12 > b);
    // Ben's choice per graphic (Top / Middle / Bottom): the free spot in that third nearest its centre, or its centre
    const third = { top: [0.08, 0.38, 0.17], middle: [0.36, 0.64, 0.5], bottom: [0.6, 0.85, 0.76] }[ctx.pos];
    const lo = Math.max(H * 0.08, H * (third ? third[0] : 0)) + size / 2, hi = Math.min(H * 0.85, H * (third ? third[1] : 1)) - size / 2;
    const want = third ? H * third[2] : pref;
    let best = null;
    // nothing free next to the faces (a close-up: face in the middle, captions below, the logo on top): then the
    // forehead / hair, under the logo, rather than over the mouth or eyes; never the captions or the logo
    const tries = [[[...hard, ...soft], want], [hard, want], [fixed, third ? want : H * 0.2]];
    for (const [list, aim] of tries) {
      // stay above TikTok's own caption/music overlay at the bottom of the screen
      for (let y = lo; y <= hi; y += H * 0.005) if (clear(y, list) && (best === null || Math.abs(y - aim) < Math.abs(best - aim))) best = y;
      if (best !== null) break;
    }
    const y = best ?? want;
    return { y, side: y > H / 2 ? 'bottom' : 'top' };
  };
  return { at, avg, zone };
}

export const shadow = '0 6px 34px rgba(0,0,0,.32), 0 2px 6px rgba(0,0,0,.18)';
export { spring, ease, seg, lerp, clamp };
