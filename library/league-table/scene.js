// League table: rows slide in, then the highlighted team lifts off, turns accent and glides up past
// the others (they spring down a slot as it passes) to its final place, where an arrow and the delta pop.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

// the condensed face isn't preloaded by the engine, and every row is sized from its real widths
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mctx = document.createElement('canvas').getContext('2d');
const lum = hex => { const v = parseInt(String(hex).slice(1, 7), 16) || 0; return (0.2126 * (v >> 16 & 255) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255)) / 255; };
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]/g, '');

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const F = { font: S.cond.font, weight: S.cond.weight, ls: S.cond.ls };

  // content: 'name points' per row, in final order
  const raw = Array.isArray(C.rows) ? C.rows : String(C.rows || '').split('\n');
  let teams = raw.map(s => String(s).trim()).filter(Boolean).slice(0, 6).map(s => {
    const m = s.match(/^(.*?)\s+(-?\d+)$/);
    return m ? { name: m[1].trim().toUpperCase(), pts: m[2] } : { name: s.toUpperCase(), pts: '' };
  });
  if (teams.length < 2) teams = [['SSC NEAPEL', '90'], ['LAZIO', '74'], ['INTER', '72'], ['AC MAILAND', '70'], ['ATALANTA', '64']].map(([name, pts]) => ({ name, pts }));
  const n = teams.length;
  const hk = norm(C.highlight);
  let to = hk ? teams.findIndex(r => norm(r.name) === hk) : 0;
  if (to < 0 && hk) to = teams.findIndex(r => norm(r.name).startsWith(hk) || hk.startsWith(norm(r.name)));
  if (to < 0) to = 0;
  let from = clamp(Math.round(parseInt(String(C.from ?? '').replace(/[^\d]/g, ''), 10) || n), 1, n) - 1;
  if (from <= to) from = to < n - 1 ? n - 1 : to;
  const climbs = from > to, delta = from - to;
  // start slot of every team: the climber sits at `from`, the teams it passes were one place higher
  const start = teams.map((_, i) => i === to ? from : i > to && i <= from ? i - 1 : i);
  const label = String(C.label || '').trim().toUpperCase();

  // timing: the climb compresses on short moments so the landed table always holds >= 0.6 s
  const k = clamp((d - 1.07) / 1.6, 0.5, 1);
  const T = x => 0.25 + x * k;
  const tIn = i => T(0.02 + i * 0.075);
  const tLift = T(0.78), tGo = T(0.98), tLand = T(1.58);

  // layout: optional header, then n rows, centred
  const tall = H / W > 1.2;
  const tableW = tall ? 960 : 940, L = (W - tableW) / 2;
  const headH0 = label ? (tall ? 120 : 84) : 0;
  const rowGuess = tall ? 180 : 140;
  // keep the whole table above TikTok's caption overlay (safeH), centred in what's left in a half
  const safe = Math.min(H, ctx.region?.safeH || H);
  const rowH = Math.min(rowGuess, ((tall ? H * 0.66 : safe * 0.94) - headH0) / (n + (n - 1) * 0.09)), gap = rowH * 0.09, step = rowH + gap;
  const headH = label ? Math.min(headH0, rowH * 0.85) : 0;
  const blockH = headH + n * rowH + (n - 1) * gap;
  const top = tall ? Math.min(H * 0.475 - blockH / 2, safe - blockH - rowH * 0.5) : safe / 2 - blockH / 2, rowsTop = top + headH;
  const slotY = i => rowsTop + i * step;
  const numColW = rowH * 0.64, cardX = L + numColW + rowH * 0.1, cardW = L + tableW - cardX, rad = rowH * 0.1;

  // type: one condensed size for every row, fitted to the longest name
  const padX = rowH * 0.25, ptsSize = rowH * 0.56;
  const ptsW = Math.max(textWidth('00', ptsSize, F.font, F.weight), ...teams.map(r => textWidth(r.pts, ptsSize, F.font, F.weight)));
  const badgeSize = rowH * 0.42, triW = rowH * 0.24, bpad = rowH * 0.16;
  const badgeW = bpad + triW + rowH * 0.1 + textWidth('+' + delta, badgeSize, F.font, F.weight) + bpad * 1.05;
  // names share one size; the climber's delta pill sits right after its name, so it must fit too
  const colR = cardW - padX - ptsW - rowH * 0.22, gapB = rowH * 0.18;
  const em = r => textWidth(r.name, 100, F.font, F.weight) / 100 + r.name.length * F.ls;
  const longest = Math.max(...teams.map(em), 0.01);
  const nameSize = Math.min(rowH * 0.56, (colR - padX) / longest, climbs ? (colR - padX - badgeW - gapB) / Math.max(em(teams[to]), 0.01) : Infinity);
  const badgeL = padX + em(teams[to]) * nameSize + gapB;
  // vertical: centre the cap height on the row
  const base = size => {
    mctx.font = `${F.weight} ${size}px "${F.font}"`;
    const m = mctx.measureText('H0');
    return { top: rowH / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 - ((size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent) };
  };
  const nb = base(nameSize), pb = base(ptsSize), bb = base(badgeSize);

  const dark = lum(S.bg) < 0.5;
  const cardFill = `color-mix(in srgb, ${S.ink} ${dark ? 9 : 5}%, ${S.bg})`;
  const rule = `color-mix(in srgb, ${S.ink} ${dark ? 30 : 22}%, ${S.bg})`;
  const stack = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const txt = (parent, s, size, b, x, color, align = 'left') => {
    const e = el('div', parent, { position: 'absolute', top: b.top + 'px', [align]: x + 'px', font: `${F.weight} ${size}px "${F.font}"`, letterSpacing: F.ls + 'em', lineHeight: size + 'px', color, whiteSpace: 'pre', willChange: 'transform' });
    e.textContent = s;
    return e;
  };

  // header: league label left, points column head right, a rule under both
  let head = null;
  if (label) {
    const hs = Math.min(headH * 0.56, 68);
    const hb = el('div', stack, { position: 'absolute', left: L + 'px', top: top + 'px', width: tableW + 'px', height: headH - gap + 'px', overflow: 'hidden' });
    const lab = el('div', hb, { position: 'absolute', left: '0', bottom: headH * 0.16 + 'px', font: `${F.weight} ${hs}px "${F.font}"`, letterSpacing: '0.04em', lineHeight: hs + 'px', color: S.ink, whiteSpace: 'pre' });
    lab.textContent = label;
    const pk = el('div', hb, { position: 'absolute', right: padX + ptsW / 2 - textWidth('PKT', hs * 0.72, F.font, F.weight) / 2 + 'px', bottom: headH * 0.16 + 'px', font: `${F.weight} ${hs * 0.72}px "${F.font}"`, letterSpacing: '0.06em', lineHeight: hs * 0.72 + 'px', color: S.muted, whiteSpace: 'pre' });
    pk.textContent = 'PKT';
    const ln = el('div', hb, { position: 'absolute', left: '0', bottom: '0', width: tableW + 'px', height: Math.max(2, rowH * 0.018) + 'px', background: rule, transformOrigin: '0 50%' });
    head = { lab, pk, ln };
  }

  // fixed slot numbers: the places stay, the teams move
  const numSize = rowH * 0.5, numB = base(numSize);
  const nums = teams.map((_, i) => {
    const e = el('div', stack, { position: 'absolute', left: L + 'px', top: slotY(i) + numB.top + 'px', width: numColW + 'px', textAlign: 'center', font: `${F.weight} ${numSize}px "${F.font}"`, lineHeight: numSize + 'px', color: S.muted, whiteSpace: 'pre', willChange: 'transform' });
    e.textContent = String(i + 1);
    return e;
  });

  const content = (parent, r, color, withBadge) => {
    const name = txt(parent, r.name, nameSize, nb, padX, color);
    const pts = txt(parent, r.pts, ptsSize, pb, padX, color, 'right');
    let badge = null;
    if (withBadge) {
      // the delta: a pill in the contrast colour, accent arrow and number inside
      badge = el('div', parent, { position: 'absolute', left: badgeL + 'px', top: '0', width: badgeW + 'px', height: rowH + 'px' });
      const ph = rowH * 0.58;
      const pill = el('div', badge, { position: 'absolute', left: '0', top: (rowH - ph) / 2 + 'px', width: badgeW + 'px', height: ph + 'px', borderRadius: ph / 2 + 'px', background: color, transformOrigin: '50% 50%', willChange: 'transform' });
      const svg = el('svg', badge, { position: 'absolute', left: bpad + 'px', top: (rowH - triW) / 2 - rowH * 0.01 + 'px', width: triW + 'px', height: triW + 'px', overflow: 'visible', transformOrigin: '50% 50%' }, { viewBox: '0 0 10 10' });
      el('path', svg, {}, { d: 'M5 0.8 L9.6 8.9 L0.4 8.9 Z', fill: S.accent, 'stroke-linejoin': 'round', stroke: S.accent, 'stroke-width': '1' });
      const num = txt(badge, '+' + delta, badgeSize, bb, bpad + triW + rowH * 0.1, S.accent);
      badge.pill = pill;
      badge.svg = svg; badge.num = num;
    }
    return { name, pts, badge };
  };

  const rows = teams.map((r, i) => {
    const hi = i === to;
    const box = el('div', stack, { position: 'absolute', left: cardX + 'px', top: '0', width: cardW + 'px', height: rowH + 'px', zIndex: hi ? 5 : 1, willChange: 'transform' });
    const baseL = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', overflow: 'hidden', background: cardFill });
    const R = { box, baseL, i, hi, a: content(baseL, r, S.ink, false) };
    if (hi) {
      R.acc = el('div', box, { position: 'absolute', inset: '0', borderRadius: rad + 'px', overflow: 'hidden', background: S.accent });
      R.b = content(R.acc, r, S.onBand, climbs);
    }
    return R;
  });
  const climber = rows[to];

  // the climber's glide, and the moment it passes each team (they spring down a slot from then)
  const glide = p => ease.inOutCubic(p);
  const passT = j => {
    // climber centre crosses slot j's lower edge-ish: solve glide(p) = (from - j - 0.62) / delta
    const target = clamp((from - j - 0.62) / Math.max(delta, 1), 0, 1);
    let lo = 0, hi = 1;
    for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (glide(m) < target) lo = m; else hi = m; }
    return lerp(tGo, tLand, (lo + hi) / 2);
  };
  for (const R of rows) if (!R.hi && R.i > to && R.i <= from) R.pass = passT(start[R.i]);

  return {
    sounds: [{ t: tLift, s: 'click' }, ...(climbs ? [{ t: tLand + 0.06, s: 'pop' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);

      if (head) {
        const p = ease.outQuart(seg(t, T(0), T(0.32)));
        head.lab.style.transform = `translateY(${(1 - p) * headH}px)`;
        head.pk.style.transform = `translateY(${(1 - ease.outQuart(seg(t, T(0.08), T(0.4)))) * headH}px)`;
        head.ln.style.transform = `scaleX(${ease.inOutCubic(seg(t, T(0), T(0.45)))})`;
      }

      nums.forEach((e, i) => {
        const p = ease.outQuart(seg(t, tIn(i), tIn(i) + 0.4));
        e.style.opacity = p;
        e.style.transform = `translateY(${(1 - p) * rowH * 0.35}px)`;
        if (i === to) e.style.color = climbs && t >= tLand ? S.accent : S.muted;
      });

      for (const R of rows) {
        const s0 = start[R.i];
        // entrance: the card wipes open from the left, its type trails slightly behind
        const pin = ease.outQuart(seg(t, tIn(s0), tIn(s0) + 0.42));
        const ptx = ease.outQuart(seg(t, tIn(s0) + 0.04, tIn(s0) + 0.5));
        const clip = `inset(0 ${((1 - pin) * 100).toFixed(2)}% 0 0 round ${rad}px)`;
        R.baseL.style.clipPath = clip;
        const dx = (1 - ptx) * -rowH * 0.6;
        R.a.name.style.transform = `translateX(${dx}px)`;
        R.a.pts.style.transform = `translateX(${dx * 0.6}px)`;
        R.a.name.style.opacity = R.a.pts.style.opacity = clamp(ptx * 1.6);

        let y = slotY(s0), sc = 1, sh = 0;
        if (!R.hi && R.pass !== undefined) y += step * spring(t - R.pass, 2.6, 0.62);
        if (R.hi && climbs) {
          const lift = ease.outCubic(seg(t, tLift, tGo + 0.05));
          const g = glide(seg(t, tGo, tLand));
          const land = spring(t - tLand, 3.4, 0.5);
          y = lerp(slotY(from), slotY(to), g);
          sc = t < tLand ? 1 + 0.045 * lift : 1 + 0.045 * (1 - land);
          sh = t < tLand ? lift : 1 - ease.outCubic(seg(t, tLand, tLand + 0.4));
          // the accent sweeps across as it lifts off
          const w = ease.inOutCubic(seg(t, tLift - 0.02, tGo + 0.12));
          R.acc.style.clipPath = `inset(0 ${((1 - w) * 100).toFixed(2)}% 0 0 round ${rad}px)`;
          R.acc.style.display = w > 0 ? '' : 'none';
          const bp = t - tLand - 0.06;
          const b = R.b.badge;
          if (b) {
            const pp = spring(bp, 3.4, 0.55), pa = spring(bp - 0.08, 3.6, 0.5), pn = spring(bp - 0.12, 3.6, 0.6);
            b.style.display = bp > 0 ? '' : 'none';
            b.pill.style.transform = `scale(${Math.max(0, pp)})`;
            b.svg.style.transform = `translateY(${(1 - pa) * rowH * 0.22}px) scale(${clamp(pa, 0, 1.3)})`;
            b.num.style.transform = `translateX(${(1 - pn) * -rowH * 0.18}px)`;
            b.num.style.opacity = clamp(pn * 1.5);
          }
          R.b.name.style.transform = R.a.name.style.transform;
          R.b.pts.style.transform = R.a.pts.style.transform;
        } else if (R.hi) {
          // no climb possible (already bottom or bad input): just turn accent once it's in
          const w = ease.inOutCubic(seg(t, tLift, tGo + 0.12));
          R.acc.style.clipPath = `inset(0 ${((1 - w) * 100).toFixed(2)}% 0 0 round ${rad}px)`;
          R.acc.style.display = w > 0 ? '' : 'none';
        }
        R.box.style.transform = `translateY(${y}px) scale(${sc})`;
        R.box.style.filter = sh > 0.01 ? `drop-shadow(0 ${rowH * 0.14 * sh}px ${rowH * 0.22 * sh}px rgba(0,0,0,${0.32 * sh}))` : 'none';
      }
    },
  };
}
