// Sticker slap: a die-cut vinyl sticker slams onto the footage from near the lens, squashes and shakes on impact,
// curls one corner up mid-hold (real CSS 3D fold strips) and peels away at the end. Optional small tag sticker.
import { el, stage, rand } from '/engine/src/util.js';
import { Stroke } from '/engine/src/paint.js';
import { faceTools, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const RES = 2;                // canvas px per design px: crisp while the sticker is still near the lens
const DEG = Math.PI / 180;
const PERSP = 2200;
// impact response: 0 at contact, kicks at once, rings out
const ring = (dt, hz, decay) => (dt <= 0 ? 0 : Math.exp(-dt * decay) * Math.sin(2 * Math.PI * hz * dt));

// keep the side of the 45° fold line x + y = k where s * (x + y - k) <= 0
function cut(poly, k, s) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], fa = s * (a[0] + a[1] - k), fb = s * (b[0] + b[1] - k);
    if (fa <= 0) out.push(a);
    if ((fa <= 0) !== (fb <= 0)) { const q = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]); }
  });
  return out;
}
const clipOf = pts => (pts.length < 3 ? 'polygon(0 0, 0 0, 0 0)' : `polygon(${pts.map(p => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(', ')})`);

// a die-cut sticker, drawn once: white border, colour field, optically centred type
function drawSticker(w, h, r, b, { field, ink, border, lines, font, size, ls, lh = 1 }) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * RES); c.height = Math.ceil(h * RES);
  const g = c.getContext('2d'); g.scale(RES, RES);
  g.beginPath(); g.roundRect(0.5, 0.5, w - 1, h - 1, r); g.fillStyle = border; g.fill();
  g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,0.12)'; g.stroke();
  g.beginPath(); g.roundRect(b, b, w - 2 * b, h - 2 * b, Math.max(4, r - b)); g.fillStyle = field; g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.06)'; g.stroke();
  g.font = font; g.letterSpacing = `${ls * size}px`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = ink;
  const asc = g.measureText(lines[0]).actualBoundingBoxAscent, last = lines[lines.length - 1];
  const desc = /[gjpqy,;]/.test(last) ? g.measureText(last).actualBoundingBoxDescent : 0;
  const y0 = h / 2 + (asc - desc - (lines.length - 1) * size * lh) / 2;
  lines.forEach((l, i) => g.fillText(l, w / 2 + (ls * size) / 2, y0 + i * size * lh));
  return c;
}
const capOf = font => { const g = document.createElement('canvas').getContext('2d'); g.font = font; return g.measureText('H').actualBoundingBoxAscent; };

