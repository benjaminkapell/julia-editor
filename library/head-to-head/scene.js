// Head to head: a sharp diagonal splits the frame, two cut-outs slide in from their corners and face off,
// a compact VS punches in on the split, names rise in condensed caps underneath.
import { el, stage } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const rgb = h => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const lum = h => rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
// width at 100px of condensed caps (letter-spacing included), from Bebas Neue's own advance widths, so the
// layout never depends on whether the font has finished loading when it is measured
const BEBAS = { A: 40.1, B: 40.4, C: 38.3, D: 40.6, E: 36.3, F: 34.4, G: 39.1, H: 42, I: 19.2, J: 26.5, K: 41.4, L: 34.4, M: 53.8, N: 42.7, O: 40, P: 38.6,
  Q: 40, R: 40.3, S: 37.2, T: 36.4, U: 40.2, V: 38.2, W: 55.7, X: 40.6, Y: 39.4, Z: 36.2, 'Ä': 40.1, 'Ö': 40, 'Ü': 40.2, 'ß': 40.7, 'É': 36.3, 'È': 36.3,
  'Á': 40.1, 'À': 40.1, 'Ç': 38.3, 'Ñ': 42.7, ' ': 16, '.': 18.8, ',': 18.8, "'": 18.8, '-': 27, '&': 41.7, '!': 21, '?': 36.3 };
