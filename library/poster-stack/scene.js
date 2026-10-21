// Street-poster type stack: words slam in on the beat and lock into one justified column,
// each sized to the same width. Outline / accent block / solid alternate; the key word gets circled in paint.
import { el, stage } from '/engine/src/util.js';
import { Stroke, loop } from '/engine/src/paint.js';
import { cutaway, ease, seg, spring, clamp } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, F = S.display;
  const shell = cutaway(ctx, { inDur: 0.22 });

  // 2-5 short lines; a single long line is split into words
  let lines = (ctx.content.lines || []).map(s => String(s).trim()).filter(Boolean);
  if (lines.length === 1 && /\s/.test(lines[0])) {
    const w = lines[0].split(/\s+/), per = Math.ceil(w.length / 5);
    lines = Array.from({ length: Math.ceil(w.length / per) }, (_, i) => w.slice(i * per, i * per + per).join(' '));
  }
  if (!lines.length) lines = ['Launch', 'before', 'you feel', 'ready'];
  lines = lines.slice(0, 5).map(s => s.toUpperCase());
  const n = lines.length;

  // the marked word: the accent field if it appears, else the last line
  const acc = String(ctx.content.accent || '').trim().toUpperCase();
  let ai = acc ? lines.findLastIndex(l => l.includes(acc)) : -1;
  const sub = ai >= 0 && acc !== lines[ai] ? [lines[ai].lastIndexOf(acc), acc.length] : null;
  if (ai < 0) ai = n - 1;
  // one accent block (just before the marked word), the rest alternate solid / outline
  const bi = n < 2 ? -1 : ai > 0 ? ai - 1 : 1;
  const kinds = lines.map((_, i) => (i === bi ? 'block' : i === ai ? 'solid' : i % 2 ? 'outline' : 'solid'));
  if (n >= 3 && !kinds.includes('outline')) { const j = kinds.findIndex((k, i) => k === 'solid' && i !== ai); if (j >= 0) kinds[j] = 'outline'; }

  const WS = 0.09; // tight tracking eats word spaces: open them back up
  const ink = (text, size, ls) => {
    mc.font = `${F.weight} ${size}px "${F.font}"`; mc.letterSpacing = ls + 'px'; mc.wordSpacing = size * WS + 'px';
    const m = mc.measureText(text);
    return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, fa: m.fontBoundingBoxAscent, fd: m.fontBoundingBoxDescent, adv: m.width };
  };
  const capK = ink('H', 100, 0).a / 100;
  // size a line so its ink spans exactly `tw`; very short words cap out and track open instead
  const fit = (text, tw, maxSize, open = 0) => {
    const k = F.ls + open;
    let size = Math.min(maxSize, tw / (ink(text, 100, k * 100).w / 100));
    if (size < maxSize) size = Math.min(maxSize, size * tw / ink(text, size, k * size).w);
    let ls = k * size;
    const short = tw - ink(text, size, ls).w;
    if (short > 1 && text.length > 1) ls += Math.min(short / (text.length - 1), size * 0.2);
    return { size, ls, ...ink(text, size, ls) };
  };
  const layout = pw => {
    const g = pw * 0.032, padX = pw * 0.045, padY = pw * 0.03;
    const L = lines.map((text, i) => {
      const kind = kinds[i], py = kind === 'block' ? padY : 0;
      // outlines get a little air so their strokes don't fuse
      const f = kind === 'outline' ? fit(text, pw * 0.985, pw * 0.48, 0.025) : fit(text, kind === 'block' ? pw - 2 * padX : pw, pw * 0.48);
      const cap = f.size * capK;
      return { text, kind, ...f, cap, py, h: cap + 2 * py, ix: (pw - f.w) / 2 };
    });
    const rT = Math.max(4, pw * 0.009);
    return { L, g, pw, rT, total: L.reduce((a, l) => a + l.h, 0) + g * (n - 1) + 2 * (g + rT) };
  };
  // fit the stack inside the TikTok-safe part of the stage (full screen or one half)
  const safe = (ctx.region && ctx.region.safeH) || H * 0.86, maxT = Math.min(H * 0.76, safe * 0.8);
  let P = layout(Math.min(960, W - 120));
  for (let k = 0; k < 2 && P.total > maxT; k++) P = layout(P.pw * maxT / P.total);
  const { L, g, pw, rT } = P;
  const x0 = (W - pw) / 2, cy = Math.min(H * 0.48, safe * 0.53);

  // timing: one word per beat, then the mark, then hold
  const t0 = 0.2, beat = clamp((d - 1.45) / n, 0.13, 0.32);
  const land = L.map((_, i) => t0 + i * beat), tl = land[n - 1];
  const m0 = tl + Math.min(0.2, beat * 0.8), m1 = m0 + clamp(d * 0.12, 0.22, 0.34);

  const wrap = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${W / 2}px ${cy}px` });
  const rule = () => el('div', wrap, { position: 'absolute', left: x0 + 'px', top: '0', width: pw + 'px', height: rT + 'px', background: S.ink });
  const ruleA = rule(), ruleB = rule();

  const font = { fontFamily: `"${F.font}"`, fontWeight: F.weight, whiteSpace: 'pre', position: 'absolute' };
  const G = L.map((l, i) => {
    const box = el('div', wrap, { position: 'absolute', left: '0', top: '0', width: pw + 'px', height: l.h + 'px', transformOrigin: `${pw / 2}px ${l.h / 2}px`, willChange: 'transform' });
    const block = l.kind === 'block' ? el('div', box, { position: 'absolute', inset: '0', background: S.accent, transformOrigin: '0 50%' }) : null;
    const base = (l.size - (l.fa + l.fd)) / 2 + l.fa;
    const txt = color => {
      const e = el('div', box, { ...font, left: l.ix + l.l + 'px', top: l.py + l.cap - base + 'px', fontSize: l.size + 'px', lineHeight: l.size + 'px', letterSpacing: l.ls + 'px', wordSpacing: l.size * WS + 'px', color });
      e.textContent = l.text;
      return e;
    };
    // print misregistration: an accent copy that snaps into place on impact
    const ghost = l.kind === 'block' ? null : txt(S.accent);
    // outline = a fat ink stroke under a bg-coloured fill, so only the outer edge shows
    // (a plain text-stroke would expose the overlapping contours inside variable fonts)
    if (l.kind === 'outline') txt(S.ink).style.setProperty('-webkit-text-stroke', `${Math.max(5, l.size * 0.042).toFixed(1)}px ${S.ink}`);
    txt(l.kind === 'block' ? S.onBand : l.kind === 'outline' ? S.bg : S.ink);
    return { box, block, ghost, l, i };
  });

  // the mark: a hand-painted loop around the key word, riding with its line
  const A = G[ai], al = A.l;
  let s0 = al.ix, s1 = al.ix + al.w;
  if (sub && sub[0] >= 0) {
    const pre = ink(al.text.slice(0, sub[0]), al.size, al.ls).adv, sm = ink(acc, al.size, al.ls), ox = al.ix + al.l;
    s0 = ox + pre - sm.l; s1 = ox + pre + sm.r;
  }
  const mcx = (s0 + s1) / 2, room = Math.min(x0 + mcx, W - x0 - mcx) - 14;
  const svg = el('svg', A.box, { position: 'absolute', left: '0', top: '0', width: pw + 'px', height: al.h + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${pw} ${al.h}` });
  const mark = new Stroke(svg, loop(mcx, al.h / 2 + g * 0.12, Math.min(room / 1.08, (s1 - s0) / 2 + pw * 0.05), al.h / 2 + g * 0.75, { turns: 1.14, start: -2.5, seed: 3, jitter: 0.035, tilt: -0.045 }),
    { width: Math.max(9, pw * 0.026), color: S.paint, taperIn: 0.04, taperOut: 0.18, wobble: 0.08, seed: 4 });

  // the stack recentres as each word lands: `add` is the height each word brings, `offs` its slot
  const add = L.map((l, i) => l.h + (i ? g : 0));
  const offs = L.map((_, i) => L.slice(0, i).reduce((a, l) => a + l.h + g, 0));

  return {
    sounds: land.filter((x, i) => x >= 0.3 && (beat >= 0.25 || i === n - 1)).slice(-3).map(x => ({ t: x, s: 'thud' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      let shift = 0, push = 0, jolt = 0;
      for (let k = 0; k < n; k++) {
        const dt = t - land[k];
        if (dt < 0) continue;
        shift -= add[k] / 2 * spring(dt, 2.8, 0.52);
        push += add[k] * spring(dt, 7, 0.62);
        jolt += Math.exp(-dt * 16) * Math.sin(dt * 38) * pw * 0.009;
      }
      const yTop = cy + shift + jolt;
      // the column rules draw out from the centre, then get shoved apart
      const rs = ease.outExpo(seg(t, 0.04, 0.34));
      ruleA.style.transform = `translateY(${yTop - g - rT}px) scaleX(${rs})`;
      ruleB.style.transform = `translateY(${yTop + push + g}px) scaleX(${rs})`;

      for (const { box, block, ghost, l, i } of G) {
        const dt = t - land[i];
        box.style.display = dt < 0 ? 'none' : '';
        if (dt < 0) continue;
        // slap onto the wall: arrives oversized and tilted, springs flat
        const sp = spring(dt, 3.3, 0.46);
        let sc = 1 + 0.4 * (1 - sp);
        const rot = (i % 2 ? 2.6 : -2.6) * (1 - sp);
        if (i === ai) sc += 0.045 * Math.sin(Math.PI * seg(t, m1 - 0.1, m1 + 0.22));
        box.style.transform = `translate(${x0}px, ${yTop + offs[i]}px) rotate(${rot}deg) scale(${sc})`;
        if (block) block.style.transform = `scaleX(${ease.outExpo(seg(dt, 0, 0.18))})`;
        if (ghost) {
          const q = seg(dt, 0, 0.13);
          ghost.style.display = q >= 1 ? 'none' : '';
          ghost.style.translate = `${(1 - q) * pw * 0.014}px ${(1 - q) * pw * 0.011}px`;
        }
      }
      mark.draw(ease.inOutCubic(seg(t, m0, m1)));
      // slow push-in while it holds
      wrap.style.transform = `scale(${1 + 0.05 * ease.inOutCubic(seg(t, tl, d))})`;
    },
  };
}
