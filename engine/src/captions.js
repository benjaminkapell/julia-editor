// The captions layer: draws the caption on screen at time t (seconds in the video), deterministic like
// the graphics. Sits under the graphics stage, so full-screen graphics cover it and half-screen ones
// leave its band free. frame(t) returns a signature of what it drew (null while something moves), so the
// renderer can reuse the previous frame when nothing changed.
import { captionStyle, captionGroups, bandAt, afterHook, outsideGaps } from '/shared/captions.mjs';
import { safeWidth, safeCenterX } from '/shared/safe.mjs';

const MAXW = Math.round(safeWidth * 1080); // TikTok's For You buttons: inside the safe zone (shared/safe.mjs)
const LEAD = 0.08; // captions lead the voice a touch, like an editor would cut them (Whisper's times run slightly late)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOutBack = x => { const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const ANIM = { pop: 0.2, slide: 0.22, fade: 0.14, typewriter: 0, none: 0 };

export function captionLayer(el, FULL_H) {
  let data = null, style = null, groups = [], words = [], y = FULL_H * 0.5, bands = null, built = -1, spans = [], box = null, fitScale = 1;
  const wrap = document.createElement('div');
  Object.assign(wrap.style, { position: 'absolute', left: Math.round(safeCenterX * 1080) + 'px', top: '0', width: MAXW + 'px', marginLeft: -MAXW / 2 + 'px', textAlign: 'center', pointerEvents: 'none', willChange: 'transform, opacity' });
  el.appendChild(wrap);

  // where the captions sit: the layout's caption box, or per shot for engine clips
  function place(layout) {
    const c = layout?.caption;
    y = FULL_H * (c ? (c.top + c.bottom) / 2 : layout?.stacked ? 0.5 : 0.66);
    // engine clips switch between a stacked split and close-ups: the height follows the shot ([{s, e, y}], 0..1)
    bands = Array.isArray(layout?.captionBands) && layout.captionBands.length ? layout.captionBands : null;
  }
  async function set(d, layout) {
    data = d; style = captionStyle(d); words = d?.words || [];
    groups = d?.on ? outsideGaps(afterHook(captionGroups(words, style), d.from || 0), d.gaps || []) : [];
    place(layout);
    built = -1;
    await document.fonts.load(`${style.weight} ${style.size}px "${style.font}"`).catch(() => {});
  }

  // one caption's DOM, built once when it comes on screen
  function build(gi) {
    built = gi; wrap.innerHTML = ''; spans = [];
    if (gi < 0) return;
    const G = groups[gi], st = style;
    box = document.createElement('div');
    Object.assign(box.style, {
      display: 'inline-block', fontFamily: `"${st.font}"`, fontWeight: st.weight, fontSize: st.size + 'px', lineHeight: 1.18, color: st.color,
      textTransform: st.upper ? 'uppercase' : 'none', letterSpacing: st.font === 'Inter' ? '-0.01em' : '0.01em',
      whiteSpace: st.lines > 1 ? 'normal' : 'nowrap', maxWidth: MAXW + 'px', transformOrigin: '50% 50%',
    });
    if (st.effect === 'box') Object.assign(box.style, { background: 'rgba(0,0,0,.58)', padding: '.18em .5em .22em', borderRadius: '.32em' });
    for (let i = G.i0; i <= G.i1; i++) {
      const w = words[i];
      const s = document.createElement('span');
      s.textContent = w.w;
      Object.assign(s.style, { position: 'relative', display: 'inline-block', margin: '0 .13em', transition: 'none' });
      if (st.effect === 'shadow') s.style.textShadow = '0 3px 12px rgba(0,0,0,.55), 0 0 3px rgba(0,0,0,.65)';
      // outline: a black contour (the stroke is centred on the letter edge, paint-order keeps the fill on top, so half of
      // it shows) plus a soft drop shadow, readable on any footage: yellow hoodies, white shirts, bright walls
      if (st.effect === 'outline') Object.assign(s.style, { WebkitTextStroke: `${Math.max(4, st.size * 0.17).toFixed(1)}px #000`, paintOrder: 'stroke fill', strokeLinejoin: 'round', textShadow: '0 4px 14px rgba(0,0,0,.45)' });
      if (w.k) {
        if (st.keyLook === 'box') Object.assign(s.style, { background: st.key, borderRadius: '.14em', padding: '0 .14em', textShadow: 'none', WebkitTextStroke: '0' });
        else { s.style.color = st.key; if (st.keyLook === 'bigger') s.style.fontSize = '1.14em'; if (st.keyLook === 'italic') { s.style.fontStyle = 'italic'; } }
      }
      let fill = null;
      if (st.mode === 'fill') {
        fill = document.createElement('span');
        fill.textContent = w.w;
        Object.assign(fill.style, { position: 'absolute', left: s.style.padding ? '.14em' : '0', top: '0', color: st.hi, textShadow: 'none', WebkitTextStroke: '0', clipPath: 'inset(0 100% 0 0)' });
        s.appendChild(fill);
      }
      box.appendChild(s);
      spans.push({ s, fill, w, base: s.style.color });
    }
    wrap.appendChild(box);
    // one-line styles shrink to fit the width instead of wrapping
    fitScale = 1;
    const wdt = box.scrollWidth;
    if (st.lines === 1 && wdt > MAXW) fitScale = MAXW / wdt;
  }

  function frame(t0) {
    const t = t0 + LEAD;
    if (!data?.on || !groups.length) { if (built !== -1) build(-1); wrap.style.opacity = 0; return 'off'; }
    let gi = -1;
    for (let g = 0; g < groups.length; g++) if (t >= groups[g].s && t < groups[g].e) { gi = g; break; }
    if (gi !== built) build(gi);
    if (gi < 0) { wrap.style.opacity = 0; return 'none'; }
    const G = groups[gi], st = style, dt = t - G.s, ad = ANIM[st.anim] ?? 0.15;
    let moving = dt < ad;
    // entrance
    const p = ad ? clamp(dt / ad) : 1;
    let sc = fitScale, ty = 0, op = 1;
    if (st.anim === 'pop') { sc *= 0.86 + 0.14 * easeOutBack(p); op = clamp(dt / 0.1); }
    else if (st.anim === 'slide') { ty = 18 * (1 - (1 - Math.pow(1 - p, 3))); op = clamp(dt / 0.12); }
    else if (st.anim === 'fade') op = p;
    wrap.style.opacity = op;
    const h = box.offsetHeight;
    const band = bands && bandAt(bands, t);
    const cy = band ? FULL_H * band.y : y;
    wrap.style.transform = `translateY(${(cy - h / 2 + ty).toFixed(2)}px)`;
    box.style.transform = `scale(${sc.toFixed(4)})`;
    // words: spoken highlight, karaoke fill, word-by-word reveal
    let spoken = -1;
    spans.forEach((x, i) => { if (t >= x.w.s) spoken = i; });
    spans.forEach((x, i) => {
      if (st.anim === 'typewriter') x.s.style.visibility = i <= spoken || i === 0 ? 'visible' : 'hidden';
      if (st.mode === 'word' && !(x.w.k && st.keyLook === 'box')) x.s.style.color = i === spoken ? st.hi : (x.w.k ? st.key : st.color);
      if (x.fill) {
        const f = clamp((t - x.w.s) / Math.max(0.05, x.w.e - x.w.s));
        if (f > 0 && f < 1) moving = true;
        x.fill.style.clipPath = `inset(0 ${((1 - f) * 100).toFixed(2)}% 0 0)`;
      }
    });
    return moving ? null : `${gi}|${spoken}`;
  }
  return { set, place, frame, get groups() { return groups; } };
}
