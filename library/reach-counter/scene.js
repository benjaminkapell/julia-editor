// Reach counter: a big number on its own digit reels rolls up through the orders of magnitude,
// the magnitude word rolls with it, and every jump sends a ring of small people rippling outward.
import { el, stage, rand } from '/engine/src/util.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const MAG = [[1e9, 'Milliarden'], [1e6, 'Millionen'], [1e5, 'Hunderttausende'], [1e4, 'Zehntausende'], [1e3, 'Tausende']];
// the order of magnitude a step stands for ("100.000" -> Hunderttausende, "2,5 Mio." -> Millionen)
function magWord(s) {
  const core = (s.match(/\d[\d.,\s]*/) || [''])[0].replace(/\s/g, '');
  let v = parseFloat(core.replace(/\./g, '').replace(',', '.')) || 0;
  if (/mrd|milliard/i.test(s)) v *= 1e9; else if (/mio|million/i.test(s)) v *= 1e6; else if (/tsd|tausend|\dk\b/i.test(s)) v *= 1e3;
  return (MAG.find(([m]) => v >= m) || [0, ''])[1];
}
const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
const mixCol = (a, b, p) => { const A = hex(a), B = hex(b); if (!A || !B) return p < 0.5 ? a : b; return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const c = ctx.content || {};
  let steps = Array.isArray(c.steps) ? c.steps : String(c.steps || '').split(/[|\n]/);
  steps = steps.map(s => String(s).trim().toUpperCase()).filter(Boolean).slice(0, 3);
  if (!steps.length) steps = ['1.000', '100.000', '1.000.000+'];
  const N = steps.length;
  const wordsIn = Array.isArray(c.words) ? c.words : String(c.words || '').split(/[|\n]/).map(s => s.trim()).filter(Boolean);
  const words = steps.map((s, k) => (wordsIn[k] ?? magWord(s)).toUpperCase());
  const unit = String(c.unit ?? 'Menschen').trim().toUpperCase();
  const label = String(c.label || '').trim();

  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');

  // ---------- layout ----------
  const safeH = ctx.region?.safeH ?? H * 0.86;
  const FW = W * 0.86;                                         // widest the number may get
  const size0 = Math.min(W * 0.44, safeH * 0.5, 470);          // font size of the first, shortest step
  const numFont = s => `${S.cond.weight} ${s}px "${S.cond.font}"`;
  g.font = numFont(size0);
  const capA = g.measureText('0').actualBoundingBoxAscent;      // cap height at size0
  const gap = size0 * 0.025;
  const cw = ch => ch == null ? 0 : (/\d/.test(ch) ? g.measureText('0').width : g.measureText(ch).width) + gap;

  // columns: the number part right-aligned on its last digit, anything after it (+, Mio.) left-aligned behind it
  const split = s => { const m = /^(.*\d)(.*)$/.exec(s); return m ? [m[1], m[2]] : [s, '']; };
  const parts = steps.map(split);
  const L = Math.max(...parts.map(p => p[0].length)), R = Math.max(...parts.map(p => p[1].length));
  const charAt = (k, j) => j < L ? (parts[k][0][j - (L - parts[k][0].length)] ?? null) : (parts[k][1][j - L] ?? null);
  const nCols = L + R;
  // timing: steps share the time before the final hold; each jump rolls, then holds a beat
  const t0 = 0.16, outDur = 0.22;
  const per = Math.max(0.3, (d - outDur - t0 - 0.78) / N);
  const rd = clamp(per * 0.8, 0.3, 0.62);
  const stg = Math.min(0.032, rd * 0.38 / Math.max(1, nCols - 1));
  const colDur = rd - stg * (nCols - 1);
  const S0 = k => t0 + k * per;
  const landAt = k => S0(k) + rd;
  const end = landAt(N - 1);

  // every column is a reel: the glyphs it passes through, and the index it rests on after each step
  let digitRank = 0;
  const cols = [];
  for (let j = nCols - 1; j >= 0; j--) {
    const seq = [], stops = [];
    const isDigitCol = steps.some((_, k) => /\d/.test(charAt(k, j) ?? ''));
    const rank = isDigitCol ? digitRank++ : 99;
    const rollTo = (a, b, extra) => {                                    // roll upward from digit a to digit b
      const n = ((b - a + 10) % 10) + 10 * extra;
      for (let i = 1; i <= n; i++) seq.push(String((a + i) % 10));
    };
    for (let k = 0; k < N; k++) {
      const ch = charAt(k, j);
      if (k === 0) {
        if (ch != null && /\d/.test(ch)) { seq.push('0'); rollTo(0, +ch, 1); } else seq.push(ch);
      } else {
        const prev = charAt(k - 1, j);
        const extra = rank < 3 ? 2 : 1;
        if (prev != null && ch != null && /\d/.test(prev) && /\d/.test(ch)) rollTo(+prev, +ch, extra);
        else if (prev == null && ch != null && /\d/.test(ch)) { seq.push('0'); rollTo(0, +ch, 1); }
        else if (prev !== ch) seq.push(ch);
      }
      stops.push(seq.length - 1);
    }
    cols.unshift({ j, seq, stops, wid: steps.map((_, k) => cw(charAt(k, j))), accent: steps.some((_, k) => charAt(k, j) === '+') });
  }
  // column-local roll progress for step k (0 before its jump, 1 after)
  const colP = (col, k, t) => seg(t, S0(k) + col.j * stg, S0(k) + col.j * stg + colDur);
  const settle = dt => dt <= 0 ? 0 : 0.1 * Math.exp(-dt * 13) * Math.sin(dt * 2 * Math.PI * 4.2);
  const colPos = (col, t) => {
    let pos = 0;
    for (let k = 0; k < N; k++) {
      const from = k === 0 ? 0 : col.stops[k - 1], to = col.stops[k];
      if (to === from) continue;
      const p = colP(col, k, t);
      if (p <= 0) break;
      pos = from + (to - from) * ease.outQuart(p);
      if (p >= 1) pos += settle(t - (S0(k) + col.j * stg + colDur));
    }
    return pos;
  };
  const colW = (col, t) => {
    let w = col.wid[0];
    for (let k = 1; k < N; k++) w = lerp(w, col.wid[k], ease.inOutCubic(colP(col, k, t)));
    return w;
  };

  // unit line: magnitude word (rolls with the number) + unit word
  const uFont = s => `${S.cond.weight} ${s}px "${S.cond.font}"`;
  let uSize = Math.min(size0 * 0.27, 120);
  const uLs = 0.025;
  const uw = (txt, s) => { g.font = uFont(s); g.letterSpacing = `${uLs * s}px`; const w = txt ? g.measureText(txt).width - uLs * s : 0; g.letterSpacing = '0px'; return w; };
  const lineW = s => Math.max(...words.map(w => uw(w, s) + (w && unit ? s * 0.28 : 0) + uw(unit, s)));
  while (lineW(uSize) > FW && uSize > 40) uSize -= 2;
  g.font = uFont(uSize);
  const uCap = g.measureText('M').actualBoundingBoxAscent;

  // label: body font, wraps to two lines if it must
  let lSize = clamp(Math.round(Math.min(W, safeH * 1.4) * 0.05), 44, 54);
  const lFont = s => `${S.body.weight} ${s}px "${S.body.font}"`;
  const wrapLines = s => {
    g.font = lFont(s); g.letterSpacing = `${S.body.ls * s}px`;
    const ws = label.split(/\s+/).filter(Boolean), lines = [[]];
    for (const w of ws) { const cur = lines[lines.length - 1]; if (cur.length && g.measureText([...cur, w].join(' ')).width > FW) lines.push([w]); else cur.push(w); }
    g.letterSpacing = '0px';
    return lines;
  };
  let lLines = label ? wrapLines(lSize) : [];
  if (lLines.length > 1) { lSize = 44; lLines = wrapLines(lSize); }
  const lLH = lSize * 1.2;
  const labelH = lLines.length ? lLines.length * lLH : 0;
  // the label's word boxes, laid out once (x relative to centre)
  g.font = lFont(lSize); g.letterSpacing = `${S.body.ls * lSize}px`;
  const spaceW = g.measureText(' ').width;
  let wi = 0;
  const lWords = lLines.flatMap((ws, li) => {
    const widths = ws.map(w => g.measureText(w).width), tot = widths.reduce((a, b) => a + b, 0) + spaceW * (ws.length - 1);
    let x = -tot / 2;
    return ws.map((w, i) => { const o = { w, x, li, i: wi++ }; x += widths[i] + spaceW; return o; });
  });
  g.letterSpacing = '0px';
  const gap1 = size0 * 0.17, gap2 = uSize * 0.62;

  // number scale: shrink to fit as it grows (the camera pulls back with every order of magnitude)
  const numW = t => cols.reduce((a, col) => a + colW(col, t), 0) - gap;
  const fitSc = t => Math.min(1, FW / Math.max(1, numW(t)));
  const groupH = sc => capA * sc + gap1 + uCap + (labelH ? gap2 + labelH : 0);
  const finalSc = fitSc(end + 1);
  const cyG = Math.min(safeH * 0.53, H * 0.47);                 // centre of the whole lockup
  const numCy = sc => cyG - groupH(finalSc) / 2 + (groupH(finalSc) - groupH(sc)) / 2 + capA * sc / 2;

  // ---------- person rings ----------
  const u = clamp(Math.min(W, safeH) / 900, 0.66, 1.1);
  const Rin = Math.max(Math.min(W, safeH) * 0.47, capA * 0.95);
  const G = 1.5;
  const ringDur = Math.max(0.75, per * 1.15);
  const rings = steps.map((_, k) => {
    const n = [34, 54, 82][k] ?? 82, s = [1, 0.86, 0.74][k] ?? 0.74;
    return Array.from({ length: n }, (_, i) => ({
      a: (i + rand(k * 311 + i * 7) * 0.6) / n * Math.PI * 2 + k * 0.37,
      dr: (rand(k * 97 + i * 13) - 0.5) * 0.09,
      s: s * (0.85 + rand(k * 53 + i * 29) * 0.3),
      delay: rand(k * 71 + i * 3) * 0.22,
    }));
  });
  const level = t => steps.reduce((a, _, k) => a + ease.outCubic(seg(t, S0(k), S0(k) + ringDur)), 0);
  const person = (x, y, s) => {
    const r = 6.8 * s * u;
    g.beginPath(); g.arc(x, y - r * 1.25, r, 0, Math.PI * 2);
    g.moveTo(x - r * 1.75, y + r * 1.75);
    g.ellipse(x, y + r * 1.75, r * 1.75, r * 1.6, 0, Math.PI, 0);
    g.closePath(); g.fill();
  };

  // one glyph on a reel: off = 0 sits in front, +1 is the next glyph coming up from below
  // the reels draw into their own layer, which a soft top/bottom fade then masks like a wheel window
  const A = Math.PI / 6, spacing = capA * 1.3, RR = spacing / (2 * Math.sin(A / 2));
  const nl = document.createElement('canvas'); nl.width = cv.width; nl.height = cv.height;
  const n2 = nl.getContext('2d');
  const reelGlyph = (ch, x, cy, off, sc, hs, col, smear) => {
    if (ch == null || ch === ' ' || Math.abs(off) >= 1 || hs < 0.02) return;
    const th = off * A, y = RR * Math.sin(th) * sc, sy = Math.cos(th), al = Math.pow(1 - Math.abs(off), 1.3);
    n2.fillStyle = col;
    const n = smear > 3 ? 5 : 1;
    for (let i = 0; i < n; i++) {
      const dy = n > 1 ? (i / (n - 1) - 0.5) * smear : 0;
      n2.globalAlpha = al * (n > 1 ? 0.3 : 1);
      n2.setTransform(dpr * sc * hs, 0, 0, dpr * sc * sy, dpr * x, dpr * (cy + y + dy));
      n2.fillText(ch, 0, capA / 2);
    }
  };

  return {
    sounds: Array.from({ length: N }, (_, k) => ({ t: landAt(k), s: 'tick' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      g.clearRect(0, 0, cv.width, cv.height);
      if (t < 0 || t > d) return;

      // the camera never quite stops: a slow push over the whole graphic
      const push = 1 + 0.03 * ease.inOutCubic(seg(t, 0, d));
      const pulse = steps.reduce((a, _, k) => a + 0.028 * Math.sin(Math.PI * seg(t, landAt(k) - 0.04, landAt(k) + 0.3)), 0);
      const sc = fitSc(t) * push * (1 + pulse);
      const cx = W / 2, ny = numCy(fitSc(t));
      const intro = ease.outCubic(seg(t, 0.1, 0.42));

      // rings behind everything, faded where the type sits
      const lv = level(t);
      const halfW = Math.max(numW(t) * sc, lineW(uSize), FW * 0.8) / 2 + 40 * u;
      const top = ny - capA * sc / 2 - 34 * u, bot = ny + capA * sc / 2 + gap1 + uCap + (labelH ? gap2 + labelH : 0) + 34 * u;
      const ecx = cx, ecy = (top + bot) / 2, erx = halfW, ery = (bot - top) / 2;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      rings.forEach((dots, k) => {
        if (t < S0(k)) return;
        const age = lv - (k + 1);                                      // -1 at birth, 0 at rest, 1 after the next jump
        const rad = Rin * Math.pow(G, age) * push;
        const fresh = clamp(age + 1) * (1 - clamp(age));                 // 1 while it's the newest ring
        const col = mixCol(S.muted, S.accent, clamp(1 - Math.max(0, age)) * 0.9);
        const baseA = 0.95 * Math.pow(0.55, Math.max(0, age)) * clamp(seg(t, S0(k), S0(k) + 0.25));
        g.fillStyle = col;
        const spin = (k % 2 ? -1 : 1) * 0.06 * t;
        for (const p of dots) {
          const pop = ease.outBack(seg(t, S0(k) + p.delay, S0(k) + p.delay + 0.3), 2);
          if (pop <= 0) continue;
          const r = rad * (1 + p.dr), a = p.a + spin;
          const x = cx + Math.cos(a) * r, y = ny + Math.sin(a) * r * 0.92;
          if (x < -30 || x > W + 30 || y < -30 || y > H + 30) continue;
          const e = Math.pow(Math.pow(Math.abs(x - ecx) / erx, 4) + Math.pow(Math.abs(y - ecy) / ery, 4), 0.25);
          const keep = ease.inOutCubic(seg(e, 1, 1.22));
          const al = baseA * keep * (0.75 + 0.25 * fresh);
          if (al < 0.01) continue;
          g.globalAlpha = al;
          person(x, y, p.s * pop);
        }
      });

      // the number on its reels
      n2.setTransform(1, 0, 0, 1, 0, 0); n2.globalAlpha = 1; n2.globalCompositeOperation = 'source-over';
      n2.clearRect(0, 0, nl.width, nl.height);
      n2.font = numFont(size0); n2.textAlign = 'center'; n2.textBaseline = 'alphabetic';
      const widths = cols.map(col => colW(col, t));
      let x = cx - (widths.reduce((a, b) => a + b, 0) - gap) * sc / 2;
      const nyI = ny + (1 - intro) * capA * 0.25;
      cols.forEach((col, i) => {
        const w = widths[i] * sc, pos = colPos(col, t);
        const v = (colPos(col, t + 1 / 240) - colPos(col, t - 1 / 240)) * 120;    // glyphs per second
        const smear = Math.min(capA * 0.22, Math.abs(v) * spacing / 60 * 0.3) * sc;
        const i0 = Math.floor(pos);
        const full = Math.max(...col.wid), hs = col.wid.includes(0) ? clamp(widths[i] / full) : 1;    // new columns squeeze in
        const color = col.accent && col.seq[Math.round(pos)] === '+' ? S.accent : S.ink;
        for (let k = i0 - 1; k <= i0 + 1; k++) {
          if (k < 0 || k >= col.seq.length) continue;
          const ch = col.seq[k];
          reelGlyph(ch, x + (w - gap * sc) / 2, nyI, k - pos, sc, hs, ch === '+' ? S.accent : color, smear);
        }
        x += w;
      });
      const h0 = capA * sc, fade = n2.createLinearGradient(0, dpr * (nyI - h0 * 1.0), 0, dpr * (nyI + h0 * 1.0));
      fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.24, 'rgba(0,0,0,1)'); fade.addColorStop(0.76, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      n2.setTransform(1, 0, 0, 1, 0, 0); n2.globalAlpha = 1; n2.globalCompositeOperation = 'destination-in';
      n2.fillStyle = fade; n2.fillRect(0, 0, nl.width, nl.height);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = intro;
      g.drawImage(nl, 0, 0);
      g.globalAlpha = 1;

      // the unit line: magnitude word (accent) rolls with every jump, the unit word sits beside it
      const uy = ny + capA * sc / 2 + gap1 + uCap / 2;
      const uIn = ease.outCubic(seg(t, 0.26, 0.6));
      let wp = 0, wk = 0;
      for (let k = 0; k < N; k++) {
        const a = S0(k) + rd * 0.3, p = ease.inOutCubic(seg(t, a, S0(k) + rd + 0.04));
        if (t >= a) { wk = k; wp = p; }
      }
      const wFrom = wk === 0 ? '' : words[wk - 1], wTo = words[wk];
      const swapW = lerp(uw(wFrom, uSize), uw(wTo, uSize), wp);
      const sp = (wFrom || wTo) && unit ? uSize * 0.28 * (wFrom ? 1 : wp) : 0;
      const unitW = uw(unit, uSize), totW = swapW + sp + unitW;
      const lx = cx - totW / 2;
      g.save();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.beginPath(); g.rect(0, uy - uCap * 0.78, W, uCap * 1.56); g.clip();
      g.font = uFont(uSize); g.letterSpacing = `${uLs * uSize}px`; g.textAlign = 'center';
      const wordAt = (txt, off, col) => {
        if (!txt || Math.abs(off) >= 1) return;
        const th = off * A * 1.4, y = Math.sin(th) * uCap * 1.9;
        g.globalAlpha = (1 - Math.abs(off)) * uIn; g.fillStyle = col;
        g.setTransform(dpr, 0, 0, dpr * Math.cos(th), dpr * (lx + uw(txt, uSize) / 2 + (swapW - uw(txt, uSize)) / 2), dpr * (uy + y + (1 - uIn) * uCap * 1.2));
        g.fillText(txt, 0, uCap / 2);
      };
      wordAt(wFrom, -wp, S.accent);
      wordAt(wTo, 1 - wp, S.accent);
      if (unit) {
        g.globalAlpha = uIn; g.fillStyle = S.ink;
        g.setTransform(dpr, 0, 0, dpr, dpr * (lx + swapW + sp + unitW / 2), dpr * (uy + (1 - uIn) * uCap * 1.2));
        g.fillText(unit, 0, uCap / 2);
      }
      g.letterSpacing = '0px';
      g.restore();

      // the label rises in word by word once the last figure has landed
      if (lWords.length) {
        const ly0 = uy + uCap / 2 + gap2;
        g.save();
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.font = lFont(lSize); g.letterSpacing = `${S.body.ls * lSize}px`; g.textAlign = 'left'; g.fillStyle = S.muted;
        for (const w of lWords) {
          const p = ease.outCubic(seg(t, end + 0.02 + w.i * 0.045, end + 0.44 + w.i * 0.045));
          if (p <= 0) continue;
          const by = ly0 + w.li * lLH;
          g.save();
          g.beginPath(); g.rect(0, by - 4, W, lLH + 8); g.clip();
          g.globalAlpha = p;
          g.fillText(w.w, cx + w.x, by + lSize * 0.95 + (1 - p) * lLH);
          g.restore();
        }
        g.restore();
      }
    },
  };
}
