// Pure helpers. Everything in the ad is a function of t, so these never keep state.
// stage size in design units: width is always 1080, height follows the source aspect
export const stage = { W: 1080, H: 1920 };

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, p) => a + (b - a) * p;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const mix = (a, b, p) => a.map((v, i) => lerp(v, b[i], p));

export const ease = {
  lin: p => p,
  inCubic: p => p * p * p,
  outCubic: p => 1 - Math.pow(1 - p, 3),
  inOutCubic: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outQuart: p => 1 - Math.pow(1 - p, 4),
  inQuart: p => p * p * p * p,
  inOutQuart: p => (p < 0.5 ? 8 * p ** 4 : 1 - Math.pow(-2 * p + 2, 4) / 2),
  outQuint: p => 1 - Math.pow(1 - p, 5),
  inOutQuint: p => (p < 0.5 ? 16 * p ** 5 : 1 - Math.pow(-2 * p + 2, 5) / 2),
  outExpo: p => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  inExpo: p => (p <= 0 ? 0 : Math.pow(2, 10 * p - 10)),
  inOutExpo: p => (p <= 0 ? 0 : p >= 1 ? 1 : p < 0.5 ? Math.pow(2, 20 * p - 10) / 2 : (2 - Math.pow(2, -20 * p + 10)) / 2),
  outBack: (p, s = 1.70158) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2),
  inBack: (p, s = 1.70158) => (s + 1) * p * p * p - s * p * p,
};

// Closed-form damped spring from 0 to 1. `dt` is seconds since release.
// freq in Hz, zeta = damping ratio (<1 bounces, 1 = critical).
export function spring(dt, freq = 3, zeta = 0.5) {
  if (dt <= 0) return 0;
  const w = 2 * Math.PI * freq;
  if (zeta >= 1) return 1 - Math.exp(-w * dt) * (1 + w * dt);
  const wd = w * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * w * dt) * (Math.cos(wd * dt) + (zeta * w / wd) * Math.sin(wd * dt));
}

// Deterministic pseudo-random from an integer seed.
export const rand = s => {
  const x = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function el(tag, parent, style = {}, attrs = {}) {
  const ns = ['svg', 'path', 'g', 'circle', 'rect', 'defs', 'linearGradient', 'stop', 'clipPath', 'mask', 'ellipse', 'line', 'polyline', 'polygon'].includes(tag);
  const e = ns ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  Object.assign(e.style, style);
  if (parent) parent.appendChild(e);
  return e;
}

export const show = (e, on) => { e.style.display = on ? '' : 'none'; };

// Image cards: a rounded frame with a photo inside, cover-fit around a focal point.
// Paint strokes can be added to `plate`, which shares the photo's pixel space.
export class Card {
  constructor(parent, img, { fx = 0.5, fy = 0.5, z = 1 } = {}) {
    this.iw = 1; this.ih = 1;
    this.root = el('div', parent, { position: 'absolute', overflow: 'hidden', left: '0', top: '0', willChange: 'transform', zIndex: z });
    this.fill = el('div', this.root, { position: 'absolute', inset: '0' });
    this.plate = el('div', this.root, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
    this.setImage(img, fx, fy);
  }
  setImage(img, fx = 0.5, fy = 0.5, clone = true) {
    if (this.img === img) { this.fx = fx; this.fy = fy; return; }
    this.img = img; this.fx = fx; this.fy = fy;
    this.plate.querySelector('img,video')?.remove();
    if (!img) return;
    const i = clone ? img.cloneNode() : img;
    this.iw = img.naturalWidth || img.videoWidth || img.width || 1; this.ih = img.naturalHeight || img.videoHeight || img.height || 1;
    Object.assign(i.style, { position: 'absolute', left: '0', top: '0', width: this.iw + 'px', height: this.ih + 'px', display: 'block' });
    this.plate.prepend(i);
    this.plate.style.width = this.iw + 'px'; this.plate.style.height = this.ih + 'px';
  }
  // cx, cy = centre on stage; w, h = size; r = corner radius
  set({ cx = stage.W / 2, cy = stage.H / 2, w = stage.W, h = stage.H, r = 0, zoom = 1, rot = 0, opacity = 1, visible = true, fill = null, imgOpacity = 1, fx, fy, shadow = 0, blur = 0, fillSize = null, fillPos = null, reveal = 1 }) {
    const s = this.root.style;
    s.display = visible && opacity > 0.001 && w > 0.5 && h > 0.5 ? '' : 'none';
    if (s.display === 'none') return;
    s.width = w + 'px'; s.height = h + 'px';
    const rr = Array.isArray(r) ? r : [r, r, r, r];
    s.borderRadius = rr.map(v => Math.max(0, Math.min(v, w / 2, h / 2)) + 'px').join(' ');
    s.transform = `translate(${cx - w / 2}px, ${cy - h / 2}px) rotate(${rot}deg)`;
    s.opacity = opacity;
    s.boxShadow = shadow ? `0 ${24 * shadow}px ${70 * shadow}px rgba(20,20,30,${0.18 * shadow})` : 'none';
    this.fill.style.background = fill || 'transparent';
    this.fill.style.backgroundSize = fillSize || '';
    this.fill.style.backgroundPosition = fillPos || '';
    s.filter = blur > 0.3 ? `blur(${blur}px)` : 'none';
    if (!this.img) return;
    if (fx !== undefined) this.fx = fx;
    if (fy !== undefined) this.fy = fy;
    const sc = Math.max(w / this.iw, h / this.ih) * zoom;
    // put focal point at the card centre, then clamp so the photo always covers
    let x = w / 2 - this.fx * this.iw * sc, y = h / 2 - this.fy * this.ih * sc;
    x = clamp(x, w - this.iw * sc, 0); y = clamp(y, h - this.ih * sc, 0);
    this.plate.style.transform = `translate(${x}px, ${y}px) scale(${sc})`;
    this.plate.style.opacity = imgOpacity;
    this.plate.style.clipPath = reveal >= 1 ? 'none' : `circle(${(reveal * Math.hypot(w, h) / 2 / sc).toFixed(1)}px at ${((w / 2 - x) / sc).toFixed(1)}px ${((h / 2 - y) / sc).toFixed(1)}px)`;
  }
}
