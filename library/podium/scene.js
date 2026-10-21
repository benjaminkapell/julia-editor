// A three-block podium (2-1-3) springs up out of a reflective floor; the winner rises onto block 1
// and their name drops on top. Flat-shaded faces in one-point perspective, green light on the winner only.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, p) => '#' + rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], p)).toString(16).padStart(2, '0')).join('');
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const lum = h => rgb(h).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0) / 255;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const up = s => String(s || '').trim().toUpperCase();
  const first = up(C.first) || 'SIEGER', names = [up(C.second), first, up(C.third)];
  const label = String(C.label || '').trim();
  const img = ctx.assets.image('image');

  // ---- palette (only style colours, mixed for light and shade)
  const dark = lum(S.bg) < 0.5;
  const light = dark ? S.ink : S.bg, deep = dark ? S.bg : S.ink;
  const grey = mixHex(S.bg, S.ink, dark ? 0.15 : 0.1);
  const look = [
    { front: grey, top: mixHex(S.bg, S.ink, dark ? 0.3 : 0.03), num: mixHex(grey, S.ink, dark ? 0.42 : 0.38) },
    { front: S.accent, top: mixHex(S.accent, light, 0.38), num: S.onBand },
    { front: grey, top: mixHex(S.bg, S.ink, dark ? 0.3 : 0.03), num: mixHex(grey, S.ink, dark ? 0.42 : 0.38) },
  ].map(c => ({ ...c, foot: mixHex(c.front, deep, 0.28), edge: mixHex(c.top, light, 0.5) }));

  // ---- layout: centred stack of [name] [winner] [podium] [event], sized from the short side
  // everything (text and focal point) is laid out inside the TikTok-safe height; U shrinks until the stack fits
  const SH = ctx.region?.safeH ?? H * 0.86, compact = H < 1300;
  const F = 0.05; // perspective: share of the way each top face recedes toward the vanishing point
  const sizes = U => {
    const bw = Math.min(300, W * 0.28, U * 0.42);
    const h1 = U * (compact ? 0.24 : 0.43);
    const nameSize = fitSize([first], S.display.font, S.display.weight, W * 0.84, U * (compact ? 0.15 : 0.17), S.display.ls);
    const cap = nameSize * 0.73, labelSize = Math.max(44, U * 0.046);
    const personBox = img ? (compact ? U * 0.36 : H * U / Math.min(W, H) * 0.3) : 0;
    const gapName = U * (img ? 0.035 : 0.05), labelGap = U * (compact ? 0.06 : 0.075);
    const vpDist = U * 0.95, dep1 = vpDist * F;
    const total = cap + gapName + personBox + dep1 + h1 + (label ? labelGap + labelSize : 0);
    return { U, bw, h1, nameSize, cap, labelSize, personBox, gapName, labelGap, vpDist, dep1, total };
  };
  let L = sizes(Math.min(W, H));
  for (let n = 0; n < 4 && L.total > SH * 0.94; n++) L = sizes(L.U * (SH * 0.94) / L.total);
  const { U, bw, h1, nameSize, cap, labelSize, personBox, gapName, labelGap, vpDist, dep1, total } = L;
  const hs = [h1 * 0.68, h1, h1 * 0.47];
  const xs = [W / 2 - bw * 1.5, W / 2 - bw * 0.5, W / 2 + bw * 0.5];
  const top0 = (SH - total) / 2 + (compact ? 0 : Math.min(H * 0.03, (SH - total) / 2));
  const nameBase = top0 + cap;
  const top1 = nameBase + gapName + personBox + dep1, floorY = top1 + h1;
  const vp = [W / 2, top1 - vpDist];
  const tops = hs.map(h => floorY - h);
  const faces = tops.map((ty, i) => {
    const x0 = xs[i], x1 = xs[i] + bw;
    const back = x => [x + (vp[0] - x) * F, ty + (vp[1] - ty) * F];
    return { x0, x1, ty, h: hs[i], bl: back(x0), br: back(x1) };
  });

  // ---- timing (compressed a little for short moments)
  const k = clamp(d / 2.7, 0.7, 1);
  const tRise = [0.3, 0.44, 0.2].map(v => v * k + 0.04); // per block [2nd, 1st, 3rd]: 3rd rises first, the winner last
  const tPerson = 0.66 * k, tName = (img ? 0.86 : 0.7) * k, tSide = 0.8 * k, tLabel = 1.0 * k;
  const tOut = d - 0.46;

  // ---- elements
  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `50% ${floorY - h1 * 0.6}px` });
  const canvas = el('canvas', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 1 });
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');

  const winner = new KineticText(group, [{ at: tName, text: first, dur: 0.5 }, { at: tOut, text: '', dur: 0.36 }], {
    family: S.display.font, weight: S.display.weight, size: nameSize, ls: S.display.ls, color: S.ink,
    x: W / 2, y: nameBase, z: 20, enter: 'drop', stagger: 0.07 });
  const side = [0, 2].filter(i => names[i]).map(i => {
    const size = Math.max(36, fitSize([names[i]], S.display.font, S.display.weight, bw * 1.05, Math.max(48, U * 0.064), S.display.ls));
    const at = tSide + (i === 2 ? 0.08 : 0);
    return { i, kt: new KineticText(group, [{ at, text: names[i], dur: 0.4 }, { at: tOut - 0.04, text: '', dur: 0.3 }], {
      family: S.display.font, weight: S.display.weight, size, ls: S.display.ls, color: S.ink,
      x: xs[i] + bw / 2, y: faces[i].bl[1] - U * 0.028, z: 18, stagger: 0.03 }) };
  });
  const event = label ? new KineticText(group, [{ at: tLabel, text: label.toUpperCase(), dur: 0.45 }, { at: tOut - 0.08, text: '', dur: 0.3 }], {
    family: S.body.font, weight: S.body.weight, size: labelSize, ls: 0.06, color: S.muted,
    x: W / 2, y: floorY + labelGap + labelSize * 0.72, z: 18, stagger: 0.012 }) : null;

  const numFont = s => `${S.cond.weight} ${s}px "${S.cond.font}"`;
  const poly = pts => { g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

  // one block at vertical offset `oy` (positive = sunk into the floor)
  const block = (i, oy, numeral = true) => {
    const f = faces[i], c = look[i];
    g.save(); g.translate(0, oy);
    poly([[f.x0, f.ty], [f.x1, f.ty], f.br, f.bl]); g.fillStyle = c.top; g.fill();
    const gr = g.createLinearGradient(0, f.ty, 0, floorY);
    gr.addColorStop(0, c.front); gr.addColorStop(1, c.foot);
    g.fillStyle = gr; g.fillRect(f.x0, f.ty, bw, f.h + 2);
    g.fillStyle = c.edge; g.fillRect(f.x0, f.ty, bw, 2.5);
    // rank numeral, optically centred in the upper part of the face
    if (!numeral) { g.restore(); return; }
    const ns = Math.min(bw * 0.62, f.h * 0.62);
    g.font = numFont(ns); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = c.num;
    g.fillText(String([2, 1, 3][i]), f.x0 + bw / 2, f.ty + Math.min(f.h * 0.5, ns * 0.42 + f.h * 0.22) + ns * 0.36);
    g.restore();
  };

  const drawPerson = (oy, rise) => {
    if (!img || rise <= 0) return;
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const sc = Math.min((personBox + dep1 * 0.6) / ih, (bw * 1.35) / iw);
    const w = iw * sc, h = ih * sc;
    const base = top1 - dep1 * 0.4 + oy;
    g.save();
    g.beginPath(); g.rect(0, 0, W, base); g.clip();
    g.drawImage(img, W / 2 - w / 2, base - h + (1 - rise) * h * 1.02, w, h);
    g.restore();
  };

  return {
    sounds: [{ t: tName + 0.12, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow push-in that keeps drifting through the hold
      const push = 1 + 0.045 * ease.outCubic(seg(t, 0.15, d));
      group.style.transform = `scale(${push})`;

      // block offsets: staggered springs up, a small dip when the name lands, sink on exit
      const land = t - tName - 0.12;
      const dip = land > 0 ? Math.exp(-land * 9) * Math.sin(land * 26) * U * 0.008 : 0;
      const off = hs.map((h, i) => {
        const sp = spring(t - tRise[i], 2.1, 0.58);
        const sink = ease.inBack(seg(t, tOut + [0.06, 0, 0.1][i], tOut + 0.34 + [0.06, 0, 0.1][i]), 1.4);
        return (1 - sp) * (h + faces[i].ty - faces[i].bl[1] + 8) + sink * (h + 40) + (i === 1 ? dip : 0);
      });

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);

      // green light falling on the winner's block, and the pool it leaves on the floor
      const lit = ease.outCubic(seg(t, tRise[1] + 0.25, tRise[1] + 0.75)) * (1 - ease.inCubic(seg(t, tOut, tOut + 0.3)));
      if (lit > 0) {
        const cx = W / 2, ty = top1 - dep1 + off[1];
        const beam = g.createLinearGradient(0, 0, 0, ty);
        beam.addColorStop(0, rgba(S.accent, 0));
        beam.addColorStop(1, rgba(S.accent, (dark ? 0.2 : 0.14) * lit));
        g.fillStyle = beam;
        poly([[cx - bw * 0.18, 0], [cx + bw * 0.18, 0], [cx + bw * 0.62, ty], [cx - bw * 0.62, ty]]); g.fill();
      }

      // podium above the floor
      g.save(); g.beginPath(); g.rect(0, 0, W, floorY); g.clip();
      block(0, off[0]); block(2, off[2]);
      drawPerson(off[1], spring(t - tPerson, 2.3, 0.72) * (1 - ease.inCubic(seg(t, tOut - 0.05, tOut + 0.25))));
      block(1, off[1]);
      g.restore();

      // reflection in a glossy floor, fading out below the line
      g.save(); g.beginPath(); g.rect(0, floorY, W, H - floorY); g.clip();
      g.globalAlpha = dark ? 0.14 : 0.1;
      g.translate(0, floorY * 2); g.scale(1, -1);
      block(0, off[0], false); block(2, off[2], false); block(1, off[1], false);
      g.restore();
      const fade = g.createLinearGradient(0, floorY, 0, floorY + h1 * 0.4);
      fade.addColorStop(0, rgba(S.bg, 0)); fade.addColorStop(1, rgba(S.bg, 1));
      g.fillStyle = fade; g.fillRect(0, floorY, W, H - floorY);

      if (lit > 0) {
        const pool = g.createRadialGradient(W / 2, floorY, 0, W / 2, floorY, bw * 1.25);
        pool.addColorStop(0, rgba(S.accent, 0.3 * lit)); pool.addColorStop(1, rgba(S.accent, 0));
        g.save(); g.translate(0, floorY); g.scale(1, 0.16); g.translate(0, -floorY);
        g.fillStyle = pool; g.fillRect(W / 2 - bw * 1.3, floorY - bw * 1.3, bw * 2.6, bw * 2.6);
        g.restore();
      }

      // floor line draws out from the centre first
      const fl = ease.outQuart(seg(t, 0.06, 0.5)) * (1 - ease.inCubic(seg(t, tOut + 0.1, tOut + 0.42)));
      if (fl > 0) {
        const half = W * 0.46 * fl;
        const line = g.createLinearGradient(W / 2 - half, 0, W / 2 + half, 0);
        line.addColorStop(0, rgba(S.ink, 0)); line.addColorStop(0.25, rgba(S.ink, 0.32));
        line.addColorStop(0.75, rgba(S.ink, 0.32)); line.addColorStop(1, rgba(S.ink, 0));
        g.fillStyle = line; g.fillRect(W / 2 - half, floorY - 1, half * 2, 2);
      }

      winner.frame(t);
      for (const s of side) s.kt.frame(t, { dy: off[s.i] });
      event?.frame(t);
    },
  };
}
