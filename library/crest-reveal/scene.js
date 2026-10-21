// Crest reveal: a dial of thin ticks draws around the centre with a green head, the crest lands on a
// light medallion from 0.6 with a soft spring, one light sweep (masked to the logo's own pixels)
// crosses it, then the name sets in display type with a short green rule and the label.
// Full screen stacks crest over type; in a wide half the type sits beside the crest.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// initials for the fallback badge: "SSC Neapel" -> "SN", "Mercedes" -> "M"
const initials = name => name.split(/\s+/).filter(w => /^[\p{L}\d]/u.test(w)).slice(0, 3).map(w => w[0].toUpperCase()).join('') || 'B';

// split a long name into two balanced lines at a space
function twoLines(s) {
  const sp = [...s.matchAll(/ /g)].map(m => m.index);
  if (!sp.length) return [s];
  const at = sp.reduce((b, i) => (Math.abs(i - s.length / 2) < Math.abs(b - s.length / 2) ? i : b));
  return [s.slice(0, at), s.slice(at + 1)];
}

// monogram badge drawn in code when there is no crest image
function monogram(S, name, dark, N = 640) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), m = N / 2;
  g.strokeStyle = dark; g.lineWidth = N * 0.03;
  g.beginPath(); g.arc(m, m, N * 0.47, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = S.accent; g.lineWidth = N * 0.012;
  g.beginPath(); g.arc(m, m, N * 0.405, 0, Math.PI * 2); g.stroke();
  const txt = initials(name);
  let fs = N * 0.42;
  g.font = `${S.display.weight} ${fs}px "${S.display.font}"`;
  fs = Math.min(fs, fs * (N * 0.56) / g.measureText(txt).width);
  g.font = `${S.display.weight} ${fs}px "${S.display.font}"`;
  g.fillStyle = dark; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(txt, m, m + fs * 0.36);
  return c;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const name = String(C.name || '').trim();
  const label = String(C.label || '').trim();
  const img = ctx.assets.image('image');
  // the medallion is always the lighter of ink/bg so any crest reads; the type uses ink
  const light = lum(S.ink) > lum(S.bg) ? S.ink : S.bg, dark = light === S.ink ? S.bg : S.ink;

  // ---- layout: stacked when there's height, side by side in a wide half ----
  const safe = ctx.region?.safeH ?? H * 0.86;
  const my = Math.max(28, safe * 0.06), avail = safe - 2 * my;
  const side = !!name && avail < W * 0.78;
  const F = S.display.font, FW = S.display.weight;
  let lines = [], ns = 0, ls = 0, Do, cx, cy, tx = W / 2, nameY = [], ruleY = 0, labelY = 0;
  if (!side) {
    const maxN = Math.min(W * 0.14, avail * 0.1);
    if (name) {
      lines = [name]; ns = fitSize(lines, F, FW, W * 0.84, maxN, S.display.ls);
      if (ns < maxN * 0.7 && name.includes(' ')) { lines = twoLines(name); ns = fitSize(lines, F, FW, W * 0.84, maxN, S.display.ls); }
    }
    ls = label ? Math.max(44, ns * 0.42) : 0;
    const textH = name ? ns * 0.74 + (lines.length - 1) * ns * 1.02 + (label ? ns * 0.62 + ls * 0.74 + ls * 0.55 : 0) : 0;
    const gap = name ? Math.max(48, ns * 0.62) : 0;
    Do = Math.min(W * 0.74, avail - textH - gap);
    const top = my + (avail - (Do + gap + textH)) / 2;
    cx = W / 2; cy = top + Do / 2;
    let y = top + Do + gap + ns * 0.74;
    for (let i = 0; i < lines.length; i++) { nameY.push(y); y += ns * 1.02; }
    ruleY = nameY[nameY.length - 1] + ns * 0.36;
    labelY = ruleY + ns * 0.26 + ls * 0.74;
  } else {
    Do = Math.min(avail * 0.98, W * 0.43);
    const gap = Do * 0.1, col = W - 2 * 56 - Do - gap;
    const maxN = Math.min(Do * 0.36, 136);
    lines = [name]; ns = fitSize(lines, F, FW, col, maxN, S.display.ls);
    if (ns < maxN * 0.72 && name.includes(' ')) { lines = twoLines(name); ns = fitSize(lines, F, FW, col, maxN, S.display.ls); }
    ls = label ? Math.max(44, Math.min(ns * 0.44, 56)) : 0;
    while (label && ls > 44 && textWidth(label, ls, S.body.font, S.body.weight) > col) ls -= 2;
    const nw = Math.max(...lines.map(l => textWidth(l, ns, F, FW) + l.length * S.display.ls * ns));
    const lw = label ? textWidth(label, ls, S.body.font, S.body.weight) : 0;
    const gw = Do + gap + Math.min(col, Math.max(nw, lw));
    cx = (W - gw) / 2 + Do / 2; cy = my + avail / 2; tx = cx + Do / 2 + gap;
    const textH = ns * 0.74 + (lines.length - 1) * ns * 1.02 + (label ? ns * 0.56 + ls * 0.74 + ls * 0.5 : 0);
    let y = cy - textH / 2 + ns * 0.74;
    for (let i = 0; i < lines.length; i++) { nameY.push(y); y += ns * 1.02; }
    ruleY = nameY[nameY.length - 1] + ns * 0.34;
    labelY = ruleY + ns * 0.22 + ls * 0.74;
  }
  const D = Do / 1.32; // medallion diameter; the dial sits around it

  const shell = cutaway(ctx);
  const P = shell.panel;
  // timing scales down for short moments, the exit is fixed
  const k = clamp((d - 0.55) / 1.95, 0.6, 1), T = x => x * k;
  const tOut = d - 0.38;

  // ---- tick dial ----
  const NT = 96, r0 = D * 0.58, minor = D * 0.034, major = D * 0.07;
  const dial = el('svg', P, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const dg = el('g', dial);
  const hair = el('circle', dg, {}, { cx: 0, cy: 0, r: r0 - D * 0.03, fill: 'none', stroke: S.muted, 'stroke-width': 2, opacity: 0.55, transform: 'rotate(-90)' });
  const hairC = 2 * Math.PI * (r0 - D * 0.03);
  hair.setAttribute('stroke-dasharray', `${hairC} ${hairC}`);
  const ticks = Array.from({ length: NT }, (_, i) => {
    const big = i % 8 === 0, a = (i / NT) * Math.PI * 2 - Math.PI / 2;
    const line = el('line', dg, {}, { stroke: big ? S.ink : S.muted, 'stroke-width': big ? 4 : 2.5, 'stroke-linecap': 'butt' });
    return { line, big, a, len: i === 0 ? major * 1.25 : big ? major : minor, i };
  });

  // ---- medallion + crest ----
  const med = el('div', P, { position: 'absolute', left: cx - D / 2 + 'px', top: cy - D / 2 + 'px', width: D + 'px', height: D + 'px', zIndex: 8, transformOrigin: '50% 50%' });
  el('div', med, { position: 'absolute', inset: '0', borderRadius: '50%', background: light, boxShadow: `inset 0 0 0 2px ${rgba(S.muted, 0.45)}` });
  const art = img || monogram(S, name || 'BTA', dark);
  const iw = art.naturalWidth || art.width || 1, ih = art.naturalHeight || art.height || 1;
  const box = D * (img ? 0.64 : 0.86), sc = Math.min(box / iw, box / ih);
  const lw = iw * sc, lh = ih * sc;
  const crest = el('div', med, { position: 'absolute', left: (D - lw) / 2 + 'px', top: (D - lh) / 2 + 'px', width: lw + 'px', height: lh + 'px', transformOrigin: '50% 50%' });
  const pic = img ? img.cloneNode() : art;
  // multiply drops a logo's own white box into the light medallion
  Object.assign(pic.style, { position: 'absolute', left: '0', top: '0', width: lw + 'px', height: lh + 'px', display: 'block', mixBlendMode: img ? 'multiply' : 'normal' });
  crest.appendChild(pic);
  // the light sweep: a gradient band masked by the crest's own alpha
  const maskUrl = `url("${img ? img.src : art.toDataURL()}")`;
  const sweepBox = el('div', crest, { position: 'absolute', inset: '0', overflow: 'hidden', maskImage: maskUrl, webkitMaskImage: maskUrl, maskSize: '100% 100%', webkitMaskSize: '100% 100%', maskRepeat: 'no-repeat', webkitMaskRepeat: 'no-repeat' });
  const bw = Math.max(lw, lh) * 0.5;
  const band = el('div', sweepBox, { position: 'absolute', left: '0', top: -lh + 'px', width: bw + 'px', height: lh * 3 + 'px',
    background: `linear-gradient(90deg, ${rgba(light, 0)} 0%, ${rgba(light, 0.6)} 34%, ${rgba(light, 1)} 50%, ${rgba(light, 0.6)} 66%, ${rgba(light, 0)} 100%)` });

  // ---- type ----
  const nameK = lines.map((l, i) => {
    const w = textWidth(l, ns, F, FW) + (l.length - 1) * S.display.ls * ns;
    return new KineticText(P, [{ at: 0, text: l, dur: 0.5 }, { at: 10, text: '', dur: 0.28 }], {
      family: F, weight: FW, size: ns, ls: S.display.ls, color: S.ink, x: side ? tx + w / 2 : W / 2, y: nameY[i], z: 20, stagger: 0.022, roll: 0.5, blur: 8 });
  });
  const labelW = label ? textWidth(label, ls, S.body.font, S.body.weight) : 0;
  const labelK = label ? new KineticText(P, [{ at: 0, text: label, dur: 0.42 }, { at: 10, text: '', dur: 0.24 }], {
    family: S.body.font, weight: S.body.weight, size: ls, ls: S.body.ls, color: S.muted, x: side ? tx + labelW / 2 : W / 2, y: labelY, z: 20, stagger: 0.008, roll: 0.45, blur: 6 }) : null;
  const ruleW = side ? Math.min(140, ns * 1.3) : Math.min(150, ns * 1.4);
  const rule = name ? el('div', P, { position: 'absolute', left: (side ? tx : W / 2 - ruleW / 2) + 'px', top: ruleY - 3 + 'px', width: ruleW + 'px', height: '6px', background: S.accent, zIndex: 20, transformOrigin: side ? '0 50%' : '50% 50%' }) : null;

  return {
    sounds: [{ t: T(0.26) + 0.08, s: 'pop-soft' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [cx, cy]);
      const out = ease.inCubic(seg(t, tOut, tOut + 0.3));

      // dial: ticks run clockwise from 12 o'clock behind a green head, then retract on the exit
      const dA = T(0.1), dB = T(0.95);
      const head = ease.inOutCubic(seg(t, dA, dB)) * (NT + 3);
      const back = ease.inQuart(seg(t, tOut - 0.02, tOut + 0.26)) * NT;
      const rot = -24 * (1 - ease.outCubic(seg(t, dA, dB + 0.2))) + 5 * seg(t, dB, d);
      dg.setAttribute('transform', `translate(${cx} ${cy}) rotate(${rot})`);
      hair.setAttribute('stroke-dashoffset', hairC * (1 - clamp(head / NT)) - hairC * (back / NT));
      hair.style.opacity = 0.55 * (1 - out);
      for (const tk of ticks) {
        const grow = ease.outCubic(clamp(head - tk.i, 0, 2.5) / 2.5) * (1 - clamp(back - (NT - 1 - tk.i)));
        if (grow <= 0.001) { tk.line.style.display = 'none'; continue; }
        tk.line.style.display = '';
        const near = head < NT + 2 && tk.i > head - 5;
        const L = tk.len * grow * (near ? 1.35 : 1);
        const c = Math.cos(tk.a), s = Math.sin(tk.a);
        tk.line.setAttribute('x1', c * r0); tk.line.setAttribute('y1', s * r0);
        tk.line.setAttribute('x2', c * (r0 + L)); tk.line.setAttribute('y2', s * (r0 + L));
        tk.line.setAttribute('stroke', near || tk.i === 0 ? S.accent : tk.big ? S.ink : S.muted);
      }

      // medallion lands from 0.6 with a soft settle; the crest itself trails a beat behind
      const mA = T(0.26);
      const m = spring(t - mA, 2.1, 0.62), c2 = spring(t - mA - 0.06, 2.4, 0.6);
      const ms = (0.6 + 0.4 * m) * (1 - 0.1 * out);
      med.style.opacity = clamp((t - mA) / 0.12) * (1 - out * out);
      med.style.transform = `translateY(${-out * D * 0.08}px) scale(${ms})`;
      crest.style.transform = `scale(${0.86 + 0.14 * c2})`;
      // one sweep, left to right, a little after the settle
      const sw = ease.inOutCubic(seg(t, T(0.9), T(0.9) + 0.6));
      band.style.display = sw > 0 && sw < 1 ? '' : 'none';
      band.style.transform = `translateX(${lerp(-bw * 1.4, lw + bw * 0.4, sw)}px) rotate(18deg)`;

      // type: name sets, rule draws, label follows; all roll out on the exit
      const nA = T(0.78);
      nameK.forEach((K, i) => { K.keys[1].at = tOut - nA - i * 0.03; K.frame(t - nA - i * 0.07); });
      if (rule) {
        const rp = ease.outQuart(seg(t, T(1.0), T(1.0) + 0.32)) * (1 - ease.inCubic(seg(t, tOut, tOut + 0.22)));
        rule.style.transform = `scaleX(${rp})`;
        rule.style.display = rp > 0.002 ? '' : 'none';
      }
      if (labelK) { const lA = T(1.06) + (lines.length - 1) * 0.07; labelK.keys[1].at = tOut + 0.04 - lA; labelK.frame(t - lA); }
    },
  };
}
