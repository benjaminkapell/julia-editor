// Full-screen cutaways. Each template: (ctx) => ({ frame(t) }), t = seconds into the moment.
import { el, Card, stage } from '../src/util.js';
import { KineticText, fitSize } from '../src/text.js';
import { Stroke, loop, wave, check, star4 } from '../src/paint.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp, spring } from '../src/kit.js';

const disp = S => ({ family: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 });
const body = S => ({ family: S.body.font, weight: S.body.weight, ls: S.body.ls });

export function wrap(text, size, family, weight, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean), out = [];
  let line = '';
  for (const w of words) {
    const tryL = line ? line + ' ' + w : w;
    if (line && textWidth(tryL, size, family, weight) > maxW) { out.push(line); line = w; } else line = tryL;
  }
  if (line) out.push(line);
  return out.join('\n');
}

// wrap every phrase at a big size; shrink only if a single word is still too wide
export function bigLines(lines, D, maxSize = 200, maxW = 900, maxLines = 3) {
  let size = maxSize * D.k;
  for (let i = 0; i < 12; i++) {
    const wrapped = lines.map(l => wrap(l, size, D.family, D.weight, maxW));
    const ok = wrapped.every(w => w.split('\n').length <= maxLines && w.split('\n').every(x => textWidth(x, size, D.family, D.weight) <= maxW + 4));
    if (ok) return { size, wrapped };
    size *= 0.9;
  }
  return { size, wrapped: lines };
}
// a stable pick per moment, so the same moment always looks the same
export const variant = (id, n) => [...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % n;

// spread n keys over the moment, leaving room for the in/out transitions
const beats = (n, d, a = 0.14, b = 0.42) => Array.from({ length: n }, (_, i) => a + (i * Math.max(0.28, d - a - b)) / Math.max(1, n));

export function statement(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S);
  // three looks: plain, full accent background, marker band behind the key word
  const v = variant(ctx.id, 3);
  const bg = v === 1 ? S.accent : S.bg, ink = v === 1 ? S.onBand : S.ink, mark = v === 1 ? S.onBand : S.paint;
  const cut = cutaway(ctx, { bg });
  const lines = C.lines?.length ? C.lines : ['Say it'];
  const { size, wrapped } = bigLines(lines, D, 196);
  const lh = 1.0;
  const at = beats(lines.length, d);
  const nl = w => w.split('\n').length;
  const keys = wrapped.map((text, i) => ({ at: at[i], text, dur: Math.min(0.38, (at[1] ?? d) - at[0]) * 0.9 }));
  const yFor = n => H / 2 - ((n - 1) * size * lh) / 2 + size * 0.34;
  const tx = new KineticText(cut.panel, keys, { family: D.family, weight: D.weight, size, ls: D.ls, lh, color: ink, accent: v === 1 ? S.onBand : S.accent, y: yFor(nl(wrapped[0])), z: 20 });
  // find the accent word's box in the last phrase (any line)
  const k = wrapped.length - 1, last = wrapped[k].split('\n'), ln = last.length;
  const word = (C.accent || last[ln - 1].split(' ').slice(-1)[0]).replace(/[.,!?]$/, '');
  let li = last.findIndex(l => l.toLowerCase().includes(word.toLowerCase())); if (li < 0) li = ln - 1;
  const lineTxt = last[li], ci = Math.max(0, lineTxt.toLowerCase().lastIndexOf(word.toLowerCase()));
  const lw = textWidth(lineTxt, size, D.family, D.weight) + lineTxt.length * D.ls * size;
  const x0 = W / 2 - lw / 2 + textWidth(lineTxt.slice(0, ci), size, D.family, D.weight) + ci * D.ls * size;
  const x1 = x0 + textWidth(word, size, D.family, D.weight) + word.length * D.ls * size;
  const yb = yFor(ln) + li * size * lh;
  const ul = v === 2
    ? new Stroke(cut.paint, [[x0 - size * 0.12, yb - size * 0.3], [x1 + size * 0.12, yb - size * 0.34]], { width: size * 0.95, color: S.band, taperIn: 0.02, taperOut: 0.05, wobble: 0.03 })
    : new Stroke(cut.paint, wave(x0 - 8, yb + size * 0.17, x1 + 8, yb + size * 0.13, { amp: size * 0.035, waves: 1.1 }), { width: Math.max(12, size * 0.1), color: mark, taperOut: 0.3 });
  if (v === 2) {
    cut.paint.style.zIndex = 5;
    // character index of the word inside the last phrase (newlines are not chars in the layout)
    const before = last.slice(0, li).reduce((a, l) => a + l.length, 0) + ci;
    tx.o.charColor = (kk, i) => (kk === k && i >= before && i < before + word.length && t0 >= at[k] + 0.3 ? S.onBand : null);
  }
  let t0 = 0;
  const sp = new Stroke(cut.paint, star4(Math.min(W - 70, x1 + size * 0.35), yb - size * 1.05, size * 0.2), { width: Math.max(6, size * 0.045), color: mark, smooth: false, taperIn: 0.02, taperOut: 0.05 });
  return {
    sounds: at.slice(1).filter(t => t >= 0.3 && t <= d - 0.3).map(t => ({ t, s: 'click-soft' })), // lib/sfx.mjs (assets/sfx/GUIDE.md)
    frame(t) {
      t0 = t;
      cut.frame(t, d);
      const n = nl(wrapped[keys.reduce((a, kk, i) => (t >= kk.at ? i : a), 0)]);
      const n0 = nl(wrapped[Math.max(0, keys.reduce((a, kk, i) => (t >= kk.at ? i : a), 0) - 1)]);
      const ki = keys.reduce((a, kk, i) => (t >= kk.at ? i : a), 0);
      const pm = ease.inOutQuart(seg(t, keys[ki].at, keys[ki].at + keys[ki].dur));
      const dy = lerp(yFor(ki > 0 ? n0 : n), yFor(n), pm) - yFor(nl(wrapped[0]));
      const zoom = 1 + t * 0.012;
      tx.frame(t, { dy, scale: zoom, dx: (tx.o.x - W / 2) * (zoom - 1) });
      ul.draw(ease.inOutCubic(seg(t, at[k] + 0.22, at[k] + 0.48)));
      sp.draw(ease.outCubic(seg(t, at[k] + 0.45, at[k] + 0.62)));
    },
  };
}

