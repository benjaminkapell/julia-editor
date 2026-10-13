// Kinetic type with "magic move" morphs: letters shared by two phrases glide to their
// new place (and weight), letters that leave roll up and out, new letters roll in.
import { el, lerp, clamp, seg, ease, spring } from './util.js';

const ctx = document.createElement('canvas').getContext('2d');

function measure(text, size, weight, ls, family) {
  ctx.font = `${weight} ${size}px "${family}"`;
  const lines = text.split('\n');
  const m = ctx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
  const out = [];
  const widths = lines.map(line => {
    // prefix widths keep kerning intact
    const xs = [];
    for (let i = 0; i <= line.length; i++) xs.push(ctx.measureText(line.slice(0, i)).width + i * ls * size);
    return xs;
  });
  lines.forEach((line, li) => {
    const xs = widths[li], wl = xs[line.length] - ls * size;
    for (let i = 0; i < line.length; i++) out.push({ ch: line[i], x: xs[i] - wl / 2, line: li, w: xs[i + 1] - xs[i] });
  });
  return { chars: out, lines: lines.length, asc, desc };
}

// word-aware matching: first match whole tokens (LCS), then characters inside unmatched gaps
function lcs(a, b, eq) {
  const n = a.length, m = b.length, d = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    d[i][j] = eq(a[i], b[j]) ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
  const pairs = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { pairs.push([i, j]); i++; j++; } else if (d[i + 1][j] >= d[i][j + 1]) i++; else j++;
  }
  return pairs;
}
function tokens(chars) {
  const t = []; let cur = null;
  chars.forEach((c, i) => {
    const kind = /\s/.test(c.ch) ? 's' : /[.,!?:]/.test(c.ch) ? 'p' : 'w';
    if (kind === 's') { cur = null; return; }
    if (kind === 'p' || !cur || cur.kind !== 'w') { cur = { kind, idx: [i], str: c.ch }; t.push(cur); if (kind === 'p') cur = null; }
    else { cur.idx.push(i); cur.str += c.ch; }
  });
  return t;
}
function matchChars(A, B) {
  const ta = tokens(A), tb = tokens(B);
  const anchors = lcs(ta, tb, (x, y) => x.str === y.str);
  const map = new Map();
  for (const [i, j] of anchors) ta[i].idx.forEach((ci, k) => map.set(ci, tb[j].idx[k]));
  // char-level matching inside gaps between anchors
  const bounds = [[-1, -1], ...anchors, [ta.length, tb.length]];
  for (let k = 0; k < bounds.length - 1; k++) {
    const wa = ta.slice(bounds[k][0] + 1, bounds[k + 1][0]), wb = tb.slice(bounds[k][1] + 1, bounds[k + 1][1]);
    // letters only travel word-to-word; unrelated phrases just roll out and in
    if (wa.length !== 1 || wb.length !== 1) continue;
    const ga = wa[0].idx, gb = wb[0].idx;
    for (const [i, j] of lcs(ga, gb, (x, y) => A[x].ch === B[y].ch)) map.set(ga[i], gb[j]);
  }
  return map;
}

