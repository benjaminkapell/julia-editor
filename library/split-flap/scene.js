// Split-flap departure board: every tile clatters through letters and lands on the word, left to right.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, ease, seg, clamp } from '/engine/src/kit.js';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789€$%';

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const text = (ctx.content.text || 'BERLIN').toUpperCase().slice(0, 10);
  const n = text.length, gap = 14;
  const tw = Math.min(150, (960 - gap * (n - 1)) / n), th = tw * 1.42;
  const x0 = W / 2 - (n * tw + (n - 1) * gap) / 2;
  // board + underline + label must sit inside the TikTok-safe height; in a half, centre the group there
  const safe = ctx.region?.safeH ?? H * 0.86, groupH = th + (ctx.content.label ? 150 : 50);
  let y0 = H * 0.46 - th / 2;
  if (y0 + groupH > safe - 40) y0 = Math.max(20, (safe - groupH) / 2);
  const tileBg = S.ink, glyph = S.bg;
  const fs = th * 0.74, fd = 0.055; // flip duration
  const font = `${S.display.weight} ${fs}px "${S.display.font}"`;
  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', perspective: '1400px', zIndex: 10 });

  const half = (parent, top) => {
    const box = el('div', parent, { position: 'absolute', left: '0', top: top ? '0' : th / 2 + 'px', width: tw + 'px', height: th / 2 + 'px', overflow: 'hidden', background: tileBg,
      borderRadius: top ? `${tw * 0.12}px ${tw * 0.12}px 0 0` : `0 0 ${tw * 0.12}px ${tw * 0.12}px`, transformOrigin: top ? '50% 100%' : '50% 0%', backfaceVisibility: 'hidden' });
    const g = el('div', box, { position: 'absolute', left: '0', top: top ? '0' : -th / 2 + 'px', width: tw + 'px', height: th + 'px', lineHeight: th + 'px', textAlign: 'center', font, color: glyph, letterSpacing: '0' });
    const shade = el('div', box, { position: 'absolute', inset: '0', background: '#000', opacity: 0 });
    return { box, g, shade };
  };
  const tiles = [...text].map((ch, i) => {
    const t = el('div', board, { position: 'absolute', left: x0 + i * (tw + gap) + 'px', top: y0 + 'px', width: tw + 'px', height: th + 'px' });
    const parts = { topNext: half(t, true), botCur: half(t, false), flapTop: half(t, true), flapBot: half(t, false) };
    el('div', t, { position: 'absolute', left: '0', top: th / 2 - 1.5 + 'px', width: tw + 'px', height: '3px', background: S.bg, opacity: 0.9, zIndex: 5 });
    // letters it passes through before landing (seeded, so every render matches)
    const k = ch === ' ' ? 0 : 7 + Math.floor(rand(i * 13 + n) * 6) + i;
    const seq = Array.from({ length: k }, (_, j) => CHARS[Math.floor(rand(i * 97 + j * 31) * CHARS.length)]);
    seq.push(ch);
    return { t, ...parts, seq, start: 0.28 + i * 0.045, i };
  });
  const set = (h, c) => { if (h.g.textContent !== c) h.g.textContent = c; };
  const label = ctx.content.label ? new KineticText(shell.panel, [{ at: 0, text: ctx.content.label, dur: 0.4 }], {
    family: S.body.font, weight: S.body.weight, size: 52, ls: S.body.ls, color: S.muted, y: y0 + th + 120, z: 20, stagger: 0.01 }) : null;
  const ul = new Stroke(shell.paint, wave(x0 + 10, y0 + th + 34, x0 + n * (tw + gap) - gap - 10, y0 + th + 28, { amp: 6, waves: 1.3 }), { width: 16, color: S.paint, taperOut: 0.3 });
  const settle = tiles.length ? tiles[tiles.length - 1].start + (tiles[tiles.length - 1].seq.length - 1) * fd : 0.5;

  return {
    sounds: [{ t: Math.max(0.3, tiles[0].start), s: 'tick' }, { t: Math.min(Math.max(settle, 0.6), d - 0.4), s: 'click' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // board pops in slightly larger and settles
      const pop = ease.outBack(seg(t, 0.1, 0.45), 1.4);
      board.style.transform = `translateY(${(1 - clamp(pop)) * 40}px) scale(${0.94 + 0.06 * pop})`;
      board.style.opacity = clamp(seg(t, 0.1, 0.25));
      for (const T of tiles) {
        const last = T.seq.length - 1;
        const x = (t - T.start) / fd;
        const k = Math.max(0, Math.min(last, Math.floor(x)));
        const f = x < 0 || k >= last ? 1 : x - k;
        const cur = T.seq[k], next = T.seq[Math.min(last, k + 1)];
        if (f >= 1) {
          set(T.topNext, cur); set(T.botCur, cur);
          T.flapTop.box.style.display = 'none'; T.flapBot.box.style.display = 'none';
          T.topNext.shade.style.opacity = 0;
          continue;
        }
        set(T.topNext, next); set(T.botCur, cur); set(T.flapTop, cur); set(T.flapBot, next);
        // first half: the top flap falls; second half: the bottom flap lands
        T.flapTop.box.style.display = f < 0.5 ? '' : 'none';
        T.flapBot.box.style.display = f >= 0.5 ? '' : 'none';
        const a = f < 0.5 ? ease.inCubic(f / 0.5) * 90 : (1 - ease.outCubic((f - 0.5) / 0.5)) * -90;
        T.flapTop.box.style.transform = `rotateX(${-a}deg)`;
        T.flapBot.box.style.transform = `rotateX(${-a}deg)`;
        T.flapTop.shade.style.opacity = f < 0.5 ? (a / 90) * 0.35 : 0;
        T.flapBot.shade.style.opacity = f >= 0.5 ? (-a / 90) * 0.35 : 0;
        T.topNext.shade.style.opacity = f < 0.5 ? (1 - a / 90) * 0.25 : 0;
      }
      label?.frame(t - settle - 0.05);
      ul.draw(ease.inOutCubic(seg(t, settle + 0.05, settle + 0.32)));
    },
  };
}