export function number(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S), B = body(S);
  const cut = cutaway(ctx);
  const val = C.value || '0';
  const size = Math.min(380 * D.k, (880 / Math.max(1, textWidth(val, 100, D.family, D.weight))) * 100);
  const odo = new Odometer(cut.panel, val, { size, family: D.family, weight: D.weight, color: S.ink, ls: D.ls, z: 20 });
  const y = H * 0.48 + size * 0.3;
  const label = new KineticText(cut.panel, C.label ? [{ at: 0.42, text: wrap(C.label, 60, B.family, B.weight, 880) }] : [],
    { family: B.family, weight: B.weight, size: 60, ls: B.ls, lh: 1.15, color: S.muted, y: y + size * 0.42 + 40, z: 20, stagger: 0.008 });
  const ring = new Stroke(cut.paint, loop(W / 2, y - size * 0.34, odo.w * 0.6 + 40, size * 0.66, { turns: 1.12, start: -2.5, seed: 4 }), { width: Math.max(12, size * 0.06), color: S.paint });
  return {
    sounds: [{ t: 0.08 + Math.min(1.1, d * 0.55), s: 'pop-dry' }].filter(c => c.t <= d - 0.3), // lib/sfx.mjs (assets/sfx/GUIDE.md)
    frame(t) {
      cut.frame(t, d);
      const pop = spring(t - 0.06, 2.4, 0.55);
      odo.frame(seg(t, 0.08, 0.08 + Math.min(1.1, d * 0.55)), W / 2, y, { scale: lerp(0.7, 1, clamp(pop)) * (1 + (pop - clamp(pop)) * 0.3), opacity: clamp(t * 10) });
      label.frame(t);
      ring.draw(ease.inOutCubic(seg(t, d * 0.55, d * 0.55 + 0.32)));
    },
  };
}

