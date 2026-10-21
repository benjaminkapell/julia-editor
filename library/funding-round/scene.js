// Term sheet: a card tilts up into place, the round name rises in spaced condensed caps, the amount
// spins up big in green on an odometer, a rule draws, the valuation follows, investor chips spring on.
import { el, stage } from '/engine/src/util.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads display + body; the condensed face drives every measurement here
await Promise.all(Object.values(STYLES).map(s => document.fonts.load(`${s.cond.weight} 100px "${s.cond.font}"`).catch(() => {})));

const rgba = (hex, a) => {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
// "2,5 Mio. €" -> number "2,5", unit ["MIO.", "€"]; anything without a leading number stays whole
const splitAmount = s => {
  const m = s.match(/^([\d][\d.,]*)\s*(.*)$/);
  if (!m || !m[2]) return { num: s, unit: [] };
  const words = m[2].split(/\s+/).filter(Boolean);
  return { num: m[1], unit: words.length <= 1 ? words : [words.slice(0, -1).join(' '), words[words.length - 1]] };
};
// "Bewertung 12 Mio. €" -> label "Bewertung" (muted) + value "12 Mio. €" (ink)
const splitVal = s => {
  const m = s.match(/^(\D+?)\s+(\d.*)$/);
  return m ? [m[1], m[2]] : ['', s];
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const safe = ctx.region?.safeH ?? H * 0.86;
  const F = S.cond, B = S.body;
  const cw = (s, size, ls = F.ls) => textWidth(s, size, F.font, F.weight) + s.length * ls * size;
  const bw = (s, size) => textWidth(s, size, B.font, B.weight) + s.length * B.ls * size;

  const round = String(C.round || 'Seed').trim().toUpperCase().slice(0, 18);
  const amount = String(C.amount || '2,5 Mio. €').trim().toUpperCase();
  const valuation = String(C.valuation ?? '').trim();
  const investors = (Array.isArray(C.investors) ? C.investors : []).map(s => String(s).trim()).filter(Boolean).slice(0, 4);
  const [valLabel, valValue] = valuation ? splitVal(valuation) : ['', ''];

  // ---- card geometry at scale k; everything is left-aligned on one inner edge (the term-sheet grid)
  const cardW = Math.min(W - 140, 940);
  const { num, unit } = splitAmount(amount);
  const uSize = n => (unit.length > 1 ? n * 0.455 : n * 0.5);
  const amtW = n => cw(num, n) + (unit.length ? n * 0.07 + Math.max(...unit.map(u => cw(u, uSize(n)))) : 0);
  const rLS = 0.16;
  // short stages (a stacked half): the round moves up beside the amount, so the amount gets the height
  const compact = safe < W * 0.9;
  const geo = k => {
    const g = { k, pad: Math.max(36, 64 * k) };
    g.inner = cardW - 2 * g.pad;
    g.roundS = Math.max(compact ? 64 : 46, Math.min((compact ? 110 : 96) * k, (g.inner * 0.8 / Math.max(1, cw(round, 100, rLS))) * 100));
    g.roundW = cw(round, g.roundS, rLS);
    g.numS = Math.min(470 * k, ((compact ? g.inner - g.roundW - 40 : g.inner) / Math.max(1, amtW(100))) * 100);
    g.valS = Math.max(44, 54 * k);
    g.chipS = clamp(44 * k, 44, 52);
    g.chipH = g.chipS * 1.95; g.chipGap = Math.max(12, 16 * k);
    // chips wrap into rows inside the inner width
    g.chips = []; let x = 0, row = 0;
    for (const name of investors) {
      const w = Math.min(g.inner, bw(name, g.chipS) + g.chipS * 1.3);
      if (x > 0 && x + w > g.inner) { x = 0; row++; }
      g.chips.push({ name, x, row, w });
      x += w + g.chipGap;
    }
    g.rows = investors.length ? row + 1 : 0;
    // vertical stack
    let y = g.pad;
    if (compact) g.roundTop = y + g.roundS * 0.04;
    else { g.roundTop = y; y += g.roundS * 0.78 + 50 * k; }
    g.amtBase = y + g.numS * 0.7; y = g.amtBase + 52 * k;
    g.ruleY = y;
    if (valuation) { y += 40 * k; g.valTop = y; y += g.valS * 1.15; }
    if (g.rows) { y += (valuation ? 46 : 40) * k; g.chipTop = y; y += g.rows * g.chipH + (g.rows - 1) * g.chipGap; }
    g.cardH = y + g.pad * (g.rows ? 1 : 0.9);
    return g;
  };
  const margin = Math.max(30, safe * 0.06);
  let k = 1.3;
  while (k > 0.35 && geo(k).cardH > safe - 2 * margin) k -= 0.01;
  const G = geo(k);
  const cx0 = W / 2 - cardW / 2, cy0 = Math.max(margin * 0.6, (safe - G.cardH) / 2);
  const ix = G.pad;
  const dark = S.bg.toLowerCase() !== '#ffffff' && S.bg.toLowerCase() !== '#fff';

  // ---- stage: faint full-width guides the card locks onto (broadcast grid), then the card in perspective
  const world = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, perspective: '1600px',
    perspectiveOrigin: `50% ${cy0 + G.cardH / 2}px` });
  const guides = [cy0, cy0 + G.cardH].map(y => el('div', world, { position: 'absolute', left: '0', top: y - 1 + 'px', width: W + 'px', height: '2px', background: rgba(S.ink, dark ? 0.12 : 0.09) }));
  const card = el('div', world, { position: 'absolute', left: cx0 + 'px', top: cy0 + 'px', width: cardW + 'px', height: G.cardH + 'px', borderRadius: Math.max(18, 30 * k) + 'px',
    background: dark ? rgba(S.ink, 0.055) : S.bg, transformOrigin: '50% 100%',
    boxShadow: dark ? `inset 0 0 0 2px ${rgba(S.ink, 0.14)}, inset 0 2px 0 ${rgba(S.ink, 0.12)}` : `0 0 0 2px ${rgba(S.ink, 0.08)}, 0 30px 80px rgba(0,0,0,.12), 0 6px 18px rgba(0,0,0,.06)` });

  // text that rises out of its own line mask
  const masked = (top, h, z = 2) => {
    const m = el('div', card, { position: 'absolute', left: '0', top: top + 'px', width: cardW + 'px', height: h + 'px', overflow: 'hidden', zIndex: z });
    return m;
  };
  // round name: wide-spaced condensed caps, a hairline runs from it to the card edge
  const rMask = masked(G.roundTop - G.roundS * 0.1, G.roundS * 1.0);
  const rText = el('div', rMask, { font: `${F.weight} ${G.roundS}px "${F.font}"`, position: 'absolute', left: (compact ? cardW - G.pad - G.roundW + G.roundS * rLS : ix) + 'px', top: G.roundS * 0.1 + 'px', lineHeight: G.roundS * 0.9 + 'px',
    letterSpacing: rLS + 'em', color: S.ink, whiteSpace: 'nowrap' });
  rText.textContent = round;
  const rEnd = ix + cw(round, G.roundS, rLS) + G.roundS * 0.25;
  const rLineY = G.roundTop + G.roundS * 0.38;
  const rLine = el('div', card, { position: 'absolute', left: rEnd + 'px', top: rLineY + 'px', width: compact ? '0' : Math.max(0, cardW - G.pad - rEnd) + 'px', height: '2px', background: rgba(S.ink, 0.3), transformOrigin: '0 50%' });

  // the amount: odometer digits in the accent, unit stacked on the cap height beside it
  const amtClip = el('div', card, { position: 'absolute', left: '0', top: '0', width: cardW + 'px', height: G.cardH + 'px', zIndex: 3,
    clipPath: `inset(${G.amtBase - G.numS * 0.76}px 0 ${G.cardH - G.amtBase - G.numS * 0.05}px 0)` });
  const odo = new Odometer(amtClip, num, { size: G.numS, family: F.font, weight: F.weight, color: S.accent, ls: F.ls, z: 1 });
  const us = uSize(G.numS), capN = G.numS * 0.7, ux = ix + odo.w + G.numS * 0.07;
  const units = unit.map((u, i) => {
    const base = unit.length > 1 ? G.amtBase - capN + us * 0.7 + i * (capN - us * 0.7) : G.amtBase;
    const e = el('div', amtClip, { font: `${F.weight} ${us}px "${F.font}"`, position: 'absolute', left: ux + 'px', top: base - us * 0.86 + 'px', whiteSpace: 'pre', lineHeight: 'normal',
      letterSpacing: F.ls + 'em', color: S.accent });
    e.textContent = u;
    return e;
  });

  // rule under the amount
  const rule = el('div', card, { position: 'absolute', left: ix + 'px', top: G.ruleY - 1 + 'px', width: G.inner + 'px', height: '2px', background: rgba(S.ink, 0.22), transformOrigin: '0 50%' });

  // valuation: muted label + ink value
  let vMask = null, vText = null;
  if (valuation) {
    vMask = masked(G.valTop - G.valS * 0.08, G.valS * 1.3);
    vText = el('div', vMask, { font: `${B.weight} ${G.valS}px "${B.font}"`, position: 'absolute', left: ix + 'px', top: '0', lineHeight: G.valS * 1.25 + 'px', letterSpacing: B.ls + 'em', whiteSpace: 'nowrap' });
    if (valLabel) el('span', vText, { color: S.muted }).textContent = valLabel + ' ';
    el('span', vText, { color: S.ink, fontWeight: Math.max(+B.weight, 700) }).textContent = valValue;
    // never wider than the card
    const vw = bw(valuation, G.valS);
    if (vw > G.inner) { vText.style.transformOrigin = '0 50%'; vText.style.scale = String(G.inner / vw); }
  }

  // investor chips: outlined pills that drop onto the card with a spring
  const chips = G.chips.map((c, i) => {
    const y = G.chipTop + c.row * (G.chipH + G.chipGap);
    const e = el('div', card, { position: 'absolute', left: ix + c.x + 'px', top: y + 'px', width: c.w + 'px', height: G.chipH + 'px', boxSizing: 'border-box', zIndex: 4,
      borderRadius: G.chipH / 2 + 'px', border: `2px solid ${rgba(S.ink, 0.38)}`, background: dark ? rgba(S.ink, 0.04) : S.bg,
      font: `${B.weight} ${G.chipS}px "${B.font}"`, lineHeight: G.chipH - 4 + 'px', textAlign: 'center', letterSpacing: B.ls + 'em', color: S.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      padding: `0 ${G.chipS * 0.5}px` });
    e.textContent = c.name;
    return { e, i, rot: [-5, 4, -3, 5][i % 4] };
  });

  // timeline: one shape, compressed for short moments; the amount holds well before the exit
  const f = clamp((d - 1.0) / 1.6, 0.58, 1.1);
  const at = x => x * f;
  const tCard = 0.12, tRound = at(0.3), tAmt = at(0.42), tRule = at(0.86), tVal = at(0.96), tChip = at(valuation ? 1.08 : 0.98);
  const chipStep = Math.min(0.11, (d - 0.5 - tChip - 0.45) / Math.max(1, chips.length));

  return {
    sounds: [{ t: tAmt + 0.45 * f, s: 'coins' }, ...(chips.length ? [{ t: Math.max(tChip, tAmt + 0.45 * f + 0.3), s: 'pop-dry' }] : [])], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // card tilts up off the guides and settles; a slow push keeps the hold alive
      const sp = spring(t - tCard, 1.7, 0.78);
      const push = 1 + 0.025 * ease.inOutCubic(seg(t, 0.4, d));
      card.style.transform = `translateY(${(1 - sp) * 220 * Math.max(k, 0.6)}px) rotateX(${(1 - sp) * 28}deg) scale(${lerp(0.94, 1, clamp(sp, 0, 1.1)) * push})`;
      card.style.opacity = clamp((t - tCard) / 0.14);
      guides.forEach((g, i) => {
        const p = ease.inOutQuart(seg(t, 0.05 + i * 0.06, 0.05 + i * 0.06 + at(0.55)));
        g.style.transform = `scaleX(${p})`;
        g.style.opacity = p > 0 ? 1 : 0;
      });

      const rp = ease.outQuart(seg(t, tRound, tRound + 0.42 * f));
      rText.style.transform = `translateY(${(1 - rp) * G.roundS * 1.05}px)`;
      rText.style.letterSpacing = lerp(rLS + 0.12, rLS, ease.outCubic(seg(t, tRound, tRound + 0.7 * f))) + 'em';
      rLine.style.transform = `scaleX(${ease.inOutCubic(seg(t, tRound + 0.12 * f, tRound + 0.6 * f))})`;

      const ar = ease.outQuart(seg(t, tAmt, tAmt + 0.36 * f));
      odo.frame(seg(t, tAmt, tAmt + 0.9 * f), ix + odo.w / 2, G.amtBase + (1 - ar) * G.numS * 0.95, { opacity: ar > 0 ? 1 : 0 });
      units.forEach((u, i) => {
        const ur = ease.outQuart(seg(t, tAmt + 0.12 * f + i * 0.06, tAmt + 0.5 * f + i * 0.06));
        u.style.transform = `translateY(${(1 - ur) * G.numS * 0.95}px)`;
      });

      rule.style.transform = `scaleX(${ease.inOutQuart(seg(t, tRule, tRule + 0.45 * f))})`;
      if (vText) vText.style.transform = `translateY(${(1 - ease.outQuart(seg(t, tVal, tVal + 0.4 * f))) * G.valS * 1.3}px)`;

      for (const c of chips) {
        const t0 = tChip + c.i * chipStep, s = spring(t - t0, 2.6, 0.5);
        c.e.style.opacity = clamp((t - t0) / 0.06);
        // dropped onto the card from just above the lens: big, tilted, then a springy landing
        c.e.style.transform = `translateY(${(1 - s) * -G.chipH * 0.45}px) rotate(${(1 - s) * c.rot}deg) scale(${lerp(1.2, 1, s)})`;
      }
    },
  };
}
