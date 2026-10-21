// A plain phone rises into frame and buzzes once: a message, a call or an e-mail lands, and its key line gets underlined.
import { el, stage } from '/engine/src/util.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';
import { wrap } from '/engine/templates/cutaways.js';

const rgb = c => { let h = String(c).replace('#', ''); if (h.length === 3) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const mix = (a, b, p) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * p)).join(',')})`; };
const rgba = (c, a) => `rgba(${rgb(c).join(',')},${a})`;
// one short damped buzz: the phone's haptic tick
const buzz = dt => (dt < 0 ? 0 : Math.sin(dt * Math.PI * 2 * 21) * Math.exp(-dt * 11));
// a handset lying flat (dome up), drawn in a 24 × 24 box
const HANDSET = 'M2.3 14.2c-.6-.6-.6-1.5 0-2.1C5 9.3 8.4 7.9 12 7.9s7 1.4 9.7 4.2c.6.6.6 1.5 0 2.1l-1.8 1.8c-.5.5-1.3.6-1.9.2-.6-.4-1.2-.8-1.9-1.1-.5-.2-.8-.7-.8-1.3v-2.1c-1.1-.3-2.2-.5-3.3-.5s-2.2.2-3.3.5v2.1c0 .6-.3 1.1-.8 1.3-.7.3-1.3.7-1.9 1.1-.6.4-1.4.3-1.9-.2z';

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content;
  const shell = cutaway(ctx);
  const full = (ctx.place || 'full') === 'full';
  const safe = ctx.region?.safeH ?? H * 0.86;
  const mode = ['message', 'call', 'mail'].includes(C.mode) ? C.mode : 'message';
  const sender = String(C.sender || 'Team Office').trim();
  const msg = String(C.text || 'Hey Marcel, kommst du bitte nochmal in die Facility?').trim().slice(0, 90);
  const time = String(C.time || '07:42').trim();
  const initials = (sender.match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  const DF = S.display.font, DW = S.display.weight, BF = S.body.font, BW = S.body.weight;
  const dls = S.display.ls, bls = S.body.ls;
  const dWidth = (s, size) => textWidth(s, size, DF, DW) + s.length * dls * size;

  // pacing: everything compresses for short slots, never below 60 %
  const k = clamp((d - 0.55) / 2.65, 0.6, 1);

  // ---- the phone, built in its own units and scaled to fit later
  const PW = 800, bez = 18, SW = PW - 2 * bez, R = 118, pad = 40;
  const frameC = mix(S.bg, S.ink, 0.15), screenC = mix(S.bg, S.ink, 0.05), edgeC = mix(S.bg, S.ink, 0.3);
  const room = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', perspective: '2200px', perspectiveOrigin: '50% 20%' });
  const phone = el('div', room, { position: 'absolute', left: (W - PW) / 2 + 'px', top: '0', width: PW + 'px', borderRadius: R + 'px', background: frameC,
    boxShadow: `inset 0 0 0 2px ${edgeC}, 0 40px 90px rgba(0,0,0,.28)`, transformOrigin: `${PW / 2}px 0px`, willChange: 'transform' });
  const screen = el('div', phone, { position: 'absolute', left: bez + 'px', top: bez + 'px', width: SW + 'px', bottom: bez + 'px', borderRadius: R - bez + 'px', background: screenC, overflow: 'hidden' });
  el('div', screen, { position: 'absolute', left: SW / 2 - 64 + 'px', top: '22px', width: '128px', height: '30px', borderRadius: '15px', background: frameC });
  const ui = el('div', screen, { position: 'absolute', left: '0', top: '0', width: SW + 'px', height: '100%' });

  // (the font shorthand resets line-height, so set it after)
  const txt = (parent, s, style) => { const e = el('div', parent, { position: 'absolute', whiteSpace: 'pre', ...style }); e.style.lineHeight = style.lineHeight || '1'; e.textContent = s; return e; };
  // a line of type that rises out of its own mask
  const maskLine = (parent, s, { x = 0, y, w, size, lh, font, ls, color, align = 'left' }) => {
    const box = el('div', parent, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: lh + 'px', overflow: 'hidden' });
    const inner = txt(box, s, { left: '0', top: '0', width: w + 'px', height: lh + 'px', lineHeight: lh + 'px', font, letterSpacing: ls + 'em', color, textAlign: align });
    return { box, inner };
  };
  const avatar = (parent, x, y, D) => {
    const a = el('div', parent, { position: 'absolute', left: x + 'px', top: y + 'px', width: D + 'px', height: D + 'px', borderRadius: '50%', background: S.accent });
    txt(a, initials, { left: '0', top: '0', width: D + 'px', height: D + 'px', lineHeight: D + 'px', textAlign: 'center', font: `${DW} ${D * 0.4}px "${DF}"`, letterSpacing: '-0.02em', color: S.onBand });
    return a;
  };
  const underline = (parent, x, y, w, h = 8) => el('div', parent, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: h / 2 + 'px', background: S.accent, transformOrigin: '0 50%', transform: 'scaleX(0)' });
  const rise = (L, p, lh) => { L.inner.style.transform = `translateY(${(1 - ease.outCubic(p)) * lh * 1.05}px)`; };
  // fit a name: largest size (down to `min`) that wraps into `maxLines` within `maxW`
  const fitLines = (s, size, min, maxW, maxLines, family, weight, widthOf) => {
    for (; size > min; size -= 2) {
      const ls = wrap(s, size, family, weight, maxW).split('\n');
      if (ls.length <= maxLines && ls.every(l => widthOf(l, size) <= maxW)) return { size, lines: ls };
    }
    return { size: min, lines: wrap(s, min, family, weight, maxW).split('\n').slice(0, maxLines) };
  };

  let bottom = 0, haptics = [];
  let pose = () => {};

  if (mode === 'message') {
    // chat: sender header, a typing bubble that grows into the message, the time under it
    let y = 64;
    const av = 86, tW = textWidth(time, 44, BF, BW);
    avatar(ui, pad, y, av);
    const nm = fitLines(sender, 52, 38, SW - pad * 2 - av - 26 - tW - 30, 1, DF, DW, dWidth);
    txt(ui, nm.lines[0], { left: pad + av + 24 + 'px', top: y + av / 2 - nm.size * 0.52 + 'px', font: `${DW} ${nm.size}px "${DF}"`, letterSpacing: dls + 'em', color: S.ink });
    const stamp = txt(ui, time, { right: pad + 'px', top: y + av / 2 - 23 + 'px', font: `${BW} 44px "${BF}"`, letterSpacing: '0.01em', color: S.muted, fontVariantNumeric: 'tabular-nums' });
    el('div', ui, { position: 'absolute', left: '0', top: y + av + 28 + 'px', width: SW + 'px', height: '2px', background: rgba(S.ink, 0.12) });
    y += av + 28 + 40;
    const ms = 58, mlh = Math.round(ms * 1.22), bpx = 38, bpy = 26;
    const lines = wrap(msg, ms, BF, BW, SW - pad * 2 - 30 - bpx * 2).split('\n').slice(0, 4);
    const tw = Math.max(...lines.map(l => textWidth(l, ms, BF, BW)));
    const bw = Math.max(200, tw + bpx * 2 + 6), bh = lines.length * mlh + bpy * 2, w0 = 168, h0 = 104;
    const bubble = el('div', ui, { position: 'absolute', left: pad + 'px', top: y + 'px', background: S.ink, borderRadius: '46px 46px 46px 14px', overflow: 'hidden', transformOrigin: '0% 0%' });
    const dotsBox = el('div', bubble, { position: 'absolute', left: '0', top: '0', width: w0 + 'px', height: h0 + 'px' });
    const dots = [0, 1, 2].map(i => el('div', dotsBox, { position: 'absolute', left: w0 / 2 - 38 + i * 38 - 10 + 'px', top: h0 / 2 - 10 + 'px', width: '20px', height: '20px', borderRadius: '50%', background: S.bg }));
    const L = lines.map((s, i) => maskLine(bubble, s, { x: bpx, y: bpy + i * mlh, w: tw + 8, size: ms, lh: mlh, font: `${BW} ${ms}px "${BF}"`, ls: bls, color: S.bg }));
    const last = lines.length - 1;
    const ul = underline(bubble, bpx, bpy + last * mlh + ms * 1.2, textWidth(lines[last], ms, BF, BW), 8);
    bottom = y + bh + 24;
    const tDots = 0.1 + 0.5 * k, tMsg = tDots + 0.6 * k, tUl = tMsg + (0.4 + lines.length * 0.07) * k;
    haptics = [tMsg];
    pose = t => {
      const pin = spring(t - tDots, 3.0, 0.55), g = spring(t - tMsg, 2.3, 0.7);
      bubble.style.width = lerp(w0, bw, g) + 'px';
      bubble.style.height = lerp(h0, bh, g) + 'px';
      bubble.style.opacity = clamp(seg(t, tDots, tDots + 0.06));
      bubble.style.transform = `scale(${0.55 + 0.45 * pin})`;
      dotsBox.style.opacity = 1 - seg(t, tMsg, tMsg + 0.1);
      dots.forEach((e, i) => {
        const w = 0.5 + 0.5 * Math.sin((t - tDots) * Math.PI * 2 * 2.2 - i * 1.15);
        e.style.opacity = 0.3 + 0.7 * w;
        e.style.transform = `translateY(${-6 * w}px)`;
      });
      L.forEach((l, i) => {
        rise(l, seg(t, tMsg + 0.1 * k + i * 0.07 * k, tMsg + 0.1 * k + i * 0.07 * k + 0.42), mlh);
        // the beat: the key line stays bright, the rest steps back a touch
        l.inner.style.opacity = i === last ? 1 : 1 - 0.38 * ease.inOutCubic(seg(t, tUl, tUl + 0.3));
      });
      ul.style.transform = `scaleX(${ease.inOutCubic(seg(t, tUl, tUl + 0.38))})`;
      const ps = ease.outCubic(seg(t, tMsg + 0.3 * k, tMsg + 0.3 * k + 0.35));
      stamp.style.opacity = ps; stamp.style.transform = `translateY(${(1 - ps) * 14}px)`;
    };
  } else if (mode === 'call') {
    // incoming call: the name, a quiet sub line, decline and accept with a pulsing ring
    let y = full ? 116 : 78;
    // one line if it still reads big, otherwise two
    let nm = fitLines(sender, 92, 70, SW - 90, 1, DF, DW, dWidth);
    if (dWidth(nm.lines[0], nm.size) > SW - 90 || nm.lines.length > 1) nm = fitLines(sender, 92, 56, SW - 110, 2, DF, DW, dWidth);
    const nlh = Math.round(nm.size * 1.08);
    const L = nm.lines.map((s, i) => maskLine(ui, s, { x: 0, y: y + i * nlh, w: SW, size: nm.size, lh: nlh, font: `${DW} ${nm.size}px "${DF}"`, ls: dls, color: S.ink, align: 'center' }));
    const last = nm.lines.length - 1, lw = dWidth(nm.lines[last], nm.size);
    const ul = underline(ui, SW / 2 - lw / 2, y + last * nlh + nlh * 0.98, lw, 9);
    y += nm.lines.length * nlh + 36;
    const sub = txt(ui, `Anruf · ${time}`, { left: '0', top: y + 'px', width: SW + 'px', textAlign: 'center', font: `${BW} 50px "${BF}"`, letterSpacing: bls + 'em', color: S.muted, fontVariantNumeric: 'tabular-nums' });
    y += 50 + (full ? 110 : 64);
    const D = 144;
    const button = (cx, fill, ink, rot) => {
      const b = el('div', ui, { position: 'absolute', left: cx - D / 2 + 'px', top: y + 'px', width: D + 'px', height: D + 'px', borderRadius: '50%', background: fill, zIndex: 2 });
      const svg = el('svg', b, { position: 'absolute', left: D * 0.25 + 'px', top: D * 0.25 + 'px', width: D * 0.5 + 'px', height: D * 0.5 + 'px', transform: `rotate(${rot}deg)` }, { viewBox: '0 0 24 24' });
      el('path', svg, {}, { d: HANDSET, fill: ink });
      return b;
    };
    const ax = SW * 0.73;
    const rings = [0, 1].map(() => el('div', ui, { position: 'absolute', left: ax - D / 2 + 'px', top: y + 'px', width: D + 'px', height: D + 'px', borderRadius: '50%', border: `5px solid ${S.accent}`, boxSizing: 'border-box', zIndex: 1 }));
    const dec = button(SW * 0.27, mix(S.bg, S.ink, 0.16), S.ink, 0);
    const acc = button(ax, S.accent, S.onBand, -135);
    bottom = y + D + (full ? 60 : 36);
    const tName = 0.1 + 0.45 * k, tBtn = tName + 0.3 * k, tUl = tName + 0.8 * k;
    // it rings: a buzz every 0.95 s from the moment the buttons land
    for (let tb = tBtn; tb < d - 0.4; tb += 0.95) haptics.push(tb, tb + 0.16);
    pose = t => {
      L.forEach((l, i) => rise(l, seg(t, tName + i * 0.07, tName + i * 0.07 + 0.45), nlh));
      const ps = ease.outCubic(seg(t, tName + 0.18 * k, tName + 0.18 * k + 0.35));
      sub.style.opacity = ps; sub.style.transform = `translateY(${(1 - ps) * 14}px)`;
      [dec, acc].forEach((b, i) => {
        const p = spring(t - tBtn - i * 0.06, 2.6, 0.55);
        b.style.transform = `scale(${p})`;
        b.style.opacity = clamp(p * 3);
      });
      // accept breathes, two rings pulse out of it
      const on = clamp(seg(t, tBtn + 0.2, tBtn + 0.4));
      acc.style.transform += ` scale(${1 + 0.035 * on * Math.sin((t - tBtn) * Math.PI * 2 * 1.05)})`;
      rings.forEach((r, i) => {
        const ph = t < tBtn + 0.2 ? 0 : ((t - tBtn - 0.2) * 1.05 + i * 0.5) % 1;
        r.style.transform = `scale(${1 + ease.outCubic(ph) * 0.85})`;
        r.style.opacity = on * (1 - ph) * 0.75;
      });
      ul.style.transform = `scaleX(${ease.inOutCubic(seg(t, tUl, tUl + 0.38))})`;
    };
  } else {
    // e-mail: a lock-screen clock (full screen only) and a mail card that drops in
    let y = full ? 70 : 52;
    let clock = null;
    if (full) {
      const cs = 172;
      clock = txt(ui, time, { left: '0', top: y + 'px', width: SW + 'px', textAlign: 'center', font: `${DW} ${cs}px "${DF}"`, letterSpacing: dls + 'em', color: S.ink, fontVariantNumeric: 'tabular-nums' });
      y += cs + 52;
    }
    const cx = 24, cw = SW - cx * 2, cp = 36, av = 76;
    const card = el('div', ui, { position: 'absolute', left: cx + 'px', top: y + 'px', width: cw + 'px', background: S.ink, borderRadius: '46px' });
    avatar(card, cp, cp, av);
    const when = full ? 'jetzt' : time;
    const whenW = textWidth(when, 44, BF, BW);
    const sn = fitLines(sender, 50, 38, cw - cp * 2 - av - 22 - whenW - 24, 1, BF, 700, (s, z) => textWidth(s, z, BF, 700));
    txt(card, sn.lines[0], { left: cp + av + 22 + 'px', top: cp + av / 2 - sn.size * 0.52 + 'px', font: `700 ${sn.size}px "${BF}"`, letterSpacing: bls + 'em', color: S.bg });
    txt(card, when, { right: cp + 'px', top: cp + av / 2 - 23 + 'px', font: `${BW} 44px "${BF}"`, color: rgba(S.bg, 0.55), fontVariantNumeric: 'tabular-nums' });
    const sj = fitLines(msg, 58, 46, cw - cp * 2, 3, DF, DW, dWidth);
    const slh = Math.round(sj.size * 1.14), sTop = cp + av + 30;
    const L = sj.lines.map((s, i) => maskLine(card, s, { x: cp, y: sTop + i * slh, w: cw - cp * 2, size: sj.size, lh: slh, font: `${DW} ${sj.size}px "${DF}"`, ls: dls, color: S.bg }));
    const last = sj.lines.length - 1;
    const ul = underline(card, cp, sTop + last * slh + slh * 0.98, dWidth(sj.lines[last], sj.size), 8);
    const bTop = sTop + sj.lines.length * slh + 38;
    const bars = [1, 0.62].map((f, i) => el('div', card, { position: 'absolute', left: cp + 'px', top: bTop + i * 34 + 'px', width: (cw - cp * 2) * f + 'px', height: '16px', borderRadius: '8px', background: rgba(S.bg, 0.2), transformOrigin: '0 50%' }));
    const ch = bTop + 34 + 16 + cp;
    card.style.height = ch + 'px';
    bottom = y + ch + 34;
    const tMsg = 0.1 + 0.6 * k, tUl = tMsg + (0.45 + sj.lines.length * 0.07) * k;
    haptics = [tMsg];
    pose = t => {
      if (clock) clock.style.opacity = 1 - 0.55 * ease.inOutCubic(seg(t, tMsg, tMsg + 0.3));
      const g = spring(t - tMsg, 2.2, 0.62);
      card.style.opacity = clamp(seg(t, tMsg, tMsg + 0.08));
      card.style.transform = `translateY(${(1 - g) * -150}px) scale(${0.94 + 0.06 * g})`;
      L.forEach((l, i) => {
        rise(l, seg(t, tMsg + 0.14 * k + i * 0.07 * k, tMsg + 0.14 * k + i * 0.07 * k + 0.42), slh);
        l.inner.style.opacity = i === last || sj.lines.length === 1 ? 1 : 1 - 0.38 * ease.inOutCubic(seg(t, tUl, tUl + 0.3));
      });
      bars.forEach((b, i) => { b.style.transform = `scaleX(${ease.outCubic(seg(t, tMsg + 0.3 * k + i * 0.06, tMsg + 0.3 * k + i * 0.06 + 0.45))})`; });
      ul.style.transform = `scaleX(${ease.inOutCubic(seg(t, tUl, tUl + 0.38))})`;
    };
  }

  // ---- fit: the visible top of the phone (content + bezel) sits centred in the safe area; the rest runs off the bottom
  const contentH = bez + bottom;
  const sc = Math.min(W * 0.9 / PW, (safe - (full ? 200 : 64)) / contentH, 1.25);
  const topY = full ? Math.max(80, safe * 0.48 - contentH * sc / 2) : Math.max(20, (safe - contentH * sc) / 2 + 4);
  phone.style.height = Math.max(PW * 2.05, (H - topY) / sc + 120) + 'px';
  // full screen shows more of the chat: an empty reply field closes the screen above TikTok's overlay
  if (mode === 'message' && full) {
    const iy = (safe - 40 - topY) / sc - bez - 104;
    if (iy > bottom + 120) {
      const field = el('div', ui, { position: 'absolute', left: pad - 8 + 'px', top: iy + 'px', width: SW - pad * 2 + 16 + 'px', height: '104px', borderRadius: '52px', boxShadow: `inset 0 0 0 3px ${rgba(S.ink, 0.14)}` });
      txt(field, 'Nachricht', { left: '44px', top: '29px', font: `${BW} 46px "${BF}"`, letterSpacing: bls + 'em', color: rgba(S.ink, 0.3) });
    }
  }
  const tWake = 0.2 + 0.25 * k;

  return {
    sounds: haptics.slice(0, 1).map(h => ({ t: h, s: mode === 'call' ? 'pop-soft' : 'pop' })), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // rise: a soft spring up from below, tipping upright as it arrives
      const rp = spring(t - 0.04, 1.25, 0.82);
      const riseY = (1 - rp) * (H - topY + 60);
      const tilt = (1 - clamp(rp)) * 26;
      const push = 1 + 0.03 * ease.inOutCubic(seg(t, 0.6, d));
      let hx = 0, hr = 0;
      for (const h of haptics) { const b = buzz(t - h); hx += b * 7; hr += b * 0.45; }
      phone.style.transform = `translate(${hx}px, ${topY + riseY}px) scale(${sc * push}) rotateX(${tilt}deg) rotate(${hr}deg)`;
      // the screen wakes up
      const wk = ease.outCubic(seg(t, tWake, tWake + 0.3));
      ui.style.opacity = wk;
      screen.style.background = mix(S.bg, S.ink, 0.02 + 0.03 * wk);
      pose(t);
    },
  };
}