export function list(ctx) {
  const { style: S, content: C, d } = ctx, H = stage.H, D = disp(S);
  const cut = cutaway(ctx);
  const items = C.items?.length ? C.items : ['one', 'two', 'three'];
  const lead = C.lead ? C.lead.trim() + ' ' : '';
  const phrases = items.map(it => lead + it.replace(/\.$/, '') + '.');
  const size = fitSize(phrases, D.family, D.weight, 940, 230 * D.k, D.ls);
  const at = beats(phrases.length, d, 0.12, 0.36);
  const tx = new KineticText(cut.panel, phrases.map((text, i) => ({ at: at[i], text, dur: 0.24 })), { family: D.family, weight: D.weight, size, ls: D.ls, color: S.ink, accent: S.accent, y: H / 2 + size * 0.32, z: 20, stagger: 0.012 });
  const marks = items.map((it, i) => {
    const b = tx.subBox(i, it.replace(/\.$/, ''));
    if (C.mark === 'cross') return [new Stroke(cut.paint, wave(b.x0 - 14, b.y - size * 0.3, b.x1 + 14, b.y - size * 0.36, { amp: 6, waves: 0.8, seed: i }), { width: Math.max(10, size * 0.085), color: S.paint, taperIn: 0.08 })];
    if (C.mark === 'check') return [new Stroke(cut.paint, check(b.x1 + size * 0.5, b.y - size * 0.42, size * 0.7), { width: Math.max(10, size * 0.09), color: S.paint, taperIn: 0.1 })];
    return [];
  });
  return {
    sounds: at.filter(t => t >= 0.3 && t <= d - 0.3).map(t => ({ t, s: 'click' })), // lib/sfx.mjs (assets/sfx/GUIDE.md)
    frame(t) {
      cut.frame(t, d); tx.frame(t);
      marks.forEach((ms, i) => {
        const end = at[i + 1] ?? d;
        ms.forEach(m => m.draw(ease.outCubic(seg(t, at[i] + 0.16, at[i] + 0.3)), t < end ? 1 : 0));
      });
    },
  };
}

export function cards(ctx) {
  const { style: S, content: C, d, assets } = ctx, W = stage.W, H = stage.H, D = disp(S);
  const cut = cutaway(ctx);
  const imgs = (C.stills?.length ? C.stills : [ctx.start, ctx.start + d / 2]).map(t => assets.still(t)).filter(Boolean);
  const SLOTS = [[0.31, 0.34, 0.46, -7], [0.7, 0.39, 0.42, 6], [0.38, 0.62, 0.48, 4], [0.72, 0.66, 0.4, -5]];
  const cs = imgs.map((img, i) => ({ card: new Card(cut.panel, img, { z: 5 + i }), slot: SLOTS[i % 4], i }));
  const hero = cs[cs.length - 1];
  const capText = C.caption || '';
  const cap = capText ? new KineticText(cut.panel, [{ at: d * 0.45, text: capText, dur: 0.36 }], { family: D.family, weight: D.weight, size: fitSize([capText], D.family, D.weight, 920, 130 * D.k, D.ls), ls: D.ls, color: S.ink, accent: S.accent, y: H * 0.9, z: 30 }) : null;
  const tw = new Stroke(cut.paint, star4(W * 0.86, H * 0.17, 60), { width: 12, color: S.paint, smooth: false, taperIn: 0.02, taperOut: 0.05 });
  return {
    sounds: capText && d * 0.45 >= 0.3 ? [{ t: d * 0.45, s: 'pop-soft' }] : [], // lib/sfx.mjs (assets/sfx/GUIDE.md)
    frame(t) {
      cut.frame(t, d);
      const grow = ease.inOutQuart(seg(t, d * 0.42, d * 0.42 + 0.42));
      cs.forEach(({ card, slot, i }) => {
        const k = ease.outBack(seg(t, 0.1 + i * 0.09, 0.42 + i * 0.09), 1.5);
        const cw = W * slot[2], ch = cw * 1.28;
        let st = { cx: W * slot[0], cy: H * slot[1] - t * 12 * (i % 2 ? 1 : -1), w: cw * k, h: ch * k, r: 30, rot: slot[3], shadow: 0.8, zoom: 1.08 - t * 0.02 };
        if (card === hero.card) st = { ...st, cx: lerp(st.cx, W / 2, grow), cy: lerp(st.cy, H * 0.46, grow), w: lerp(st.w, W * 0.84, grow), h: lerp(st.h, H * 0.66, grow), rot: lerp(slot[3], 0, grow), r: lerp(30, 40, grow) };
        else st.opacity = 1 - grow * 0.15;
        card.set(st);
      });
      cap?.frame(t);
      tw.draw(ease.outCubic(seg(t, 0.5, 0.7)));
    },
  };
}

