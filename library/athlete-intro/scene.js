// Athlete intro: Nike-style name card in three depth layers. A giant outlined surname drifts behind,
// the cut-out rises from the bottom edge, a solid name lockup with an accent-underlined role sits in front.
// Without a photo it becomes a pure typographic lockup over the outlined rows.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

// the engine preloads only display/body fonts; the condensed face must be loaded before anything is measured
await document.fonts.load('400 100px "Bebas Neue"').catch(() => {});

const mc = document.createElement('canvas').getContext('2d');
const metrics = (family, weight, size) => {
  mc.font = `${weight} ${size}px "${family}"`;
  const m = mc.measureText('HÖgy');
  return { asc: m.fontBoundingBoxAscent, desc: m.fontBoundingBoxDescent, cap: mc.measureText('H').actualBoundingBoxAscent };
};
const PARTICLE = /^(van|von|de|der|den|da|di|du|la|le|del|dos|ten|ter|zu|vom|zur)$/i;
function splitName(full) {
  const w = full.trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return { first: '', last: w[0] || '' };
  let i = w.length - 1;
  while (i > 1 && PARTICLE.test(w[i - 1])) i--;
  return { first: w.slice(0, i).join(' '), last: w.slice(i).join(' ') };
}
// a role that won't fit at 44 px breaks at the space nearest the middle
function roleLines(role, size, S, maxW) {
  const wd = s => textWidth(s, size, S.body.font, S.body.weight) + s.length * S.body.ls * size;
  if (!role || wd(role) <= maxW || !role.includes(' ')) return [role].filter(Boolean);
  let best = null;
  for (let i = role.indexOf(' '); i > 0; i = role.indexOf(' ', i + 1)) {
    const a = role.slice(0, i), b = role.slice(i + 1), m = Math.max(wd(a), wd(b));
    if (!best || m < best.m) best = { a, b, m };
  }
  return [best.a, best.b];
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const img = ctx.assets.image('image');
  const { first, last } = splitName(ctx.content.name || 'Sebastian Vollmer');
  const SUR = (last || 'BTA').toUpperCase(), FIRST = first.toUpperCase();
  const role = (ctx.content.label || '').trim().slice(0, 40);
  const safe = ctx.region?.safeH ?? H * 0.86;
  // a wide stage (one half of a stacked clip): person right, lockup left
  const side = !!img && H < W * 1.25;
  const k = clamp(d / 2.7, 0.7, 1); // time scale for short slots
  const C = S.cond, B = S.body;

  // ---- person geometry -------------------------------------------------
  let P = null;
  if (img) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const s = Math.min((side ? W * 0.6 : W * 1.08) / iw, (side ? H * 0.97 : H * 0.78) / ih);
    const w = iw * s, h = ih * s, bottom = H + (side ? 6 : 30);
    P = { w, h, cx: side ? W * 0.75 : W / 2, top: bottom - h, bottom };
  }

  // ---- front lockup sizes ----------------------------------------------
  const maxTW = side ? W * 0.48 : W * 0.84;
  const fsLast = Math.min(side ? 250 : img ? 390 : 420, fitSize([SUR], C.font, C.weight, maxTW, 999, C.ls));
  const firstLs = 0.16;
  const fsFirst = FIRST ? Math.min(side ? 44 : img ? 52 : 60, fitSize([FIRST], B.font, 700, maxTW, 99, firstLs)) : 0;
  let fsRole = role ? clamp(fitSize([role], B.font, B.weight, maxTW, 99, B.ls), 44, side ? 46 : 52) : 0;
  const rLines = role ? roleLines(role, fsRole, S, maxTW) : [];
  const MF = FIRST ? metrics(B.font, 700, fsFirst) : null, ML = metrics(C.font, C.weight, fsLast), MR = role ? metrics(B.font, B.weight, fsRole) : null;
  const g1 = fsFirst * 0.5, g2 = fsLast * 0.17, rPitch = fsRole * 1.28, gBar = fsRole * 0.42, barH = side ? 7 : 9;
  const total = (MF ? MF.cap + g1 : 0) + ML.cap + (MR ? g2 + MR.cap + (rLines.length - 1) * rPitch + gBar + barH : 0);
  const lockTop = img && !side ? safe - 90 - total : Math.max(24, (safe - total) / 2 - (side ? 10 : 0));
  const lockX = side ? 72 : W / 2;

  // ---- back: outlined surname rows -------------------------------------
  const big = side ? H * 0.6 : img ? H * 0.38 : H * 0.3;
  const bigCap = metrics(C.font, C.weight, big).cap;
  const unit = textWidth(SUR, big, C.font, C.weight) + SUR.length * C.ls * big + big * 0.3;
  const main = side ? H * 0.42 : img ? P.top + bigCap * 0.3 : lockTop + total / 2;
  const pitch = bigCap * 1.2;
  const back = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  // outlines stay strong around the person and drop back where the solid lockup sits
  const fadeMask = side
    ? 'linear-gradient(to right, rgba(0,0,0,.22) 0%, rgba(0,0,0,.22) 38%, #000 62%)'
    : img
      ? `linear-gradient(to bottom, #000 ${lockTop - 260}px, rgba(0,0,0,.18) ${lockTop - 20}px)`
      : `linear-gradient(to bottom, #000 ${lockTop - 160}px, rgba(0,0,0,.14) ${lockTop + 10}px, rgba(0,0,0,.14) ${lockTop + total - 10}px, #000 ${lockTop + total + 160}px)`;
  back.style.maskImage = back.style.webkitMaskImage = fadeMask;
  const rows = [];
  for (let r = -4; r <= 4; r++) {
    const yc = main + r * pitch;
    if (yc + bigCap / 2 < -10 || yc - bigCap / 2 > H + 10) continue;
    const g = el('g', back);
    const n = Math.ceil(W / unit) + 3;
    for (let i = 0; i < n; i++) {
      const tx = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      Object.assign(tx.style, { fontFamily: `"${C.font}"`, fontWeight: C.weight, fontSize: big + 'px', letterSpacing: C.ls + 'em' });
      for (const [a, v] of Object.entries({ x: i * unit, y: yc + bigCap / 2, fill: 'none', stroke: S.ink, 'stroke-width': r === 0 ? 3.4 : 2.6, 'stroke-linejoin': 'round' })) tx.setAttribute(a, v);
      tx.textContent = SUR;
      g.appendChild(tx);
    }
    const dir = r % 2 === 0 ? -1 : 1;
    rows.push({ g, r, dir, speed: r === 0 ? 64 : 40, phase: (((r * 0.37) % 1) + 1) % 1 * unit, op: r === 0 ? 1 : 0.42 });
  }

  // ---- person ----------------------------------------------------------
  let person = null;
  if (P) {
    person = img.cloneNode();
    Object.assign(person.style, { position: 'absolute', left: P.cx - P.w / 2 + 'px', top: P.top + 'px', width: P.w + 'px', height: P.h + 'px', zIndex: 5, transformOrigin: '50% 100%', display: 'block' });
    const m = side
      ? 'linear-gradient(to right, transparent 0%, #000 30%)'
      : `linear-gradient(to bottom, #000 ${lockTop - P.top - 200}px, transparent ${lockTop - P.top + 70}px)`;
    person.style.maskImage = person.style.webkitMaskImage = m;
    shell.panel.appendChild(person);
  }

  // ---- front lockup ----------------------------------------------------
  const front = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const lines = [];
  const line = (text, { family, weight, size, ls, M, capTop, at }) => {
    const pad = size * 0.14, mh = pad + M.cap + M.desc + pad;
    const mask = el('div', front, { position: 'absolute', overflow: 'hidden', top: capTop - pad + 'px', height: mh + 'px',
      left: side ? lockX - 20 + 'px' : '0', width: side ? maxTW + 60 + 'px' : W + 'px' });
    const inner = el('div', mask, { position: 'absolute', left: side ? '20px' : '0', width: side ? maxTW + 40 + 'px' : W + 'px',
      top: pad + M.cap - ((size - (M.asc + M.desc)) / 2 + M.asc) + 'px', lineHeight: size + 'px', whiteSpace: 'pre', textAlign: side ? 'left' : 'center',
      fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px', letterSpacing: ls + 'em', color: S.ink });
    inner.textContent = text;
    // tracked type carries trailing space: nudge centred lines back to optical centre
    lines.push({ inner, mh, dx: side ? 0 : ls * size / 2, at });
  };
  let y = lockTop;
  if (FIRST) { line(FIRST, { family: B.font, weight: 700, size: fsFirst, ls: firstLs, M: MF, capTop: y, at: 0.52 }); y += MF.cap + g1; }
  line(SUR, { family: C.font, weight: C.weight, size: fsLast, ls: C.ls, M: ML, capTop: y, at: 0.6 }); y += ML.cap;
  let bar = null;
  if (role) {
    y += g2;
    let rw = 0;
    rLines.forEach((t, i) => {
      line(t, { family: B.font, weight: B.weight, size: fsRole, ls: B.ls, M: MR, capTop: y + i * rPitch, at: 0.74 + i * 0.05 });
      rw = Math.max(rw, textWidth(t, fsRole, B.font, B.weight) + t.length * B.ls * fsRole);
    });
    y += MR.cap + (rLines.length - 1) * rPitch + gBar;
    bar = el('div', front, { position: 'absolute', top: y + 'px', height: barH + 'px', width: rw + 'px', left: (side ? lockX : W / 2 - rw / 2) + 'px', background: S.accent, transformOrigin: '0 50%' });
  }

  const tOut = d - 0.62 * k; // exit choreography starts here; the shell slides away over the last 0.22 s

  return {
    sounds: [{ t: 0.6 * k + 0.05, s: 'pop-soft' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const hold = seg(t, 1.1 * k, d), ex = ease.inCubic(seg(t, tOut, d - 0.08));
      // camera rise: back moves least, person most, front in between (with its own masks)
      const cam = 1 - ease.outQuart(seg(t, 0.08, 1.15 * k));

      back.style.transform = `translateY(${cam * H * 0.05 - hold * H * 0.008}px)`;
      for (const R of rows) {
        const enter = 1 - ease.outExpo(seg(t, 0.1 + Math.abs(R.r) * 0.04, 1.05 * k + Math.abs(R.r) * 0.04));
        const x = -R.phase + R.dir * (t * R.speed - enter * W * 0.55 * (R.r === 0 ? 1 : 0.7)) + R.dir * ex * W * 0.5;
        R.g.setAttribute('transform', `translate(${(((x % unit) - unit) % unit).toFixed(2)} 0)`);
        R.g.style.opacity = R.op * clamp(seg(t, 0.08, 0.3));
      }

      if (person) {
        const p = ease.outExpo(seg(t, 0.16, 1.15 * k));
        const sc = lerp(0.84, 1, p) + hold * 0.03 - ex * 0.04;
        const py = (1 - p) * P.h * 0.72 + ex * P.h * 0.45;
        person.style.transform = `translateY(${py}px) scale(${sc})`;
        person.style.filter = `brightness(${lerp(0.35, 1, ease.outCubic(seg(t, 0.2, 0.9 * k))) * (1 - ex * 0.5)}) saturate(0.9) contrast(1.05)`;
      }

      front.style.transform = `translateY(${cam * H * 0.08 - hold * H * 0.012}px)`;
      lines.forEach((L, i) => {
        const pin = ease.outExpo(seg(t, L.at * k, L.at * k + 0.5));
        const pout = ease.inCubic(seg(t, tOut + i * 0.035, tOut + i * 0.035 + 0.3 * k));
        L.inner.style.transform = `translate(${L.dx}px, ${((1 - pin) - pout) * L.mh * 1.04}px)`;
      });
      if (bar) {
        const bin = ease.outExpo(seg(t, 0.84 * k, 0.84 * k + 0.55)), bout = ease.inCubic(seg(t, tOut - 0.04, tOut + 0.24 * k));
        bar.style.transformOrigin = bout > 0 ? '100% 50%' : '0 50%';
        bar.style.transform = `scaleX(${bout > 0 ? 1 - bout : bin})`;
      }
    },
  };
}
