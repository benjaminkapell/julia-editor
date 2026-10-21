// Name tag: a broadcast lower-third. An accent tick drops in, the name band wipes out of it to the right,
// first name (regular) and SURNAME (bold caps) rise into the band, the role band follows underneath.
// Sits in the free zone clear of the face and the captions; wipes back into the tick in the last 0.2 s.
import { el, stage } from '/engine/src/util.js';
import { faceTools, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const mctx = document.createElement('canvas').getContext('2d');
// font metrics for a DOM line with lineHeight = size: where the baseline sits, and the cap height
const metrics = (size, family, weight) => {
  mctx.font = `${weight} ${size}px "${family}"`;
  const m = mctx.measureText('H');
  return { base: (size - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent, cap: m.actualBoundingBoxAscent };
};
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

export default function create(ctx) {
  const S = ctx.style, C = ctx.content, W = stage.W, H = stage.H, d = ctx.d;
  const u = clamp(H / 1500, 0.78, 1);
  const fam = S.display.font, ls = S.display.ls, k = S.display.scale || 1;

  // --- content: first word regular, the rest bold caps
  const words = String(C.name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) words.push('Diego', 'Demme');
  const first = words.length > 1 ? words[0] : '';
  const last = (words.length > 1 ? words.slice(1) : words).join(' ').toUpperCase();
  const role = String(C.role || '').trim().slice(0, 40);

  // --- sizes: the name fits between the left margin and TikTok's button strip on the right
  const M = Math.round(64 * u), tickW = Math.round(14 * u), right = 150;
  const wFirst = s => (first ? textWidth(first + ' ', s, fam, 400) + (first.length + 1) * ls * s * 0.6 : 0);
  const wLast = s => textWidth(last, s, fam, 800) + (last.length - 1) * ls * s;
  const padX = s => s * 0.4;
  const maxName = W - M - tickW - right;
  let ns = Math.round(114 * u * k);
  while (ns > 56 && wFirst(ns) + wLast(ns) + 2 * padX(ns) > maxName) ns -= 2;
  const nameW = Math.round(wFirst(ns) + wLast(ns) + 2 * padX(ns)), nameH = Math.round(ns * 1.42);

  const rfam = S.body.font, rw = S.body.weight, rls = S.body.ls;
  let rs = Math.round(54 * u);
  const wRole = s => textWidth(role, s, rfam, rw) + (role.length - 1) * rls * s;
  while (role && rs > 40 && wRole(rs) + 2 * rs * 0.5 > maxName) rs -= 1;
  const roleW = role ? Math.round(wRole(rs) + 2 * rs * 0.5) : 0, roleH = role ? Math.round(rs * 1.8) : 0;
  const groupH = nameH + roleH;

  // --- where it sits: the free zone, inside the TikTok-safe height
  const safe = ctx.region?.safeH ?? H * 0.86;
  const z = faceTools(ctx).zone(groupH + 40);
  const top = Math.round(clamp(z.y - groupH / 2, H * 0.06, safe - groupH - 24 * u));
  const x0 = M + tickW;

  // the three looks: band carries the name; the role sits on the page colour; the tick is the accent
  // unless the band already is (BTA Black), then it is the ink
  const tickC = same(S.accent, S.band) ? S.ink : S.accent;
  const shade = '0 10px 40px rgba(0,0,0,.28), 0 2px 8px rgba(0,0,0,.16)';

  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', overflow: 'hidden' });
  const plate = (y, w, h, bg, z) => {
    const box = el('div', root, { position: 'absolute', left: x0 + 'px', top: y + 'px', width: w + 'px', height: h + 'px', overflow: 'hidden', background: bg, boxShadow: shade, zIndex: z });
    return box;
  };
  const nameBox = plate(top, nameW, nameH, S.band, 3);
  const roleBox = role ? plate(top + nameH, roleW, roleH, S.bg, 2) : null;
  // accent hairline on the seam between the bands, drawn in once the name has landed
  const hairH = Math.max(3, Math.round(5 * u));
  const hair = el('div', root, { position: 'absolute', left: x0 + 'px', top: top + nameH - hairH + 'px', width: Math.max(nameW, roleW) + 'px', height: hairH + 'px', background: tickC, transformOrigin: '0 50%', zIndex: 4 });
  const tick = el('div', root, { position: 'absolute', left: M + 'px', top: top + 'px', width: tickW + 'px', height: groupH + 'px', background: tickC, transformOrigin: '50% 0%', zIndex: 4 });

  // type: each word in its own mask so it can rise into the band
  const line = (parent, text, size, family, weight, letter, x, h, color, extra = {}) => {
    const m = metrics(size, family, weight);
    const mask = el('div', parent, { position: 'absolute', left: '0', top: '0', width: '100%', height: h + 'px', overflow: 'hidden' });
    const t = el('div', mask, { position: 'absolute', left: x + 'px', top: Math.round(h / 2 + m.cap / 2 - m.base) + 'px', fontFamily: `"${family}"`, fontWeight: weight, fontSize: size + 'px',
      lineHeight: size + 'px', letterSpacing: letter + 'em', color, whiteSpace: 'pre', willChange: 'transform', ...extra });
    t.textContent = text;
    return t;
  };
  const tFirst = first ? line(nameBox, first, ns, fam, 400, ls * 0.6, padX(ns), nameH, S.onBand) : null;
  const tLast = line(nameBox, last, ns, fam, 800, ls, padX(ns) + wFirst(ns), nameH, S.onBand);
  const tRole = role ? line(roleBox, role, rs, rfam, rw, rls, rs * 0.5, roleH, S.ink) : null;

  // timing (seconds); the entrance is done by ~0.8 s so even a 1.6 s moment holds the name
  const T = { tick: 0.02, name: 0.12, first: 0.24, last: 0.32, role: 0.4, roleTx: 0.52 };
  const out0 = d - 0.2;

  return {
    sounds: [{ t: Math.max(0.3, T.last), s: 'sweep' }], // lib/sfx.mjs
    frame(t) {
      root.style.display = t < 0 || t > d ? 'none' : '';
      const o = ease.inCubic(seg(t, out0, d));                // exit: 0 → 1
      // tick drops from the top edge, collapses last on the way out
      const tk = ease.outQuart(seg(t, T.tick, T.tick + 0.22)) * (1 - ease.inCubic(seg(t, out0 + 0.08, d)));
      tick.style.transform = `scaleY(${tk})`;
      // name band wipes out of the tick to the right, and back into it on exit
      const wn = ease.outExpo(seg(t, T.name, T.name + 0.42)) * (1 - ease.inQuart(seg(t, out0 + 0.03, d - 0.03)));
      nameBox.style.clipPath = `inset(0 ${(1 - wn) * 100}% 0 0)`;
      // the band arrives with a small push from the left, a hair of weight in the move
      nameBox.style.transform = `translateX(${-(1 - ease.outQuart(seg(t, T.name, T.name + 0.5))) * 26 * u}px)`;
      // first name rises, the surname follows and tracks in from slightly wider
      // a slow push through the hold keeps the type alive without moving the frame
      const drift = ease.inOutCubic(seg(t, 0.5, out0)) * 10 * u;
      const rise = (e, a, dur = 0.42) => {
        if (!e) return;
        const p = ease.outQuart(seg(t, a, a + dur));
        e.style.transform = `translate(${drift - o * 40 * u}px, ${(1 - p) * nameH * 0.9}px)`;
      };
      rise(tFirst, T.first);
      rise(tLast, T.last);
      const tr = ease.outQuart(seg(t, T.last, T.last + 0.7));
      tLast.style.letterSpacing = `${lerp(ls + 0.06, ls, tr)}em`;
      const hw = ease.inOutQuart(seg(t, 0.7, 1.25)) * (1 - ease.inCubic(seg(t, out0, d - 0.08)));
      hair.style.transform = `scaleX(${hw})`;
      hair.style.width = (roleBox ? Math.min(nameW, roleW) : nameW) + 'px';
      if (roleBox) {
        const wr = ease.outExpo(seg(t, T.role, T.role + 0.4)) * (1 - ease.inQuart(seg(t, out0, d - 0.06)));
        roleBox.style.clipPath = `inset(0 ${(1 - wr) * 100}% 0 0)`;
        const pr = ease.outQuart(seg(t, T.roleTx, T.roleTx + 0.45));
        tRole.style.transform = `translateX(${(1 - pr) * -0.5 * roleW + drift * 0.6 - o * 40 * u}px)`;
        tRole.style.opacity = pr;
      }
    },
  };
}