export function compare(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S), B = body(S);
  const cut = cutaway(ctx);
  const half = el('div', cut.panel, { position: 'absolute', left: '0', top: H / 2 + 'px', width: W + 'px', height: H / 2 + 'px', background: S.accent, zIndex: 8 });
  const ts = 140 * D.k;
  const mk = (title, text, y, color, sub, at) => [
    new KineticText(cut.panel, title ? [{ at, text: title }] : [], { family: D.family, weight: D.weight, size: fitSize([title || ' '], D.family, D.weight, 900, ts, D.ls), ls: D.ls, color, y, z: 20 }),
    new KineticText(cut.panel, text ? [{ at: at + 0.12, text: wrap(text, 58, B.family, B.weight, 860) }] : [], { family: B.family, weight: B.weight, size: 58, lh: 1.18, ls: B.ls, color: sub, y: y + 110, z: 20, stagger: 0.006 }),
  ];
  const onAcc = S.onBand;
  const top = mk(C.leftTitle || 'Before', C.leftText, H * 0.2, S.ink, S.muted, 0.14);
  const bot = mk(C.rightTitle || 'After', C.rightText, H * 0.7, onAcc, onAcc, d * 0.42 + 0.1);
  const tb = top[0].subBox(0, ''), bb = bot[0].subBox(0, '');
  const cross = [
    new Stroke(cut.paint, [[tb.x0 - 20, tb.y - ts * 0.7], [tb.x1 + 20, tb.y + ts * 0.05]], { width: 22, color: S.paint, taperIn: 0.1 }),
    new Stroke(cut.paint, [[tb.x1 + 20, tb.y - ts * 0.72], [tb.x0 - 20, tb.y + ts * 0.08]], { width: 22, color: S.paint, taperIn: 0.1 }),
  ];
  const ok = new Stroke(cut.paint, check(bb.x1 + 90, bb.y - ts * 0.38, 120), { width: 24, color: onAcc, taperIn: 0.1 });
  return {
    sounds: [{ t: d * 0.42 + 0.1, s: 'impact' }], // lib/sfx.mjs (assets/sfx/GUIDE.md)
    frame(t) {
      cut.frame(t, d);
      const up = ease.inOutQuart(seg(t, d * 0.42 - 0.1, d * 0.42 + 0.22));
      half.style.transform = `translateY(${(1 - up) * H / 2}px)`;
      top.forEach(x => x.frame(t)); bot.forEach(x => x.frame(t, { dy: (1 - up) * H / 2 }));
      cross[0].draw(ease.outCubic(seg(t, d * 0.3, d * 0.3 + 0.12))); cross[1].draw(ease.outCubic(seg(t, d * 0.3 + 0.1, d * 0.3 + 0.22)));
      ok.draw(ease.outCubic(seg(t, d * 0.72, d * 0.72 + 0.2)));
    },
  };
}

export function endcard(ctx) {
  const { style: S, content: C, d, assets } = ctx, W = stage.W, H = stage.H, D = disp(S), B = body(S);
  const cut = cutaway(ctx, { outDur: 0.001 });
  const logo = S.logo && assets.logo ? el('img', cut.panel, { position: 'absolute', left: '0', top: '0', height: '300px', zIndex: 10 }, { src: assets.logo.src }) : null;
  const title = C.title || 'Thanks';
  const ts = fitSize([title], D.family, D.weight, 900, 190 * D.k, D.ls);
  const ty = logo ? H * 0.6 : H * 0.5;
  const tt = new KineticText(cut.panel, [{ at: logo ? 0.3 : 0.12, text: title, dur: 0.45 }], { family: D.family, weight: D.weight, size: ts, ls: D.ls, color: S.ink, accent: S.accent, y: ty, z: 20, stagger: 0.025 });
  const st = new KineticText(cut.panel, C.subtitle ? [{ at: 0.5, text: C.subtitle, dur: 0.45 }] : [], { family: B.family, weight: B.weight, size: 54, ls: B.ls, color: S.muted, y: ty + 110, z: 20, stagger: 0.01 });
  const tb = tt.subBox(0, '');
  const ul = logo ? null : new Stroke(cut.paint, wave(tb.x0, ty + ts * 0.2, tb.x1, ty + ts * 0.15, { amp: 8, waves: 1 }), { width: Math.max(12, ts * 0.09), color: S.paint });
  return {
    frame(t) {
      cut.frame(t, d + 1);
      if (logo) {
        const s = spring(t - 0.08, 2.4, 0.5);
        const lw = 300 * (assets.logo.naturalWidth / assets.logo.naturalHeight);
        logo.style.transform = `translate(${W / 2 - lw / 2}px, ${H * 0.38 - 150}px) scale(${Math.max(0, s)})`;
        logo.style.transformOrigin = '50% 50%';
      }
      tt.frame(t); st.frame(t);
      ul?.draw(ease.inOutCubic(seg(t, 0.55, 0.85)));
    },
  };
}

