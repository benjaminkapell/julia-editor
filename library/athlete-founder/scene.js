// Athlete to founder: the cut-out holds centre while the role board clatters from the old job to the new one.
// The old role lifts off as a small label, a thin accent arrow ties it to the board, and the new role lands
// on accent tiles while the photo warms from grey to colour. The company drops in underneath on a short accent bar.
// Without a photo it is a pure type stack; in a half with a photo the person moves right and the stack sits left.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const CHARS = 'ABCDEFGHIJKLMNOPRSTUVWZÄÖÜ';
const mc = document.createElement('canvas').getContext('2d');
const metrics = (family, weight, size) => {
  mc.font = `${weight} ${size}px "${family}"`;
  const m = mc.measureText('HÖgy');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: mc.measureText('H').actualBoundingBoxAscent };
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const D = S.display, B = S.body;
  const shell = cutaway(ctx);
  const img = ctx.assets.image('image');
  const BEFORE = (ctx.content.before || 'FUSSBALLPROFI').trim().toUpperCase().slice(0, 14);
  const AFTER = (ctx.content.after || 'UNTERNEHMER').trim().toUpperCase().slice(0, 14);
  const company = (ctx.content.company || '').trim().slice(0, 40);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const side = !!img && H < W * 1.25; // one half of a stacked clip: person right, stack left
  const short = H < 1200;
  const k = clamp(d / 2.8, 0.7, 1.15);
  const mix = (p, base = S.bg) => `color-mix(in srgb, ${S.ink} ${p}%, ${base})`;

  // ---- type stack geometry ---------------------------------------------
  const colW = side ? 650 : 940, cx = side ? 30 + colW / 2 : W / 2;
  const N = Math.max(BEFORE.length, AFTER.length, 5);
  const padTo = s => { const l = Math.floor((N - s.length) / 2); return ' '.repeat(l) + s + ' '.repeat(N - s.length - l); };
  const A0 = padTo(BEFORE), A1 = padTo(AFTER);
  const gapR = 0.1;
  const tw = Math.min(side ? 84 : short ? 104 : 118, colW / (N + (N - 1) * gapR)), gap = tw * gapR, th = tw * 1.42;
  const fs = th * 0.7, hp = Math.round(tw * 0.18), bw = N * tw + (N - 1) * gap;
  const MT = metrics(D.font, D.weight, fs);
  const glyphDy = th / 2 - ((th - (MT.asc + MT.desc)) / 2 + MT.asc - MT.cap / 2);

  const lLs = 0.16;
  const fsL = clamp(fitSize([BEFORE], B.font, 700, colW * 0.9, 99, lLs), 44, img && !side ? 50 : 56);
  const fsC = company ? Math.min(side ? 88 : img ? 104 : 124, fitSize([company], D.font, D.weight, colW, 999, D.ls)) : 0;
  const ML = metrics(B.font, 700, fsL), MC = company ? metrics(D.font, D.weight, fsC) : null;
  const aL = side || short ? 46 : 74, gLA = fsL * 0.42, gAB = 14, gBC = side || short ? 40 : 60, gCB = fsC * 0.22;
  const barH = side ? 7 : 9, barW = side ? 84 : 112;
  const stackH = ML.cap + gLA + aL + gAB + hp * 2 + th + (company ? gBC + MC.cap + MC.desc * 0.8 + gCB + barH : 0);
  const top = img && !side ? safe - (short ? 40 : 90) - stackH : Math.max(24, (safe - stackH) / 2);
  const yL = top, yA0 = yL + ML.cap + gLA, yA1 = yA0 + aL, yB = yA1 + gAB, yC = yB + hp * 2 + th + gBC;
  const yBar = company ? yC + MC.cap + MC.desc * 0.8 + gCB : 0;

  // ---- light + person ---------------------------------------------------
  const lightY = img ? (side ? H * 0.42 : top * 0.55) : yB + hp + th / 2;
  const lightX = side ? W * 0.81 : W / 2;
  const light = el('div', shell.panel, { position: 'absolute', inset: '0', zIndex: 1,
    background: `radial-gradient(${side ? 520 : 760}px ${side ? 520 : 820}px at ${lightX}px ${lightY}px, ${mix(img ? 10 : 5, 'transparent')}, transparent 70%)` });
  let person = null, P = null;
  if (img) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const bottom = side ? H + 6 : top + 150;
    const s = side ? Math.min(W * 0.5 / iw, H * 0.98 / ih) : Math.min(W * 0.96 / iw, (bottom - Math.max(70, H * 0.045)) / ih);
    P = { w: iw * s, h: ih * s, cx: side ? W * 0.81 : W / 2, bottom };
    P.top = bottom - P.h;
    person = img.cloneNode();
    Object.assign(person.style, { position: 'absolute', left: P.cx - P.w / 2 + 'px', top: P.top + 'px', width: P.w + 'px', height: P.h + 'px', zIndex: 3, transformOrigin: '50% 100%', display: 'block' });
    const m = side
      ? 'linear-gradient(to right, transparent 0%, #000 22%)'
      : `linear-gradient(to bottom, #000 ${top - P.top - 320}px, transparent ${top - P.top - 10}px)`;
    person.style.maskImage = person.style.webkitMaskImage = m;
    shell.panel.appendChild(person);
  }

  // ---- front layer --------------------------------------------------------
  const front = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${cx}px ${yB}px` });
  const textLine = (text, { family, weight, size, ls, M, capTop, color }) => {
    const p = size * 0.18, mh = p + M.cap + M.desc + p;
    const mask = el('div', front, { position: 'absolute', overflow: 'hidden', left: cx - colW / 2 - 30 + 'px', width: colW + 60 + 'px', top: capTop - p + 'px', height: mh + 'px' });
    const inner = el('div', mask, { position: 'absolute', left: '0', width: colW + 60 + 'px', top: p + M.cap - ((size - (M.asc + M.desc)) / 2 + M.asc) + 'px',
      lineHeight: size + 'px', whiteSpace: 'pre', textAlign: 'center', fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px', letterSpacing: ls + 'em', color });
    inner.textContent = text;
    // tracked type carries a trailing space: nudge back to optical centre
    return { inner, mh, dx: ls * size / 2 };
  };
  const label = textLine(BEFORE, { family: B.font, weight: 700, size: fsL, ls: lLs, M: ML, capTop: yL, color: S.muted });
  const comp = company ? textLine(company, { family: D.font, weight: D.weight, size: fsC, ls: D.ls, M: MC, capTop: yC, color: S.ink }) : null;
  const bar = company ? el('div', front, { position: 'absolute', left: cx - barW / 2 + 'px', top: yBar + 'px', width: barW + 'px', height: barH + 'px', background: S.accent, transformOrigin: '0 50%' }) : null;

  // thin arrow from the old role down into the board
  const svg = el('svg', front, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const hw = side || short ? 11 : 14;
  const shaft = el('path', svg, {}, { d: `M${cx} ${yA0} L${cx} ${yA1 - 2}`, stroke: S.accent, 'stroke-width': 3.5, fill: 'none', 'stroke-linecap': 'round', pathLength: 1 });
  const head = el('path', svg, {}, { d: `M${cx - hw} ${yA1 - hw - 2} L${cx} ${yA1 - 1} L${cx + hw} ${yA1 - hw - 2}`, stroke: S.accent, 'stroke-width': 3.5, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1 });

  // ---- departure board ------------------------------------------------------
  const surface = mix(15), housingCol = mix(6);
  const housing = el('div', front, { position: 'absolute', left: cx - bw / 2 - hp + 'px', top: yB + 'px', width: bw + hp * 2 + 'px', height: th + hp * 2 + 'px',
    borderRadius: tw * 0.2 + 'px', background: housingCol, overflow: 'hidden', transformOrigin: '50% 50%' });
  const font = `${D.weight} ${fs}px "${D.font}"`, rr = tw * 0.1;
  const half = (parent, isTop) => {
    const box = el('div', parent, { position: 'absolute', left: '0', top: isTop ? '0' : th / 2 + 'px', width: tw + 'px', height: th / 2 + 'px', overflow: 'hidden', background: surface,
      borderRadius: isTop ? `${rr}px ${rr}px 0 0` : `0 0 ${rr}px ${rr}px`, transformOrigin: isTop ? '50% 100%' : '50% 0%', backfaceVisibility: 'hidden' });
    const g = el('div', box, { position: 'absolute', left: '0', top: (isTop ? 0 : -th / 2) + glyphDy + 'px', width: tw + 'px', height: th + 'px', lineHeight: th + 'px', textAlign: 'center', font, color: S.ink, letterSpacing: '0' });
    const shade = el('div', box, { position: 'absolute', inset: '0', background: '#000', opacity: 0 });
    return { box, g, shade, ch: null, acc: null };
  };
  const tF = 0.92 * k, fd = 0.05, st = 0.032;
  const tiles = [...A0].map((c0, i) => {
    const c1 = A1[i];
    const t = el('div', housing, { position: 'absolute', left: hp + i * (tw + gap) + 'px', top: hp + 'px', width: tw + 'px', height: th + 'px', perspective: th * 5 + 'px' });
    const parts = { topNext: half(t, true), botCur: half(t, false), flapTop: half(t, true), flapBot: half(t, false) };
    el('div', t, { position: 'absolute', left: '0', top: th / 2 - 1 + 'px', width: tw + 'px', height: '2px', background: housingCol, zIndex: 5 });
    // letters it clatters through on the way (seeded, so every render matches)
    const seq = [c0];
    if (!(c0 === ' ' && c1 === ' ')) {
      const n = 2 + Math.floor(rand(i * 17 + N) * 3);
      for (let j = 0; j < n; j++) seq.push(CHARS[Math.floor(rand(i * 91 + j * 37 + 5) * CHARS.length)]);
      seq.push(c1);
    }
    return { t, ...parts, seq, i, start: tF + i * st, rise: 0.26 * k + i * 0.018, fin: c1 !== ' ' };
  });
  const flipEnd = Math.max(...tiles.map(T => T.start + (T.seq.length - 1) * fd));
  const face = (h, ch, acc) => {
    if (h.ch !== ch) { h.g.textContent = ch; h.ch = ch; }
    if (h.acc !== acc) { h.box.style.background = acc ? S.accent : surface; h.g.style.color = acc ? S.onBand : S.ink; h.acc = acc; }
  };

  const tC = Math.max(flipEnd - 0.12, 1.42 * k), tOut = d - 0.5 * k;

  return {
    sounds: [{ t: tF, s: 'tick' }, { t: Math.min(Math.max(flipEnd, tF + 0.3), d - 0.45), s: 'pop-dry' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const ex = ease.inCubic(seg(t, tOut, d - 0.12));
      const hold = seg(t, flipEnd, d);
      const colour = ease.inOutCubic(seg(t, tF + 0.05, flipEnd + 0.15));

      light.style.opacity = clamp(seg(t, 0.1, 0.6)) * (1 - ex);
      if (person) {
        const p = ease.outExpo(seg(t, 0.1, 1.05 * k));
        person.style.transform = `translateY(${(1 - p) * P.h * 0.16 + ex * P.h * 0.1}px) scale(${lerp(0.9, 1, p) + hold * 0.025})`;
        person.style.opacity = clamp(seg(t, 0.1, 0.3)) * (1 - ex * 0.8);
        person.style.filter = `grayscale(${(1 - colour).toFixed(3)}) brightness(${(lerp(0.35, 1, ease.outCubic(seg(t, 0.1, 0.85 * k))) * lerp(0.82, 1, colour) * (1 - ex * 0.4)).toFixed(3)}) contrast(${lerp(1.12, 1.03, colour).toFixed(3)})`;
      }

      // the stack settles with a slow push once everything has landed
      front.style.transform = `scale(${1 + hold * 0.018})`;

      // old role lifts off the board
      const lin = ease.outExpo(seg(t, tF - 0.04, tF + 0.5)), lout = ease.inCubic(seg(t, tOut + 0.08, tOut + 0.36));
      label.inner.style.transform = `translate(${label.dx}px, ${((1 - lin) - lout) * label.mh}px)`;

      // arrow draws down, then retracts from the top
      const a = ease.inOutCubic(seg(t, tF + 0.1, tF + 0.42)), aOut = ease.inCubic(seg(t, tOut + 0.04, tOut + 0.3));
      shaft.style.strokeDasharray = `${Math.max(0, a - aOut)} 2`;
      shaft.style.strokeDashoffset = -aOut;
      const hd = ease.outBack(seg(t, tF + 0.34, tF + 0.52), 2) * (1 - aOut);
      head.style.strokeDasharray = `${clamp(hd)} 2`;
      head.style.opacity = hd > 0.01 ? 1 : 0;

      // board: housing opens, tiles rise in, then clatter to the new role
      const hin = ease.outExpo(seg(t, 0.2 * k, 0.7 * k)), hout = ease.inCubic(seg(t, tOut + 0.14, tOut + 0.4));
      housing.style.transform = `scaleX(${lerp(0.86, 1, hin) * lerp(1, 0.92, hout)})`;
      housing.style.opacity = clamp(seg(t, 0.2 * k, 0.36 * k)) * (1 - hout);
      for (const T of tiles) {
        const rise = ease.outExpo(seg(t, T.rise, T.rise + 0.5));
        const drop = ease.inCubic(seg(t, tOut + T.i * 0.012, tOut + T.i * 0.012 + 0.26));
        T.t.style.transform = `translateY(${((1 - rise) + drop) * (th + hp * 2)}px)`;
        const last = T.seq.length - 1;
        const x = (t - T.start) / fd;
        const kk = Math.max(0, Math.min(last, Math.floor(x)));
        const f = x < 0 || kk >= last ? 1 : x - kk;
        const accAt = j => j === last && last > 0 && T.fin;
        if (f >= 1) {
          face(T.topNext, T.seq[kk], accAt(kk)); face(T.botCur, T.seq[kk], accAt(kk));
          T.flapTop.box.style.display = 'none'; T.flapBot.box.style.display = 'none';
          T.topNext.shade.style.opacity = 0;
          continue;
        }
        const nx = Math.min(last, kk + 1);
        face(T.topNext, T.seq[nx], accAt(nx)); face(T.botCur, T.seq[kk], accAt(kk));
        face(T.flapTop, T.seq[kk], accAt(kk)); face(T.flapBot, T.seq[nx], accAt(nx));
        // first half: the top flap falls; second half: the bottom flap lands
        T.flapTop.box.style.display = f < 0.5 ? '' : 'none';
        T.flapBot.box.style.display = f >= 0.5 ? '' : 'none';
        const ang = f < 0.5 ? ease.inCubic(f / 0.5) * 90 : (1 - ease.outCubic((f - 0.5) / 0.5)) * -90;
        T.flapTop.box.style.transform = `rotateX(${-ang}deg)`;
        T.flapBot.box.style.transform = `rotateX(${-ang}deg)`;
        T.flapTop.shade.style.opacity = f < 0.5 ? (ang / 90) * 0.35 : 0;
        T.flapBot.shade.style.opacity = f >= 0.5 ? (-ang / 90) * 0.35 : 0;
        T.topNext.shade.style.opacity = f < 0.5 ? (1 - ang / 90) * 0.25 : 0;
      }

      // company lands under the board, the accent bar draws beneath it
      if (comp) {
        const cin = ease.outExpo(seg(t, tC, tC + 0.55)), cout = ease.inCubic(seg(t, tOut, tOut + 0.28));
        comp.inner.style.transform = `translate(${comp.dx}px, ${((1 - cin) + cout) * comp.mh}px)`;
        const bin = ease.outExpo(seg(t, tC + 0.14, tC + 0.6)), bout = ease.inCubic(seg(t, tOut - 0.04, tOut + 0.22));
        bar.style.transformOrigin = bout > 0 ? '100% 50%' : '0 50%';
        bar.style.transform = `scaleX(${bout > 0 ? 1 - bout : bin})`;
      }
    },
  };
}
