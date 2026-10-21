// Heart rate: an ECG trace sweeps across a fine sports-science grid, every beat rolls the tabular number up
// and comes quicker and taller, until the last beat spikes, the number turns accent and a ring pulses off the tip.
import { el, stage } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads display/body; the number is canvas text in the cond face, so load it before the
// first frame, or a fresh render draws a fallback serif that a played-forward one doesn't
await Promise.all(Object.values(STYLES).map(s => s.cond && document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`)));

const rgb = h => { const n = parseInt(String(h).replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const mixc = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], p))).join(',')})`; };
const gauss = (x, m, s) => Math.exp(-((x - m) ** 2) / (2 * s * s));
// a beat: kicks in fast, settles slower (0 -> ~0.8 -> 0)
const kick = dt => (dt <= 0 ? 0 : (1 - Math.exp(-dt * 38)) * Math.exp(-dt * 7));
const HEART = new Path2D('M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z');

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);

  // content: "190" / "36,5" / "98 %"; anything without digits is shown as it is
  const rawV = String(C.value || '').trim() || '190';
  const m = rawV.match(/\d+(?:[.,]\d+)?/);
  const target = m ? parseFloat(m[0].replace(',', '.')) : NaN;
  const dec = m && /[.,]/.test(m[0]) ? m[0].split(/[.,]/)[1].length : 0;
  const suffix = m ? rawV.slice(m.index + m[0].length).trim() : '';
  const unit = (String(C.unit || '').trim() || suffix || (m ? 'BPM' : '')).toUpperCase().slice(0, 6);
  const label = String(C.label || '').trim().slice(0, 28);
  const fmt = v => (dec ? v.toFixed(dec).replace('.', ',') : String(Math.round(v)));
  const heart = /BPM|PULS|HF|SCHL/i.test(unit);

  // layout: number, monitor strip, label; sized from the shorter side so halves work too
  const sc = Math.min(1, H / 1500);
  const fam = S.cond.font, fw = S.cond.weight;
  let numSize = Math.min(460, H * 0.34, W * 0.42);
  const finalStr = m ? fmt(target) : rawV.toUpperCase().slice(0, 7);
  const metrics = size => {
    const cw = textWidth('0', size, fam, fw);
    const chW = ch => (/\d/.test(ch) ? cw : textWidth(ch, size, fam, fw));
    const uSize = size * 0.25, hs = uSize * 0.92;
    const uw = unit ? Math.max(textWidth(unit, uSize, fam, fw), hs) : 0, gapU = unit ? size * 0.07 : 0;
    const strW = s => [...s].reduce((a, ch) => a + chW(ch), 0);
    return { cw, chW, uSize, hs, uw, gapU, strW, grpW: s => strW(s) + gapU + uw };
  };
  let traceH = Math.min(600, H * (H < 1200 ? 0.38 : 0.34));
  const lab = clamp(H * 0.058, 44, 60);
  // room for the spike and its ring to stay clear of the number
  let g1 = Math.max(56, traceH * 0.42), g2 = Math.max(40, H * 0.045);
  // everything readable sits above the TikTok overlay: shrink the stack to fit the safe height
  const SH = ctx.region?.safeH || H * 0.86, avail = SH * 0.9, labH = label ? lab : 0;
  const stackH = () => numSize * 0.7 + g1 + traceH + (label ? g2 : 0);
  if (stackH() + labH > avail) {
    // the number keeps more of its size, the strip and gaps give up the rest
    const room = avail - labH, cap0 = numSize * 0.7, a = Math.sqrt(room / stackH()), b = (room - cap0 * a) / (stackH() - cap0);
    numSize *= a; traceH *= b; g1 *= b; g2 *= b;
  }
  let M = metrics(numSize);
  if (M.grpW(finalStr) > W * 0.86) { numSize *= (W * 0.86) / M.grpW(finalStr); M = metrics(numSize); }
  const capH = numSize * 0.7; // Bebas cap height
  const total = capH + g1 + traceH + (label ? g2 + lab : 0);
  const top = (SH - total) / 2;
  const numBase = top + capH;
  const tTop = numBase + g1, base = tTop + traceH * 0.7;
  const labBase = tTop + traceH + g2 + lab * 0.78;

  // the trace: beats placed along the strip, gaps shrinking (faster), amplitude growing, then the spike
  const xs = W * 0.03, xp = W * 0.72, xe = W * 0.86;
  const nb = d < 2 ? 4 : 6, r = 0.8, f0 = 0.08;
  const gaps = Array.from({ length: nb }, (_, i) => r ** i), gsum = gaps.reduce((a, b) => a + b, 0);
  const sR = 4.6 * (W / 1080);
  const beats = [];
  for (let i = 0, f = f0; i <= nb; i++) {
    const gapPx = ((xp - xs) * (1 - f0) * gaps[Math.min(i, nb - 1)]) / gsum;
    beats.push({ x: xs + (xp - xs) * f, A: i === nb ? traceH * 0.8 : traceH * lerp(0.24, 0.48, i / (nb - 1)), w: clamp(gapPx * 0.95, 50, 170), peak: i === nb });
    if (i < nb) f += ((1 - f0) * gaps[i]) / gsum;
  }
  const ecg = x => {
    let y = base;
    for (const b of beats) {
      if (x < b.x - b.w * 0.6 || x > b.x + b.w * 0.75) continue;
      const s = b.peak ? sR * 1.25 : sR;
      y -= b.A * (0.1 * gauss(x, b.x - b.w * 0.28, b.w * 0.055) - 0.12 * gauss(x, b.x - s * 2.6, s * 0.9) + gauss(x, b.x, s)
        - 0.3 * gauss(x, b.x + s * 2.8, s * 1.1) + 0.19 * gauss(x, b.x + b.w * 0.3, b.w * 0.075));
    }
    return y;
  };
  const step = 1.5, P = [];
  for (let x = xs; x <= xe + step; x += step) P.push([x, ecg(x)]);
  const tip = [xp, ecg(xp)];

  // timing: the head accelerates through the beats, lands on the spike, coasts out, the peak holds
  const T0 = 0.24;
  const hold = clamp(0.25 * d + 0.1, 0.6, 1.0);
  const Tp = Math.max(T0 + 0.5, d - 0.24 - hold);
  const hfun = p => p * (0.55 + 0.45 * p);
  const hinv = f => (-0.55 + Math.sqrt(0.3025 + 1.8 * f)) / 0.9;
  const vPre = (1.45 * (xp - xs)) / (Tp - T0);
  const Dp = clamp((3 * (xe - xp)) / vPre, 0.25, 0.6);
  const headX = t => (t < Tp ? xs + (xp - xs) * hfun(seg(t, T0, Tp)) : xp + (xe - xp) * ease.outCubic(seg(t, Tp, Tp + Dp)));
  beats.forEach(b => (b.t = T0 + (Tp - T0) * hinv((b.x - xs) / (xp - xs))));

  // the number climbs one step per beat
  const v0 = target * 0.46;
  const strs = m ? [fmt(v0), ...beats.map((b, i) => (b.peak ? fmt(target) : fmt(v0 + (target - v0) * ((i + 1) / (nb + 1)) ** 1.15)))] : null;

  // canvas
  const dpr = window.devicePixelRatio || 1;
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');

  // fine grid, drawn once: minor every 27 px, major every 5th, the baseline sits on a major line, strongest around the strip
  const grid = document.createElement('canvas');
  grid.width = cv.width; grid.height = cv.height;
  {
    const gc = grid.getContext('2d');
    gc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gs = W / 40;
    const lineAt = (horiz, v, major) => {
      gc.strokeStyle = rgba(S.ink, major ? 0.24 : 0.1); gc.lineWidth = major ? 2 : 1.2;
      gc.beginPath();
      if (horiz) { gc.moveTo(0, v); gc.lineTo(W, v); } else { gc.moveTo(v, 0); gc.lineTo(v, H); }
      gc.stroke();
    };
    for (let k = -Math.ceil(base / gs); base + k * gs <= H; k++) lineAt(true, base + k * gs, k % 5 === 0);
    for (let k = 0; k * gs <= W; k++) lineAt(false, k * gs, k % 5 === 0);
    gc.globalCompositeOperation = 'destination-in';
    gc.setTransform(1, 0, 0, 1, 0, 0);
    const mg = gc.createLinearGradient(0, 0, 0, grid.height);
    const stop = (y, a) => mg.addColorStop(clamp(y / H), `rgba(0,0,0,${a})`);
    stop(0, 0.14); stop(tTop - traceH * 0.3, 1); stop(tTop + traceH * 1.05, 1); stop(H, 0.14);
    gc.fillStyle = mg; gc.fillRect(0, 0, grid.width, grid.height);
  }

  const label$ = label ? new KineticText(shell.panel, [{ at: 0, text: label, dur: 0.5 }], {
    family: S.body.font, weight: S.body.weight, size: lab, ls: S.body.ls, color: S.ink, x: W / 2, y: labBase, z: 20, stagger: 0.012 }) : null;

  const lw = Math.max(4, 6.5 * (W / 1080));
  const tracePath = (x0, x1) => {
    c.beginPath();
    let started = false;
    for (const [x, y] of P) {
      if (x < x0) continue;
      if (x > x1) break;
      started ? c.lineTo(x, y) : (c.moveTo(x, y), (started = true));
    }
    if (started) c.lineTo(x1, ecg(x1));
    return started;
  };

  function drawNumber(t) {
    const k = beats.filter(b => t >= b.t).length;
    const tb = k ? beats[k - 1].t : -9;
    const p = k ? ease.outQuart(seg(t, tb, tb + 0.1)) : 1;
    const sNew = strs ? strs[k] : finalStr, sOld = strs && k ? strs[k - 1] : sNew;
    const rightOf = s => W / 2 - M.grpW(s) / 2 + M.strW(s);
    const right = lerp(rightOf(sOld), rightOf(sNew), p);
    const enter = ease.outQuart(seg(t, 0.12, 0.46));
    const peakP = ease.outCubic(seg(t, Tp, Tp + 0.12));
    const scale = 1 + 0.03 * kick(t - tb) * (k <= nb ? 1 : 0) + 0.09 * kick(t - Tp);
    const col = mixc(S.ink, S.accent, peakP);
    c.save();
    c.globalAlpha = clamp(enter * 1.4);
    const cx = W / 2, cy = numBase - capH / 2;
    c.translate(cx, cy + (1 - enter) * numSize * 0.22); c.scale(scale, scale); c.translate(-cx, -cy);
    c.font = `${fw} ${numSize}px "${fam}"`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = col;
    const a0 = c.globalAlpha, rollD = capH * 0.9, len = Math.max(sOld.length, sNew.length);
    let xr = right;
    for (let j = 0; j < len; j++) {
      const cN = sNew[sNew.length - 1 - j] || '', cO = sOld[sOld.length - 1 - j] || '';
      const w = M.chW(cN || cO || '0'), mid = xr - w / 2;
      if (cN === cO || p >= 1) { if (cN) c.fillText(cN, mid, numBase); }
      else {
        c.save();
        c.beginPath(); c.rect(xr - w - 6, numBase - capH - numSize * 0.015, w + 12, capH + numSize * 0.03); c.clip();
        c.globalAlpha = a0 * (1 - p);
        if (cO) c.fillText(cO, mid, numBase - p * rollD);
        c.globalAlpha = a0 * clamp(p * 1.5);
        if (cN) c.fillText(cN, mid, numBase + (1 - p) * rollD);
        c.restore();
      }
      xr -= w;
    }
    // unit block: the beating heart (or a rising mark) above the unit, bottoms on the number's baseline
    if (unit) {
      const ux = right + M.gapU;
      c.font = `${fw} ${M.uSize}px "${fam}"`; c.textAlign = 'left'; c.fillStyle = S.muted;
      c.fillText(unit, ux, numBase);
      const hs = M.hs, hcx = ux + hs / 2, hcy = numBase - M.uSize * 0.7 - M.uSize * 0.32 - hs / 2;
      const hb = 1 + 0.26 * kick(t - tb) + 0.2 * kick(t - Tp);
      c.save(); c.translate(hcx, hcy); c.scale(hb, hb); c.fillStyle = S.accent;
      if (heart) { c.scale(hs / 20, hs / 20); c.translate(-12, -12.2); c.fill(HEART); }
      else { c.beginPath(); c.moveTo(-hs * 0.45, hs * 0.3); c.lineTo(0, -hs * 0.4); c.lineTo(hs * 0.45, hs * 0.3); c.closePath(); c.fill(); }
      c.restore();
    }
    c.restore();
  }

  return {
    sounds: heart ? [{ t: beats[0].t, s: 'heartbeat' }, { t: Tp, s: 'heartbeat' }] : [{ t: Tp, s: 'pop' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);

      // grid opens from the centre, brightens on the spike
      const gp = ease.inOutCubic(seg(t, 0.06, 0.5));
      if (gp > 0) {
        c.save();
        c.globalAlpha = 0.72 + 0.28 * kick(t - Tp) / 0.8;
        const gw = cv.width * gp;
        c.beginPath(); c.rect((cv.width - gw) / 2, 0, gw, cv.height); c.clip();
        c.drawImage(grid, 0, 0);
        c.restore();
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (t >= T0) {
        const hx = headX(t), hy = ecg(hx);
        // trace: older signal dims, the fresh stretch is full ink
        c.lineJoin = 'round'; c.lineCap = 'round';
        const tg = c.createLinearGradient(hx - W * 0.6, 0, hx, 0);
        tg.addColorStop(0, rgba(S.ink, 0.22)); tg.addColorStop(1, rgba(S.ink, 1));
        c.strokeStyle = tg; c.lineWidth = lw;
        if (tracePath(xs, hx)) c.stroke();
        // the spike itself turns accent as the head runs through it
        const pk = beats[nb], sx0 = pk.x - sR * 5;
        if (hx > sx0) {
          c.strokeStyle = S.accent; c.lineWidth = lw * 1.1;
          if (tracePath(sx0, Math.min(hx, pk.x + sR * 5))) c.stroke();
        }
        // glowing head
        const gr = 70 * (W / 1080) * (1 + 0.5 * kick(t - Tp));
        const hg = c.createRadialGradient(hx, hy, 0, hx, hy, gr);
        hg.addColorStop(0, rgba(S.accent, 0.6)); hg.addColorStop(1, rgba(S.accent, 0));
        c.fillStyle = hg; c.beginPath(); c.arc(hx, hy, gr, 0, Math.PI * 2); c.fill();
        c.fillStyle = S.ink; c.beginPath(); c.arc(hx, hy, lw * 1.25, 0, Math.PI * 2); c.fill();

        // peak: a marker sits on the tip and rings pulse off it
        if (t >= Tp) {
          const dt = t - Tp;
          for (let i = 0; i < 2; i++) {
            const q = seg(dt - i * 0.16, 0, 0.75);
            if (q <= 0 || q >= 1) continue;
            c.strokeStyle = rgba(S.accent, (1 - q) ** 1.4); c.lineWidth = lerp(7, 1.5, q) * (W / 1080);
            c.beginPath(); c.arc(tip[0], tip[1], lerp(lw * 1.5, traceH * 0.3, ease.outCubic(q)), 0, Math.PI * 2); c.stroke();
          }
          const pop = Math.max(0, ease.outBack(seg(dt, 0, 0.3), 2.4));
          c.fillStyle = S.accent; c.beginPath(); c.arc(tip[0], tip[1], lw * 1.6 * pop, 0, Math.PI * 2); c.fill();
        }
      }

      drawNumber(t);
      label$?.frame(t - T0 - 0.12);
    },
  };
}
