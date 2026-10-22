// Keeps every graphic's text clear of TikTok's own buttons (Ben, 2026-10-22: "für alle zukünftigen Clips diese
// Regel"). Runs on every graphic after create(), whoever wrote it (library, made-for-clip, built-in):
// 1. pose the graphic at a few moments of its hold and measure where its readable content is (text, pictures);
// 2. if that leaves the safe zone (shared/safe.mjs), work out one scale + shift that brings it inside;
// 3. apply it to the content only: full-bleed layers (backgrounds, the paint svg, panels) keep filling the frame,
//    everything on them moves together (text, its bands and strokes, cards, pictures).
// The move uses the CSS `scale` / `translate` properties, which the graphic's own `transform` animation leaves alone.
// Not measurable: things drawn into a full-frame canvas (three.js); new graphics design for ctx.safe themselves.
import { SAFE } from '/shared/safe.mjs';

const MIN_SCALE = 0.62;     // never shrink a graphic further than this
const BLEED = 0.92;         // a layer this wide and tall is a background: it stays, its children are looked at
const SVG_SHAPES = new Set(['g', 'path', 'text', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'image', 'use', 'foreignObject']);

// the safe zone in the graphic's own stage (a half placement only sees its part of the screen)
export function safeBox(reg, W) {
  return { x0: SAFE.left * W, x1: SAFE.right * W, y0: Math.max(0, SAFE.top * reg.fullH - reg.top), y1: Math.min(reg.h, SAFE.bottom * reg.fullH - reg.top) };
}

const opacityOf = (e, root) => {
  let o = 1;
  for (let n = e; n && n !== root.parentNode; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    o *= +cs.opacity;
  }
  return o;
};
// the window an element is really seen through: ancestors that clip (rolling digit strips, masks, the half's stage)
const clipOf = (e, root, o, local, cache) => {
  if (cache.has(e)) return cache.get(e);
  let c = { x0: -Infinity, y0: -Infinity, x1: Infinity, y1: Infinity };
  const p = e.parentElement;
  if (p && e !== root) {
    c = { ...clipOf(p, root, o, local, cache) };
    const cs = getComputedStyle(p);
    if ((cs.overflowX !== 'visible' || cs.overflowY !== 'visible') && !(p instanceof SVGElement && p.tagName !== 'svg')) {
      const b = local(p.getBoundingClientRect(), o);
      c = { x0: Math.max(c.x0, b.x0), y0: Math.max(c.y0, b.y0), x1: Math.min(c.x1, b.x1), y1: Math.min(c.y1, b.y1) };
    }
  }
  cache.set(e, c);
  return c;
};
const cut = (b, c) => ({ x0: Math.max(b.x0, c.x0), y0: Math.max(b.y0, c.y0), x1: Math.min(b.x1, c.x1), y1: Math.min(b.y1, c.y1) });
const ownText = e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
const transparent = c => /rgba\([^)]*,\s*0\)$/.test(c) || c === 'transparent';