export default function create(ctx) {
  const S = ctx.style, C = ctx.content, W = stage.W, H = stage.H, d = ctx.d;
  const u = Math.min(1, H / 1150), k = S.display.scale || 1;
  const fam = S.display.font, wgt = S.display.weight, ls = S.display.ls;
  const text = String(C.text || '').trim() || 'NO WAY';
  const sub = String(C.sub || '').trim();
  const seed = [...text].reduce((a, ch) => a + ch.charCodeAt(0), 0);

  // --- the word: the whole sticker (padding and border included) fits 900 px
  const w100 = l => textWidth(l, 100, fam, wgt) + (l.length - 1) * ls * 100;
  const fit = (L, max) => Math.min(max * u * k, (940 * u) / (Math.max(...L.map(w100)) / 100 + 1.24));
  let lines = [text], fs = fit(lines, 200);
  const words = text.split(/\s+/);
  if (fs < 118 * u * k && words.length > 1) {
    // two balanced lines read bigger than one long one
    for (let i = 1; i < words.length; i++) {
      const L = [words.slice(0, i).join(' '), words.slice(i).join(' ')], s = fit(L, 160);
      if (s > fs * 1.12) { lines = L; fs = s; }
    }
  }
  const font = `${wgt} ${fs}px "${fam}"`, lh = 1;
  const b = Math.round(Math.max(13 * u, fs * 0.16));               // die-cut border
  const sw = Math.round(Math.max(...lines.map(w100)) * fs / 100 + fs * 0.92 + 2 * b);
  const sh = Math.round(capOf(font) + (lines.length - 1) * fs * lh + fs * 0.84 + 2 * b);
  const R = Math.round(Math.min(sh * 0.3, sw * 0.2, fs * 0.62));
  const curl = Math.min(sh * 0.9, fs * 1.75);                     // fold depth, same feel for one or two lines
  const master = drawSticker(sw, sh, R, b, { field: S.band, ink: S.onBand, border: S.overlayInk, lines, font, size: fs, ls, lh });

  // --- the small tag sticker
  const tfam = S.body.font, twgt = 700, tls = S.body.ls;
  let tfs = Math.round(66 * u);
  const tw100 = textWidth(sub, 100, tfam, twgt) + (sub.length - 1) * tls * 100;
  if (sub) tfs = Math.max(44 * u, Math.min(tfs, (sw * 0.8) / (tw100 / 100 + 1.1)));
  const tFont = `${twgt} ${tfs}px "${tfam}"`, tb = Math.round(b * 0.62);
  const tagW = Math.round(tw100 * tfs / 100 + tfs * 1.1 + 2 * tb), tagH = Math.round(capOf(tFont) + tfs * 0.78 + 2 * tb);
  const tx = clamp(sw * 0.3, tagW / 2 + b * 0.5, Math.max(tagW / 2 + b * 0.5, sw - tagW / 2 - sh * 0.7)), ty = sh + tagH * 0.04;

  // --- where it lands: the free zone, clear of the face
  const z = faceTools(ctx).zone();
  const below = sub ? tagH * 0.6 : 0;
  const cx = W / 2;
  const cy = clamp(z.side === 'top' ? z.y - sh * 0.1 : z.y, sh / 2 + H * 0.07, H * 0.93 - sh / 2 - below);
  const rot0 = -(3.5 + 2.5 * rand(seed));

  // --- timing
  const tL = 0.21;                                   // main impact
  const tT = tL + 0.13, tTL = tT + 0.13;             // tag throw, tag impact
  const tX = d - 0.3;                                // peel begins
  const tC = lerp(tTL + 0.1, tX, 0.22);              // corner starts to curl

  // --- DOM: shadows on the footage, impact ticks, then the 3D sticker
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden', pointerEvents: 'none' });
  // shadows: a blurred wrapper around a clipped silhouette, so clip edges stay soft
  const shade = () => {
    const w = el('div', root, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', transformOrigin: '50% 50%' });
    const s = el('div', w, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', borderRadius: R + 'px', background: '#000' });
    return { w, s };
  };
  const keyShadow = shade(), contact = shade(), flap = shade();
  const paint = el('svg', root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const view = el('div', root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', perspective: PERSP + 'px', perspectiveOrigin: `${cx}px ${cy}px` });
  const box = el('div', view, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', transformStyle: 'preserve-3d', transformOrigin: '50% 50%' });

  // the flat body plus three strips past 45° fold lines; each strip turns a little more, so the corner curls
  const mkFace = () => {
    const f = el('div', box, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', transformOrigin: '0 0' });
    const c = el('canvas', f, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px' }, { width: master.width, height: master.height });
    c.getContext('2d').drawImage(master, 0, 0);
    const back = el('div', f, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', borderRadius: R + 'px', background: S.overlayInk, display: 'none' });
    const backShade = el('div', back, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', borderRadius: R + 'px' });
    const gloss = el('div', f, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', borderRadius: R + 'px', overflow: 'hidden' });
    const sheen = el('div', gloss, { position: 'absolute', left: '0', top: -sh * 0.2 + 'px', width: sw * 0.42 + 'px', height: sh * 1.4 + 'px',
      background: 'linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.34) 46%, rgba(255,255,255,0.5) 52%, rgba(255,255,255,0) 100%)' });
    const light = el('div', f, { position: 'absolute', left: '0', top: '0', width: sw + 'px', height: sh + 'px', borderRadius: R + 'px', background: S.overlayInk, opacity: 0 });
    return { f, c, back, backShade, gloss, sheen, light };
  };
  const faces = [mkFace(), mkFace(), mkFace(), mkFace()];

  let tag = null, tagShadow = null;
  if (sub) {
    tagShadow = el('div', box, { position: 'absolute', left: '0', top: '0', width: tagW + 'px', height: tagH + 'px', borderRadius: tagH / 2 + 'px', background: '#000', transformOrigin: '50% 50%' });
    tag = el('canvas', box, { position: 'absolute', left: '0', top: '0', width: tagW + 'px', height: tagH + 'px', transformOrigin: '50% 50%' }, { width: Math.ceil(tagW * RES), height: Math.ceil(tagH * RES) });
    tag.getContext('2d').drawImage(drawSticker(tagW, tagH, tagH / 2, tb, { field: S.ink, ink: S.bg, border: S.overlayInk, lines: [sub], font: tFont, size: tfs, ls: tls }), 0, 0);
  }

  // impact ticks off two opposite corners, in stage space around the landed sticker
  const toStage = (x, y) => {
    const a = rot0 * DEG, dx = x - sw / 2, dy = y - sh / 2;
    return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const apex = R * (1 - Math.SQRT1_2);
  const ticks = [];
  [[apex, apex, -1], [sw - apex, sh - apex, 1]].forEach(([x, y, s]) => {
    const [px, py] = toStage(x, y);
    for (let i = -1; i <= 1; i++) {
      const a = Math.atan2(s, s) + rot0 * DEG + i * 0.52, r0 = 26 * u, len = (i ? 60 : 88) * u;
      const pts = Array.from({ length: 8 }, (_, j) => { const r = r0 + (len * j) / 7; return [px + Math.cos(a) * r, py + Math.sin(a) * r]; });
      ticks.push(new Stroke(paint, pts, { width: 15 * u, color: S.paint, taperIn: 0.05, taperOut: 0.55, wobble: 0, smooth: false }));
    }
  });

  const rect = [[0, 0], [sw, 0], [sw, sh], [0, sh]];
  const base = (ox, oy, rot, sx, sy, th, persp = '') => `translate(${cx - sw / 2 + ox}px, ${cy - sh / 2 + oy}px) ${persp}rotate(${rot}deg) scale(${sx}, ${sy}) rotate3d(1, -1, 0, ${th}deg)`;
  const P = `perspective(${PERSP}px) `;

  return {
    sounds: tag ? [{ t: tTL, s: 'pop' }] : [], // lib/sfx.mjs
    frame(t) {
      const on = t >= 0 && t < d;
      root.style.display = on ? '' : 'none';
      if (!on) return;

      // entrance: from near the lens, accelerating into the surface
      const p = seg(t, 0, tL), fall = p * p * p, dt = t - tL;
      const vis = clamp(t / 0.05);
      let air = t < tL ? 1 - fall : 0;
      let scale = 1 + 1.15 * (1 - fall);
      let ox = 70 * u * (1 - fall), oy = -150 * u * (1 - fall);
      let rot = lerp(rot0 - 20, rot0, ease.outCubic(p)) + 2.2 * ring(dt, 5, 9);
      // impact: squash, a tiny shake, and a sympathetic bump when the tag lands
      const imp = ring(dt, 6.5, 11), imp2 = ring(t - tTL, 8, 15);
      let sx = 1 + 0.1 * imp, sy = 1 - 0.12 * imp - 0.025 * imp2;
      ox += 10 * u * ring(dt, 15, 15);
      oy += 6 * u * ring(dt, 11, 15) + 4 * u * imp2;
      scale *= 1 + 0.014 * ease.inOutCubic(seg(t, tL + 0.25, tX));
      // exit: the corner peels further, then the whole sticker flips off edge-on
      const xa = ease.inOutCubic(seg(t, tX, tX + 0.16)), xq = ease.inCubic(seg(t, tX + 0.07, d));
      const th = 94 * xq;
      ox += 140 * u * xq; oy -= 240 * u * xq; rot += 14 * xq; scale *= 1 - 0.1 * xq;
      air = Math.max(air, xq * 0.8);

      box.style.transform = base(ox, oy, rot, scale * sx, scale * sy, th);
      box.style.opacity = vis;

      // corner curl: three strips, each folded a bit more than the last
      const kap = ease.outBack(seg(t, tC, tC + 0.42), 1.8) + 1.0 * xa;
      const phi = 42 * kap, grow = 1 + 0.6 * xa;
      const cs = [1, 0.76, 0.51].map(f => f * curl * grow), Ks = cs.map(c => sw + sh - c);
      faces[0].f.style.clipPath = clipOf(cut(rect, Ks[0] + 1.5, 1));
      const blur = t < tL ? 6 * p * u : 0;
      const sweep = ease.inOutCubic(seg(t, tL + 0.04, tL + 0.5));
      let T = '';
      faces.forEach((F, i) => {
        const Phi = th + phi * i;
        if (i) {
          const ax = sw, ay = sh - cs[i - 1];
          T += `translate(${ax}px, ${ay}px) rotate3d(1, -1, 0, ${phi}deg) translate(${-ax}px, ${-ay}px) `;
          let pts = cut(rect, Ks[i - 1], -1);
          if (i < 3) pts = cut(pts, Ks[i] + 1.5, 1);
          F.f.style.clipPath = clipOf(pts);
          F.f.style.transform = T;
        }
        const backSide = Math.cos(Phi * DEG) < 0;
        F.c.style.display = backSide ? 'none' : '';
        F.gloss.style.display = backSide ? 'none' : '';
        F.back.style.display = backSide ? '' : 'none';
        if (backSide) {
          // the adhesive side: shaded at the fold, brighter toward the tip
          const f0 = (Ks[Math.max(0, i - 1)] / (sw + sh)) * 100;
          F.backShade.style.background = `linear-gradient(135deg, rgba(0,0,0,0.2) ${f0.toFixed(1)}%, rgba(0,0,0,0.02) 100%)`;
        }
        // a lifted strip tips toward the key light and catches it
        F.light.style.opacity = i && !backSide ? 0.26 * Math.abs(Math.sin(phi * i * DEG)) : 0;
        F.c.style.filter = blur > 0.3 ? `blur(${blur}px)` : 'none';
        F.sheen.style.display = sweep > 0 && sweep < 1 ? '' : 'none';
        F.sheen.style.transform = `translateX(${lerp(-0.5 * sw, 1.1 * sw, sweep)}px)`;
      });

      // shadows sit on the footage: they don't grow with the sticker, they spread and drift with height.
      // Under the lifted corner only the corner's own soft shadow remains.
      const sOp = vis * (1 - xq), lift = clamp(kap);
      const big = [[-sw, -sh], [2 * sw, -sh], [2 * sw, 2 * sh], [-sw, 2 * sh]];
      const stuck = clipOf(cut(big, Ks[0], 1)), corner = clipOf(cut(big, Ks[0], -1));
      const put = (S_, dx, dy, k_, bl, op, clip) => {
        S_.w.style.transform = base(ox + dx, oy + dy, rot, k_ * sx, k_ * sy, th, P);
        S_.w.style.filter = `blur(${bl}px)`;
        S_.w.style.opacity = op;
        S_.s.style.clipPath = clip;
      };
      put(keyShadow, (8 + 60 * air) * u, (16 + 120 * air) * u, 1 + 0.12 * air, (10 + 44 * air) * u, 0.34 * (1 - 0.6 * air) * sOp, stuck);
      put(contact, 2 * u, 5 * u, scale, 3 * u, 0.3 * Math.pow(1 - air, 4) * sOp, stuck);
      put(flap, (8 + 12 * lift) * u, (12 + 16 * lift) * u, scale, (8 + 12 * lift) * u, 0.22 * lift * sOp, corner);

      // tag: thrown a beat later, lands on the sticker's lower edge
      if (tag) {
        const pt = seg(t, tT, tT + 0.13), tf = pt * pt * pt, tdt = t - tTL;
        const tair = t < tTL ? 1 - tf : 0, tsc = 1 + 0.9 * (1 - tf), timp = ring(tdt, 7, 12);
        const tr = lerp(28, 9, ease.outCubic(pt)) + 3 * ring(tdt, 6, 10);
        const show = t >= tT ? '' : 'none';
        tag.style.display = tagShadow.style.display = show;
        const X = tx - tagW / 2 + 30 * u * (1 - tf), Y = ty - tagH / 2 + 60 * u * (1 - tf);
        tag.style.transform = `translate(${X}px, ${Y}px) translateZ(3px) rotate(${tr}deg) scale(${tsc * (1 + 0.12 * timp)}, ${tsc * (1 - 0.14 * timp)})`;
        tag.style.opacity = clamp((t - tT) / 0.02);
        tag.style.filter = t < tTL ? `blur(${4 * pt * u}px)` : 'none';
        tagShadow.style.transform = `translate(${X + (4 + 30 * tair) * u}px, ${Y + (7 + 50 * tair) * u}px) translateZ(1.5px) rotate(${tr}deg) scale(${1 + 0.1 * tair})`;
        tagShadow.style.filter = `blur(${(4 + 16 * tair) * u}px)`;
        tagShadow.style.opacity = 0.34 * (1 - 0.5 * tair) * clamp((t - tT) / 0.02);
      }

      // impact ticks: snap out, then retract into nothing
      for (const s of ticks) s.draw(ease.outCubic(seg(dt, 0, 0.09)), 1, ease.inCubic(seg(dt, 0.07, 0.26)));
    },
  };
}
