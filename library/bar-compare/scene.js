// Bar comparison: an axis draws down, then 2-4 bars shoot out of it on staggered springs (a hairline
// that fattens into a bar), each value counting up as it rides the tip. One bar is in accent; once
// everything lands the others step back and its value gets a painted loop. Bars rewind into the axis to exit.
import { el, stage } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { Stroke, loop } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');

// "Hotel: €12" -> { label: 'Hotel', pre: '€', num: 12, dec: 0, ... }; "Hotel €12" works too
function parseItem(str) {
  const s = String(str || '').trim();
  let label = s, val = '';
  const c = s.indexOf(':');
  if (c >= 0) { label = s.slice(0, c).trim(); val = s.slice(c + 1).trim(); }
  else { const m = s.match(/^(.*?)\s+(\S*\d.*)$/); if (m) { label = m[1].trim(); val = m[2].trim(); } }
  const m = val.match(/^(.*?)(\d[\d.,'\s]*\d|\d)(.*)$/);
  if (!m) return { label, val, num: NaN };
  const [, pre, n, suf] = m;
  // a final . or , with 1-2 digits is the decimal point; any other separator groups thousands
  const dm = n.match(/[.,](\d{1,2})$/);
  const dec = dm ? dm[1].length : 0, sep = dm ? n[n.length - dec - 1] : '.';
  const int = dm ? n.slice(0, -dec - 1) : n;
  const group = (int.match(/[.,'\s]/) || [''])[0];
  const num = parseFloat(int.replace(/[.,'\s]/g, '') + (dec ? '.' + dm[1] : ''));
  return { label, val, pre, suf, num, dec, sep, group };
}
const fmt = (it, v) => {
  if (!isFinite(it.num)) return it.val;
  let [a, b] = v.toFixed(it.dec).split('.');
  if (it.group) a = a.replace(/\B(?=(\d{3})+(?!\d))/g, it.group);
  return it.pre + a + (b ? it.sep + b : '') + it.suf;
};

const hex = c => (/^#[0-9a-f]{6}$/i.test(c) ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : null);
const mixHex = (a, b, p) => {
  const A = hex(a), B = hex(b);
  return A && B ? '#' + A.map((v, i) => Math.round(v + (B[i] - v) * p).toString(16).padStart(2, '0')).join('') : b;
};
const dark = c => { const A = hex(c); return A ? A[0] * 0.3 + A[1] * 0.59 + A[2] * 0.11 < 110 : false; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const F = S.display.font, FW = S.display.weight, LS = S.display.ls, SC = S.display.scale || 1;
  const BF = S.body.font, BW = S.body.weight, BLS = S.body.ls;

  const raw = (Array.isArray(C.items) ? C.items : String(C.items || '').split('\n')).map(x => String(x).trim()).filter(Boolean);
  const items = (raw.length ? raw : ['Hotel: €12', 'Station: €9', 'Keeper: €4.50']).slice(0, 4).map(parseItem);
  const n = items.length;

  // which bar wins the accent: the named one, else the biggest
  const want = String(C.highlight || '').trim().toLowerCase();
  let hi = want ? items.findIndex(it => it.label.toLowerCase() === want) : -1;
  if (hi < 0 && want) hi = items.findIndex(it => it.label.toLowerCase().includes(want) || want.includes(it.label.toLowerCase()));
  if (hi < 0) hi = items.reduce((b, it, i) => (isFinite(it.num) && !(it.num <= items[b].num) ? i : b), 0);

  // --- sizes (designed at 1920 tall, shrunk to fit shorter frames) ------------------------------
  const base = n <= 2 ? { h: 210, lab: 80, val: 200 } : n === 3 ? { h: 184, lab: 74, val: 176 } : { h: 144, lab: 64, val: 144 };
  // short frames (a half of a stacked clip): tighter rows, fill a bit more of the height
  const short = H < W * 1.3, gapK = short ? 0.42 : 0.72;
  // everything readable stays above TikTok's caption overlay
  const SH = Math.min(H, (ctx.region && ctx.region.safeH) || H);
  const unitH = n * (base.lab * 1.3 + base.h) + (n - 1) * base.h * gapK;
  const s = Math.min(1, Math.min(H * (short ? 0.76 : 0.74), SH * 0.82) / unitH);
  const h = base.h * s, lab = Math.max(44, base.lab * (short ? Math.min(1, s * 1.22) : s)), rowGap = base.h * gapK * s;
  const texts = items.map(it => fmt(it, isFinite(it.num) ? it.num : 0));
  const wAt = (str, size) => textWidth(str, size, F, FW) + str.length * LS * size;
  const widest = Math.max(...texts.map(x => wAt(x, 100)), 1);
  const vs0 = Math.min(base.val * s * SC * (short ? 1.15 : 1), (360 / widest) * 100);

  // display-font metrics: digit height, and where the baseline sits in a line-height:1 box
  mc.font = `${FW} 100px "${F}"`;
  const CAP = mc.measureText('0').actualBoundingBoxAscent / 100;
  const mh = mc.measureText('Hg');
  const BASE = ((100 - (mh.fontBoundingBoxAscent + mh.fontBoundingBoxDescent)) / 2 + mh.fontBoundingBoxAscent) / 100;

  const content = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const paint = el('svg', content, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 30, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });

  // value labels (tabular figures so the count doesn't wobble), measured in the DOM once
  const vals = items.map((it, i) => {
    const node = el('div', content, { position: 'absolute', left: '0', top: '0', font: `${FW} ${vs0}px "${F}"`, letterSpacing: LS + 'em', lineHeight: '1',
      whiteSpace: 'pre', fontVariantNumeric: 'tabular-nums', color: S.ink, zIndex: 20, transformOrigin: '0 50%', willChange: 'transform' });
    node.textContent = texts[i];
    return { node, w0: node.offsetWidth || wAt(texts[i], vs0) };
  });

  // --- horizontal layout: bar lengths in proportion, the whole block centred ----------------------
  const nums = items.map(it => it.num).filter(isFinite), top = Math.max(...nums, 0);
  const ratio = items.map((it, i) => (top > 0 && isFinite(it.num) ? Math.max(0.07, it.num / top) : 1 - i * 0.2));
  const hiK = 1.1, margin = 76;
  // the winner's value sits further off its tip so the loop clears the bar
  let vs = vs0;
  const gapOf = i => vs * (i === hi ? 0.52 : 0.24);
  const extra = i => gapOf(i) + vals[i].w * (i === hi ? hiK : 1) + (i === hi ? vs * 0.34 : 0);
  const fitLen = () => Math.min(780, ...ratio.map((r, i) => (W - 2 * margin - extra(i)) / r));
  // wide values (€1,850) would starve the bars: trade a little type size for bar length
  const size = v => { vs = v; vals.forEach(x => (x.w = (x.w0 * v) / vs0)); };
  size(vs0);
  for (let k = 0; k < 10 && fitLen() < (short ? 400 : 600) && vs > (short ? lab * 1.7 : Math.max(lab * 1.25, 96 * s)); k++) size(vs * 0.94);
  vals.forEach(x => (x.node.style.fontSize = vs + 'px'));
  const maxLen = fitLen();
  const lens = ratio.map(r => r * maxLen);
  const blockW = Math.max(...lens.map((l, i) => l + extra(i)));
  const L = Math.round((W - blockW) / 2);

  // --- vertical layout --------------------------------------------------------------------------
  const rowH = lab * 1.3 + h, total = n * rowH + (n - 1) * rowGap;
  const y0 = Math.max(lab * 0.9, Math.min((short ? SH * 0.5 : H * 0.49) - total / 2, SH - h * 0.6 - total));
  const rows = items.map((it, i) => {
    const yl = y0 + i * (rowH + rowGap) + lab * 0.78; // label baseline
    const cy = yl + lab * 0.52 + h / 2;               // bar centre
    return { it, i, yl, cy, len: lens[i], isHi: i === hi };
  });

  // --- timeline (staggers compress for short moments, springs keep their speed) ------------------
  const kk = clamp((d - 1.8) / 1.0);
  const st = lerp(0.075, 0.13, kk);
  const tAx = 0.1, tBar = 0.24 + (n === 2 ? st * 0.4 : 0);
  rows.forEach(r => (r.t0 = tBar + r.i * st));
  const tCount = lerp(0.42, 0.62, kk);
  const tLoop = tBar + (n - 1) * st + lerp(0.36, 0.48, kk), dLoop = lerp(0.26, 0.38, kk);
  const tOut = d - (d > 2.2 ? 0.56 : 0.4);

  // axis + faint guides at thirds of the longest bar
  const axTop = y0 - lab * 0.35, axBot = y0 + total + h * 0.32;
  const axW = Math.max(3, 5 * s);
  const axis = el('div', content, { position: 'absolute', left: L - axW / 2 + 'px', top: axTop + 'px', width: axW + 'px', height: axBot - axTop + 'px',
    background: S.ink, borderRadius: axW + 'px', transformOrigin: '50% 0%', zIndex: 15 });
  const guideCol = mixHex(S.bg, S.muted, 0.42);
  const guides = [1 / 3, 2 / 3, 1].map(f => el('div', content, { position: 'absolute', left: L + maxLen * f - 1 + 'px', top: axTop + 'px', width: '2px', height: axBot - axTop + 'px',
    background: `repeating-linear-gradient(to bottom, ${guideCol} 0 ${10 * s}px, transparent ${10 * s}px ${22 * s}px)`, transformOrigin: '50% 0%', zIndex: 1 }));

  const quiet = mixHex(S.bg, S.muted, dark(S.bg) ? 0.46 : 0.3);
  rows.forEach(r => {
    r.bar = el('div', content, { position: 'absolute', left: L + 'px', top: '0', height: h + 'px', background: r.isHi ? S.accent : quiet,
      borderRadius: `0 ${h * 0.2}px ${h * 0.2}px 0`, zIndex: r.isHi ? 6 : 5 });
    const lw = textWidth(r.it.label, lab, BF, BW) + r.it.label.length * BLS * lab;
    r.label = r.it.label ? new KineticText(content, [{ at: 0, text: r.it.label, dur: 0.42 }], {
      family: BF, weight: r.isHi ? Math.min(800, BW + 200) : Math.min(800, BW + 50), size: lab, ls: BLS, color: S.ink,
      x: L + axW * 4 + lw / 2, y: r.yl, z: 20, stagger: 0.014, roll: 0.5 }) : null;
  });

  // the painted loop around the highlighted value
  const H0 = rows[hi], hv = vals[hi];
  const lcx = L + H0.len + gapOf(hi) + (hv.w * hiK) / 2, lcy = H0.cy - vs * 0.02;
  const ring = new Stroke(paint, loop(lcx, lcy, (hv.w * hiK) / 2 + vs * 0.28, (vs * hiK * CAP) / 2 + vs * 0.34, { turns: 1.16, start: -2.5, seed: 3, jitter: 0.04, tilt: -0.07 }),
    { width: Math.max(8, vs * 0.07), color: S.paint, taperIn: 0.08, taperOut: 0.25, wobble: 0.08, seed: 5 });

  return {
    sounds: [{ t: tLoop + dLoop * 0.4, s: 'pop' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // a slow push once everything has landed
      const push = 1 + 0.03 * ease.inOutCubic(seg(t, tLoop - 0.2, d));
      content.style.transformOrigin = `${W / 2}px ${H0.cy}px`;
      content.style.transform = `scale(${push})`;

      const ax = ease.outQuart(seg(t, tAx, tAx + 0.5)), axOut = ease.inCubic(seg(t, tOut + 0.12, tOut + 0.36));
      axis.style.transform = `scaleY(${ax * (1 - axOut)})`;
      axis.style.transformOrigin = axOut > 0 ? '50% 100%' : '50% 0%';
      guides.forEach((g, i) => {
        const p = ease.outCubic(seg(t, tAx + 0.12 + i * 0.06, tAx + 0.6 + i * 0.06));
        g.style.transform = `scaleY(${p})`;
        g.style.opacity = 1 - seg(t, tOut, tOut + 0.2);
      });

      // focus: the other rows step back while the loop draws
      const focus = ease.inOutCubic(seg(t, tLoop - 0.05, tLoop + 0.3));
      for (const r of rows) {
        // exit: a small wind-up, then the bar rewinds into the axis
        const out = ease.inBack(seg(t, tOut + (n - 1 - r.i) * 0.04, tOut + (n - 1 - r.i) * 0.04 + 0.34), 0.8);
        const g = spring(t - r.t0, 1.75, 0.62);
        const len = Math.max(0, r.len * g * (1 - out));
        // shoots out as a hairline, fattens into a bar; the winner gives a little thump when it's circled
        const fat = ease.outCubic(seg(t, r.t0 + 0.04, r.t0 + 0.4));
        const k = t - tLoop - dLoop * 0.4;
        const thump = r.isHi && k > 0 ? 0.1 * Math.exp(-k * 7) * Math.sin(k * Math.PI * 2 * 2.4) : 0;
        const hh = h * lerp(0.1, 1, fat) * (1 + thump) * (1 - 0.5 * clamp(out));
        const bs = r.bar.style;
        bs.display = len < 0.5 ? 'none' : '';
        bs.width = len + 'px'; bs.height = hh + 'px';
        bs.transform = `translateY(${r.cy - hh / 2}px)`;

        const dim = r.isHi ? 1 : 1 - 0.5 * focus;
        const v = vals[r.i], c = ease.outCubic(seg(t, r.t0, r.t0 + tCount));
        const txt = fmt(r.it, isFinite(r.it.num) ? r.it.num * c : 0);
        if (v.node.textContent !== txt) v.node.textContent = txt;
        const vin = ease.outBack(seg(t, r.t0 + 0.02, r.t0 + 0.26), 1.6);
        const vo = clamp(seg(t, r.t0 + 0.02, r.t0 + 0.1)) * (1 - seg(out, 0.1, 0.7)) * dim;
        v.node.style.display = vo <= 0.002 ? 'none' : '';
        v.node.style.opacity = vo;
        v.node.style.transform = `translate(${L + len + gapOf(r.i)}px, ${r.cy - (BASE * vs - (CAP * vs) / 2)}px) scale(${(0.6 + 0.4 * vin) * (r.isHi ? lerp(1, hiK, ease.outBack(focus, 2)) : 1)})`;

        r.label?.frame(t - (r.t0 - 0.08), { opacity: (r.isHi ? 1 : 1 - 0.5 * focus) * (1 - clamp(out)), dy: -clamp(out) * lab * 0.4 });
      }

      const erase = ease.inCubic(seg(t, tOut - 0.04, tOut + 0.22));
      ring.draw(ease.inOutCubic(seg(t, tLoop, tLoop + dLoop)), 1, erase);
    },
  };
}