const condW = (t, f) => [...t].reduce((w, ch) => w + (BEBAS[ch.toUpperCase()] ?? 40) + f.ls * 100, 0);
const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, c = ctx.content;
  const shell = cutaway(ctx);
  const full = H > 1200, M = Math.min(W, H);
  const names = [(c.leftName || 'Messi').toUpperCase(), (c.rightName || 'Ronaldo').toUpperCase()];
  const stats = [c.leftStat || '', c.rightStat || ''];
  const imgs = [ctx.assets.image('leftImage'), ctx.assets.image('rightImage')];
  const label = c.label || '';
  const hasStat = stats.some(Boolean);
  const vsInk = lum(S.ink) < lum(S.bg) ? S.ink : S.bg; // the darker of the two reads best on green

  // ---- vertical layout: everything inside the TikTok-safe height, centred there
  const safe = ctx.region?.safeH ?? H * 0.86;
  const top0 = full ? H * 0.08 : 0, bot0 = safe - (full ? 50 : 14);
  const colW = W * 0.45, colX = [W * 0.255, W * 0.745];
  const cond = S.cond, F = `"${cond.font}"`;
  const N = Math.min(full ? 230 : 136, ...names.map(n => colW / condW(n, cond) * 100));
  const statSize = full ? 50 : 44, labSize = full ? 62 : 46;
  const nameH = N * 0.84, statH = hasStat ? statSize * (full ? 1.45 : 1.25) : 0, labH = label ? labSize * (full ? 2.4 : 1.75) : 0;
  const textH = nameH + statH + labH;
  // the figures: as tall as the room allows, but never wider than ~2/3 of the frame
  const aspect = imgs.map(i => i ? (i.naturalWidth || i.width || 1) / (i.naturalHeight || i.height || 1) : 0.72);
  // names sit on the faded lower third of the figures
  const ov = 0.2;
  const figH = Math.min((bot0 - top0 - textH) / (1 - ov), H * 0.6, ...aspect.map(a => (W * 0.86) / a));
  const overlap = figH * ov;
  const blockH = figH - overlap + textH;
  const yTop = top0 + (bot0 - top0 - blockH) / 2;
  const figBot = yTop + figH, nameTop = figBot - overlap;
  const splitCy = yTop + figH * 0.52;

  // ---- the diagonal: through (W/2, splitCy), leaning 11 degrees off vertical
  const ang = 11 * Math.PI / 180, tn = Math.tan(ang);
  const xAt = y => W / 2 - (y - splitCy) * tn;
  const sideClip = s => s === 0
    ? `polygon(0 0, ${xAt(0)}px 0, ${xAt(H)}px ${H}px, 0 ${H}px)`
    : `polygon(${xAt(0)}px 0, ${W}px 0, ${W}px ${H}px, ${xAt(H)}px ${H}px)`;

  // both initials share one size so they line up as a pair
  const iniFit = n => { const i = initials(n); return (colW * (i.length > 1 ? 1.05 : 0.8)) / (condW(i, cond) / 100); };
  const iniSizes = [0, 1].map(s => Math.min(figH * (imgs[s] ? 1.05 : 0.98), imgs[0] || imgs[1] ? iniFit(names[s]) : Math.min(iniFit(names[0]), iniFit(names[1]))));
  const sides = [0, 1].map(s => {
    const half = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', clipPath: sideClip(s), zIndex: 2 });
    // a soft pool of light behind each figure
    const glow = el('div', half, { position: 'absolute', left: colX[s] - figH * 0.6 + 'px', top: yTop + figH * 0.05 + 'px', width: figH * 1.2 + 'px', height: figH * 1.0 + 'px',
      background: `radial-gradient(closest-side, ${rgba(S.ink, lum(S.bg) > 0.5 ? 0.06 : 0.11)}, ${rgba(S.ink, 0)})` });
    // giant initials: a ghosted backdrop with a picture, the hero without one
    const ini = initials(names[s]), img = imgs[s];
    const iniSize = iniSizes[s];
    const ghost = el('div', half, { position: 'absolute', left: colX[s] + 'px', top: (img ? yTop - figH * 0.02 : figBot - overlap * 0.9 - iniSize * 0.86) + 'px', fontFamily: F, fontWeight: cond.weight,
      fontSize: iniSize + 'px', lineHeight: '1', whiteSpace: 'nowrap', letterSpacing: '-0.01em', color: img ? rgba(S.ink, lum(S.bg) > 0.5 ? 0.07 : 0.09) : S.ink });
    ghost.textContent = ini;
    const gw = condW(ini, cond) * iniSize / 100;
    let fig = null, fw = 0;
    if (img) {
      fw = figH * aspect[s];
      fig = img.cloneNode();
      const mask = 'linear-gradient(to bottom, #000 0%, #000 52%, rgba(0,0,0,0) 81%), linear-gradient(to right, rgba(0,0,0,0) 0%, #000 9%, #000 91%, rgba(0,0,0,0) 100%)';
      Object.assign(fig.style, { position: 'absolute', left: colX[s] - fw / 2 + 'px', top: yTop + 'px', width: fw + 'px', height: figH + 'px', display: 'block',
        maskImage: mask, webkitMaskImage: mask, maskComposite: 'intersect', webkitMaskComposite: 'source-in', transformOrigin: '50% 100%' });
      half.appendChild(fig);
    }
    // name + stat, revealed from below through a slot
    const slot = el('div', shell.panel, { position: 'absolute', left: colX[s] - colW / 2 - 20 + 'px', top: nameTop + 'px', width: colW + 40 + 'px', height: N * 0.92 + 'px', overflow: 'hidden', zIndex: 8 });
    const name = el('div', slot, { position: 'absolute', left: '50%', top: '0', width: 'max-content', transformOrigin: '50% 0', fontFamily: F, fontWeight: cond.weight, fontSize: N + 'px',
      lineHeight: N * 0.94 + 'px', letterSpacing: cond.ls + 'em', color: S.ink, whiteSpace: 'nowrap' });
    name.textContent = names[s];
    const stat = stats[s] ? el('div', shell.panel, { position: 'absolute', left: colX[s] - colW / 2 - 20 + 'px', top: nameTop + nameH + statSize * 0.2 + 'px', width: colW + 40 + 'px', textAlign: 'center',
      fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: statSize + 'px', lineHeight: '1.1', letterSpacing: S.body.ls + 'em', color: S.muted, whiteSpace: 'nowrap', zIndex: 8 }) : null;
    if (stat) stat.textContent = stats[s];
    // shrink to the column if the name runs wider than it (fixed metrics, never the live layout)
    const fit = Math.min(1, colW / (condW(names[s], cond) * N / 100));
    return { half, glow, ghost, gw, fig, slot, name, stat, img, fit };
  });

  // the accent line along the split
  const lineEnd = nameTop + N * 0.06, lineLen = (lineEnd + 20) / Math.cos(ang), lw = full ? 7 : 5;
  const lineMid = (lineEnd - 20) / 2;
  const line = el('div', shell.panel, { position: 'absolute', left: xAt(lineMid) - lw / 2 + 'px', top: lineMid - lineLen / 2 + 'px', width: lw + 'px', height: lineLen + 'px', background: S.accent, zIndex: 6,
    transformOrigin: '50% 50%' });

  // VS: a compact slanted tab sitting on the split
  const vs = full ? 124 : 88;
  const vsBox = el('div', shell.panel, { position: 'absolute', left: W / 2 - vs * 0.78 + 'px', top: splitCy - vs * 0.5 + 'px', width: vs * 1.56 + 'px', height: vs + 'px', zIndex: 9 });
  const vsFill = el('div', vsBox, { position: 'absolute', inset: '0', background: S.accent, transform: `skewX(${-11}deg)` });
  const vsTxt = el('div', vsBox, { position: 'absolute', inset: '0', textAlign: 'center', fontFamily: F, fontWeight: cond.weight, fontSize: vs * 0.8 + 'px', lineHeight: vs * 1.04 + 'px',
    color: vsInk, letterSpacing: '0.02em' });
  vsTxt.textContent = 'VS';
  const ring = el('div', shell.panel, { position: 'absolute', left: W / 2 + 'px', top: splitCy + 'px', width: '0', height: '0', borderRadius: '50%', border: `${full ? 5 : 4}px solid ${S.accent}`, zIndex: 7 });

  const lab = label ? new KineticText(shell.panel, [{ at: 0, text: label, dur: 0.42 }], {
    family: S.display.font, weight: S.display.weight, size: labSize, ls: S.display.ls, color: S.ink, x: W / 2,
    y: nameTop + nameH + statH + labH * 0.62, z: 10, stagger: 0.012 }) : null;

  const T = { line: 0.1, inL: 0.14, inR: 0.2, vs: 0.52, nameL: 0.6, nameR: 0.68, label: 0.86 };

  return {
    sounds: [{ t: T.vs + 0.04, s: 'impact' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // split slashes through first
      const lp = ease.outExpo(seg(t, T.line, T.line + 0.32));
      line.style.transform = `rotate(${11}deg) scaleY(${lp})`;

      // impact from the VS pushes the two apart a touch, then they settle
      const dv = t - T.vs;
      const kick = dv > 0 ? Math.exp(-dv * 7) * Math.sin(dv * 22) : 0;
      sides.forEach((s, i) => {
        const dir = i === 0 ? -1 : 1;
        const p = ease.outExpo(seg(t, i ? T.inR : T.inL, (i ? T.inR : T.inL) + 0.55));
        const drift = ease.inOutCubic(seg(t, 0.7, d)) * 14; // slow lean in during the hold
        const x = dir * ((1 - p) * W * 0.62 + kick * 16 - drift);
        if (s.fig) {
          const sc = 1 + 0.03 * ease.inOutCubic(seg(t, 0.6, d));
          s.fig.style.transform = `translateX(${x}px) scale(${sc})`;
          s.fig.style.opacity = clamp(p * 3);
        }
        // initials travel slower: parallax behind the figure
        const gp = ease.outQuart(seg(t, (i ? T.inR : T.inL) + (s.img ? 0 : 0.05), (i ? T.inR : T.inL) + 0.7));
        const gx = dir * (1 - gp) * W * (s.img ? 0.3 : 0.55) - dir * drift * (s.img ? -1.2 : 0.6) + dir * kick * 10;
        s.ghost.style.transform = `translate(${gx - s.gw / 2}px, 0)`;
        s.glow.style.opacity = ease.outCubic(seg(t, 0.25, 0.8));
        // names rise out of their slot
        const tn0 = i ? T.nameR : T.nameL;
        const np = ease.outQuart(seg(t, tn0, tn0 + 0.42));
        s.name.style.transform = `translateX(-50%) translateY(${(1 - np) * 105}%) scale(${s.fit})`;
        if (s.stat) {
          const sp = ease.outCubic(seg(t, tn0 + 0.14, tn0 + 0.5));
          s.stat.style.opacity = sp;
          s.stat.style.transform = `translateY(${(1 - sp) * 22}px)`;
        }
      });

      // VS punches in: overshooting scale down onto the split
      const vp = spring(dv, 3.2, 0.42);
      vsBox.style.opacity = clamp(dv / 0.05);
      vsBox.style.transform = `scale(${lerp(2.6, 1, vp)})`;
      const rp = seg(t, T.vs + 0.04, T.vs + 0.5), rr = ease.outCubic(rp) * vs * 2.4;
      ring.style.display = rp > 0 && rp < 1 ? '' : 'none';
      ring.style.transform = `translate(${-rr}px, ${-rr}px)`;
      ring.style.width = ring.style.height = rr * 2 + 'px';
      ring.style.opacity = (1 - rp) * 0.9;

      lab?.frame(t - T.label);
    },
  };
}
