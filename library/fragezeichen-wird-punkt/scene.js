// "Hinterfragen, nicht in Frage stellen": the first half of the quote sets in display type with a big green
// question mark hanging beside it (it nods on "wirklich … jeden"). On "aber" the doubt dims, the turn rises
// word by word, and the verdict slams in as a condensed headline. On "nicht" the question mark's hook
// unravels into its dot, and the dot drops across the grid to land as the full stop after "FRAGE":
// the question becomes a statement. Attribution (grey-scale cut-out + name/role) fills the pause in between.
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const TRIM = /^[\s"'„“”‚‘’«»‹›]+|[\s"'„“”‚‘’«»‹›]+$/g;
const bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const mc = document.createElement('canvas').getContext('2d');

// spoken words of this moment (s from the graphic's start), matched in order against the quote
const CUES = [['mich', 0], ['jeden', 0.22], ['tag', 0.48], ['wirklich', 1.28], ['jeden', 1.54], ['aber', 2.06], ['ich', 2.2],
  ['stelle', 2.32], ['mich', 2.46], ['nicht', 2.6], ['in', 2.76], ['frage', 2.88]];
const SPOKEN = 3.44;

// least-ragged line breaks (no lone short word on the last line)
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

// damped nod: a kick that swings and settles
const nod = dt => (dt <= 0 ? 0 : Math.exp(-dt * 5.5) * Math.sin(dt * Math.PI * 2 * 2.1));

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx, { inDur: 0.26, outDur: 0.2 });
  const C = ctx.content || {};
  const DEF = 'Ich hinterfrage mich jeden Tag, aber ich stelle mich nicht in Frage.';
  const quote = (String(C.quote || DEF).replace(TRIM, '') || DEF).slice(0, 110);
  const name = (C.name || '').trim();
  const role = (C.role || '').trim().slice(0, 40);
  const img = ctx.assets.image('image');
  const safe = ctx.region?.safeH ?? H * 0.86;
  const tall = H > W * 1.25;
  const FD = S.display, FB = S.body, FC = S.cond || S.display;
  const wdF = (F, size) => s => { mc.font = `${F.weight} ${size}px "${F.font}"`; return mc.measureText(s).width + s.length * (F.ls || 0) * size; };
  const k = d / SPOKEN;

  // ---- split the quote: doubt (A) · turn (B) · verdict (K) -----------------------
  const all = quote.replace(/[.!?…]+$/, '').split(/\s+/).filter(Boolean);
  let cut = all.findIndex((w, i) => i > 0 && /^(aber|doch|sondern|but)$/i.test(bare(w)));
  if (cut < 0) cut = all.findIndex(w => /,$/.test(w)) + 1;
  if (cut <= 0 || cut >= all.length) cut = Math.ceil(all.length / 2);
  const A = all.slice(0, cut), rest = all.slice(cut);
  const nK = rest.length > 4 ? 3 : Math.min(rest.length, Math.max(1, rest.length - 1));
  const B = rest.slice(0, rest.length - nK), K = rest.slice(rest.length - nK).map(w => w.replace(/[,;:]$/, '').toUpperCase());

  // ---- timing: spoken word times where the quote matches, an even schedule otherwise --------
  const times = new Array(all.length).fill(null);
  let c = 0, hits = 0;
  all.forEach((w, i) => {
    for (let j = c; j < Math.min(CUES.length, c + 3); j++) if (CUES[j][0] === bare(w)) { times[i] = CUES[j][1] * k; c = j + 1; hits++; break; }
  });
  if (hits < 4) all.forEach((_, i) => { times[i] = i < cut ? 0.1 + (i / Math.max(1, cut)) * 0.8 * k : (1.7 + ((i - cut) / Math.max(1, rest.length - 1)) * 1.0) * k; });
  for (let i = 0, prev = 0; i < all.length; i++) {
    if (times[i] == null) times[i] = prev + 0.05;
    times[i] = Math.max(times[i], i ? times[i - 1] + 0.04 : 0.04, 0.04);
    prev = times[i];
  }
  const cueOf = w => { const i = CUES.findIndex(q => q[0] === w); return hits >= 4 && i >= 0 ? CUES[i][1] * k : null; };
  const nods = [CUES[3][1], CUES[4][1]].map(x => (hits >= 4 ? x * k : null)).map((x, i) => x ?? (1.25 + i * 0.27) * k);

  // ---- grid ------------------------------------------------------------------------
  const M = 84, colW = W - 2 * M, lhA = 1.04;
  const top = tall ? 0 : Math.max(36, safe * 0.07), bottom = tall ? 0 : 20;
  let L;
  for (let sc = 1; sc > 0.5; sc *= 0.95) {
    // A: display type next to the question mark (height = two lines of A)
    const sA0 = (tall ? 104 : 70) * sc;
    let sA = sA0, linesA, qH, qW;
    for (let i = 0; i < 30; i++) {
      qH = 2 * sA * lhA; qW = qH * 0.6;
      linesA = setLines(A, wdF(FD, sA), colW - qW - sA * 0.5);
      if (linesA.length <= (tall ? 3 : 2) && A.every(w => wdF(FD, sA)(w) <= colW - qW - sA * 0.5)) break;
      sA *= 0.95;
    }
    sA = Math.max(46, sA);
    // B: one line (two if needed), a step smaller
    let sB = Math.min(sA * 0.82, tall ? 80 : 56), linesB = B.length ? [B] : [];
    while (B.length && sB > 44 && wdF(FD, sB)(B.join(' ')) > colW) sB -= 2;
    if (B.length && wdF(FD, sB)(B.join(' ')) > colW) linesB = setLines(B, wdF(FD, sB), colW);
    // K: condensed verdict, one line in a half, balanced two lines on a tall stage
    const kLinesN = tall && K.length > 1 ? 2 : 1;
    let sK = (tall ? 380 : 190) * sc, linesK;
    for (let i = 0; i < 40; i++) {
      const wd = wdF(FC, sK);
      linesK = kLinesN === 1 ? [K] : setLines(K, wd, wd(K.join(' ')) * 0.62);
      if (linesK.length > 2) linesK = [K.slice(0, -1), K.slice(-1)];
      if (linesK.every((l, li) => wd(l.join(' ')) + (li === linesK.length - 1 ? sK * 0.2 : 0) <= colW)) break;
      sK *= 0.96;
    }
    const lhK = 0.9;
    const av = img ? (tall ? 124 : 76) : 0;
    const nameS = tall ? 56 : 46, roleS = tall ? 46 : 44;
    // half: name and role on one line; tall: stacked
    const attrH = name ? Math.max(av, nameS * 1.12 + (role && tall ? roleS * 1.18 : 0)) : 0;
    const hA = Math.max(linesA.length * sA * lhA, qH), gAB = (tall ? 0.7 : 0.42) * sA, hB = linesB.length * sB * 1.12;
    const gBK = tall ? 18 : 6, hK = linesK.length * sK * lhK, gKat = name ? (tall ? 90 : 46) : 0;
    const total = hA + gAB + hB + gBK + hK + gKat + attrH;
    L = { sA, linesA, qH, qW, sB, linesB, sK, linesK, lhK, av, nameS, roleS, attrH, hA, gAB, hB, gBK, hK, gKat, total };
    if (total <= safe - top - bottom - (tall ? 260 : 0)) break;
  }
  const { sA, linesA, qH, qW, sB, linesB, sK, linesK, lhK, av, nameS, roleS, attrH } = L;
  // the block, optically centred in the safe field (a touch high)
  const y0 = top + Math.max(0, (safe - top - bottom - L.total) * (tall ? 0.46 : 0.5));
  const yA = y0, yB = yA + L.hA + L.gAB, yK = yB + L.hB + L.gBK, yAt = yK + L.hK + L.gKat;

  const layer = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 10 });
  const words = [];
  let wi = 0;
  const line = (parent, ws, F, size, lh, x, y, color, group) => {
    mc.font = `${F.weight} ${size}px "${F.font}"`;
    const m = mc.measureText('ÄHg'), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
    const padT = size * 0.2, padB = size * 0.12;
    const mask = el('div', parent, { position: 'absolute', left: x - 12 + 'px', top: y - padT + 'px', width: W - x + 'px', height: size * lh + padT + padB + 'px', overflow: 'hidden' });
    let cx = 12;
    const wd = wdF(F, size);
    for (const w of ws) {
      const s = el('div', mask, { position: 'absolute', left: cx + 'px', top: padT + 'px', whiteSpace: 'pre', lineHeight: size * lh + 'px', fontFamily: `"${F.font}"`, fontWeight: F.weight, fontSize: size + 'px', letterSpacing: (F.ls || 0) + 'em', color, willChange: 'transform', transformOrigin: '0 100%' });
      s.textContent = w;
      words.push({ s, t0: times[wi++] - 0.05, h: size * lh + padT, group, size });
      cx += wd(w + ' ');
    }
    // baseline inside the line box, for the full stop
    return { baseline: y + (size * lh - (asc + desc)) / 2 + asc, end: x + wd(ws.join(' ')) };
  };

  // A (dims on the turn)
  const boxA = el('div', layer, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const aOff = (L.hA - linesA.length * sA * lhA) / 2;
  linesA.forEach((ws, li) => line(boxA, ws, FD, sA, lhA, M, yA + aOff + li * sA * lhA, S.ink, 'A'));
  linesB.forEach((ws, li) => line(layer, ws, FD, sB, 1.12, M, yB + li * sB * 1.12, S.ink, 'B'));
  let lastK;
  linesK.forEach((ws, li) => { lastK = line(layer, ws, FC, sK, lhK, M, yK + li * sK * lhK, S.ink, 'K' + li); });

  // ---- the question mark → full stop ---------------------------------------------------
  const svg = el('svg', layer, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${W} ${H}` });
  const sw = qH * 0.13, r = qH * 0.25;
  const qx = W - M - qW / 2, qTop = yA + (L.hA - qH) / 2 + sw / 2;
  const cy0 = qTop + r, a2 = (35 * Math.PI) / 180;
  const p2 = [qx + r * Math.cos(a2), cy0 + r * Math.sin(a2)];
  const stemTop = cy0 + r * 1.55, stemBot = qTop + qH * 0.68;
  const hookD = `M${qx - r} ${cy0} A${r} ${r} 0 1 1 ${p2[0]} ${p2[1]} Q${qx} ${cy0 + r * 1.2} ${qx} ${stemTop} L${qx} ${stemBot}`;
  const qg = el('g', svg);
  const hook = el('path', qg, {}, { d: hookD, fill: 'none', stroke: S.accent, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 });
  const rd = sw * 0.62, dotY = qTop + qH * 0.88 - sw / 2;
  const dot = el('ellipse', svg, {}, { cx: qx, cy: dotY, rx: 0, ry: 0, fill: S.accent });
  const rp = sK * 0.072;
  const px = lastK.end + sK * 0.04 + rp, py = lastK.baseline - rp;

  // ---- attribution ---------------------------------------------------------------------
  let disc = null, face = null, nameEl = null, roleEl = null, nameMask = null;
  if (name) {
    let ax = M;
    if (img) {
      disc = el('div', layer, { position: 'absolute', left: M + 'px', top: yAt + (attrH - av) / 2 + 'px', width: av + 'px', height: av + 'px', borderRadius: '50%', overflow: 'hidden', background: S.muted, transformOrigin: '50% 50%' });
      el('div', disc, { position: 'absolute', inset: '0', background: S.bg, opacity: 0.55 });
      const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
      const fw = av * 1.45, fh = fw * ih / iw;
      face = img.cloneNode();
      Object.assign(face.style, { position: 'absolute', left: av / 2 - fw * 0.48 + 'px', top: av * 0.06 + 'px', width: fw + 'px', height: fh + 'px', display: 'block', filter: 'grayscale(1) contrast(1.08)', willChange: 'transform' });
      disc.appendChild(face);
      ax = M + av + (tall ? 34 : 26);
    }
    const blockH = nameS * 1.12 + (role && tall ? roleS * 1.18 : 0), ny = yAt + (attrH - blockH) / 2;
    const maxW = W - M - ax;
    let ns = nameS; while (ns > 40 && wdF(FD, ns)(name) > maxW) ns -= 2;
    nameMask = el('div', layer, { position: 'absolute', left: ax - 8 + 'px', top: ny - 6 + 'px', width: W - ax + 'px', height: blockH + 14 + 'px', overflow: 'hidden' });
    nameEl = el('div', nameMask, { position: 'absolute', left: '8px', top: 6 + 'px', whiteSpace: 'nowrap', lineHeight: nameS * 1.12 + 'px', fontFamily: `"${FD.font}"`, fontWeight: FD.weight, fontSize: ns + 'px', letterSpacing: '-0.02em', color: S.ink });
    nameEl.textContent = name;
    if (role) {
      const rx = tall ? 0 : (nameEl.offsetWidth || wdF(FD, ns)(name)) + ns * 0.4, rMax = maxW - rx;
      let rs = roleS; while (rs > 36 && wdF(FB, rs)(role) > rMax) rs -= 2;
      roleEl = el('div', nameMask, { position: 'absolute', left: 8 + rx + 'px', top: 6 + (tall ? nameS * 1.12 : (nameS - rs) * 0.8) + 'px', whiteSpace: 'nowrap', lineHeight: roleS * 1.18 + 'px', fontFamily: `"${FB.font}"`, fontWeight: FB.weight, fontSize: rs + 'px', letterSpacing: (FB.ls || 0) + 'em', color: S.muted });
      roleEl.textContent = role;
    }
  }

  // ---- beats ---------------------------------------------------------------------------
  const iB = cut, iK = all.length - K.length;
  const tTurn = (B.length ? times[iB] : times[iK]) - 0.06;
  const tQ = 0.16;                                      // question mark draws as the panel opens
  const tUnravel = (cueOf('nicht') ?? times[iK]) - 0.04; // hook unravels on "nicht"
  const tFly = Math.max(tUnravel + 0.16, times[all.length - 1] - 0.1);
  const tLand = tFly + 0.26;
  const tAttr = Math.min(0.92 * k, tTurn - 0.5);
  const tOut = d - 0.3;

  return {
    sounds: [{ t: times[iK], s: 'thud' }, { t: tLand, s: 'pop-dry' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      layer.style.transform = `translateY(${-seg(t, 0, d) * 8}px)`;

      // words rise out of their line masks on the spoken beat; the verdict comes up harder
      for (const w of words) {
        const isK = w.group[0] === 'K';
        const p = isK ? ease.outExpo(seg(t, w.t0, w.t0 + 0.42)) : ease.outExpo(seg(t, w.t0, w.t0 + 0.5));
        const li = isK ? +w.group.slice(1) + 2 : w.group === 'B' ? 1 : 0;
        const q = ease.inCubic(seg(t, tOut + li * 0.03, tOut + li * 0.03 + 0.2));
        w.s.style.transform = `translateY(${(1 - p) * w.h - q * (w.h + w.size * 0.3)}px) rotate(${(1 - p) * (isK ? 0 : 3)}deg)`;
      }
      // the doubt steps back when the turn begins
      boxA.style.opacity = 1 - 0.58 * ease.inOutCubic(seg(t, tTurn, tTurn + 0.32));

      // question mark: hook draws over the top and down, dot pops; nods on "wirklich … jeden";
      // on "nicht" the hook unravels into the dot
      const draw = ease.inOutCubic(seg(t, tQ, tQ + 0.5));
      const unr = ease.inCubic(seg(t, tUnravel, tUnravel + 0.24));
      hook.setAttribute('stroke-dashoffset', unr > 0 ? -unr : 1 - draw);
      hook.style.opacity = unr >= 0.995 || draw <= 0.001 ? 0 : 1;
      const tilt = (1 - spring(t - tQ, 1.8, 0.6)) * -14 + nods.reduce((a, tn, i) => a + nod(t - tn + 0.04) * (i ? 6 : 9), 0);
      qg.setAttribute('transform', `rotate(${tilt.toFixed(2)} ${qx} ${dotY})`);

      // dot: pops in the question mark, then drops across the grid into the full stop
      const pop = Math.max(0, spring(t - tQ - 0.36, 2.6, 0.5));
      const f = ease.inOutCubic(seg(t, tFly, tLand));
      const lift = (tall ? 120 : 70) * Math.sin(Math.PI * f);
      // (the hook pivots on the dot, so the dot stays put while the mark nods)
      const x = lerp(qx, px, f), y = lerp(dotY, py, f) - lift;
      const rad = lerp(rd * pop, rp, ease.outCubic(f));
      const dl = t - tLand;
      const sq = dl > 0 ? Math.exp(-dl * 9) * Math.sin(dl * 26) * 0.32 : 0;
      const stretch = f > 0 && f < 1 ? 1 + 0.25 * Math.sin(Math.PI * f) : 1;
      const qOut = ease.inCubic(seg(t, tOut + (linesK.length + 1) * 0.03, tOut + (linesK.length + 1) * 0.03 + 0.2));
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', (y - qOut * sK * 1.1).toFixed(1));
      dot.setAttribute('rx', (rad * (1 + sq) / Math.sqrt(stretch)).toFixed(2));
      dot.setAttribute('ry', (rad * (1 - sq) * stretch).toFixed(2));
      dot.style.opacity = 1 - qOut;

      // attribution: disc springs open, cut-out rises inside it, name and role rise
      const ao = ease.inCubic(seg(t, tOut + 0.08, tOut + 0.28));
      if (disc) {
        const sp = spring(t - tAttr, 2.3, 0.65);
        disc.style.transform = `scale(${Math.max(0, sp) * (1 - ao)})`;
        face.style.transform = `translateY(${(1 - clamp(sp)) * av * 0.35}px)`;
      }
      if (nameEl) {
        const np = ease.outExpo(seg(t, tAttr + 0.08, tAttr + 0.6));
        nameEl.style.transform = `translateY(${((1 - np) - ao) * nameS * 1.3}px)`;
        if (roleEl) {
          const rp2 = ease.outExpo(seg(t, tAttr + 0.16, tAttr + 0.68));
          roleEl.style.transform = `translateY(${((1 - rp2) - ao) * roleS * 2.6}px)`;
        }
      }
    },
  };
}