export function safeFit(ctx, tpl, W) {
  const root = ctx.root, H = ctx.region.h, box = safeBox(ctx.region, W);
  const d = ctx.d;
  // the hold: after the entrance, before the exit
  const times = [0.45, 0.55, 0.65, 0.75, 0.85].map(f => Math.min(Math.max(0.7, d * f), d - 0.3)).filter(t => t > 0.25);
  if (!times.length || !tpl?.frame) return null;
  const stageEl = root.parentElement;
  // measured while invisible (opacity, not visibility: that one is inherited and would hide every text from the count)
  const keep = { display: stageEl.style.display, opacity: stageEl.style.opacity };
  Object.assign(stageEl.style, { display: '', opacity: '0' });
  const R = () => { const r = root.getBoundingClientRect(); return { x: r.left, y: r.top, k: r.width / W || 1 }; };
  const local = (r, o) => ({ x0: (r.left - o.x) / o.k, y0: (r.top - o.y) / o.k, x1: (r.right - o.x) / o.k, y1: (r.bottom - o.y) / o.k });
  const full = b => b.x1 - b.x0 >= W * BLEED && b.y1 - b.y0 >= H * BLEED;
  // backdrop layers: the whole frame, or a panel from edge to edge (a split's half panel, a band across)
  const backdrop = b => full(b) || (b.y0 <= 2 && b.y1 >= H - 2 && b.x1 - b.x0 >= W * 0.3) || (b.x0 <= 2 && b.x1 >= W - 2 && b.y1 - b.y0 >= H * 0.3);
  let U = null;
  const add = b => { U = U ? { x0: Math.min(U.x0, b.x0), y0: Math.min(U.y0, b.y0), x1: Math.max(U.x1, b.x1), y1: Math.max(U.y1, b.y1) } : { ...b }; };
  const bleeds = new Set(), anchored = new Set();
  // outline type is drawn with its fill in the background colour (or none): decoration, not something to read
  const probe = document.createElement('i'); probe.style.color = ctx.style?.bg || '#000'; root.appendChild(probe);
  const bgInk = getComputedStyle(probe).color; probe.remove();
  const edge = b => b.x0 <= 2 || b.x1 >= W - 2 || b.y1 >= H - 2; // standing on the bottom or leaning on a side
  // a box that runs off the frame: a little (a header at the very top) counts with its visible part; a lot means
  // decoration that bleeds on purpose (giant background words), which doesn't count
  const inFrame = b => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const out = Math.max(0, -b.x0) + Math.max(0, b.x1 - W), outY = Math.max(0, -b.y0) + Math.max(0, b.y1 - H);
    return out <= w * 0.25 && outY <= h * 0.25 ? cut(b, { x0: 0, y0: 0, x1: W, y1: H }) : null;
  };
  try {
    for (const t of times) {
      tpl.frame(t);
      const o = R(), clips = new Map();
      // layers that fill the frame at any moment are backgrounds
      // (a layer that carries text itself, like a full-width centred title row, is never a backdrop)
      for (const e of root.querySelectorAll('*')) if (!ownText(e) && backdrop(local(e.getBoundingClientRect(), o))) bleeds.add(e);
      // readable text: visible, filled (not an outline), and not decoration that runs off the frame on purpose
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement;
        if (!n.textContent.trim() || !e || opacityOf(e, root) < 0.3) continue;
        const cs = getComputedStyle(e);
        const fill = e instanceof SVGElement ? cs.fill : cs.webkitTextFillColor || cs.color;
        if (fill === 'none' || transparent(fill) || fill === bgInk) continue;
        const rg = document.createRange(); rg.selectNodeContents(n);
        const clip = clipOf(e, root, o, local, clips);
        for (const r of rg.getClientRects()) {
          const seen = inFrame(local(r, o));
          if (!seen) continue;
          const b = cut(seen, clip);
          if (b.x1 - b.x0 < 2 || b.y1 - b.y0 < 2) continue; // clipped away
          add(b);
        }
      }
      // pictures (portraits, logos, photos on cards), not full-frame ones; a picture standing on an edge of the
      // frame (a cut-out player rising from the bottom) is part of the backdrop like the footage: it stays where it is
      for (const e of root.querySelectorAll('img, image, canvas')) {
        const raw = local(e.getBoundingClientRect(), o), b = cut(raw, clipOf(e, root, o, local, clips));
        if (b.x1 - b.x0 < 8 || b.y1 - b.y0 < 8 || full(raw) || opacityOf(e, root) < 0.3) continue;
        if (edge(b)) { anchored.add(e); continue; }
        add(b);
      }
    }
  } finally {
    Object.assign(stageEl.style, keep);
  }
  if (!U) return { s: 1, dx: 0, dy: 0, moved: false };
  U = { x0: Math.round(U.x0), y0: Math.round(U.y0), x1: Math.round(U.x1), y1: Math.round(U.y1) };
  const fits = U.x0 >= box.x0 - 1 && U.x1 <= box.x1 + 1 && U.y0 >= box.y0 - 1 && U.y1 <= box.y1 + 1;
  if (fits) return { s: 1, dx: 0, dy: 0, moved: false, content: U, box };
  const w = U.x1 - U.x0, h = U.y1 - U.y0;
  const need = Math.min(1, (box.x1 - box.x0) / w, (box.y1 - box.y0) / h);
  const s = Math.max(MIN_SCALE, need);
  const c = { x: (U.x0 + U.x1) / 2, y: (U.y0 + U.y1) / 2 };
  // after scaling around its centre, shift the content into the zone (centred in it if it is still too big)
  const shift = (a0, a1, z0, z1) => (a1 - a0 > z1 - z0 ? (z0 + z1) / 2 - (a0 + a1) / 2 : a0 < z0 ? z0 - a0 : a1 > z1 ? z1 - a1 : 0);
  const dx = shift(c.x - s * w / 2, c.x + s * w / 2, box.x0, box.x1), dy = shift(c.y - s * h / 2, c.y + s * h / 2, box.y0, box.y1);

  // the content: every element under the background layers (looked at in the pose of the middle of the hold)
  tpl.frame(times[Math.floor(times.length / 2)]);
  Object.assign(stageEl.style, { display: '', opacity: '0' });
  const o = R(), content = [];
  const walk = parent => {
    for (const e of parent.children) {
      const svgChild = e instanceof SVGElement && e.tagName !== 'svg';
      if (svgChild && !SVG_SHAPES.has(e.tagName)) continue; // defs, gradients, clip paths, masks
      if (anchored.has(e)) continue;
      if (bleeds.has(e) || [...anchored].some(a => e.contains(a))) { walk(e); continue; }
      content.push(e);
    }
  };
  walk(root);
  // p' = s·p + (1 - s)·o + T  must equal  s·p + (1 - s)·c + (dx, dy), for each element's own transform origin o
  for (const e of content) {
    const cs = getComputedStyle(e);
    const [ox, oy] = cs.transformOrigin.split(' ').map(parseFloat);
    let T;
    if (e instanceof SVGElement && e.tagName !== 'svg') {
      const svg = e.ownerSVGElement, vb = svg.viewBox?.baseVal, sr = local(svg.getBoundingClientRect(), o);
      const k = vb && vb.width ? (sr.x1 - sr.x0) / vb.width : 1;
      const ref = cs.transformBox === 'fill-box' ? e.getBBox() : { x: vb?.x || 0, y: vb?.y || 0 };
      const os = { x: sr.x0 + k * (ref.x + ox - (vb?.x || 0)), y: sr.y0 + k * (ref.y + oy - (vb?.y || 0)) };
      T = { x: ((1 - s) * (c.x - os.x) + dx) / k, y: ((1 - s) * (c.y - os.y) + dy) / k };
    } else {
      // the element's own box without its animation, so the origin is where the layout put it
      const keepT = e.style.transform; e.style.transform = 'none';
      const b = local(e.getBoundingClientRect(), o);
      e.style.transform = keepT;
      const os = { x: b.x0 + ox, y: b.y0 + oy };
      T = { x: (1 - s) * (c.x - os.x) + dx, y: (1 - s) * (c.y - os.y) + dy };
    }
    e.style.translate = `${T.x.toFixed(2)}px ${T.y.toFixed(2)}px`;
    if (s < 1) e.style.scale = s.toFixed(4);
  }
  Object.assign(stageEl.style, keep);
  return { s: +s.toFixed(3), need: +need.toFixed(3), dx: Math.round(dx), dy: Math.round(dy), moved: true, content: U, box, elements: content.length };
}