// A real photo, full screen (Ben, 2026-10-22, after Lucas' Hanning edit): calm instead of a motion graphic. It fades in
// and out (0.2 s) and pushes in slowly; a face sits where a face sits in a close-up. Captions and the logo stay on top
// (the render puts photos under the captions, lib/render.mjs; the preview too, engine/src/scene.js).
export function photo(ctx) {
  const { d, assets } = ctx, W = stage.W, H = stage.H;
  const ph = assets.photo?.('image'), img = ph?.img || assets.image('image');
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden', background: '#000' });
  let pic = null;
  if (img) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const k = Math.max(W / iw, H / ih), w = iw * k, h = ih * k;
    const f = ph?.face, fx = f ? f.x + f.w / 2 : 0.5, fy = f ? f.y + f.h / 2 : 0.42;
    const left = clamp(W / 2 - fx * w, W - w, 0), top = clamp(H * 0.36 - fy * h, H - h, 0);
    pic = img.cloneNode();
    Object.assign(pic.style, { position: 'absolute', left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px', display: 'block',
      transformOrigin: `${fx * w}px ${fy * h}px`, willChange: 'transform' });
    root.appendChild(pic);
  }
  return {
    sounds: [], // lib/sfx.mjs: a photo comes in quietly
    frame(t) {
      root.style.opacity = img ? clamp(t / 0.2) * (1 - clamp((t - (d - 0.2)) / 0.2)) : 0;
      if (pic) pic.style.transform = `scale(${1 + 0.06 * clamp(t / d)})`;
    },
  };
}

// Real footage from elsewhere (Ben, 2026-11-01: "echtes B-Roll, unten links klein die Quelle"; he takes responsibility
// for the rights). Short muted cuts, full screen under the captions like a photo; the frames are cut and cropped to
// 9:16 beforehand (lib/footage.mjs) and preloaded by the scene, so every rendered frame is exact.
export function footage(ctx) {
  const { d, content: C, assets } = ctx, W = stage.W, H = stage.H;
  const frames = assets.frames?.() || [];
  const fps = Number(C.fps) || 25;
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden', background: '#000' });
  const canvas = el('canvas', root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '50% 45%' }, { width: W, height: H });
  const g = canvas.getContext('2d');
  // the source, small, bottom left inside TikTok's safe zone
  const credit = C.credit ? el('div', root, { position: 'absolute', left: '75px', top: H * 0.715 + 'px', font: '600 26px "Inter", sans-serif', color: 'rgba(255,255,255,.92)',
    textShadow: '0 1px 6px rgba(0,0,0,.8)', letterSpacing: '.01em' }) : null;
  if (credit) credit.textContent = C.credit;
  let drawn = -1;
  return {
    sounds: [],
    frame(t) {
      root.style.opacity = frames.length ? clamp(t / 0.12) * (1 - clamp((t - (d - 0.12)) / 0.12)) : 0;
      const k = clamp(Math.floor(t * fps), 0, frames.length - 1);
      if (frames.length && k !== drawn) { g.drawImage(frames[k], 0, 0, W, H); drawn = k; }
      canvas.style.transform = `scale(${1 + 0.04 * clamp(t / d)})`;
    },
  };
}
