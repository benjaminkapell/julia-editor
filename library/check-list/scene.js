// Checklist card: rows rise in, then each box takes a painted tick that flicks past its corner,
// the row goes ink-strong (or gets struck through), the bar fills and the count rolls up. Card pulses when done.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';

const mc = document.createElement('canvas').getContext('2d');
// px from the top of a line-height:1 box down to the baseline
const baseOff = (size, family, weight) => {
  mc.font = `${weight} ${size}px "${family}"`;
  const m = mc.measureText('Hg');
  return (size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
};
const tint = (c, p, over = 'transparent') => `color-mix(in srgb, ${c} ${p.toFixed(1)}%, ${over})`;
const lum = hex => {
  const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16);
  return ((n >> 16 & 255) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) / 255;
};

export default function create(ctx) {
  const S = ctx.style, C = ctx.content, W = stage.W, H = stage.H, d = ctx.d;
  // TikTok safe zone: keep the card above the bottom overlay, centred in what's left
  const SH = Math.min(H, ctx.region?.safeH || H * 0.86), CY = SH / 2;
  const D = { family: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 };
  const raw = Array.isArray(C.items) ? C.items : String(C.items || '').split('\n');
  const items = raw.map(s => String(s).trim()).filter(Boolean).slice(0, 5);
  if (!items.length) items.push('Plan it', 'Book it', 'Go');
  const n = items.length;
  // Inter-style display faces set word spaces tight: add a thin space so words stay apart
  const title = String(C.title || '').trim().replace(/ +/g, ' \u2009');
  const strike = C.done === 'strike';
  const WS = 0.07; // extra word spacing (em) for row text
  const wOf = (s, size, ws = 0) => textWidth(s, size, D.family, D.weight) + Math.max(0, s.length - 1) * D.ls * size + (s.split(' ').length - 1) * ws * size;

  // light looks: white card on a soft grey stage; dark looks: a lifted card on the stage colour
  const light = lum(S.bg) > 0.5;
  const shell = cutaway(ctx, { bg: light ? tint(S.ink, 5, S.bg) : S.bg });
  const cardBg = light ? S.bg : tint(S.ink, 9, S.bg);
  const hair = tint(S.ink, light ? 9 : 12);

  // ---- layout (card-local px) ----
  // half-screen (short stage): tighter vertical rhythm so the card scales down less and type stays big
  const tight = H < W * 1.3;
  const CW = 940, pad = tight ? 56 : 72, inner = CW - pad * 2;
  let y = pad;
  const ts = title ? Math.max(52, fitSize([title], D.family, D.weight, inner, 128 * D.k, D.ls)) : 0;
  const titleBase = y + ts * 0.8;
  if (title) y = titleBase + ts * 0.3 + (tight ? 14 : 26);
  // progress row: bar ━━━━━━━━── 2/4
  const cs = 70 * D.k, clh = cs * 1.2;
  const digW = Math.max(...Array.from({ length: n + 1 }, (_, i) => textWidth(String(i), cs, D.family, D.weight)));
  const tailW = wOf('/' + n, cs) + cs * 0.06;
  const cntW = digW + tailW;
  const cntBase = y + cs * 0.8;
  const barH = 14, barY = cntBase - cs * 0.36 - barH / 2;
  const barX = 0, barW = inner - cntW - 30;
  y = cntBase + cs * 0.2 + (tight ? 20 : 34);
  // rows
  const B = 96, textX = B + 44, avail = inner - textX - 8;
  let is = fitSize(items, D.family, D.weight, avail - 24, 104 * D.k, D.ls);
  let texts = items;
  if (is < 58 * D.k) { is = 58 * D.k; texts = items.map(s => wrap(s, is, D.family, D.weight, avail)); }
  const rows = texts.map(text => {
    const lines = text.split('\n'), rh = Math.max(tight ? 120 : 180, lines.length * is * 1.08 + (tight ? 26 : 76));
    const r = { text, lines, top: y, h: rh, cy: y + rh / 2 };
    y += rh;
    return r;
  });
  const CH = y + pad * 0.5;
  const fit = Math.min(1, (H * (tight ? 0.9 : 0.86)) / CH, (SH * (tight ? 0.95 : 0.92)) / CH);

  // ---- build ----
  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const card = el('div', group, {
    position: 'absolute', left: (W - CW) / 2 + 'px', top: CY - CH / 2 + 'px', width: CW + 'px', height: CH + 'px',
    borderRadius: '56px', background: cardBg, transformOrigin: '50% 50%', willChange: 'transform',
    boxShadow: light
      ? '0 60px 110px -40px rgba(0,0,0,.28), 0 14px 34px -10px rgba(0,0,0,.10)'
      : `0 60px 120px -30px rgba(0,0,0,.55), inset 0 0 0 2px ${tint(S.ink, 8)}`,
  });
  const ring = el('div', card, { position: 'absolute', border: `5px solid ${S.accent}`, pointerEvents: 'none', display: 'none' });
  const body = el('div', card, { position: 'absolute', left: pad + 'px', top: '0', width: inner + 'px', height: CH + 'px' });
  const paint = el('svg', body, { position: 'absolute', left: '0', top: '0', width: inner + 'px', height: CH + 'px', overflow: 'visible', zIndex: 6 }, { viewBox: `0 0 ${inner} ${CH}` });

  const tk = title ? new KineticText(body, [{ at: 0.12, text: title, dur: 0.5 }], {
    family: D.family, weight: D.weight, size: ts, ls: D.ls, color: S.ink, x: wOf(title, ts) / 2, y: titleBase, z: 5, stagger: 0.022, blur: 8,
  }) : null;

  const track = el('div', body, { position: 'absolute', left: barX + 'px', top: barY + 'px', width: barW + 'px', height: barH + 'px', borderRadius: barH + 'px', background: tint(S.ink, light ? 9 : 14), transformOrigin: '0 50%' });
  const fill = el('div', track, { position: 'absolute', left: '0', top: '0', height: barH + 'px', borderRadius: barH + 'px', background: S.accent });
  const cnt = el('div', body, { position: 'absolute', left: inner - cntW + 'px', top: cntBase - ((clh - cs) / 2 + baseOff(cs, D.family, D.weight)) + 'px', height: clh + 'px', display: 'flex', fontFamily: `"${D.family}"`, fontWeight: D.weight, fontSize: cs + 'px', lineHeight: clh + 'px', letterSpacing: D.ls + 'em', whiteSpace: 'pre' });
  const win = el('div', cnt, { position: 'relative', width: digW + 'px', height: clh + 'px', overflow: 'hidden' });
  const col = el('div', win, { position: 'absolute', left: '0', top: '0', width: digW + 'px', textAlign: 'center', color: S.ink });
  for (let i = 0; i <= n; i++) el('div', col, { height: clh + 'px' }).textContent = String(i);
  el('div', cnt, { color: S.muted, paddingLeft: cs * 0.06 + 'px' }).textContent = '/' + n;

  const lineOff = baseOff(is, D.family, D.weight);
  const R = rows.map((r, i) => {
    const sep = el('div', body, { position: 'absolute', left: '0', top: r.top - 1 + 'px', width: inner + 'px', height: '2px', background: hair, transformOrigin: '0 50%' });
    const box = el('div', body, { position: 'absolute', left: '0', top: r.cy - B / 2 + 'px', width: B + 'px', height: B + 'px', transformOrigin: '50% 50%' });
    const off = el('div', box, { position: 'absolute', inset: '0', borderRadius: B * 0.27 + 'px', border: `6px solid ${tint(S.ink, light ? 22 : 30)}`, boxSizing: 'border-box' });
    const on = el('div', box, { position: 'absolute', inset: '0', borderRadius: B * 0.27 + 'px', border: `6px solid ${S.ink}`, boxSizing: 'border-box', opacity: 0 });
    // text block: first baseline sits a little below the box centre so mixed-case words look centred on it
    const nl = r.lines.length, lh = is * 1.08;
    const firstBase = r.cy + is * 0.34 - ((nl - 1) * lh) / 2;
    const top = firstBase - lineOff - (lh - is) / 2;
    const mask = el('div', body, { position: 'absolute', left: textX + 'px', top: top - is * 0.2 + 'px', width: avail + is * 0.4 + 'px', height: nl * lh + is * 0.45 + 'px', overflow: 'hidden' });
    const txt = el('div', mask, {
      position: 'absolute', left: '0', top: is * 0.2 + 'px', whiteSpace: 'pre', fontFamily: `"${D.family}"`, fontWeight: D.weight,
      fontSize: is + 'px', lineHeight: lh + 'px', letterSpacing: D.ls + 'em', wordSpacing: WS + 'em', color: strike ? S.ink : S.muted,
    });
    txt.textContent = r.text;
    // painted tick: short arm inside the box, long arm flicks out past the top-right corner
    const bx = B / 2, by = r.cy;
    const tickPts = [[-0.27, -0.02], [-0.13, 0.13], [-0.02, 0.25], [0.22, -0.07], [0.46, -0.41], [0.7, -0.68]].map(([u, v]) => [bx + u * B, by + v * B]);
    const tick = new Stroke(paint, tickPts, { width: B * 0.19, color: S.paint, taperIn: 0.16, taperOut: 0.5, wobble: 0.05, seed: i + 2 });
    const strikes = strike ? r.lines.map((ln, j) => {
      const yy = firstBase + j * lh - is * 0.3, x1 = textX + wOf(ln, is, WS);
      return new Stroke(paint, wave(textX - 10, yy + 2, x1 + 12, yy - 3, { amp: 2.5, waves: 0.7, seed: i + j }), { width: Math.max(7, is * 0.085), color: S.paint, taperIn: 0.06, taperOut: 0.18, wobble: 0.04, seed: i });
    }) : [];
    return { ...r, sep, box, off, on, mask, txt, tick, strikes, nl };
  });

  // ---- timing (scaled for 2-4 s) ----
  const tr = clamp(d / 3, 0.72, 1.1);
  const rowAt = i => (0.21 + i * 0.075) * tr;
  const exitAt = d - 0.36;
  const hold = clamp(d * 0.22, 0.48, 0.75);
  const first = rowAt(n - 1) + 0.3 * tr;
  const last = Math.max(first + 0.16 * (n - 1), exitAt - hold);
  const gap = n > 1 ? Math.min(0.55, (last - first) / (n - 1)) : 0;
  const tickAt = i => first + i * gap;
  const done = tickAt(n - 1) + 0.24;

  return {
    sounds: Array.from({ length: n }, (_, i) => ({ t: tickAt(i), s: 'click' })).filter(c => c.t <= d - 0.3).reduce((a, c) => (a.length && c.t - a[a.length - 1].t < 0.25 ? a : [...a, c]), []), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // card: springs up from below with a small tilt, pulses once all rows are ticked, lifts away on exit
      const inn = spring(t - 0.04, 1.7, 0.62);
      const x = t - done;
      const pulse = 0.036 * (spring(x, 3, 0.42) - spring(x - 0.12, 3, 0.42));
      const out = ease.inCubic(seg(t, exitAt, d));
      group.style.transformOrigin = `${W / 2}px ${CY}px`;
      group.style.transform = `translateY(${-out * 300}px) scale(${fit})`;
      card.style.transform = `translateY(${(1 - inn) * 420}px) rotate(${(1 - clamp(inn)) * -3}deg) scale(${lerp(0.9, 1, inn) + pulse})`;
      card.style.opacity = clamp(seg(t, 0.04, 0.12));

      // completion ring breathes out from the card edge
      const q = seg(t, done, done + 0.6);
      if (q > 0 && q < 1) {
        const g = 8 + 70 * ease.outCubic(q);
        Object.assign(ring.style, { display: '', inset: -g + 'px', borderRadius: 56 + g + 'px', opacity: (1 - q) * (1 - q) * 0.9 });
      } else ring.style.display = 'none';

      tk?.frame(t);

      // header: bar track draws in, counter rises
      const hb = ease.outQuart(seg(t, 0.2 * tr, 0.62 * tr));
      track.style.transform = `scaleX(${hb})`;
      const hc = ease.outQuart(seg(t, 0.26 * tr, 0.6 * tr));
      cnt.style.opacity = clamp(hc * 1.5);
      cnt.style.transform = `translateY(${(1 - hc) * 40}px)`;
      let prog = 0, roll = 0;
      for (let i = 0; i < n; i++) { prog += spring(t - tickAt(i) - 0.12, 2.4, 0.66); roll += spring(t - tickAt(i) - 0.06, 4.6, 0.8); }
      const f = clamp(prog / n, 0, 1.015);
      fill.style.width = barW * f + 'px';
      fill.style.display = f > 0.004 ? '' : 'none';
      col.style.transform = `translateY(${-clamp(roll, 0, n + 0.15) * clh}px)`;
      col.style.color = tint(S.accent, 100 * ease.outCubic(seg(t, done - 0.05, done + 0.2)), S.ink);

      R.forEach((r, i) => {
        const a = rowAt(i);
        r.sep.style.transform = `scaleX(${ease.outQuart(seg(t, a - 0.06, a + 0.4))})`;
        r.sep.style.opacity = i ? 1 : clamp(seg(t, a - 0.06, a + 0.1));
        // box: pops in; on tick it dips, then springs back with a little overshoot
        const T = tickAt(i);
        const pop = clamp(ease.outBack(seg(t, a, a + 0.36), 2), 0, 1.2);
        const press = t < T ? 1 - 0.13 * ease.inOutCubic(seg(t, T - 0.09, T)) : 0.87 + 0.13 * spring(t - T, 3.4, 0.32);
        r.box.style.transform = `scale(${pop * press})`;
        r.on.style.opacity = ease.outCubic(seg(t, T, T + 0.1));
        r.tick.draw(ease.inOutCubic(seg(t, T, T + 0.24)));
        // text rises out of its mask, then goes ink-strong (or muted + struck) with a small nudge
        const e = ease.outQuart(seg(t, a + 0.04, a + 0.46));
        const c = ease.outCubic(seg(t, T + 0.08, T + 0.3));
        const nudge = 14 * (spring(t - T - 0.06, 2.6, 0.55) - spring(t - T - 0.2, 2.6, 0.55));
        r.txt.style.transform = `translate(${nudge}px, ${(1 - e) * (r.nl * is * 1.3)}px)`;
        r.txt.style.color = strike ? tint(S.muted, 100 * c, S.ink) : tint(S.ink, 100 * c, S.muted);
        r.strikes.forEach((s, j) => s.draw(ease.inOutCubic(seg(t, T + 0.12 + j * 0.08, T + 0.36 + j * 0.08))));
      });
    },
  };
}
