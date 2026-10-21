// Donut breakdown: a single dot opens into a ring, the segments sweep in one after another
// (rounded sectors with clean, even gaps) while the camera pulls back, and each label rises
// off a leader line that draws out to the side. Then the hero segment pops out radially and the
// rest step back. The ring's start angle is searched so every label gets room in 9:16 and 16:9.
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const TAU = Math.PI * 2;
const DEFAULT = ['Rent: 45%', 'Food: 25%', 'Travel: 20%', 'Other: 10%'];

// "Rent: 45%" -> { label: 'Rent', value: 45, text: '45%' }. A leading or trailing * marks the highlight.
function parseItems(raw) {
  let lines = (Array.isArray(raw) ? raw : String(raw || '').split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, 5);
  if (!lines.length) lines = DEFAULT;
  const items = lines.map(s => {
    const star = /^\*|\*$/.test(s);
    s = s.replace(/^\*+|\*+$/g, '').trim();
    const nums = [...s.matchAll(/[$€£]?\d+(?:[.,]\d+)?(?:\s*%|[a-zA-Z]{1,3}\b)?/g)], m = nums[nums.length - 1];
    if (!m) return { label: s, value: NaN, text: '', star };
    const label = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).replace(/^[\s:=|–—-]+|[\s:=|–—-]+$/g, '').trim();
    return { label, value: parseFloat(m[0].replace(/[^\d.,]/g, '').replace(',', '.')), text: m[0].replace(/\s+/g, ''), star };
  });
  const known = items.filter(it => isFinite(it.value) && it.value > 0), sum = known.reduce((a, it) => a + it.value, 0);
  const fill = known.length ? Math.max(sum / known.length * 0.5, (100 - sum) / (items.length - known.length || 1)) : 100 / items.length;
  for (const it of items) if (!(isFinite(it.value) && it.value > 0)) it.value = fill;
  if (items.length === 1) items.push({ label: 'Other', value: Math.max(1, 100 - items[0].value), text: '', star: false });
  const total = items.reduce((a, it) => a + it.value, 0);
  const pct = items.some(it => it.text.includes('%')) || Math.abs(total - 100) < 8;
  for (const it of items) {
    it.frac = it.value / total;
    if (!it.text) it.text = Math.round(it.frac * 100) + '%';
    else if (pct && /\d$/.test(it.text)) it.text += '%';
  }
  const h = items.find(it => it.star) || items.reduce((a, b) => (b.value > a.value ? b : a));
  items.forEach(it => { it.hero = it === h; });
  return items;
}

// 1D label layout on one side: overlapping labels merge into clusters centred on what they want.
function relax(list, lo, hi) {
  const cl = list.map(l => ({ ls: [l] }));
  const place = c => {
    let off = 0;
    c.offs = c.ls.map((l, k) => (k ? (off += c.ls[k - 1].down + l.up) : 0));
    const mean = c.ls.reduce((s, l, k) => s + l.want - c.offs[k], 0) / c.ls.length;
    c.top = Math.max(lo + c.ls[0].up, Math.min(hi - c.ls[c.ls.length - 1].down - c.offs[c.offs.length - 1], mean));
  };
  cl.forEach(place);
  for (let again = true; again;) {
    again = false;
    for (let k = 0; k < cl.length - 1; k++) {
      const a = cl[k], b = cl[k + 1], la = a.ls[a.ls.length - 1];
      if (a.top + a.offs[a.offs.length - 1] + la.down + b.ls[0].up > b.top + 0.5) { a.ls.push(...b.ls); cl.splice(k + 1, 1); place(a); again = true; break; }
    }
  }
  cl.forEach(c => c.ls.forEach((l, k) => { l.y = c.top + c.offs[k]; }));
}

