// Lesson card: a large condensed index ("LEKTION" left, the number right) slides onto the grid, a hairline
// rule draws across the column under it, then the lesson sets in display type, word by word rising out of
// line masks, and one key word gets a painted underline laid down behind it. Grid-strict, left-aligned,
// the whole block optically centred in the TikTok-safe field. Exit runs the same moves in reverse, upwards.
import { el, stage } from '/engine/src/util.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const TRIM = /^[\s"'„“”‚‘’«»‹›]+|[\s"'„“”‚‘’«»‹›]+$/g;
const bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// least-ragged line breaks (no lone short word left hanging on the last line)
function setLines(words, wd, maxW) {
  const n = words.length, best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0; i--) {
    const w = wd(words.slice(i, j).join(' '));
    if (w > maxW && j - i > 1) break;
    const last = j === n, slack = (maxW - w) / maxW;
    let c = (last ? 0 : slack * slack) + 0.08;
    if (last && j - i === 1 && n > 2 && w < maxW * 0.4) c += 0.6;
    if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; }
  }
  const lines = [];
  for (let j = n; j > 0; j = from[j]) lines.unshift(words.slice(from[j], j));
  return lines;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const lesson = (String(C.lesson || '').replace(TRIM, '').trim() || 'Pünktlichkeit ist Respekt').slice(0, 72);
  const rawNum = String(C.number || '').trim().toUpperCase().slice(0, 4);
  const num = /^\d$/.test(rawNum) ? '0' + rawNum : rawNum;
  const words = lesson.split(/\s+/).filter(Boolean);
  const accent = bare(C.accent || '') || bare(words.slice().sort((a, b) => bare(b).length - bare(a).length)[0] || '');
  const safe = ctx.region?.safeH ?? H * 0.86;
  const wide = H < W * 1.25;

  // ---- grid ---------------------------------------------------------------
  const M = 84, colW = W - 2 * M;
  const D = { font: S.display.font, weight: S.display.weight, ls: S.display.ls };
  const K = { font: S.cond.font, weight: S.cond.weight, ls: 0.02 };
  const lh = 1.02;
  const wdAt = size => s => textWidth(s, size, D.font, D.weight) + s.length * D.ls * size;
  // half / no number: one index row, "LEKTION" left and the number right, on the rule.
  // full screen with a number: "LEKTION" top-left, a giant outlined numeral right-aligned on the rule.
  const hero = !wide && !!num;
  const capK = 0.7;                                // Bebas cap height ≈ 0.7 em
  const idxK = wide ? 0.86 : 1.12, gapA = 0.2, gapB = 0.42, tail = wide ? 0.22 : 0.34; // in lesson-size units
  const heroCap = Math.min(safe * 0.25, 430);
  const headH = size => hero ? heroCap : size * idxK * capK;
  const blockH = (size, n) => headH(size) + size * (gapA + gapB + n * lh + tail);
  const room = wide ? safe - 2 * Math.max(40, safe * 0.08) : Math.min(safe - 220, 1200);
  let size = wide ? 136 : 168, lines;
  for (let i = 0; i < 40; i++) {
    const wd = wdAt(size);
    lines = setLines(words, wd, colW);
    const fits = words.every(w => wd(w) <= colW) && lines.every(l => wd(l.join(' ')) <= colW + 2);
    if (fits && lines.length <= 4 && blockH(size, lines.length) <= room) break;
    size *= 0.95;
  }
  size = Math.max(44, size);
  const wd = wdAt(size);
  const bh = blockH(size, lines.length);
  const top = Math.max(40, (safe - bh) / 2 - (wide ? 0 : safe * 0.01));
  const idxBase = top + headH(size);               // baseline of the index row / numeral
  const ruleY = idxBase + size * gapA;
  const textTop = ruleY + size * gapB;             // top of the first lesson line box

  const stageEl = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 20, transformOrigin: `${M}px ${top + bh / 2}px` });
  shell.paint.style.zIndex = 10;                   // paint sits behind the type

  // ---- index: "LEKTION" slides in from the left, the number rises, each in its own mask
  const mask = (x, y, w, h, align = 'left') => {
    const m = el('div', stageEl, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', overflow: 'hidden' });
    const inner = el('div', m, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: h + 'px', whiteSpace: 'pre', textAlign: align, boxSizing: 'border-box' });
    return { m, inner };
  };
  const cond = px => ({ fontFamily: `"${K.font}"`, fontWeight: K.weight, fontSize: px + 'px', letterSpacing: K.ls + 'em', lineHeight: px + 'px', color: S.ink });
  // a Bebas line box of 1 em puts the baseline ~0.86 em down
  const labelSize = hero ? Math.round(size * 0.66) : size * idxK;
  const labelBase = hero ? top + labelSize * capK : idxBase;
  const labelW = textWidth('LEKTION', labelSize, K.font, K.weight) + 7 * K.ls * labelSize;
  const label = mask(M - 4, labelBase - labelSize * 0.86, labelW + 12, labelSize);
  Object.assign(label.inner.style, cond(labelSize), { paddingLeft: '4px' });
  label.inner.textContent = 'LEKTION';
  let numEl = null, numH = 0;
  if (num) {
    const ns = hero ? heroCap / capK : size * idxK;
    numH = ns;
    numEl = mask(W - M - colW * 0.6, idxBase - ns * 0.86, colW * 0.6 + 6, ns, 'right');
    Object.assign(numEl.inner.style, cond(ns), { color: 'transparent', WebkitTextStroke: `${Math.max(2, ns * (hero ? 0.011 : 0.018))}px ${S.ink}`, paddingRight: '6px', letterSpacing: '0.03em' });
    numEl.inner.textContent = num;
  }
  const idxBoxH = labelSize;

  // ---- rule: hairline across the column, plus a short heavier lead in the accent
  const ruleH = Math.max(3, Math.round(size * 0.028));
  const rule = el('div', stageEl, { position: 'absolute', left: M + 'px', top: ruleY + 'px', width: colW + 'px', height: ruleH + 'px', background: S.ink, transformOrigin: '0 50%' });
  const leadW = Math.min(labelW, colW * 0.3);
  const lead = el('div', stageEl, { position: 'absolute', left: M + 'px', top: ruleY - ruleH + 'px', width: leadW + 'px', height: ruleH * 3 + 'px', background: S.accent, transformOrigin: '0 50%' });

  // ---- lesson: one mask per line, words rise inside it
  const boxH = size * 1.22, padT = size * 0.2;     // room for umlauts above, descenders below
  const lineEls = [];
  let accentBox = null, wi = 0;
  lines.forEach((ws, li) => {
    const y = textTop + li * size * lh;
    const m = el('div', stageEl, { position: 'absolute', left: M - 10 + 'px', top: y - padT + 'px', width: colW + 20 + 'px', height: boxH + 'px', overflow: 'hidden' });
    ws.forEach((w, k) => {
      const pre = ws.slice(0, k).join(' ') + (k ? ' ' : '');
      const x = k ? wd(pre) + size * 0.03 * k : 0; // a touch of extra word space for display type
      const s = el('span', m, { position: 'absolute', left: 10 + x + 'px', top: padT + 'px', whiteSpace: 'pre', fontFamily: `"${D.font}"`, fontWeight: D.weight, fontSize: size + 'px', letterSpacing: D.ls + 'em', lineHeight: size + 'px', color: S.ink });
      s.textContent = w;
      lineEls.push({ s, li, wi: wi++ });
      if (!accentBox && accent && bare(w) === accent) {
        const core = w.replace(/[.,!?:;]+$/, '');
        accentBox = { x0: M + x, x1: M + x + wd(core) - D.ls * size, base: y + size * 0.8 };
      }
    });
  });
  const nWords = lineEls.length;
  // painted underline under the accent word (falls back to the longest word)
  let ul = null;
  if (accentBox) {
    const { x0, x1, base } = accentBox, y = base + size * 0.12;
    ul = new Stroke(shell.paint, wave(x0 - size * 0.06, y + size * 0.01, x1 + size * 0.1, y - size * 0.03, { amp: size * 0.025, waves: 0.9, seed: 1.3 }),
      { width: Math.max(12, size * 0.15), color: S.paint, taperIn: 0.04, taperOut: 0.28, wobble: 0.06, seed: 3 });
  }

  // ---- timing: entrance compresses for short slots, exit is fixed
  const k = clamp((d - 0.6) / 2.4, 0.62, 1);
  const T = {
    idx: 0.12, idxDur: 0.5 * k,
    rule: 0.3 * k + 0.08, ruleDur: 0.42 * k,
    text: 0.44 * k + 0.1, word: 0.5 * k, stag: 0, lineStag: 0,
    ul: 0, ulDur: 0.34 * k,
    out: d - 0.44,
  };
  // long lessons share the same stagger budget, so they land as fast as short ones
  T.stag = Math.min(0.06, 0.34 / Math.max(1, nWords - 1)) * k;
  T.lineStag = Math.min(0.09, 0.2 / Math.max(1, lines.length - 1)) * k;
  T.ul = T.text + T.word * 0.8 + (nWords - 1) * T.stag + (lines.length - 1) * T.lineStag;

  return {
    sounds: [], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const out = t => seg(t, T.out, T.out + 0.3);
      // slow push under everything, so the hold never feels frozen
      const push = ease.inOutCubic(seg(t, 0.1, d));
      stageEl.style.transform = `scale(${0.985 + 0.025 * push})`;

      // index
      const pi = ease.outExpo(seg(t, T.idx, T.idx + T.idxDur));
      const po = ease.inCubic(out(t));
      label.inner.style.transform = `translate(${(pi - 1) * (labelW + 12)}px, ${-po * idxBoxH * 1.05}px)`;
      label.m.style.display = pi <= 0 || po >= 1 ? 'none' : '';
      if (numEl) {
        const pn = ease.outExpo(seg(t, T.idx + 0.1 * k, T.idx + 0.1 * k + T.idxDur));
        const pno = ease.inCubic(seg(t, T.out + 0.04, T.out + 0.32));
        numEl.inner.style.transform = `translateY(${(1 - pn) * numH * 1.05 - pno * numH * 1.05}px)`;
        numEl.m.style.display = pn <= 0 || pno >= 1 ? 'none' : '';
      }

      // rule draws left to right, retracts to the right on exit
      const pr = ease.inOutQuart(seg(t, T.rule, T.rule + T.ruleDur));
      const pro = ease.inOutCubic(seg(t, T.out, T.out + 0.32));
      rule.style.transformOrigin = pro > 0 ? '100% 50%' : '0 50%';
      rule.style.transform = `scaleX(${pro > 0 ? 1 - pro : pr})`;
      rule.style.display = pr <= 0 || pro >= 1 ? 'none' : '';
      const pl = ease.outQuart(seg(t, T.rule + T.ruleDur * 0.35, T.rule + T.ruleDur * 0.35 + 0.3 * k));
      lead.style.transformOrigin = pro > 0 ? '100% 50%' : '0 50%';
      const plo = ease.inCubic(seg(t, T.out - 0.04, T.out + 0.2));
      lead.style.transform = `scaleX(${pro > 0 ? 1 - plo : pl})`;
      lead.style.display = pl <= 0 || plo >= 1 ? 'none' : '';

      // lesson words rise out of their line masks; exit lifts them out the top
      for (const L of lineEls) {
        const a = T.text + L.wi * T.stag + L.li * T.lineStag;
        const p = ease.outQuart(seg(t, a, a + T.word));
        const b = T.out + 0.1 * (L.wi / Math.max(1, nWords - 1));
        const q = ease.inCubic(seg(t, b, b + 0.2));
        L.s.style.transform = `translateY(${(1 - p) * boxH - q * boxH}px)`;
        L.s.style.display = p <= 0 || q >= 1 ? 'none' : '';
      }

      // underline paints in after the last word lands, wipes off forwards on exit
      if (ul) ul.draw(ease.inOutCubic(seg(t, T.ul, T.ul + T.ulDur)), 1, ease.inCubic(seg(t, T.out, T.out + 0.24)));
    },
  };
}
