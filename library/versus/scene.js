// Versus: two slabs swoop in from the left and right and clap together on a diagonal seam, light
// escapes the seam and a VS disc pops on it; then the winner rises in front, floods with the accent and
// gets a painted crown while the loser sinks behind it, tilted and drained of colour.
import { el, stage } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { Stroke, sparkle } from '/engine/src/paint.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const LH = 0.94; // line height of the card words
const hex = h => { const n = parseInt(String(h).replace('#', '').slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixc = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], clamp(p)))).join(',')})`; };

// break a phrase into 1-3 lines at the size that fills the box best
function wordsLayout(text, S, boxW, boxH, max) {
  const w = text.split(/\s+/).filter(Boolean), n = w.length;
  const fam = S.display.font, wt = S.display.weight, ls = S.display.ls;
  let best = null;
  const take = lines => {
    const size = Math.min(fitSize(lines, fam, wt, boxW, max, ls), boxH / (lines.length * LH));
    if (!best || size > best.size * 1.08) best = { lines, size };
  };
  take([w.join(' ')]);
  for (let i = 1; i < n; i++) take([w.slice(0, i).join(' '), w.slice(i).join(' ')]);
  for (let i = 1; i < n; i++) for (let j = i + 1; j < n; j++) take([w.slice(0, i).join(' '), w.slice(i, j).join(' '), w.slice(j).join(' ')]);
  return best;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const c = ctx.content || {};
  const names = [(c.left || '').trim() || 'Old way', (c.right || '').trim() || 'New way'];
  const wv = String(c.winner || 'right').toLowerCase();
  const win = wv.startsWith('l') ? 0 : wv.startsWith('n') ? -1 : 1; // index of the winner, -1 = no winner

  // layout: two wide slabs stacked on a slightly tilted seam, the disc sits on the seam
  // sized so the whole verdict pose (crown, winner, sunk loser) fits above the TikTok overlay
  const safeH = Math.min(H, (ctx.region && ctx.region.safeH) || H * 0.86);
  // (in card heights: crown + sparkles reach ~A above the centre, the lowest words ~B below it)
  const ck = clamp(safeH / 800, 0.72, 1);                        // crown scale: tighter in the short half
  const A = 0.62 + 1.03 * ck, B = 1.08;
  const cw = 920, ch = Math.min(440, (H - 160) / 2.3, (safeH - 20) / (A + B)), u = ch / 440, cu = u * ck, gap = 80 * u, tilt = -3;
  const cy = Math.min(H * 0.5, safeH - 10 - B * ch);
  const D = 300 * u;
  const side = [-1, 1];                                          // -1 = top/left slab, 1 = bottom/right slab
  const contactY = [cy - ch / 2, cy + ch / 2];
  const restY = [cy - gap / 2 - ch / 2, cy + gap / 2 + ch / 2];
  const startX = [-cw / 2 - 20, W + cw / 2 + 20];
  const winY = cy - 40 * u, loseY = cy + ch * 0.84;              // verdict poses

  // timing (scales with the moment length)
  const tIn = 0.03, tHit = 0.36, tOut = d - 0.22;
  const tV = tHit + Math.max(0.42, (tOut - tHit) * 0.42); // verdict
  const tC = tV + 0.16;                                    // crown

  const board = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10, willChange: 'transform' });

  // light escaping the seam: one long painted slash behind the slabs, seen through the gap as they recoil
  const fx = el('svg', board, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 1 }, { viewBox: `0 0 ${W} ${H}` });
  const tn = Math.tan(-tilt * Math.PI / 180);
  const slash = new Stroke(fx, [[-60, cy + 600 * tn], [W * 0.3, cy + (W * 0.2) * tn + 4], [W * 0.7, cy - (W * 0.2) * tn - 3], [W + 60, cy - 600 * tn]],
    { width: 54 * u, color: S.paint, taperIn: 0.12, taperOut: 0.35, wobble: 0.05, seed: 3 });

  // slabs: base fill + words, and an accent flood layer (clipped) for the winner
  const R = 48 * u, padX = 64, padOut = 56 * u, padIn = D / 2 - gap / 2 + 22 * u;
  const fits = names.map(n => wordsLayout(n, S, cw - padX * 2, ch - padOut - padIn, 220 * u));
  const lo = Math.min(fits[0].size, fits[1].size);
  const wordsBox = (parent, L, size, color, i) => {
    // the box keeps clear of the disc on the seam side
    const top = i === 0 ? padOut : padIn, h = ch - padOut - padIn;
    const box = el('div', parent, { position: 'absolute', left: '0', top: top + 'px', width: cw + 'px', height: h + 'px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: size + 'px', letterSpacing: S.display.ls + 'em', lineHeight: LH, color, whiteSpace: 'nowrap', textAlign: 'center' });
    for (const l of L.lines) el('div', box).textContent = l;
    return box;
  };
  const cards = fits.map((L, i) => {
    const size = Math.min(L.size, lo * 1.15); // keep the two sides close in size
    const root = el('div', board, { position: 'absolute', left: '0', top: '0', width: cw + 'px', height: ch + 'px', borderRadius: R + 'px', overflow: 'hidden', background: S.ink, willChange: 'transform', zIndex: 5 });
    const base = wordsBox(root, L, size, S.bg, i);
    const flood = el('div', root, { position: 'absolute', left: '0', top: '0', width: cw + 'px', height: ch + 'px', background: S.accent, clipPath: 'circle(0px at 0px 0px)' });
    const top = wordsBox(flood, L, size, S.onBand, i);
    return { root, base, flood, top, i };
  });

  // the VS disc on the seam
  const disc = el('div', board, { position: 'absolute', left: W / 2 - D / 2 + 'px', top: cy - D / 2 + 'px', width: D + 'px', height: D + 'px', borderRadius: '50%', background: S.accent,
    border: `${Math.round(D * 0.05)}px solid ${S.bg}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20 });
  const vs = el('div', disc, { fontFamily: `"${S.display.font}"`, fontWeight: S.display.weight, fontSize: D * 0.4 + 'px', letterSpacing: '-0.01em', lineHeight: '1', color: S.onBand, transform: 'skewX(-8deg)' });
  vs.textContent = 'VS';

  // painted crown above the winner's final pose (straight strokes with round joins, then jewels and sparkles)
  const crown = [];
  let jewels = [], sparks = [];
  if (win >= 0) {
    const wTop = winY - (ch * 1.06) / 2;
    const cwid = 250 * cu, chei = 160 * cu, ccx = W / 2, ccy = wTop - 44 * cu - chei / 2, rot = -0.1;
    const P = ([x, y]) => { const yy = y + chei * 0.5, cs = Math.cos(rot), sn = Math.sin(rot); return [ccx + x * cs - yy * sn, ccy + x * sn + yy * cs]; };
    const pts = [[-0.5, 0], [-0.62, -0.95], [-0.26, -0.42], [0, -1.1], [0.26, -0.42], [0.62, -0.95], [0.5, 0], [-0.5, 0]].map(([x, y]) => P([x * cwid, y * chei]));
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const s = new Stroke(shell.paint, [pts[i], pts[i + 1]], { width: 22 * cu, color: S.paint, taperIn: 0.02, taperOut: 0.02, wobble: 0.04, seed: i + 1 });
      crown.push({ s, a: total }); total += s.L;
    }
    crown.forEach(k => { k.a /= total; k.b = k.a + k.s.L / total; });
    jewels = [pts[1], pts[3], pts[5]].map(([x, y]) => el('circle', shell.paint, {}, { cx: x, cy: y, r: 0, fill: S.paint }));
    sparks = [...sparkle(ccx, ccy - chei * 0.15, cwid * 0.8, 3, -0.3 + rot, 0.55), ...sparkle(ccx, ccy - chei * 0.15, cwid * 0.8, 3, -Math.PI + 0.3 + rot, 0.55)]
      .map((p, i) => new Stroke(shell.paint, p, { width: 13 * cu, color: S.paint, taperIn: 0.05, taperOut: 0.45, wobble: 0, seed: i }));
  }

  const dimFill = q => mixc(S.ink, S.bg, 0.8 * q);
  const dimText = q => mixc(S.bg, S.ink, 0.55 * q);
  const shadowA = /^#?[0-3]/.test(S.bg.replace('#', '')) ? 0.5 : 0.2; // shadows read on light grounds, deepen on dark

  return {
    sounds: [{ t: tHit, s: 'thud' }, { t: tV, s: 'click' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const dt = t - tHit;
      const pa = seg(t, tIn, tHit), ex = Math.pow(pa, 2.1), ey = Math.pow(pa, 1.5), er = ease.outCubic(pa);

      // camera shake: a big one on impact, a small one when the verdict lands
      let sx0 = 0, sy0 = 0, sr0 = 0;
      const t2 = win >= 0 ? tV + 0.12 : tV + 0.36; // verdict thud, or the second clash when nobody wins
      for (const [t0, A] of [[tHit, 28], [t2, win >= 0 ? 8 : 16]]) {
        const q = t - t0; if (q <= 0) continue;
        const f = A * u * Math.exp(-q * 11);
        sx0 += f * Math.sin(q * Math.PI * 2 * 13); sy0 += f * 0.8 * Math.sin(q * Math.PI * 2 * 17 + 1.1); sr0 += f * 0.03 * Math.sin(q * Math.PI * 2 * 9);
      }
      const push = 1 + 0.03 * ease.inOutCubic(seg(t, tHit, tOut)); // slow push-in so the hold never sits dead
      board.style.transform = `translate(${sx0}px, ${sy0}px) rotate(${sr0}deg) scale(${push})`;

      const pv = win >= 0 ? spring(t - tV, 2.3, 0.62) : 0;
      const pl = win >= 0 ? spring(t - tV - 0.03, 1.9, 0.68) : 0;
      const fq = win >= 0 ? ease.outCubic(seg(t, tV + 0.04, tV + 0.4)) : 0;
      const dq = win >= 0 ? ease.outCubic(seg(t, tV + 0.04, tV + 0.42)) : 0;
      const press = ease.inOutCubic(seg(t, tHit + 0.3, tV + 0.1));   // slow push against each other during the hold
      // no winner: they pull apart and clash again
      const tie = win >= 0 ? 0 : t < tV + 0.22 ? ease.outCubic(seg(t, tV, tV + 0.22)) : 1 - ease.inCubic(seg(t, tV + 0.22, tV + 0.36));

      for (const C of cards) {
        const s = side[C.i];
        let x, y, rot, sk, sxs, sys;
        if (dt < 0) {
          // swoop in on a diagonal, accelerating, leaning into the move
          x = lerp(startX[C.i], W / 2, ex);
          y = contactY[C.i] + s * 260 * u * (1 - ey);
          rot = lerp(tilt + 10, tilt, er);
          sk = s * 14 * ex;
          sxs = 1 + 0.06 * ex; sys = 1 - 0.04 * ex;
        } else {
          // recoil off the impact: squash, bounce apart, settle
          x = W / 2;
          y = lerp(contactY[C.i], restY[C.i], spring(dt, 3, 0.42)) - s * 6 * u * press * (1 - clamp(pv)) + s * 70 * u * tie;
          rot = tilt + s * 1.6 * (1 - spring(dt, 3.2, 0.4));
          sk = s * 14 * (1 - spring(dt, 6, 0.35));
          sys = 1 - 0.14 * (1 - spring(dt, 4.5, 0.32)); sxs = 1 + (1 - sys) * 0.4;
        }
        y -= s * (ch / 2) * (1 - sys); // keep the inner edge on the seam while squashing
        let z = 5, sc = 1, sh = 1, lift = 0;
        if (win >= 0) {
          if (C.i === win) {
            // rises (or settles) to centre in front, grows, straightens, floods with the accent
            y = lerp(y, winY, pv); sc = 1 + 0.06 * pv; rot = lerp(rot, -1.5, clamp(pv)); z = 7; lift = clamp(pv);
            C.flood.style.clipPath = fq >= 1 ? 'none' : `circle(${(fq * Math.hypot(cw, ch) * 1.02).toFixed(1)}px at ${cw / 2}px ${C.i === 0 ? ch : 0}px)`;
            const tsh = (C.i === 0 ? 1 : -1) * (padIn - padOut) / 2 * clamp(pv); // words drift back to the true centre once the disc is gone
            C.base.style.transform = C.top.style.transform = `translateY(${tsh}px)`;
          } else {
            // sinks behind the winner, shrinks, tilts to its side, drains
            y = lerp(y, loseY, pl); x += s * 46 * pl; sc = 1 - 0.22 * pl; rot = lerp(rot, s * 7, clamp(pl)); sh = 1 - 0.7 * dq;
            C.root.style.background = dimFill(dq);
            C.base.style.color = dimText(dq);
          }
        }
        C.root.style.zIndex = z;
        C.root.style.boxShadow = `0 ${(26 + 24 * lift) * u}px ${(60 + 40 * lift) * u}px rgba(10,10,20,${(shadowA * sh * (1 + 0.3 * lift)).toFixed(3)})`;
        C.root.style.transform = `translate(${x - cw / 2}px, ${y - ch / 2}px) rotate(${rot}deg) skewX(${sk}deg) scale(${sxs * sc}, ${sys * sc})`;
      }

      // the slash: shoots across behind the seam on impact, then retracts
      const h0 = win < 0 && t > tV + 0.2 ? t2 : tHit;
      slash.draw(ease.outCubic(seg(t, h0 - 0.02, h0 + 0.12)), 1, ease.inCubic(seg(t, h0 + 0.1, h0 + 0.34)));

      // VS disc: pops on impact, turns slowly through the hold, spins out for the verdict
      const pop = spring(t - tHit - 0.03, 3.2, 0.45);
      const gone = win >= 0 ? ease.inBack(seg(t, tV - 0.04, tV + 0.18), 2.2) : 0;
      const beat = win < 0 ? -0.08 * tie + 0.16 * Math.sin(Math.PI * seg(t, t2, t2 + 0.3)) * Math.exp(-3 * Math.max(0, t - t2)) : 0;
      const ds = Math.max(0, pop * (1 - gone) + beat);
      disc.style.display = ds < 0.01 ? 'none' : 'flex';
      disc.style.transform = `rotate(${lerp(-110, -8, clamp(pop)) + 5 * seg(t, tHit + 0.3, tOut) + 60 * gone}deg) scale(${ds})`;

      // crown, jewels, sparkles
      if (crown.length) {
        const cp = ease.inOutCubic(seg(t, tC, tC + 0.34));
        for (const k of crown) k.s.draw(seg(cp, k.a, k.b));
        jewels.forEach((j, i) => j.setAttribute('r', (Math.max(0, spring(t - tC - 0.28 - i * 0.05, 3.5, 0.45)) * 14 * cu).toFixed(1)));
        sparks.forEach((s, i) => s.draw(ease.outCubic(seg(t, tC + 0.34 + (i % 3) * 0.03, tC + 0.5 + (i % 3) * 0.03))));
      }
    },
  };
}