// Annular sector with straight, parallel-edged gaps. Drawn inset by the corner radius and stroked
// with a round join of twice that width, so every corner comes out evenly rounded.
function sector(cx, cy, r0, r1, a0, a1, half) {
  const span = r => {
    const s = Math.asin(Math.min(1, half / r));
    let A = a0 + s, B = a1 - s;
    if (B < A) A = B = (a0 + a1) / 2;
    return [A, B];
  };
  const P = (a, r) => `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`;
  const [o0, o1] = span(r1), [i0, i1] = span(r0);
  return `M${P(o0, r1)}A${r1.toFixed(1)} ${r1.toFixed(1)} 0 ${o1 - o0 > Math.PI ? 1 : 0} 1 ${P(o1, r1)}` +
    `L${P(i1, r0)}A${r0.toFixed(1)} ${r0.toFixed(1)} 0 ${i1 - i0 > Math.PI ? 1 : 0} 0 ${P(i0, r0)}Z`;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const items = parseItems(ctx.content.items);
  const n = items.length;
  const title = String(ctx.content.center || '').trim() || 'Breakdown';

  // geometry: designed at 9:16, scales down for wide frames. Type size is fixed by the frame,
  // the ring size is chosen with the layout (a bigger ring when the labels still fit around it).
  const vert = H > W;
  // everything that reads stays above TikTok's bottom overlay (in the half, safeH is ~70 % of H)
  const SH = Math.min(H, (ctx.region && ctx.region.safeH) || H);
  const v = Math.min(1, (H / 1920) * 1.8);
  const cx = W / 2, cy = vert ? H * 0.47 : SH * 0.5, M = 60;
  const ds = S.display.scale ?? 1;
  const DF = S.display.font, DW = S.display.weight, BF = S.body.font, BW = S.body.weight;
  const pctS = 112 * v * ds, heroS = 150 * v * ds, nameS = Math.max(40, 58 * v);
  // long names break onto two balanced lines rather than shrinking to nothing
  for (const it of items) {
    const w1 = textWidth(it.label, nameS, BF, BW), words = it.label.split(/\s+/);
    it.nl = { lines: [it.label], w: w1 };
    if (words.length > 1 && w1 > 300 * v) {
      for (let j = 1; j < words.length; j++) {
        const a = words.slice(0, j).join(' '), b = words.slice(j).join(' ');
        const w = Math.max(textWidth(a, nameS, BF, BW), textWidth(b, nameS, BF, BW));
        if (w < it.nl.w) it.nl = { lines: [a, b], w };
      }
    }
    it.nh = nameS * (1.1 + 1.05 * (it.nl.lines.length - 1));
  }
  const odoW = (txt, size) => [...txt].reduce((w, ch) => w + textWidth(/\d/.test(ch) ? '0' : ch, size, DF, DW) + S.display.ls * size, 0);
  const geo = R => {
    const u = R / 262, pop = 44 * u, rClr = R + pop + 24 * u;
    const hxAt = (top, bot) => {
      const dy = top <= cy && cy <= bot ? 0 : Math.min(Math.abs(top - cy), Math.abs(bot - cy));
      return dy < rClr ? Math.sqrt(rClr * rClr - dy * dy) : 0;
    };
    return { R, u, thick: 92 * u, gap: 13 * u, rc: 11 * u, pop, ext: 56 * u, rClr, hxAt };
  };
  const yLo = vert ? H * 0.09 : 20, yHi = vert ? Math.min(H * 0.9, SH - 20) : SH - 16;

  // pick the ring size and start angle: labels need room, the hero should point out on a diagonal
  function layout(phi, G) {
    let acc = 0, score = 0;
    const L = items.map((it, i) => {
      const a0 = phi + acc * TAU; acc += it.frac;
      const a1 = phi + acc * TAU, mid = (a0 + a1) / 2, ps = it.hero ? heroS : pctS;
      return { i, a0, a1, mid, side: Math.sin(mid) >= 0 ? 1 : -1, ps, want: cy - (G.R + G.ext) * Math.cos(mid),
        up: ps * 0.74 + 20 * v, down: it.nh + 50 * v, pw: odoW(it.text, ps), nw: it.nl.w };
    });
    // 9:16: labels live in the corners above and below the ring (full width there); 16:9: beside it
    const zones = [];
    for (const s of [-1, 1]) {
      const side = L.filter(l => l.side === s);
      if (vert) zones.push([side.filter(l => Math.cos(l.mid) > 0), yLo, cy - G.R + 6 * v], [side.filter(l => Math.cos(l.mid) <= 0), cy + G.R + 24 * v, yHi]);
      else zones.push([side, yLo, yHi]);
    }
    for (const [z, lo, hi] of zones) {
      z.sort((a, b) => a.want - b.want);
      relax(z, lo, hi);
      for (let j = 1; j < z.length; j++) if (z[j].y - z[j - 1].y < z[j - 1].down + z[j].up - 2) score += 12;
      if (z.length && (z[0].y - z[0].up < lo - 2 || z[z.length - 1].y + z[z.length - 1].down > hi + 2)) score += 12;
    }
    for (const l of L) {
      l.avail = Math.min(W / 2 - M - 20 * v - G.hxAt(l.y - l.up, l.y + items[l.i].nh + 0.1 * nameS), W / 2 - M - 40);
      l.sp = clamp(l.avail / l.pw, 0.5, 1); l.sn = clamp(l.avail / Math.max(1, l.nw), 0.62, 1);
      score += (1 - l.sp) * 8 + (1 - l.sn) * 4 + (vert ? 0 : Math.abs(l.y - l.want) / (160 * v));
    }
    const h = L.find(l => items[l.i].hero), right = L.filter(l => l.side > 0).length;
    score += 0.6 * (1 - Math.abs(Math.sin(2 * h.mid))) + (h.side < 0 ? 0.25 : 0) + Math.abs(2 * right - n) * 0.3;
    score += 0.2 * Math.abs(Math.atan2(Math.sin(phi), Math.cos(phi))) / Math.PI;
    return { L, score, G };
  }
  const sizes = vert ? [330, 305, 280, 255] : [SH * 0.4, SH * 0.36, SH * 0.32];
  let best = null;
  for (const R of sizes) {
    const G = geo(R);
    for (let k = 0; k < 72; k++) {
      const c = layout((k * TAU) / 72, G);
      c.score += (1 - R / sizes[0]) * 6;
      if (!best || c.score < best.score - 1e-6) best = c;
    }
  }
  const { R, u, thick, gap, rc, pop, ext, rClr } = best.G;
  const rMid = R - thick / 2, rIn = R - thick;
  // centre the whole composition (ring + labels) vertically
  const boxTop = Math.min(cy - R, ...best.L.map(l => l.y - l.up)), boxBot = Math.max(cy + R, ...best.L.map(l => l.y + items[l.i].nh + 0.2 * nameS));
  const shiftY = vert ? clamp(Math.min(H * 0.48, SH * 0.55) - (boxTop + boxBot) / 2, -240, 240) : clamp(SH * 0.5 - (boxTop + boxBot) / 2, -40, 40);

  // palette: the hero carries the accent, the rest step down from ink towards the background
  const tones = [100, 68, 46, 30].map(p => (p === 100 ? S.ink : `color-mix(in srgb, ${S.ink} ${p}%, ${S.bg})`));
  let ti = 0;
  const colOf = items.map(it => (it.hero ? S.accent : tones[ti++ % tones.length]));

  // timing (compresses for short moments)
  const k = clamp((d - 0.4) / 2.2, 0.72, 1.1);
  const tS = 0.28 + 0.06 * k, st = Math.min(0.13, 0.42 / n) * k, dur = 0.46 * k;
  const lastEnd = tS + (n - 1) * st + dur, tP = lastEnd - 0.04, tX = d - 0.46;

  // scene graph: one "camera" layer holding the ring svg and the label type
  const world = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${cx}px ${cy}px`, zIndex: 5 });
  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const track = el('circle', svg, {}, { cx, cy, r: rMid, fill: 'none', stroke: S.ink, 'stroke-width': thick });
  const dot = el('circle', svg, {}, { cx, cy, fill: 'none', stroke: S.accent });
  const leaders = el('g', svg);
  const segs = items.map((it, i) => {
    const path = el('path', svg, {}, { fill: colOf[i], stroke: colOf[i], 'stroke-width': rc * 2, 'stroke-linejoin': 'round' });
    path.style.fill = colOf[i]; path.style.stroke = colOf[i];
    return { it, path, s: tS + i * st, ...best.L[i] };
  });
  const hero = segs.find(s => s.it.hero);
  if (hero) svg.appendChild(hero.path); // pops above its neighbours

  const labels = segs.map((sg, i) => {
    const it = sg.it, ps = sg.ps * sg.sp, ns = nameS * sg.sn;
    const nat = cx + (R + ext) * Math.sin(sg.mid);
    const dyE = sg.y - cy, hxE = Math.abs(dyE) < rClr ? Math.sqrt(rClr * rClr - dyE * dyE) : 0;
    const tw = Math.max(odoW(it.text, ps), it.nl.w * sg.sn);
    const ex = sg.side > 0 ? Math.min(Math.max(nat, cx + hxE), W - M - tw - 20 * v) : Math.max(Math.min(nat, cx - hxE), M + tw + 20 * v);
    const line = el('path', leaders, {}, { fill: 'none', stroke: it.hero ? S.accent : S.ink, 'stroke-width': Math.max(2.5, 4 * v), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    line.style.opacity = it.hero ? 1 : 0.55;
    const knob = el('circle', leaders, {}, { r: 8 * v, fill: it.hero ? S.accent : S.ink });
    // type rises off the rule: the number from below it, the name from above it
    const clipH = ps * 1.25;
    const pClip = el('div', world, { position: 'absolute', left: '0', top: sg.y - 3 * v - clipH + 'px', width: W + 'px', height: clipH + 'px', overflow: 'hidden', zIndex: 20 });
    const odo = new Odometer(pClip, it.text, { size: ps, family: DF, weight: DW, color: it.hero ? S.accent : S.ink, ls: S.display.ls, z: 1 });
    const nClip = el('div', world, { position: 'absolute', left: '0', top: sg.y + 4 * v + 'px', width: W + 'px', height: ns * (1.45 + 1.05 * (it.nl.lines.length - 1)) + 'px', overflow: 'hidden', zIndex: 20 });
    const name = el('div', nClip, { position: 'absolute', top: 12 * v + 'px', [sg.side > 0 ? 'right' : 'left']: M + 'px', whiteSpace: 'pre', lineHeight: '1.05', textAlign: sg.side > 0 ? 'right' : 'left',
      font: `${BW} ${ns}px "${BF}"`, letterSpacing: S.body.ls + 'em', color: it.hero ? S.ink : S.muted });
    name.textContent = it.nl.lines.join('\n');
    return { sg, it, ex, end: sg.side > 0 ? W - M : M, line, knob, odo, clipH, name, tL: sg.s + 0.55 * dur, tXl: tX + (n - 1 - i) * 0.035 };
  });

  // centre title, one or two lines inside the hole
  const holeW = rIn * 2 * 0.74;
  let tLines = [title], tSize = fitSize(tLines, DF, DW, holeW, 112 * u * ds, S.display.ls);
  const sp = title.indexOf(' ');
  if (tSize < 64 * u && sp > 0) {
    const words = title.split(/\s+/);
    let cut = 1, bestD = Infinity;
    for (let j = 1; j < words.length; j++) { const dd = Math.abs(words.slice(0, j).join(' ').length - words.slice(j).join(' ').length); if (dd < bestD) { bestD = dd; cut = j; } }
    tLines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
    tSize = fitSize(tLines, DF, DW, holeW * 0.92, 96 * u * ds, S.display.ls);
  }
  tSize = Math.max(28, tSize);
  const lh = 0.98, tTitle = tS + 0.16 * k;
  const centre = new KineticText(world, [{ at: tTitle, text: tLines.join('\n'), dur: 0.5 }, { at: tX, text: '', dur: 0.3 }], {
    x: cx, y: cy + tSize * 0.36 - (tLines.length - 1) * tSize * lh / 2, size: tSize, lh, weight: DW, family: DF, ls: S.display.ls, color: S.ink, z: 25, stagger: 0.022 });

  const hm = hero ? hero.mid : 0;

  return {
    sounds: hero ? [{ t: tP + 0.04, s: 'pop' }] : [], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const popE = hero ? clamp(spring(t - tP, 2.3, 0.42), 0, 1.4) : 0, popC = clamp(popE);
      const out = ease.inCubic(seg(t, tX + 0.06, d - 0.02));

      // camera: starts tight on the dot, pulls back as the ring forms, leans towards the hero, sinks away on exit
      const pull = ease.inOutCubic(seg(t, 0.06, lastEnd + 0.05));
      const z = lerp(1.34, 1, pull) * (1 + 0.035 * popC) * (1 - 0.1 * out);
      const lean = 12 * u * popC * (1 - out);
      world.style.transform = `translate(${-Math.sin(hm) * lean}px, ${shiftY + Math.cos(hm) * lean}px) scale(${z})`;

      // the opening dot: pops, then spreads into the faint track the segments run on
      const dp = spring(t - 0.04, 3.2, 0.5), open = ease.outQuart(seg(t, 0.2, 0.2 + 0.4 * k));
      dot.setAttribute('r', Math.max(0.5, rMid * open));
      dot.setAttribute('stroke-width', lerp(30 * u * dp, 3 * u, open));
      dot.style.opacity = 1 - seg(open, 0.55, 1);
      track.setAttribute('r', Math.max(0.5, rMid * open));
      track.setAttribute('stroke-width', thick * open);
      track.style.opacity = 0.07 * (1 - seg(t, lastEnd - 0.25, lastEnd));

      // segments sweep in clockwise, each inflating to full thickness as it goes
      const rot = -0.7 * (1 - ease.outCubic(seg(t, 0.2, lastEnd + 0.15))) + 1.1 * out;
      for (const s of segs) {
        const p = ease.outQuart(seg(t, s.s, s.s + dur));
        if (p <= 0.002) { s.path.setAttribute('d', ''); continue; }
        const q = clamp(out * 1.25 - (n - 1 - segs.indexOf(s)) * 0.05);
        const g = (0.3 + 0.7 * ease.outBack(seg(t, s.s, s.s + dur * 0.85), 1.6)) * (1 - 0.7 * q);
        const a1 = s.a0 + (s.a1 - s.a0) * p + rot, a0 = s.a0 + (s.a1 - s.a0) * q + rot;
        let r0 = rMid - thick / 2 * g, r1 = rMid + thick / 2 * g, ox = 0, oy = 0;
        if (s === hero) {
          const m = s.mid + rot, pe = popE * (1 - q);
          ox = Math.sin(m) * pop * pe; oy = -Math.cos(m) * pop * pe; r1 += 12 * u * popC * (1 - q);
          s.path.style.filter = popC > 0.01 && (1 - q) > 0.01 ? `drop-shadow(0 ${18 * u}px ${26 * u}px rgba(0,0,0,${0.16 * popC * (1 - q)}))` : 'none';
        } else s.path.style.opacity = 1 - 0.42 * popC;
        if (p * (1 - q) <= 0.002 || g <= 0.02) { s.path.setAttribute('d', ''); continue; }
        s.path.setAttribute('d', sector(cx + ox, cy + oy, r0 + rc, Math.max(r0 + rc, r1 - rc), a0, a1, gap / 2 + rc));
      }

      // labels: leader draws out from the ring, then the type rises off the rule
      for (const L of labels) {
        const s = L.sg, isH = s === hero, lt = t - L.tL;
        const m = s.mid + rot, pe = isH ? popE : 0;
        const rA = R + 14 * u + (isH ? pop * pe + 12 * u * popC : 0);
        const ax = cx + Math.sin(m) * rA, ay = cy - Math.cos(m) * rA;
        const drawIn = ease.inOutCubic(seg(lt, 0, 0.36 * k)), drawOut = ease.inOutCubic(seg(t, L.tXl + 0.06, L.tXl + 0.3));
        const len1 = Math.hypot(L.ex - ax, s.y - ay), len = len1 + Math.abs(L.end - L.ex);
        const lp = drawIn * (1 - drawOut);
        L.line.setAttribute('d', lp > 0.001 ? `M${ax.toFixed(1)} ${ay.toFixed(1)}L${L.ex.toFixed(1)} ${s.y.toFixed(1)}L${L.end} ${s.y.toFixed(1)}` : '');
        L.line.setAttribute('stroke-dasharray', `${len.toFixed(1)} ${(len + 10).toFixed(1)}`);
        L.line.setAttribute('stroke-dashoffset', (len * (1 - lp)).toFixed(1));
        const kp = clamp(spring(lt, 3, 0.5), 0, 1.3) * (1 - drawOut);
        L.knob.setAttribute('cx', ax.toFixed(1)); L.knob.setAttribute('cy', ay.toFixed(1));
        L.knob.setAttribute('r', Math.max(0, 8 * v * kp));
        // reveal timing follows the line head passing the elbow
        const head = (len1 / len) * 0.36 * k * 0.8;
        const revOut = ease.inCubic(seg(t, L.tXl, L.tXl + 0.22));
        const rp = ease.outExpo(seg(lt, head, head + 0.55)) * (1 - revOut);
        const rn = ease.outExpo(seg(lt, head + 0.07, head + 0.62)) * (1 - revOut);
        const fly = -s.side * 46 * v;
        const ow = L.odo.w;
        const ocx = (s.side > 0 ? W - M - ow / 2 : M + ow / 2) + fly * (1 - ease.outExpo(seg(lt, head, head + 0.6)));
        L.odo.frame(seg(lt, head - 0.05, head + 0.6), ocx, L.clipH - 11 * v + (1 - rp) * L.clipH, { opacity: clamp(rp * 3) });
        L.name.style.transform = `translate(${fly * (1 - ease.outExpo(seg(lt, head + 0.07, head + 0.67)))}px, ${(rn - 1) * 110}%)`;
        L.name.style.opacity = clamp(rn * 3);
      }

      centre.frame(t);
    },
  };
}
