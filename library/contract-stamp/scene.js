// Contract: a sheet slides up at a slight angle, a marker highlights the amount, then a pen signs it
// or (declined) a rubber stamp slams onto the page and the sheet shudders under the hit.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Stroke } from '/engine/src/paint.js';
import { cutaway, band, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// the condensed face isn't preloaded by the engine: measure only once it is in
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const rgba = (hex, a) => {
  const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return `rgba(${parseInt(f.slice(0, 2), 16)},${parseInt(f.slice(2, 4), 16)},${parseInt(f.slice(4, 6), 16)},${a})`;
};

// a quick, slanted cursive: a prolate cycloid (loops) with uneven letter heights, then an underline flourish
function signature(x0, base, w, seed) {
  const k = 8, N = 220, a = w / (2 * Math.PI * k), b = a * 1.45, word = [];
  const hs = [2.6, 0.55, 0.85, 0.5, 1.7, 0.6, 0.95, 0.45].map((h, i) => h * (0.9 + 0.2 * rand(seed + i)));
  for (let i = 0; i <= N; i++) {
    const s = i / N, th = 2 * Math.PI * k * s, L = Math.min(k - 1, Math.floor(s * k));
    const h = lerp(hs[L], hs[Math.min(k - 1, L + 1)], ((s * k) % 1) ** 3) * 30;
    const x = x0 + a * th - b * Math.sin(th), y = base - (1 - Math.cos(th)) * h;
    word.push([x + (base - y) * 0.32, y]);
  }
  const e = word[word.length - 1];
  const flourish = [e, [e[0] + 26, base + 6], [x0 + w * 0.55, base + 30], [x0 + w * 0.08, base + 34], [x0 + w * 0.42, base + 18], [x0 + w * 1.02, base + 12]];
  return { word, flourish };
}

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, parent, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

let uid = 0;

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content;
  const declined = C.outcome !== 'signed';
  const title = (C.title || 'Sponsorvertrag').trim();
  const amount = (C.amount || '> 100.000 €').trim();
  const stampText = (C.stamp || (declined ? 'ABGELEHNT' : '')).trim().toUpperCase().slice(0, 14);
  const Df = S.display, Bf = S.body, Cf = S.cond || S.display;
  const paper = S.ink, ink = S.bg; // the sheet is the inverse of the background, printed in background ink
  const id = 'cs' + (++uid);

  // ---- paper layout, in sheet units
  const safe = ctx.region?.safeH ?? H * 0.86;
  const compact = safe < 1100;
  const PW = 820, PX = 76, inner = PW - PX * 2;
  const ts = fitSize([title], Df.font, Df.weight, inner, 92, Df.ls);
  const as = fitSize([amount], Df.font, Df.weight, inner - 40, 132, Df.ls);
  let y = compact ? 64 : 86;
  const titleY = y; y += ts * 1.04 + 26;
  const ruleY = y; y += 52;
  const fill1 = Array.from({ length: compact ? 1 : 4 }, (_, i) => y + i * 46); y += fill1.length * 46 + 26;
  const amtY = y; y += as * 1.08 + 30;
  const fill2 = Array.from({ length: compact ? 0 : 3 }, (_, i) => y + i * 46); y += fill2.length * 46 + (compact ? 0 : 24);
  const sigLine = y + (compact ? (declined ? 100 : 116) : 150); y = sigLine + (compact ? 24 : 64);
  const Ch = y, PH = Math.max(Ch + 90, PW * 1.414);


  // ---- build the sheet
  const sheet = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: PW + 'px', height: PH + 'px', background: paper, borderRadius: '6px',
    transformOrigin: '50% 50%', willChange: 'transform', zIndex: 5, overflow: 'hidden' });
  el('div', sheet, { position: 'absolute', inset: '0', background: `linear-gradient(172deg, ${rgba(ink, 0)} 35%, ${rgba(ink, 0.06)} 100%)` });
  const shade = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: PW + 'px', height: PH + 'px', borderRadius: '6px', zIndex: 4,
    background: 'rgba(0,0,0,.55)', filter: 'blur(38px)', transformOrigin: '50% 50%' });
  const svg = (z) => el('svg', sheet, { position: 'absolute', left: '0', top: '0', width: PW + 'px', height: PH + 'px', zIndex: z, overflow: 'visible' }, { viewBox: `0 0 ${PW} ${PH}` });
  const under = svg(1), over = svg(4);
  const line = (x0, y0, x1, h, a, r = 0) => el('rect', under, {}, { x: x0, y: y0 - h / 2, width: x1 - x0, height: h, rx: r, fill: rgba(ink, a) });
  const txt = (s, x, yy, size, f, color, z = 3, extra = {}) => {
    const e = el('div', sheet, { position: 'absolute', left: x + 'px', top: yy + 'px', whiteSpace: 'nowrap', lineHeight: '1', zIndex: z, color,
      fontFamily: `"${f.font}"`, fontWeight: f.weight, fontSize: size + 'px', letterSpacing: (f.ls ?? 0) + 'em', ...extra });
    e.textContent = s;
    return e;
  };

  // ruling: faint lines down the page, kept out of the amount and title blocks
  for (let ry = ruleY + 52; ry < PH - 50; ry += 46) if (!(ry > amtY - 20 && ry < amtY + as * 1.12)) line(PX, ry + 14, PW - PX, 1.5, 0.07);
  txt(title, PX, titleY, ts, Df, ink);
  line(PX, ruleY, PW - PX, 7, 0.95); line(PX, ruleY + 14, PW - PX, 2, 0.95);
  // greyed clauses: paragraph marks and redacted-looking text lines
  const clause = (rows, n0) => rows.forEach((ry, i) => {
    if (i === 0) txt('§ ' + n0, PX, ry - 15, 28, Bf, rgba(ink, 0.42));
    const w = (i === rows.length - 1 && rows.length > 1 ? 0.45 : 0.78 + 0.22 * rand(n0 * 7 + i)) * (inner - 64);
    line(PX + 64, ry, PX + 64 + w, 13, 0.15, 6.5);
  });
  clause(fill1, 3); clause(fill2, 4);
  txt(amount, PX, amtY, as, Df, ink);
  const aw = textWidth(amount, as, Df.font, Df.weight) + amount.length * Df.ls * as;
  const hl = band(under, PX + 6, PX + aw - 6, amtY + as * 0.56, as * 0.86, S.accent, 3);
  hl.path.style.opacity = 0.62;
  // signature line
  line(PX, sigLine, PW - PX, 3, 0.85);
  txt('×', PX + 4, sigLine - 62, 46, Bf, rgba(ink, 0.5));
  txt('Unterschrift', PX, sigLine + 18, 26, Bf, rgba(ink, 0.45));
  txt('Ort, Datum', PW - PX - textWidth('Ort, Datum', 26, Bf.font, Bf.weight) - 4, sigLine + 18, 26, Bf, rgba(ink, 0.45));

  // pen signature (signed)
  const sg = signature(PX + 70, sigLine - 26, Math.min(500, inner - 150), 11);
  const pen = declined ? null : [new Stroke(over, sg.word, { width: 8, color: ink, taperIn: 0.02, taperOut: 0.03, wobble: 0.3, seed: 4 }),
    new Stroke(over, sg.flourish, { width: 6.5, color: ink, taperIn: 0.05, taperOut: 0.45, wobble: 0.2, seed: 9 })];

  // rubber stamp: double frame, condensed caps, ink broken up by a noise mask
  let stamp = null;
  if (stampText) {
    const st = Math.min(170, (PW * 0.7) / Math.max(1, textWidth(stampText, 100, Cf.font, Cf.weight) / 100 + stampText.length * 0.08));
    const tw = textWidth(stampText, st, Cf.font, Cf.weight) + stampText.length * st * 0.08;
    const capH = st * 0.72, bw = tw + st * 0.7, bh = capH + st * 0.66;
    const defs = sv('defs', over);
    const filt = sv('filter', defs, { id: id + 'g', x: '-10%', y: '-10%', width: '120%', height: '120%' });
    sv('feTurbulence', filt, { type: 'fractalNoise', baseFrequency: '0.05', numOctaves: '4', seed: '7', result: 'n' });
    sv('feColorMatrix', filt, { in: 'n', type: 'matrix', values: '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4.2 0 0 0 3.55', result: 'm' });
    sv('feComposite', filt, { in: 'SourceGraphic', in2: 'm', operator: 'in' });
    const g = sv('g', over);
    const body = sv('g', g, { filter: `url(#${id}g)` });
    sv('rect', body, { x: -bw / 2, y: -bh / 2, width: bw, height: bh, rx: 14, fill: 'none', stroke: declined ? ink : S.accent, 'stroke-width': 11 });
    sv('rect', body, { x: -bw / 2 + 17, y: -bh / 2 + 17, width: bw - 34, height: bh - 34, rx: 6, fill: 'none', stroke: declined ? ink : S.accent, 'stroke-width': 3.5 });
    const T = sv('text', body, { x: 0, y: capH / 2, 'text-anchor': 'middle', fill: declined ? ink : S.accent, 'font-family': Cf.font, 'font-weight': Cf.weight, 'font-size': st, 'letter-spacing': st * 0.08 });
    T.textContent = stampText;
    // sits across the signature, nudging the bottom of the amount line
    const sy = declined ? lerp(amtY + as * 1.05, sigLine, compact ? 0.58 : 0.62) : sigLine - 40;
    stamp = { g, x: PW / 2 + (declined ? 24 : 150), y: sy, rot: declined ? -12 : -8, s: (declined ? 1 : 0.62) * (compact ? 0.8 : 1) };
    // lowest point of the rotated frame, so a half keeps the whole stamp above the TikTok line
    const r = Math.abs(stamp.rot) * Math.PI / 180;
    stamp.bottom = sy + stamp.s * (bw * Math.sin(r) + bh * Math.cos(r)) / 2;
  }

  // fit: full screen shows the whole sheet; a half shows the top of a bigger sheet running off the bottom edge
  let k, top;
  if (!compact) { k = Math.min(1.16, (W * 0.88) / PW, (safe - 130) / PH); top = (safe - PH * k) / 2 + 10; }
  else {
    const bot = Math.max(Ch, stamp ? stamp.bottom + 12 : 0);
    k = Math.min(1.08, (W * 0.84) / PW, (safe - 56) / bot); top = (safe - bot * k) / 2 + 4;
  }
  const cx = W / 2, cy = top + PH * k / 2;

  // ---- timing
  const tHl = 0.5, sigDur = clamp(d * 0.25, 0.5, 0.8), tSig = 0.74;
  const tStamp = declined ? clamp(d * 0.34, 0.8, 1.15) : tSig + sigDur + 0.18;
  const tOut = d - 0.42;

  return {
    sounds: stamp ? [{ t: tStamp, s: 'thud' }] : [], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slide up from below at an angle and settle with a little give
      const sp = spring(t - 0.04, 1.55, 0.74);
      let x = cx, yy = cy + (1 - sp) * H * 1.05, rot = lerp(-11, -2.4, sp), sc = k * (1 + 0.035 * (1 - clamp(sp)));
      // slow push while it holds, so the page never freezes
      sc *= 1 + 0.025 * ease.inOutCubic(seg(t, 0.6, tOut));
      // stamp hit: the sheet thumps down and shudders
      const dt = t - tStamp;
      if (stamp && dt > 0) {
        const sh = Math.exp(-dt * 10) * Math.sin(dt * 2 * Math.PI * 10);
        x += 13 * sh; yy += 7 * sh; rot += 0.7 * sh; sc *= 1 - 0.018 * Math.exp(-dt * 14);
      }
      // exit: whisk up and away before the panel leaves
      const po = ease.inCubic(seg(t, tOut, d - 0.06));
      yy -= po * H * 0.9; rot += po * 6;
      const tf = `translate(${x - PW / 2}px, ${yy - PH / 2}px) rotate(${rot}deg) scale(${sc})`;
      sheet.style.transform = tf;
      shade.style.transform = `translate(${x - PW / 2 + 10}px, ${yy - PH / 2 + 34}px) rotate(${rot}deg) scale(${sc * 0.98})`;
      shade.style.opacity = 0.9 * clamp(sp);

      hl.draw(ease.inOutCubic(seg(t, tHl, tHl + 0.32)));
      if (pen) {
        const p = seg(t, tSig, tSig + sigDur);
        // the word takes most of the time, the flourish is one fast flick
        pen[0].draw(ease.inOutCubic(clamp(p / 0.78)));
        pen[1].draw(ease.outCubic(seg(p, 0.8, 1)));
      }
      if (stamp) {
        // falls in from above the page (bigger, transparent), lands hard, ink settles
        const f = seg(t, tStamp - 0.16, tStamp), q = ease.inCubic(f);
        const s = stamp.s * (dt > 0 ? 1 + 0.025 * Math.exp(-dt * 16) * Math.cos(dt * 40) : lerp(2.2, 1, q));
        stamp.g.setAttribute('transform', `translate(${stamp.x} ${stamp.y}) rotate(${stamp.rot + (1 - q) * -6}) scale(${s})`);
        stamp.g.style.opacity = f <= 0 ? 0 : dt > 0 ? 0.94 : 0.15 + 0.6 * q;
      }
    },
  };
}