export class KineticText {
  // keys: [{ at, text, dur?, weight?, enter?, exit? }]; text '' clears.
  constructor(parent, keys, o = {}) {
    this.o = Object.assign({ x: 540, y: 960, size: 140, weight: 800, ls: -0.035, lh: 1.0, color: '#111', family: 'Inter Tight',
      accent: null, accentChars: '.', roll: 0.42, blur: 10, dur: 0.34, stagger: 0.018, shadow: null, z: 20, enter: 'rise' }, o);
    this.keys = keys;
    this.root = el('div', parent, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', zIndex: this.o.z, pointerEvents: 'none' });
    this.spans = [];
    this.cache = new Map();
  }
  layout(k) {
    if (!this.cache.has(k)) {
      const key = this.keys[k];
      const wgt = key.weight ?? this.o.weight, size = key.size ?? this.o.size;
      this.cache.set(k, Object.assign(measure(key.text, size, wgt, key.ls ?? this.o.ls, key.family ?? this.o.family), { wgt, size, key }));
    }
    return this.cache.get(k);
  }
  span(i) {
    while (this.spans.length <= i) {
      this.spans.push(el('span', this.root, { position: 'absolute', left: '0', top: '0', whiteSpace: 'pre', lineHeight: '1', willChange: 'transform' }));
    }
    return this.spans[i];
  }
  // dx/dy/scale move the whole block, extra lets a scene override per-char style
  frame(t, { dx = 0, dy = 0, scale = 1, opacity = 1, extra = null } = {}) {
    const o = this.o;
    let ki = -1;
    for (let i = 0; i < this.keys.length; i++) if (t >= this.keys[i].at) ki = i;
    let used = 0;
    const put = (ch, x, y, size, wgt, alpha, blur, color, sx = 1, sy = 1, rot = 0, family = o.family) => {
      if (alpha <= 0.003 || ch === ' ') return;
      const s = this.span(used++).style;
      s.display = '';
      if (s._ch !== ch) { this.spans[used - 1].textContent = ch; s._ch = ch; }
      s.fontFamily = `"${family}"`; s.fontSize = size + 'px'; s.fontWeight = wgt;
      s.color = color; s.opacity = alpha * opacity;
      s.filter = blur > 0.2 ? `blur(${blur}px)` : 'none';
      s.textShadow = o.shadow || 'none';
      const X = o.x + dx + (x) * scale, Y = o.y + dy + y * scale;
      s.transform = `translate(${X}px, ${Y - size * scale * this.baseFrac(size, family)}px) rotate(${rot}deg) scale(${scale * sx}, ${scale * sy})`;
      s.transformOrigin = '0 0';
    };
    const colorOf = (L, c, k, i) => (o.charColor?.(k, i)) || (o.accent && o.accentChars.includes(c.ch) ? o.accent : (L.key.color ?? o.color));
    const lineY = (L, line) => line * L.size * (L.key.lh ?? o.lh);

    if (ki >= 0) {
      const B = this.layout(ki), key = this.keys[ki];
      const dur = key.dur ?? o.dur, p = clamp((t - key.at) / dur);
      const A = ki > 0 ? this.layout(ki - 1) : null;
      const map = A ? (this.cache.get('m' + ki) || (this.cache.set('m' + ki, matchChars(A.chars, B.chars)), this.cache.get('m' + ki))) : new Map();
      const hit = new Set(map.values());
      const st = o.stagger;
      if (A && p < 1) {
        A.chars.forEach((c, i) => {
          if (map.has(i)) {
            const d = B.chars[map.get(i)];
            const q = ease.inOutQuart(p);
            put(c.ch, lerp(c.x, d.x, q), lerp(lineY(A, c.line), lineY(B, d.line), q), lerp(A.size, B.size, q), lerp(A.wgt, B.wgt, q), 1, 0, colorOf(B, d, ki, map.get(i)));
          } else {
            const q = clamp((p - i * st * 0.6) / 0.42), e = ease.inCubic(q);
            put(c.ch, c.x, lineY(A, c.line) - e * o.roll * A.size, A.size, A.wgt, 1 - q * q, e * o.blur, colorOf(A, c, ki - 1, i));
          }
        });
      }
      B.chars.forEach((c, j) => {
        if (A && p < 1 && hit.has(j)) return;
        const em = key.enter ?? o.enter, mode = Array.isArray(em) ? em[c.line] : em;
        const lineDelay = (key.lineDelay ?? 0) * c.line;
        const start = A ? (map.size ? 0.3 : 0.4) : 0;
        const q = clamp((p - start - lineDelay - j * st) / Math.max(0.2, 1 - start - st * B.chars.length));
        let y = lineY(B, c.line), alpha = 1, blur = 0, sx = 1, sy = 1;
        let rot = 0;
        const isNew = !(A && hit.has(j));
        if (isNew && (q < 1 || mode === 'drop')) {
          if (mode === 'drop') {
            const local = t - key.at - (start + lineDelay + j * st * 1.2) * dur;
            const sp = spring(local, 2.8, 0.36);
            if (sp < 1) y -= (1 - sp) * 0.75 * B.size;
            else { sy = 1 - 1.1 * (sp - 1); sx = 1 + 0.7 * (sp - 1); y += (1 - sy) * B.size * 0.78; }
            rot = (1 - clamp(sp)) * (j % 2 ? 6 : -6);
            alpha = clamp(local * 14);
          } else if (mode === 'pop') {
            const e = ease.outBack(q, 2.2); sx = sy = Math.max(0, e); alpha = clamp(q * 3);
          } else {
            const e = ease.outQuart(q); y += (1 - e) * o.roll * B.size; alpha = clamp(q * 1.6); blur = (1 - e) * o.blur;
          }
        }
        put(c.ch, c.x, y, B.size, B.wgt, alpha, blur, colorOf(B, c, ki, j), sx, sy, rot);
      });
    }
    for (let i = used; i < this.spans.length; i++) this.spans[i].style.display = 'none';
    if (extra) extra(this);
  }
  baseFrac(size, family) {
    const k = family.replace(/\W/g, '');
    if (!this['bf' + k]) {
      ctx.font = `700 100px "${family}"`;
      const m = ctx.measureText('Hg');
      const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
      this['bf' + k] = ((100 - (asc + desc)) / 2 + asc) / 100;
    }
    return this['bf' + k];
  }
  // bounds of the current target phrase (stage coords) for anchoring paint
  charBox(ki, idx) {
    const L = this.layout(ki), c = L.chars[idx];
    return { x: this.o.x + c.x, w: c.w, y: this.o.y + c.line * L.size * (L.key.lh ?? this.o.lh), size: L.size };
  }
}

// largest size (≤ max) at which every line fits in maxW
export function fitSize(lines, family, weight, maxW, max, ls = -0.03) {
  let worst = 0;
  for (const l of lines) {
    ctx.font = `${weight} 100px "${family}"`;
    worst = Math.max(worst, ctx.measureText(l).width + l.length * ls * 100);
  }
  return Math.min(max, worst ? (maxW / worst) * 100 : max);
}

// stage-space box of the first occurrence of `sub` in phrase k (single-line phrases)
KineticText.prototype.subBox = function (k, sub) {
  const L = this.layout(k), text = this.keys[k].text;
  let i = sub ? text.toLowerCase().lastIndexOf(sub.toLowerCase()) : 0;
  let n = sub ? sub.length : text.length;
  if (i < 0) { i = 0; n = text.length; }
  const a = L.chars[i], b = L.chars[Math.min(L.chars.length - 1, i + n - 1)];
  const lh = (L.key.lh ?? this.o.lh) * L.size;
  return { x0: this.o.x + a.x, x1: this.o.x + b.x + b.w, y: this.o.y + a.line * lh, size: L.size };
};
