// Iceberg 95/5: only the green tip shows above a calm waterline; the camera sinks through the surface
// and pulls back to reveal the faceted mass underneath, the 95 % and the hidden work, word by word.
import { el, stage, rand } from '/engine/src/util.js';
import { Odometer, cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const mc = document.createElement('canvas').getContext('2d');

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const D = S.display, K = S.cond;
  const shell = cutaway(ctx);
  const top = String(C.top || 'Erfolg').trim().slice(0, 16) || 'Erfolg';
  const list = (Array.isArray(C.below) ? C.below : String(C.below || '').split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, 4);
  const words = list.length ? list : ['Training', 'Verzicht', 'Rückschläge', 'Disziplin'];
  const pctTop = String(C.topPct || '5%').trim() || '5%', pctBelow = String(C.belowPct || '95%').trim() || '95%';
  const n = words.length;

  // a tall stage stacks tip / 95 % / words; a half (or 16:9) puts the words beside the 95 %
  const safe = ctx.region?.safeH ?? H * 0.86;
  const tall = safe / W > 1.15;
  const L = tall
    ? { yw: Math.round(safe * 0.28), B: 960, tW: 360, tH: 215, s0: 1.8, startY: safe * 0.56, rowStart: 150, rowEnd: 110 }
    : { yw: Math.round(safe * 0.25), B: 1010, tW: 240, tH: 118, s0: 1.7, startY: safe * 0.6, rowStart: 100, rowEnd: 68 };
  const cx = W / 2, yw = L.yw;
  L.Hb = tall ? H * 0.975 - yw : (H - yw) * 1.3;
  L.tx = cx + L.B * 0.04;

  // timing scales with the moment: tip, dive, 95 %, then the words at depth
  const k = clamp((d - 2.4) / 1.6);
  const tA = 0.78 + 0.32 * k, dive = 0.62 + 0.14 * k;
  const tPct = tA + dive * 0.68, tW0 = tPct + 0.2, st = 0.13 + 0.07 * k;

  // ---------- world (moves with the camera) ----------
  const drift = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${W / 2}px ${yw}px` });
  const world = el('div', drift, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: '0 0' });
  const svg = el('svg', world, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const uid = 'ib' + Math.floor(rand(d * 7 + n) * 1e6);
  const defs = el('defs', svg);
  const grad = el('linearGradient', defs, {}, { id: uid + 'w', x1: '0', y1: String(yw), x2: '0', y2: String(yw + L.Hb * 0.9), gradientUnits: 'userSpaceOnUse' });
  el('stop', grad, {}, { offset: '0', 'stop-color': S.accent, 'stop-opacity': '0.22' });
  el('stop', grad, {}, { offset: '0.45', 'stop-color': S.accent, 'stop-opacity': '0.09' });
  el('stop', grad, {}, { offset: '1', 'stop-color': S.accent, 'stop-opacity': '0' });
  const clip = el('clipPath', defs, {}, { id: uid + 'c' });
  const clipPath = el('path', clip);

  const P = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const poly = pts => 'M' + pts.map(P).join('L') + 'Z';
  // tip: x in tip widths, y up in tip heights
  const tip = [[-0.5, -0.12], [-0.5, 0], [-0.36, 0.34], [-0.2, 0.52], [-0.06, 1], [0.1, 0.7], [0.22, 0.78], [0.38, 0.36], [0.5, 0], [0.5, -0.12]]
    .map(([x, y]) => [L.tx + x * L.tW, yw - y * L.tH]);
  const tipIn = [L.tx - 0.02 * L.tW, yw - 0.36 * L.tH];
  // body: x in body widths from centre, y down in body heights from the waterline
  const b = ([x, y]) => [cx + x * L.B, yw + y * L.Hb];
  const TL = tip[1], TR = tip[8];
  const R = [[0.27, 0.05], [0.47, 0.17], [0.5, 0.36], [0.41, 0.55], [0.36, 0.72], [0.18, 0.9]].map(b);
  const Lf = [[-0.31, 0.07], [-0.49, 0.24], [-0.46, 0.5], [-0.33, 0.74], [-0.15, 0.92]].map(b);
  const Bt = b([0.04, 1]);
  const I = [[0.08, 0.18], [-0.2, 0.4], [0.25, 0.44], [0.02, 0.68]].map(b);
  const tris = [[TL, TR, I[0]], [TR, R[0], I[0]], [R[0], R[1], I[0]], [R[1], I[2], I[0]], [R[1], R[2], I[2]], [R[2], R[3], I[2]], [R[3], R[4], I[2]],
    [R[4], I[3], I[2]], [R[4], R[5], I[3]], [R[5], Bt, I[3]], [Bt, Lf[4], I[3]], [Lf[4], Lf[3], I[3]], [Lf[3], I[1], I[3]], [I[1], I[2], I[3]],
    [I[0], I[2], I[1]], [Lf[3], Lf[2], I[1]], [Lf[2], Lf[1], I[1]], [Lf[1], I[0], I[1]], [Lf[1], Lf[0], I[0]], [Lf[0], TL, I[0]]];

  // facets: lit from the upper left, so faces further left/up read lighter
  const facets = el('g', svg);
  tris.forEach((tr, i) => {
    const mx = (tr[0][0] + tr[1][0] + tr[2][0]) / 3 - cx, my = (tr[0][1] + tr[1][1] + tr[2][1]) / 3 - yw;
    const a = clamp(0.075 - mx / L.B * 0.09 - my / L.Hb * 0.04 + (rand(i * 11 + 3) - 0.5) * 0.04, 0.012, 0.15);
    el('path', facets, {}, { d: poly(tr), fill: S.ink, 'fill-opacity': a.toFixed(3) });
  });
  const water = el('path', svg, {}, { fill: `url(#${uid}w)` });
  const edges = el('path', svg, {}, { fill: 'none', stroke: S.ink, 'stroke-opacity': '0.16', 'stroke-width': '1.6', 'stroke-linejoin': 'round',
    d: tris.map(tr => 'M' + tr.map(P).join('L') + 'Z').join('') });
  const outline = [TR, ...R, Bt], outline2 = [TL, ...Lf, Bt];
  const bodyLines = [outline, outline2].map(pts => el('path', svg, {}, { d: 'M' + pts.map(P).join('L'), fill: 'none', stroke: S.ink, 'stroke-width': '3.4',
    'stroke-linejoin': 'round', 'stroke-linecap': 'round', pathLength: '1', 'stroke-dasharray': '1 1' }));

  // the tip rises out of the water, clipped at the surface
  const tipG = el('g', svg, {}, { 'clip-path': `url(#${uid}c)` });
  const tipMove = el('g', tipG);
  el('path', tipMove, {}, { d: poly(tip), fill: S.accent });
  const tipShade = [[0.3, 0], [0.2, 0], [0.1, 0], [0, 0.08], [0, 0.2], [0, 0.26], [0, 0.18], [0, 0.1], [0, 0.12]];
  for (let i = 1; i < tip.length - 1; i++) {
    const [lit, dark] = tipShade[i - 1] || [0, 0];
    const tr = [tip[i], tip[i + 1], tipIn];
    if (lit) el('path', tipMove, {}, { d: poly(tr), fill: S.ink, 'fill-opacity': lit * 0.6 });
    if (dark) el('path', tipMove, {}, { d: poly(tr), fill: S.bg, 'fill-opacity': dark });
  }
  el('path', tipMove, {}, { d: poly(tip.slice(1, -1)), fill: 'none', stroke: S.ink, 'stroke-width': '3.4', 'stroke-linejoin': 'round' });
  const waves = [[3.4, 1, 0], [2, 0.32, 1]].map(([w, o, i]) => el('path', svg, {}, { fill: 'none', stroke: S.ink, 'stroke-width': String(w), 'stroke-opacity': String(o),
    'stroke-linecap': 'round', pathLength: '1', 'stroke-dasharray': '1 1', 'data-i': i }));
  const X0 = -W * 1.2, X1 = W * 2.2;
  const waveAt = (x, t, i) => yw + i * 18 * (tall ? 1 : 0.7) + 4.5 * Math.sin(x * 0.011 + t * 1.7 + i * 2.1) + 2.6 * Math.sin(x * 0.029 - t * 2.4 + 1.7 + i);

  // ---------- type ----------
  const label = (parent, text, size, font, weight, ls, color) => {
    mc.font = `${weight} ${size}px "${font}"`;
    const m = mc.measureText('Hg'), lh = size * 1.3;
    const base = (lh - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
    const w = textWidth(text, size, font, weight) + ls * size * (text.length - 1);
    const box = el('div', parent, { position: 'absolute', left: '0', top: '0', height: lh + 'px', overflow: 'hidden', whiteSpace: 'pre' });
    const inner = el('div', box, { fontFamily: `"${font}"`, fontWeight: weight, fontSize: size + 'px', letterSpacing: ls + 'em', lineHeight: lh + 'px', color });
    inner.textContent = text;
    return { box, inner, w, base, lh, cap: size * (font === K.font ? 0.7 : 0.73) };
  };
  const place = (lb, x, y) => { lb.box.style.transform = `translate(${x}px, ${y - lb.base}px)`; };
  const rise = (lb, p, op = 1) => { lb.inner.style.transform = `translateY(${(1 - ease.outQuart(p)) * lb.lh * 0.9}px)`; lb.box.style.opacity = p > 0 ? op : 0; };

  // the label above the water lives in screen space: big over the tip, then it docks as the camera pulls back
  const row = el('div', drift, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', zIndex: 30 });
  const lTop = label(row, top, 100, D.font, D.weight, D.ls, S.ink);
  const lPct = label(row, pctTop, 104, K.font, K.weight, K.ls, S.ink);
  const gap = 26, rowW = lTop.w + gap + lPct.w;
  place(lTop, 0, 0); place(lPct, lTop.w + gap, 0);
  const rs0 = Math.min(L.rowStart, L.rowStart * (W * 0.84) / (rowW * L.rowStart / 100)) / 100;
  let rs1 = L.rowEnd / 100;
  const peak = yw - L.tH;
  let rowEnd;
  if (tall) {
    rs1 = Math.min(rs1, (W * 0.84) / rowW);
    rowEnd = { x: L.tx - rowW * rs1 / 2, y: peak - 56 };
  } else {
    const right = L.tx - L.tW / 2 - 30;
    rs1 = Math.max(0.44, Math.min(rs1, (right - 60) / rowW));
    rowEnd = { x: right - rowW * rs1, y: yw - 26 };
  }

  // 95 % and the words at depth, in world space (the camera is home by the time they land)
  let pct, wl;
  const deep = el('div', world, { position: 'absolute', left: '0', top: '0', zIndex: 20 });
  if (tall) {
    const r0 = yw + 40, r1 = safe - 50;
    const ps = Math.min(340, (r1 - r0) * 0.3);
    pct = { x: cx, y: r0 + 70 + ps * 0.7, size: ps };
    let ws = 90;
    const widest = Math.max(...words.map(w => textWidth(w, ws, D.font, D.weight)));
    ws = Math.max(48, Math.min(ws, ws * 880 / widest));
    const a0 = pct.y + 130, a1 = r1, sp = n > 1 ? Math.min(ws * 1.85, (a1 - a0 - ws * 0.73) / (n - 1)) : 0;
    const y0 = a0 + (a1 - a0 - (sp * (n - 1) + ws * 0.73)) / 2 + ws * 0.73;
    wl = words.map((w, i) => { const lb = label(deep, w, ws, D.font, D.weight, D.ls, S.ink); place(lb, cx - lb.w / 2, y0 + i * sp); return lb; });
  } else {
    const r0 = yw + 34, r1 = safe - 34, mid = (r0 + r1) / 2;
    const ps = Math.min(250, (r1 - r0) * 0.62);
    pct = { x: W * 0.29, y: mid + ps * 0.35, size: ps };
    const xl = W * 0.52;
    let ws = 62;
    const widest = Math.max(...words.map(w => textWidth(w, ws, D.font, D.weight)));
    ws = Math.max(44, Math.min(ws, ws * (W * 0.9 - xl) / widest));
    const sp = n > 1 ? Math.min(ws * 1.38, (r1 - r0 - ws * 0.73) / (n - 1)) : 0;
    const y0 = mid - (sp * (n - 1)) / 2 + ws * 0.36;
    wl = words.map((w, i) => { const lb = label(deep, w, ws, D.font, D.weight, D.ls, S.ink); place(lb, xl, y0 + i * sp); return lb; });
  }
  const odo = new Odometer(deep, pctBelow, { size: pct.size, family: K.font, weight: K.weight, color: S.accent, ls: K.ls, z: 2 });

  // camera: framed tight on the tip, then sinks through the surface while pulling back to the whole berg
  const cam = t => {
    const pm = ease.inOutCubic(seg(t, tA, tA + dive)), pz = ease.inOutCubic(seg(t, tA + dive * 0.08, tA + dive));
    const push = 1 + 0.035 * ease.outCubic(seg(t, 0.2, tA + dive * 0.3));
    const s = Math.pow(L.s0 * push, 1 - pz);
    const F = [lerp(L.tx, cx, pm), lerp(yw - L.tH * 0.5, yw, pm)], A = [W / 2, lerp(L.startY, yw, pm)];
    return { s, x: A[0] - s * F[0], y: A[1] - s * F[1], pm };
  };

  return {
    sounds: [{ t: tA + 0.08, s: 'whoosh' }, { t: Math.min(tPct + 0.05, d - 0.4), s: 'click' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const c = cam(t);
      world.style.transform = `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.s.toFixed(4)})`;
      // a slow settle-in once the berg is revealed
      const dr = 1 + 0.025 * ease.outCubic(seg(t, tA + dive, d));
      drift.style.transform = `scale(${dr.toFixed(4)})`;

      // surface
      let wd = '', top0 = '';
      for (const p of waves) {
        const i = +p.getAttribute('data-i');
        let s = '';
        for (let x = X0; x <= X1; x += 14) s += (s ? 'L' : 'M') + x.toFixed(0) + ' ' + waveAt(x, t, i).toFixed(1);
        p.setAttribute('d', s);
        if (i === 0) wd = s;
        p.style.strokeDashoffset = 1 - ease.inOutCubic(seg(t, 0.1 + i * 0.12, 0.62 + i * 0.12));
      }
      water.setAttribute('d', `${wd}L${X1} ${yw + H * 3}L${X0} ${yw + H * 3}Z`);
      top0 = wd.replace(/^M/, 'M') + `L${X1} ${yw - H * 3}L${X0} ${yw - H * 3}Z`;
      clipPath.setAttribute('d', top0);
      water.style.opacity = ease.outCubic(seg(t, 0.12, 0.6));

      // tip emerges, then holds
      const pt = ease.outCubic(seg(t, 0.16, 0.72));
      tipMove.setAttribute('transform', `translate(0 ${((1 - pt) * L.tH * 1.15).toFixed(1)})`);

      // body draws down both flanks as the camera sinks
      const pb = ease.inOutCubic(seg(t, tA + dive * 0.15, tA + dive + 0.18));
      for (const p of bodyLines) p.style.strokeDashoffset = 1 - pb;
      const pf = ease.outCubic(seg(t, tA + dive * 0.4, tA + dive + 0.3));
      facets.style.opacity = pf; edges.style.opacity = pf;

      // label: rises in over the tip, then docks
      const r0 = cam(0), rs = lerp(rs0, rs1, c.pm);
      const sx0 = W / 2 - rowW * rs0 / 2, sy0 = r0.y + r0.s * (peak) - 60 * (tall ? 1.15 : 0.75);
      const rx = lerp(sx0, rowEnd.x, c.pm), ry = lerp(sy0, rowEnd.y, c.pm);
      row.style.transform = `translate(${rx.toFixed(1)}px, ${ry.toFixed(1)}px) scale(${rs.toFixed(4)})`;
      rise(lTop, seg(t, 0.42, 0.85));
      rise(lPct, seg(t, 0.52, 0.95));

      // 95 % spins up, then the words land one by one
      const po = seg(t, tPct, tPct + 0.7);
      odo.frame(ease.outCubic(po), pct.x, pct.y, { opacity: ease.outCubic(seg(t, tPct, tPct + 0.2)), scale: 0.9 + 0.1 * ease.outBack(clamp(po * 1.6), 1.3) });
      wl.forEach((lb, i) => rise(lb, seg(t, tW0 + i * st, tW0 + i * st + 0.42), 1 - i * 0.07));
    },
  };
}
