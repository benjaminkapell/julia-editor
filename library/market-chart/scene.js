// Market chart: a trading-terminal candlestick chart builds left to right under a live price that ticks with it.
// A price tag rides the head on a dashed level line; on the last candle the price snaps to the final value,
// springs up to full size and (rising) turns accent while a ring pulses at the head. Falling: muted chart, sharp ink crash.
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const hex = c => { const h = c.replace('#', ''); const f = h.length === 3 ? [...h].map(x => x + x).join('') : h; return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16)); };
const mixHex = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], clamp(p)))).join(',')})`; };
const lum = c => { const [r, g, b] = hex(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// "1,2 Mrd. €" -> { pre: '', num: 1.2, dec: 1, post: ' Mrd. €', fmt(v) }  (German comma decimals, dot thousands)
function parseValue(s) {
  const m = s.match(/\d[\d.,]*/);
  if (!m) return null;
  const raw = m[0].replace(/[.,]$/, '');
  let num, dec = 0, de = true, group = false;
  if (raw.includes(',')) { const [a, b = ''] = raw.split(','); num = parseFloat(a.replace(/\./g, '') + '.' + b); dec = b.length; group = a.includes('.'); }
  else if (raw.includes('.')) {
    const parts = raw.split('.');
    if (parts.slice(1).every(p => p.length === 3)) { num = parseFloat(parts.join('')); group = true; }
    else { num = parseFloat(raw); dec = parts[parts.length - 1].length; de = false; }
  } else num = parseFloat(raw);
  if (!Number.isFinite(num)) return null;
  const pre = s.slice(0, m.index), post = s.slice(m.index + raw.length);
  const fmtNum = v => Math.max(0, v).toLocaleString(de ? 'de-DE' : 'en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: group || (de && v >= 10000) });
  return { num, dec, fmtNum, fmt: v => pre + fmtNum(v) + post };
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const up = String(C.direction || 'up').toLowerCase() !== 'down';
  const valueStr = String(C.value || '').trim() || '1,2 Mrd. €';
  const labelStr = String(C.label || '').trim() || 'Bewertung nach 5 Jahren';
  const pv = parseValue(valueStr);

  // --- layout: label + live price on top, chart below, the whole block centred in the TikTok-safe height ---
  const safe = ctx.region?.safeH ?? H * 0.86;
  const pad = clamp(safe * 0.06, 24, 110), avail = safe - 2 * pad;
  const DF = S.display.font, DW = S.display.weight, DLS = S.display.ls;
  const BF = S.body.font, BW = S.body.weight, BLS = S.body.ls;
  const x0 = 84, xEnd = W - 84;
  let lblSize = clamp(avail * 0.045, 44, 60);
  while (lblSize > 34 && textWidth(labelStr, lblSize, BF, BW) + BLS * lblSize * labelStr.length > xEnd - x0) lblSize -= 2;
  const startNum = pv ? pv.num * (up ? 0.22 : 4) : 0;
  const longest = pv ? [pv.fmt(startNum), pv.fmt(pv.num)].sort((a, b) => b.length - a.length)[0] : valueStr;
  const widthAt = sz => textWidth(longest, sz, DF, DW) + DLS * sz * longest.length;
  let V = Math.min(avail * 0.24, 230);
  V = Math.min(V, V * (xEnd - x0) / widthAt(V));
  const gap1 = lblSize * 0.35, gap2 = clamp(avail * 0.05, 24, 70);
  const chartH = Math.min(avail - lblSize - gap1 - V - gap2, 960);
  const blockH = lblSize + gap1 + V + gap2 + chartH;
  const top = Math.max(pad * 0.6, (safe - blockH) / 2);
  const lblBase = top + lblSize * 0.8;
  const valTop = top + lblSize + gap1;
  const chartTop = valTop + V + gap2, chartBot = chartTop + chartH;
  const volH = chartH * (H < 1200 ? 0.09 : 0.12), pTop = chartTop + chartH * 0.04, pBot = chartBot - volH - chartH * 0.05;

  // --- the series (normalised 0..1 price), deterministic ---
  const N = 18;
  const base = i => {
    const x = i / (N - 1);
    if (up) return 0.08 + 0.86 * Math.pow(x, 2.1) + 0.05 * Math.sin(x * 9.5) * (1 - x);
    const crash = ease.inCubic(seg(x, 0.74, 1));
    return 0.72 + 0.1 * Math.sin(x * 7 + 0.6) + 0.06 * x - crash * 0.8;
  };
  const closes = [];
  for (let i = 0; i < N; i++) {
    let c = base(i) + (rand(i * 7.3 + (up ? 1 : 5)) - 0.5) * 0.07;
    if (up && (i === 5 || i === 6 || i === 11 || i === 14)) c -= 0.07;  // honest pullbacks
    closes.push(c);
  }
  closes[N - 1] = up ? 0.97 : 0.06;
  const open0 = up ? 0.1 : 0.7;
  const C4 = closes.map((c, i) => {
    const o = i ? closes[i - 1] + (rand(i * 3.1) - 0.5) * 0.012 : open0;
    const span = Math.abs(c - o);
    return { o, c, h: Math.max(o, c) + 0.008 + rand(i * 11.7) * (0.03 + span * 0.3), l: Math.min(o, c) - 0.008 - rand(i * 5.9) * (0.03 + span * 0.3),
      vol: clamp(0.25 + span * 5 + rand(i * 2.3) * 0.35, 0.15, 1), crash: !up && i >= N - 5 && c < o };
  });
  let lo = Math.min(...C4.map(k => k.l)), hi = Math.max(...C4.map(k => k.h));
  const pr = hi - lo; lo -= pr * 0.04; hi += pr * 0.04;
  const Y = v => lerp(pBot, pTop, (v - lo) / (hi - lo));
  // displayed price for a normalised level: the first open is the start number, the last close the final value
  const price = v => pv ? lerp(startNum, pv.num, (v - open0) / (closes[N - 1] - open0)) : 0;

  // --- head tag geometry (fixed width so it never jitters) ---
  const tagSize = clamp(chartH * 0.065, 36, 54);
  const tagNumW = pv ? Math.max(textWidth(pv.fmtNum(pv.num), tagSize, BF, 700), textWidth(pv.fmtNum(startNum), tagSize, BF, 700)) : 0;
  const tagW = tagNumW + tagSize * 1.5 + 30, tagH = tagSize * 1.5;
  const xR = xEnd - tagW - 26;
  const slot = (xR - x0) / N, bodyW = slot * 0.6;
  const cx = i => x0 + slot * (i + 0.5);

  // --- timing (scales with d; the land always holds ≥ 0.75 s before the exit) ---
  const bs = 0.34, land = Math.max(0.82, Math.min(1.68, d - 1.0)), grow = 0.16, lastGrow = 0.24;
  const tStart = i => bs + (land - lastGrow - bs) * Math.pow(i / (N - 1), 0.92);
  const candleP = (i, t) => clamp((t - tStart(i)) / (i === N - 1 ? lastGrow : grow));

  // colours
  const pick = bg => (contrast(S.ink, bg) >= contrast(S.bg, bg) ? S.ink : S.bg);
  const headCol = up ? S.accent : S.ink, headTxt = pick(headCol);
  const riseCol = up ? S.accent : S.muted, fallCol = S.muted, crashCol = S.ink;

  // --- DOM: canvas for the chart, type on top ---
  const group = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${(top + blockH / 2)}px` });
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', group, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const g = cv.getContext('2d');
  const lblW = textWidth(labelStr, lblSize, BF, BW) + BLS * lblSize * (labelStr.length - 1);
  const label = new KineticText(group, [{ at: 0, text: labelStr, dur: 0.42 }], {
    family: BF, weight: BW, size: lblSize, ls: BLS, color: S.muted, x: x0 + lblW / 2, y: lblBase, z: 20, stagger: 0.008 });
  const val = el('div', group, { position: 'absolute', left: x0 + 'px', top: valTop + 'px', height: V + 'px', lineHeight: V * 1.0 + 'px', whiteSpace: 'nowrap',
    fontFamily: `"${DF}"`, fontWeight: DW, fontSize: V + 'px', letterSpacing: DLS + 'em', fontVariantNumeric: 'tabular-nums', color: S.ink, zIndex: 20, transformOrigin: '0% 78%' });

  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  // close shown at time t (the forming candle wobbles a little before it settles)
  const live = t => {
    let j = -1;
    for (let i = 0; i < N; i++) if (t >= tStart(i)) j = i;
    if (j < 0) return { j: -1, p: 0, v: open0 };
    const p = candleP(j, t), k = C4[j];
    const wob = (1 - p) * Math.sin(t * 47 + j * 2.1) * 0.025;
    return { j, p, v: lerp(k.o, k.c, ease.outCubic(p)) + wob };
  };

  return {
    sounds: [{ t: land, s: up ? 'ding' : 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const into = ease.outCubic(seg(t, 0.05, 0.6)), hold = ease.inOutCubic(seg(t, land, d - 0.2));
      group.style.transform = `scale(${0.965 + 0.035 * into + 0.022 * hold})`;
      const L = live(t), k = t - land, landed = k >= 0;

      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);

      // gridlines sweep in, staggered
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const y = lerp(pTop, pBot, r / (rows - 1));
        const p = ease.outQuart(seg(t, 0.1 + r * 0.04, 0.55 + r * 0.04));
        if (p <= 0) continue;
        g.globalAlpha = 0.22; g.strokeStyle = S.muted; g.lineWidth = 1.5;
        g.setLineDash([]); g.beginPath(); g.moveTo(x0, y); g.lineTo(lerp(x0, xEnd, p), y); g.stroke();
      }
      // volume baseline
      const vb = chartBot, pb = ease.outQuart(seg(t, 0.12, 0.6));
      g.globalAlpha = 0.45; g.strokeStyle = S.muted; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x0, vb); g.lineTo(lerp(x0, xEnd, pb), vb); g.stroke();

      // soft area under the closes (rising only)
      if (up && L.j >= 0) {
        const pts = [];
        for (let i = 0; i <= L.j; i++) pts.push([cx(i), Y(i === L.j ? L.v : C4[i].c)]);
        const gr = g.createLinearGradient(0, pTop, 0, pBot);
        gr.addColorStop(0, S.accent); gr.addColorStop(1, S.bg);
        g.globalAlpha = 0.16; g.fillStyle = gr;
        g.beginPath(); g.moveTo(pts[0][0], pBot); pts.forEach(q => g.lineTo(q[0], q[1])); g.lineTo(pts[pts.length - 1][0], pBot); g.closePath(); g.fill();
        g.globalAlpha = 0.5; g.strokeStyle = S.accent; g.lineWidth = 3; g.lineJoin = 'round';
        g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke();
      }

      // candles + volume
      for (let i = 0; i < N; i++) {
        const p = candleP(i, t);
        if (p <= 0) continue;
        const K = C4[i], e = ease.outCubic(p);
        const c = i === L.j ? L.v : K.c;
        const rising = c >= K.o;
        const col = K.crash ? crashCol : rising ? riseCol : fallCol;
        const x = cx(i);
        const yo = Y(K.o), yc = Y(c);
        // wick grows with the body
        const yh = Y(lerp(Math.max(K.o, c), K.h, e)), yl = Y(lerp(Math.min(K.o, c), K.l, e));
        g.globalAlpha = rising || K.crash ? 1 : 0.85;
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = Math.max(2, bodyW * 0.12);
        g.beginPath(); g.moveTo(x, yh); g.lineTo(x, yl); g.stroke();
        const bh = Math.max(3, Math.abs(yc - yo));
        rr(x - bodyW / 2, Math.min(yo, yc), bodyW, bh, Math.min(4, bodyW * 0.12));
        if (!up && rising) { g.fillStyle = S.bg; g.fill(); g.lineWidth = 3; g.stroke(); } else g.fill();
        // volume bar
        const vh = volH * K.vol * e;
        g.globalAlpha = K.crash || (up && i === N - 1) ? 0.85 : 0.32;
        g.fillStyle = K.crash ? crashCol : up && i === N - 1 ? S.accent : S.muted;
        g.fillRect(x - bodyW / 2, vb - 6 - vh, bodyW, vh);
      }

      // level line + head tag
      const tagIn = ease.outBack(seg(t, bs - 0.04, bs + 0.24), 1.6);
      if (tagIn > 0.01) {
        const head = L.j < 0 ? 0 : L.j + 0.5 + 0.5 * ease.outCubic(L.p);
        const hx = x0 + slot * head, hy = Y(L.v);
        const ty = clamp(hy, pTop + tagH / 2, pBot - tagH / 2);
        g.globalAlpha = landed ? lerp(0.55, 0.9, ease.outCubic(clamp(k / 0.3))) : 0.55;
        g.strokeStyle = landed ? headCol : S.muted; g.lineWidth = 2; g.setLineDash([8, 9]);
        g.lineDashOffset = -t * 60;
        g.beginPath(); g.moveTo(x0, hy); g.lineTo(hx + 14, hy); g.stroke(); g.setLineDash([]);
        // head dot
        g.globalAlpha = 1; g.fillStyle = headCol;
        g.beginPath(); g.arc(hx, hy, 9, 0, Math.PI * 2); g.fill();
        // landing rings
        if (landed) for (let q = 0; q < 2; q++) {
          const rp = clamp((k - q * 0.14) / 0.7);
          if (rp <= 0 || rp >= 1) continue;
          g.globalAlpha = (1 - rp) * 0.8; g.strokeStyle = headCol; g.lineWidth = 4 * (1 - rp) + 1;
          g.beginPath(); g.arc(hx, hy, 12 + ease.outCubic(rp) * 70, 0, Math.PI * 2); g.stroke();
        }
        // tag: a pill with a notch pointing back at the head
        const tx = hx + 26;
        g.save(); g.translate(tx, ty); g.scale(tagIn, tagIn); g.globalAlpha = clamp(tagIn);
        g.fillStyle = headCol;
        g.beginPath(); g.moveTo(-12, 0); g.lineTo(2, -tagH * 0.26); g.lineTo(2, tagH * 0.26); g.closePath(); g.fill();
        rr(0, -tagH / 2, tagW, tagH, tagH * 0.22); g.fill();
        // direction triangle + price
        const ax = tagSize * 0.62, as = tagSize * 0.3;
        g.fillStyle = headTxt; g.beginPath();
        const dirUp = landed ? up : L.j >= 0 ? L.v >= C4[L.j].o : up;
        if (dirUp) { g.moveTo(ax - as, as * 0.6); g.lineTo(ax + as, as * 0.6); g.lineTo(ax, -as * 0.9); }
        else { g.moveTo(ax - as, -as * 0.6); g.lineTo(ax + as, -as * 0.6); g.lineTo(ax, as * 0.9); }
        g.closePath(); g.fill();
        if (pv) {
          g.font = `700 ${tagSize}px "${BF}"`; g.textBaseline = 'middle'; g.textAlign = 'left';
          const shown = landed ? pv.num : price(L.v);
          g.fillText(pv.fmtNum(shown), tagSize * 1.2, tagSize * 0.04);
        }
        g.restore();
      }
      g.globalAlpha = 1;

      // label
      label.frame(t - 0.2);

      // live price: counts with the head, lands on the exact value and springs to full size
      const vIn = ease.outQuart(seg(t, 0.24, 0.62));
      val.style.opacity = vIn;
      val.textContent = landed || !pv ? valueStr : pv.fmt(price(L.v));
      const sp = landed ? spring(k, 2.4, 0.42) : 0;
      const sc = 0.84 + 0.16 * sp;
      val.style.transform = `translateY(${(1 - vIn) * V * 0.35}px) scale(${sc})`;
      val.style.color = up ? mixHex(S.ink, S.accent, clamp(k / 0.18)) : S.ink;
    },
  };
}
