// Race clock: tabular digits roll up fast and brake onto the final time, a fine chronograph ring
// sweeps in sync, splits tick in as the clock passes them, then the badge stamps down.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

// "7:35:39" -> seconds; "9,58" / "3:43.13" -> the last group after , or . is a fraction
function parseSecs(str) {
  const groups = String(str || '').match(/\d+/g);
  if (!groups) return NaN;
  const seps = String(str).match(/[:.,]/g) || [];
  let frac = 0, g = groups.slice();
  if (seps.length && /[.,]/.test(seps[seps.length - 1]) && g.length > 1) { const f = g.pop(); frac = +f / 10 ** f.length; }
  return g.reverse().reduce((s, v, i) => s + +v * 60 ** Math.min(i, 2) * (i > 2 ? 24 : 1), 0) + frac;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const raw = (String(C.time || '').match(/\d[\d:.,]*\d|\d/) || ['7:35:39'])[0];
  const label = (C.label || '').trim().slice(0, 28);
  const badge = (C.badge || '').trim().toUpperCase().slice(0, 16);
  const splits = (C.splits || []).filter(s => s && s.trim()).slice(0, 3).map(s => {
    const m = s.trim().match(/^(.*?)\s*(\d[\d:.,]*\d|\d)\s*$/);
    return m && m[1] ? { name: m[1].toUpperCase(), time: m[2] } : { name: s.trim().toUpperCase(), time: '' };
  });

  // digit columns: place value (in the smallest unit) and how far each one counts before it carries
  const tok = raw.match(/\d+|[:.,]/g);
  const seps = tok.filter(x => !/\d/.test(x));
  const hasCC = seps.length > 0 && /[.,]/.test(seps[seps.length - 1]);
  const gIdx = tok.filter(x => /\d/.test(x)).length;
  const unitPlace = hasCC ? [1, 100, 6000, 360000] : [1, 60, 3600, 86400];
  const cells = []; let V = 0, gi = gIdx;
  for (const x of tok) {
    if (!/\d/.test(x)) { cells.push({ sep: x === '.' ? ',' : x }); continue; }
    gi--;
    const unit = gi === 0 && hasCC ? 'cc' : 'u' + (hasCC ? gi - 1 : gi); // u0 s, u1 min, u2 h
    const gp = unitPlace[Math.min(gi, 3)];
    [...x].forEach((ch, j) => {
      const pos = x.length - 1 - j;
      const mod = pos === 1 && (unit === 'u0' || unit === 'u1') ? 6 : 10;
      cells.push({ p: gp * 10 ** pos, mod, d: +ch });
      V += +ch * gp * 10 ** pos;
    });
  }
  const Vsec = parseSecs(raw) || 1;

  // layout: tall frames stack the splits under the dial, short ones (halves, 16:9) put them on the left
  const wide = H < W * 1.25, n = splits.length;
  let r, cx = W / 2, cy, colX = 0, colW = 0;
  const rowH = wide ? Math.min(170, H * 0.225) : 124;
  if (!wide) {
    r = W * 0.4;
    const block = 2 * r + (n ? 150 + n * rowH : 0);
    cy = n ? (H - block) / 2 + r - H * 0.01 : H * 0.47;
  } else {
    // keep the dial and the badge that lands on its rim above TikTok's overlay
    const safe = (ctx.region && ctx.region.safeH) || H * 0.86, top = H * 0.05;
    r = Math.min(H * 0.37, W * 0.42, (safe - top) / 2.17);
    cy = top + (safe - top - 0.17 * r) / 2;
    if (n) { colW = 270; const gap = 50, total = colW + gap + 2 * r; colX = (W - total) / 2; cx = colX + colW + gap + r; }
  }

  // tabular digits in the condensed face, sized to sit inside the dial
  const fam = S.cond.font, wgt = S.cond.weight;
  const dW = Math.max(...'0123456789'.split('').map(c => textWidth(c, 100, fam, wgt))) / 100 - 0.015;
  const sW = textWidth(':', 100, fam, wgt) / 100 + 0.03;
  const em = cells.reduce((s, c) => s + (c.sep ? sW : dW), 0);
  const size = Math.min((2 * r * 0.82) / em, r * 0.8);
  const m = document.createElement('canvas').getContext('2d');
  m.font = `${wgt} ${size}px "${fam}"`;
  const mm = m.measureText('0');
  const capH = mm.actualBoundingBoxAscent;
  const base = (size - mm.fontBoundingBoxAscent - mm.fontBoundingBoxDescent) / 2 + mm.fontBoundingBoxAscent;
  const lh = capH * 1.42, glyphTop = lh / 2 - (base - capH / 2);
  const dy = cy - r * (label ? 0.07 : 0);
  const clock = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, transformOrigin: `${cx}px ${cy}px` });
  const fade = 'linear-gradient(to bottom, transparent 0%, #000 17%, #000 83%, transparent 100%)';
  let x = cx - em * size / 2;
  for (const c of cells) {
    const w = (c.sep ? sW : dW) * size;
    const box = el('div', clock, { position: 'absolute', left: x + 'px', top: dy - lh / 2 + 'px', width: w + 'px', height: lh + 'px', overflow: 'hidden',
      fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: size + 'px', lineHeight: size + 'px', color: S.ink, textAlign: 'center' });
    if (c.sep) {
      el('div', box, { position: 'absolute', left: '0', top: glyphTop + 'px', width: w + 'px' }).textContent = c.sep;
    } else {
      box.style.maskImage = box.style.webkitMaskImage = fade;
      c.inner = el('div', box, { position: 'absolute', left: '0', top: '0', width: w + 'px', willChange: 'transform' });
      for (let k = 0; k <= c.mod; k++) el('div', c.inner, { position: 'absolute', left: '0', top: k * lh + glyphTop + 'px', width: w + 'px' }).textContent = k % c.mod;
      c.box = box;
    }
    x += w;
  }

  // label under the digits, fitted to the dial's chord
  let lab = null;
  if (label) {
    const ly = dy + capH / 2 + r * 0.2;
    const chord = 2 * Math.sqrt(Math.max(0, r * r - (ly - cy + 30) ** 2)) * 0.86;
    let ls = wide ? Math.min(50, Math.max(44, r * 0.15)) : Math.min(60, r * 0.15);
    while (textWidth(label, ls, S.body.font, S.body.weight) > chord && ls > 30) ls -= 2;
    lab = el('div', clock, { position: 'absolute', left: cx - r + 'px', top: ly + 'px', width: 2 * r + 'px', textAlign: 'center', whiteSpace: 'nowrap',
      fontFamily: `"${S.body.font}"`, fontWeight: S.body.weight, fontSize: ls + 'px', letterSpacing: S.body.ls + 'em', color: S.muted, lineHeight: '1.1' });
    lab.textContent = label;
  }

  // the dial: hairline track, 60 ticks, the green sweep and its head
  const NS = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const track = el('circle', NS, {}, { cx, cy, r, fill: 'none', stroke: S.muted, 'stroke-width': 2 });
  const inner = el('circle', NS, {}, { cx, cy, r: r * 0.86, fill: 'none', stroke: S.muted, 'stroke-width': 1.5 });
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2, major = i % 5 === 0;
    const r0 = r * (major ? 0.885 : 0.91), r1 = r * 0.945;
    const ln = el('line', NS, {}, { x1: cx + Math.cos(a) * r0, y1: cy + Math.sin(a) * r0, x2: cx + Math.cos(a) * r1, y2: cy + Math.sin(a) * r1,
      stroke: S.muted, 'stroke-width': major ? 4 : 2, 'stroke-linecap': 'round' });
    return { ln, i, major };
  });
  const circ = 2 * Math.PI * r;
  const arc = el('circle', NS, {}, { cx, cy, r, fill: 'none', stroke: S.accent, 'stroke-width': 8, 'stroke-linecap': 'round',
    'stroke-dasharray': `0 ${circ}`, transform: `rotate(-90 ${cx} ${cy})` });
  const head = el('circle', NS, {}, { cx, cy: cy - r, r: 12, fill: S.accent });

  // timing: count from t0, brake onto the time at tEnd, stamp right after
  const t0 = 0.3, dur = clamp((d - 0.25) * 0.42, 0.7, 1.5), tEnd = t0 + dur, tStamp = tEnd + 0.06;
  const val = t => V * ease.outQuart(seg(t, t0, tEnd));
  const timeAt = u => t0 + (1 - Math.pow(1 - clamp(u), 0.25)) * dur;

  // splits: each one ticks in the moment the clock passes it
  let us = splits.map(s => parseSecs(s.time));
  let acc = 0; us = us.map(v => (acc += v, acc / Vsec));
  if (us.some((u, i) => !isFinite(u) || u <= (us[i - 1] || 0) || u > 1.02)) us = splits.map((_, i) => (i + 1) / (n + 1));
  us = us.map(u => Math.min(u, 0.985));
  let lastT = -1;
  const rows = splits.map((s, i) => {
    let ti = timeAt(us[i]); ti = Math.max(ti, lastT + 0.14, t0 + 0.05); lastT = ti;
    const a = us[i] * Math.PI * 2 - Math.PI / 2;
    const mark = el('line', NS, {}, { x1: cx + Math.cos(a) * (r - 26), y1: cy + Math.sin(a) * (r - 26), x2: cx + Math.cos(a) * (r + 26), y2: cy + Math.sin(a) * (r + 26),
      stroke: S.ink, 'stroke-width': 4, 'stroke-linecap': 'round' });
    // row geometry
    const rx = wide ? colX : cx - r, rw = wide ? colW : 2 * r;
    const ry = wide ? cy - (n * rowH) / 2 + i * rowH : cy + r + 150 + i * rowH;
    const row = el('div', shell.panel, { position: 'absolute', left: rx + 'px', top: ry + 'px', width: rw + 'px', height: rowH + 'px', zIndex: 12 });
    const rule = el('div', row, { position: 'absolute', left: '0', top: '0', width: rw + 'px', height: '2px', background: S.muted, transformOrigin: '0 50%' });
    const tick = el('div', row, { position: 'absolute', left: '0', top: '-14px', width: '6px', height: '30px', background: S.accent, transformOrigin: '50% 50%' });
    const nameS = wide ? 52 : 62, timeS = wide ? 96 : 96;
    const nm = el('div', row, { position: 'absolute', left: (wide ? 0 : 26) + 'px', top: (wide ? 16 : (rowH - nameS) / 2 + 4) + 'px', whiteSpace: 'nowrap',
      fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: nameS + 'px', lineHeight: '1', letterSpacing: '0.06em', color: S.muted });
    nm.textContent = s.name;
    const tm = el('div', row, { position: 'absolute', top: (wide ? 20 + nameS : (rowH - timeS) / 2 + 4) + 'px', whiteSpace: 'nowrap', overflow: 'hidden', height: timeS + 'px',
      fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: timeS + 'px', lineHeight: '1', letterSpacing: '0.02em', color: S.ink, ...(wide ? { left: '0' } : { right: '0' }) });
    const tmi = el('div', tm, {}); tmi.textContent = s.time;
    return { ti, mark, rule, tick, nm, tm: tmi, row };
  });

  // badge: a stamp that lands across the bottom of the dial
  let bd = null;
  if (badge) {
    const bs = Math.min(wide ? 66 : 84, r * 0.2);
    const bw = textWidth(badge, bs, fam, wgt) + badge.length * bs * 0.08 + bs * 0.9, bh = bs * 1.28;
    const by = cy + r;
    const wrap = el('div', shell.panel, { position: 'absolute', left: cx - bw / 2 + 'px', top: by - bh / 2 + 'px', width: bw + 'px', height: bh + 'px', zIndex: 20 });
    const plate = el('div', wrap, { position: 'absolute', inset: '0', background: S.accent, color: S.onBand, borderRadius: bs * 0.08 + 'px',
      fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: bs + 'px', letterSpacing: '0.08em', textAlign: 'center', lineHeight: bh + 'px', paddingLeft: '0.08em', boxSizing: 'border-box' });
    plate.textContent = badge;
    const ring = el('div', wrap, { position: 'absolute', inset: '0', border: `3px solid ${S.accent}`, borderRadius: bs * 0.12 + 'px' });
    bd = { wrap, plate, ring };
  }

  return {
    sounds: (() => { const fin = bd ? { t: tStamp + 0.13, s: 'thud' } : { t: tEnd, s: 'tick' }, out = []; for (const R of rows) if (R.ti >= 0.3 && R.ti <= fin.t - 0.25 && (!out.length || R.ti - out[out.length - 1].t >= 0.25)) out.push({ t: R.ti, s: 'click' }); return [...out, fin]; })(), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [cx, cy]);
      const v = val(t), u = v / V || 0;

      // digits roll like an odometer; every carry rolls in step with the last digit
      const h = 1 / 120, spd = (val(t + h) - val(t - h)) / (2 * h);
      for (const c of cells) {
        if (c.sep) continue;
        const k = Math.floor(v / c.p + 1e-9), rem = (k + 1) * c.p - v;
        const pos = (k % c.mod) + ease.inOutCubic(clamp(1 - rem / 0.42));
        c.inner.style.transform = `translateY(${-pos * lh}px)`;
        const fast = clamp((spd / c.p - 9) / 30);
        c.box.style.filter = fast > 0.02 ? `blur(${(fast * size * 0.02).toFixed(1)}px)` : 'none';
        c.box.style.opacity = 1 - fast * 0.35;
      }
      // the stamp knocks the clock a touch
      const knock = bd ? Math.sin(clamp((t - tStamp - 0.15) / 0.35) * Math.PI) * Math.exp(-3 * Math.max(0, t - tStamp - 0.15)) : 0;
      const into = ease.outCubic(seg(t, 0.12, 0.5));
      clock.style.opacity = clamp(seg(t, 0.12, 0.3));
      clock.style.transform = `translateY(${(1 - into) * 30 + knock * 8}px) scale(${0.96 + 0.04 * into - knock * 0.01})`;
      if (lab) {
        const lp = ease.outCubic(seg(t, 0.4, 0.75));
        lab.style.opacity = lp; lab.style.transform = `translateY(${(1 - lp) * 20}px)`;
      }

      // dial: ticks sweep in, then light up as the green sweep passes them
      const tp = seg(t, 0.1, 0.5);
      track.style.opacity = 0.35 * clamp(tp * 2);
      inner.style.opacity = 0.18 * clamp(tp * 2);
      for (const T of ticks) {
        const ap = ease.outCubic(seg(tp, T.i / 60 * 0.6, T.i / 60 * 0.6 + 0.4));
        const lit = u * 60 >= T.i - 0.01 && t >= t0;
        T.ln.style.opacity = ap * (lit ? 1 : T.major ? 0.55 : 0.35);
        T.ln.style.stroke = lit ? S.ink : S.muted;
      }
      const done = t >= tEnd;
      const pulse = done ? Math.exp(-6 * (t - tEnd)) : 0;
      arc.setAttribute('stroke-dasharray', `${(u * circ).toFixed(2)} ${circ}`);
      arc.setAttribute('stroke-width', 8 + pulse * 8);
      arc.style.opacity = t >= t0 ? 1 : 0;
      const ha = u * Math.PI * 2 - Math.PI / 2;
      head.setAttribute('cx', cx + Math.cos(ha) * r); head.setAttribute('cy', cy + Math.sin(ha) * r);
      head.setAttribute('r', 12 * clamp(seg(t, t0 - 0.12, t0) * 1) + pulse * 10);

      // splits
      for (const R of rows) {
        const p = t - R.ti;
        R.mark.style.opacity = p > 0 ? 1 : 0;
        R.mark.style.transformOrigin = `${cx}px ${cy}px`;
        R.mark.style.transform = `scale(${1 + 0.06 * Math.exp(-8 * Math.max(0, p))})`;
        R.row.style.display = p > 0 ? '' : 'none';
        if (p <= 0) continue;
        R.tick.style.transform = `scaleY(${clamp(spring(p, 3.2, 0.5), 0, 1.3)})`;
        R.rule.style.transform = `scaleX(${ease.outCubic(seg(p, 0, 0.4))})`;
        R.rule.style.opacity = 0.5;
        const np = ease.outCubic(seg(p, 0.04, 0.34));
        R.nm.style.opacity = np; R.nm.style.transform = `translateX(${(1 - np) * -24}px)`;
        const tp2 = ease.outQuart(seg(p, 0.08, 0.38));
        R.tm.style.transform = `translateY(${(1 - tp2) * 100}%)`;
      }

      // badge stamp: drops from big, lands hard, a frame ripples off it
      if (bd) {
        const p = t - tStamp;
        bd.wrap.style.display = p > 0 ? '' : 'none';
        if (p > 0) {
          const fall = ease.inCubic(clamp(p / 0.13));
          const settle = p > 0.13 ? 1 - Math.exp(-14 * (p - 0.13)) * Math.cos(30 * (p - 0.13)) * 0.04 : 1;
          const sc = lerp(2.3, 1, fall) * (p > 0.13 ? settle : 1);
          bd.wrap.style.transform = `rotate(${lerp(-11, -4, fall)}deg) scale(${sc})`;
          bd.plate.style.opacity = clamp(p / 0.06);
          const rp = seg(p, 0.13, 0.5);
          bd.ring.style.opacity = p > 0.13 ? (1 - rp) * 0.9 : 0;
          bd.ring.style.transform = `scale(${1 + ease.outCubic(rp) * 0.32}, ${1 + ease.outCubic(rp) * 0.7})`;
        }
      }
    },
  };
}
