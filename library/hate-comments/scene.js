// Hate comments: unbranded comment cards pile in like a wave of messages, the key line slams in front,
// one green stroke crosses it out, the pile gets swept off and the answer lands.
// Adapted from HyperFrames block x-post (Apache-2.0, HeyGen): card anatomy, slide-in pacing, like-count beat.
import { el, stage } from '/engine/src/util.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';

const HANDLES = [['@steuerzahler_at', 'vor 2 Std.'], ['@kommentar1987', 'vor 5 Std.'], ['@realtalk.wien', 'vor 1 Tag'], ['@segelfan_88', 'vor 3 Std.'], ['@anonym_4021', 'vor 8 Min.']];
const LIKES = [1204, 386, 2931, 97, 614];
// where the back cards settle: x as share of W, y as share of the free vertical spread, rotation in degrees
const SLOTS = [{ x: -0.055, y: -0.5, r: -6.5 }, { x: 0.065, y: 0.5, r: 5 }, { x: 0.05, y: -0.2, r: 3.5 }, { x: -0.05, y: 0.24, r: -4 }];
const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const mix = (S, p) => `color-mix(in srgb, ${S.ink} ${p}%, ${S.bg})`;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const lines = (ctx.content.comments || []).map(s => String(s).trim()).filter(Boolean);
  const comments = (lines.length ? lines : ['Du bist eine Verschwendung von Steuergeld', 'Hör endlich auf', 'Peinlich für Österreich']).slice(0, 5).map(s => s.slice(0, 60));
  const answer = String(ctx.content.answer || '').trim();
  const safe = ctx.region?.safeH ?? H * 0.86;
  const u = clamp(safe / 640, 0.85, 1);
  const cy = Math.min(H * 0.46, safe * 0.52);
  const B = S.body, D = S.display;

  // ---- card builder: everything positioned from computed numbers, so the strike knows where the text is
  const pile = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const build = (text, i, key) => {
    const cw = Math.min(W - 80, (key ? 960 : 860) * u), pad = 42 * u, a = 74 * u;
    const fam = key ? D.font : B.font, wgt = key ? D.weight : B.weight;
    // largest size that wraps into maxL lines; the key line may take 3 lines if that makes it much bigger and still fits
    const fit = maxL => { let f = (key ? 88 : 56) * u, w; for (let k = 0; k < 14; k++) { w = wrap(text, f, fam, wgt, cw - 2 * pad).split('\n'); if (w.length <= maxL) break; f *= 0.94; } return [f, w]; };
    let [fs, wrapped] = fit(2);
    if (key) { const [f3, w3] = fit(3); if (f3 > fs * 1.18 && w3.length * f3 * 1.08 + 240 * u < safe - 50) [fs, wrapped] = [f3, w3]; }
    const lh = fs * (key ? 1.08 : 1.14), textH = wrapped.length * lh, ty = pad + a + 24 * u;
    const fy = ty + textH + 26 * u, ch = fy + 38 * u + pad * 0.9;
    const root = el('div', pile, { position: 'absolute', left: '0', top: '0', width: cw + 'px', height: ch + 'px', borderRadius: 30 * u + 'px', background: mix(S, key ? 10 : 8),
      border: `${key ? 2.5 : 2}px solid ${mix(S, key ? 26 : 15)}`, boxSizing: 'border-box', boxShadow: '0 30px 70px rgba(0,0,0,.34), 0 4px 12px rgba(0,0,0,.16)',
      transformOrigin: '50% 50%', willChange: 'transform', zIndex: key ? 20 : 10 - i });
    const av = el('div', root, { position: 'absolute', left: pad + 'px', top: pad + 'px', width: a + 'px', height: a + 'px', borderRadius: '50%', background: mix(S, 20),
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: `"${D.font}"`, fontWeight: D.weight, fontSize: a * 0.46 + 'px', color: S.ink });
    const [handle, when] = HANDLES[i % HANDLES.length];
    av.textContent = handle[1].toUpperCase();
    const hd = el('div', root, { position: 'absolute', left: pad + a + 20 * u + 'px', top: pad + a / 2 - 20 * u + 'px', whiteSpace: 'nowrap', fontFamily: `"${B.font}"`, fontSize: 34 * u + 'px', lineHeight: 40 * u + 'px' });
    el('span', hd, { fontWeight: 700, color: S.ink }).textContent = handle;
    el('span', hd, { fontWeight: 500, color: S.muted }).textContent = '  ·  ' + when;
    for (let k = 0; k < 3; k++) el('div', root, { position: 'absolute', left: cw - pad - 8 * u - k * 14 * u + 'px', top: pad + a / 2 - 4 * u + 'px', width: 8 * u + 'px', height: 8 * u + 'px', borderRadius: '50%', background: S.muted });
    el('div', root, { position: 'absolute', left: pad + 'px', top: ty + 'px', width: cw - 2 * pad + 'px', whiteSpace: 'pre', fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: fs + 'px',
      lineHeight: lh + 'px', letterSpacing: (key ? D.ls * 0.6 : B.ls) + 'em', color: S.ink }).textContent = wrapped.join('\n');
    // footer: outline heart + muted count, reply bubble + count (drawn here, no platform marks)
    const ic = 36 * u, foot = el('div', root, { position: 'absolute', left: pad + 'px', top: fy + 'px', height: ic + 'px', display: 'flex', alignItems: 'center', gap: 12 * u + 'px',
      fontFamily: `"${B.font}"`, fontWeight: 600, fontSize: 30 * u + 'px', color: S.muted });
    const icon = dPath => { const s = el('svg', foot, { width: ic + 'px', height: ic + 'px', overflow: 'visible' }, { viewBox: '0 0 24 24' }); el('path', s, {}, { d: dPath, fill: 'none', stroke: S.muted, 'stroke-width': 2, 'stroke-linejoin': 'round' }); };
    icon('M12 20.5s-7.6-4.6-9.4-9.3C1.4 7.9 3.5 4.8 6.9 4.8c2 0 3.6 1.1 5.1 3 1.5-1.9 3.1-3 5.1-3 3.4 0 5.5 3.1 4.3 6.4-1.8 4.7-9.4 9.3-9.4 9.3z');
    const likes = el('span', foot, { minWidth: 90 * u + 'px' });
    likes.textContent = fmt(LIKES[i % LIKES.length]);
    icon('M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9l-5 3.5v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z');
    el('span', foot, {}).textContent = String(12 + ((i * 37) % 80));
    const dim = el('div', root, { position: 'absolute', inset: '-2px', borderRadius: 30 * u + 'px', background: S.bg, opacity: 0 });
    // the crossing-out stroke lives inside the key card, so it leaves with it
    let strike = null;
    if (key) {
      const svg = el('svg', root, { position: 'absolute', left: '0', top: '0', width: cw + 'px', height: ch + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${cw} ${ch}` });
      const lw = Math.max(...wrapped.map(l => textWidth(l, fs, fam, wgt) + l.length * D.ls * 0.6 * fs));
      const x0 = pad - 30 * u, x1 = pad + Math.min(cw - 2 * pad, lw) + 34 * u, mid = ty + textH / 2, tilt = wrapped.length > 1 ? textH / 2 - lh * 0.42 : 10 * u;
      strike = new Stroke(svg, [[x0, mid + tilt], [lerp(x0, x1, 0.4), mid + tilt * 0.3 + 5 * u], [lerp(x0, x1, 0.75), mid - tilt * 0.5], [x1, mid - tilt - 4 * u]],
        { width: fs * 0.46, color: S.paint, taperIn: 0.03, taperOut: 0.1, wobble: 0.05, seed: 3 });
    }
    return { root, dim, likes, strike, cw, ch, key };
  };

  const back = comments.slice(1, 5).map((c, i) => build(c, i + 1, false));
  const K = build(comments[0], 0, true);
  const spread = clamp(safe - 70 * u - K.ch, 0, 820 * u);

  // ---- answer: optional "8 Jahre später: Olympiagold" -> small lead + big main word
  let A = null;
  if (answer) {
    const ci = answer.indexOf(':');
    const pre = ci > 0 ? answer.slice(0, ci).trim() : '', main = ci > 0 ? answer.slice(ci + 1).trim() : answer;
    const maxW = W - 140;
    let ms = 168 * u, ml;
    for (let k = 0; k < 12; k++) { ml = wrap(main, ms, D.font, D.weight, maxW).split('\n'); if (ml.length <= 2 && ml.every(l => textWidth(l, ms, D.font, D.weight) * (1 + D.ls * 0.3) <= maxW)) break; ms *= 0.92; }
    const ps = Math.max(46, 58 * u), mlh = ms * 1.0, blockH = (pre ? ps * 1.5 : 0) + ml.length * mlh;
    const top = cy - blockH / 2;
    const box = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 30 });
    const word = (txt, y, size, fam, wgt, ls, color) => {
      const m = el('div', box, { position: 'absolute', left: '0', top: y + 'px', width: W + 'px', height: size * 1.25 + 'px', overflow: 'hidden', textAlign: 'center' });
      const inner = el('div', m, { fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: size * 1.18 + 'px', letterSpacing: ls + 'em', color, whiteSpace: 'pre', willChange: 'transform' });
      inner.textContent = txt;
      return inner;
    };
    const parts = [];
    if (pre) parts.push(word(pre, top - ps * 0.1, ps, B.font, B.weight, B.ls, S.muted));
    ml.forEach((l, k) => parts.push(word(l, top + (pre ? ps * 1.5 : 0) + k * mlh - ms * 0.09, ms, D.font, D.weight, D.ls, S.ink)));
    const lastW = textWidth(ml[ml.length - 1], ms, D.font, D.weight) * (1 + D.ls * 0.25);
    const uy = top + blockH + ms * 0.12;
    const under = new Stroke(shell.paint, wave(W / 2 - lastW / 2 + 6, uy + 4, W / 2 + lastW / 2 - 6, uy - 4, { amp: 5, waves: 1.1 }), { width: Math.max(14, ms * 0.1), color: S.paint, taperOut: 0.3 });
    A = { parts, under, box };
  }

  // ---- timing, scaled to the duration
  const n = back.length, endHold = d - 0.22, t0 = 0.2;
  const ansAt = A ? endHold - clamp(d * 0.24, 0.6, 1.0) : endHold;
  const strikeAt = A ? ansAt - 0.62 : endHold - clamp(d * 0.24, 0.65, 0.95);
  const stag = clamp((strikeAt - 0.62 - t0 - 0.06) / Math.max(1, n), 0.05, 0.13);
  const lands = back.map((_, i) => t0 + i * stag);
  const keyAt = t0 + n * stag + 0.04;
  const sweepAt = strikeAt + 0.36;
  const dur = 0.4;
  // where each card enters from: below, alternating sides, like a feed being flooded
  const from = i => ({ x: (i % 2 ? 1 : -1) * (220 + 60 * i) * u, y: (560 + 40 * (i % 3)) * u, r: (i % 2 ? 1 : -1) * (12 + 3 * i) });

  const pose = (C, x, y, r, s) => { C.root.style.transform = `translate(${x - C.cw / 2}px, ${y - C.ch / 2}px) rotate(${r}deg) scale(${s})`; };
  const sweep = (t, k) => !A ? 0 : ease.inCubic(seg(t, sweepAt + k * 0.04, sweepAt + k * 0.04 + 0.42));

  return {
    sounds: [{ t: keyAt + 0.12, s: 'thud' }, ...(A ? [{ t: sweepAt, s: 'whoosh' }, { t: ansAt + 0.1, s: 'ding' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // a small decaying shove when the key card hits the pile
      const kdt = t - keyAt - 0.12;
      const shake = kdt > 0 ? Math.sin(kdt * Math.PI * 2 * 7) * Math.exp(-kdt * 10) * 9 * u : 0;
      const dimP = ease.outCubic(seg(t, keyAt + 0.05, keyAt + 0.4));
      back.forEach((C, i) => {
        const sl = SLOTS[i], f = from(i), p = seg(t, lands[i], lands[i] + dur);
        const m = ease.outCubic(p), sp = spring(t - lands[i], 2.4, 0.62);
        // every card that lands later pushes this one a touch deeper into the pile
        let depth = 0;
        for (let k = i + 1; k <= n; k++) depth += ease.outCubic(seg(t, k < n ? lands[k] + 0.08 : keyAt + 0.12, (k < n ? lands[k] : keyAt) + 0.4));
        const w = sweep(t, n - i);
        const x = W / 2 + sl.x * W + f.x * (1 - m) + shake * (i % 2 ? -1 : 1) + w * 1650 * u;
        const y = cy + sl.y * spread + f.y * (1 - sp) - w * 340 * u;
        pose(C, x, y, sl.r + f.r * (1 - m) + w * 20, (1.08 - 0.08 * m) * (1 - 0.03 * depth));
        C.root.style.opacity = clamp(p / 0.15);
        C.root.style.display = t < lands[i] ? 'none' : '';
        C.dim.style.opacity = 0.6 * dimP;
      });
      // key card: slams in bigger, settles with a little overshoot
      const kp = seg(t, keyAt, keyAt + 0.5), ks = spring(t - keyAt, 2.2, 0.55);
      const w = sweep(t, 0);
      pose(K, W / 2 + w * 1700 * u, cy + 12 * u + 300 * u * (1 - ease.outQuart(kp)) - w * 360 * u, -1.5 - 7 * (1 - ks) + w * 16, lerp(1.32, 1, ks));
      K.root.style.opacity = clamp(kp / 0.07);
      K.root.style.display = t < keyAt ? 'none' : '';
      // its likes keep climbing while it hangs there
      K.likes.textContent = fmt(LIKES[0] + 113 * ease.outCubic(seg(t, keyAt + 0.2, strikeAt)));
      K.strike.draw(ease.inOutCubic(seg(t, strikeAt, strikeAt + 0.3)));
      if (!A) {
        // no answer: the crossed-out pile sinks back a little and holds
        const b = ease.inOutCubic(seg(t, strikeAt + 0.25, endHold));
        pile.style.transform = `translate(0, ${b * 14 * u}px) scale(${1 - 0.03 * b})`;
        pile.style.transformOrigin = `50% ${cy}px`;
        return;
      }
      A.parts.forEach((e, k) => {
        const p = ease.outQuart(seg(t, ansAt + k * 0.08, ansAt + k * 0.08 + 0.5));
        e.style.transform = `translateY(${(1 - p) * 110}%) scale(${1.06 - 0.06 * p})`;
      });
      A.under.draw(ease.inOutCubic(seg(t, ansAt + 0.3, ansAt + 0.62)));
    },
  };
}
