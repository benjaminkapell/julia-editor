// Top-down race lanes: the lanes draw in, markers sprint right at their own pace, the chosen lane
// comes from behind, turns green, hits the finish line (which flashes) and its name pops on a chip.
import { el, stage, rand } from '/engine/src/util.js';
import { fitSize } from '/engine/src/text.js';
import { cutaway, textWidth, ease, seg, lerp, clamp, spring } from '/engine/src/kit.js';

const hex = h => { const v = parseInt(h.replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mixHex = (a, b, p) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * p)).join(',')})`; };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const C = ctx.content || {};
  const pool = C.kind === 'pool';

  // ---- content: 2-5 names, the winner is one of them
  let names = (Array.isArray(C.lanes) ? C.lanes : String(C.lanes || '').split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, 5);
  if (names.length < 2) names = ['Konkurrenz', 'Markt', 'Wir', 'Alte Firma'];
  const want = String(C.winner || '').trim();
  let win = names.findIndex(s => s.toLowerCase() === want.toLowerCase());
  if (win < 0 && want) { win = names.length >> 1; if (names.length < 5) names.splice(win, 0, want); else names[win] = want; }
  if (win < 0) win = names.length >> 1;
  const n = names.length;

  // ---- layout: n active lanes centred in the TikTok-safe area, the rest of an 8-lane track fades out around them
  const safe = ctx.region?.safeH ?? H * 0.86;
  const LH = clamp((Math.min(safe, H) - 80) / n, 98, 205);
  const blockH = LH * n;
  const yc = Math.max(blockH / 2 + 30, Math.min(H * 0.47, safe - blockH / 2 - 30));
  const top = yc - blockH / 2;
  const laneY = j => top + LH * (j + 0.5);
  const first = Math.floor((8 - n) / 2);            // active lane 0 is track lane first+1
  const jMin = -first, jMax = 8 - first - 1;        // the whole 8-lane track in active-lane units
  const fadeOf = j => (j >= 0 && j < n ? 1 : clamp(1 - (j < 0 ? -j : j - n + 1) / 3.2) * 0.85);

  const D = S.display, ls = D.ls ?? -0.04;
  const fs = clamp(fitSize(names, D.font, D.weight, W * 0.36, Math.min(78, LH * 0.46), ls), 46, 78);
  const nameW = names.map(s => textWidth(s, fs, D.font, D.weight) + ls * fs * (s.length - 1));
  const nameX = 64;
  const xs = Math.min(W * 0.5, nameX + Math.max(...nameW) + 52);   // start line
  const xf = W - 140;                                              // finish line (clear of TikTok's button strip for the focal dot)
  const R = LH * 0.15;                                            // marker radius

  // the track is a plane under a high broadcast camera: wider than the frame so the tilt never shows its edges
  const PX = 280;
  shell.panel.style.perspective = '2600px'; shell.panel.style.perspectiveOrigin = `${(xs + xf) / 2}px ${yc}px`;
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: -PX + 'px', top: '0', width: W + 2 * PX + 'px', height: H + 'px', transformOrigin: `${(xs + xf) / 2 + PX}px ${yc}px` });
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round((W + 2 * PX) * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');

  // ---- timing: set, race, winner crosses at T1, hold, exit
  const T0 = Math.min(0.62, d * 0.22);
  const hold = clamp(d * 0.27, 0.55, 0.9);
  const T1 = d - 0.22 - hold;
  const race = T1 - T0;

  // rivals finish short of the line, the fastest starter leads for most of the race
  const others = names.map((_, i) => i).filter(i => i !== win).sort((a, b) => rand(a * 7 + n) - rand(b * 7 + n));
  const runners = names.map((name, i) => {
    const rank = others.indexOf(i);
    return { name, i, isW: i === win, F: [0.86, 0.77, 0.69, 0.61][rank] ?? 0.6, k: [2.7, 2.1, 1.7, 1.45][rank] ?? 1.5, react: rand(i * 31 + 5) * 0.07 };
  });
  const wEnd = 0.55 + 3 * 0.45;                        // winner speed at the line (progress / race)
  const over = 0.075;                                  // how far past the line the winner carries
  const prog = (R_, t) => {
    if (R_.isW) {
      const r = seg(t, T0 + R_.react, T1);
      if (t <= T1) return 0.55 * r + 0.45 * r * r * r;
      const v = wEnd / race, k = v / over;
      return 1 + over * (1 - Math.exp(-k * (t - T1)));
    }
    const u = seg(t, T0 + R_.react, T1 + 0.55);
    return R_.F * (1 - Math.pow(1 - u, R_.k));
  };
  const xAt = (R_, t) => lerp(xs, xf, prog(R_, t));

  const font = (w, s, f) => `${w} ${s}px "${f}"`;
  const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const rrect = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  return {
    sounds: [{ t: T1, s: 'ding' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      g.setTransform(dpr, 0, 0, dpr, PX * dpr, 0);
      g.clearRect(-PX, 0, W + 2 * PX, H);
      // the camera cranes up from a low angle while the race runs, then settles with a small push
      const tilt = lerp(32, 18, ease.inOutCubic(seg(t, 0, T1 + 0.2)));
      const push = 1 + 0.035 * ease.inOutCubic(seg(t, 0.2, T1)) + 0.03 * ease.outCubic(seg(t, T1 - 0.1, d));
      canvas.style.transform = `rotateX(${tilt}deg) scale(${push})`;

      const surge = ease.inOutCubic(seg(t, T0 + race * 0.62, T1 - race * 0.05));   // winner turns green
      const after = ease.outCubic(seg(t, T1 + 0.05, T1 + 0.45));                   // rivals fade back
      const tTop = top + LH * jMin, tBot = top + LH * (jMax + 1);

      // ---- surface + lane lines (each draws in from the left, centre lanes first)
      for (let j = jMin; j <= jMax; j++) {
        const f = fadeOf(j), y0 = top + LH * j;
        g.globalAlpha = f * (pool ? 0.075 : 0.06) * (j % 2 ? 0.7 : 1);
        g.fillStyle = S.ink; g.fillRect(-PX, y0, W + 2 * PX, LH);
      }
      for (let j = jMin; j <= jMax + 1; j++) {
        const y = top + LH * j, edge = j === jMin || j === jMax + 1;
        const f = Math.max(fadeOf(j), fadeOf(j - 1));
        const p = ease.outQuart(seg(t, 0.1 + Math.abs(j - n / 2) * 0.035, 0.62 + Math.abs(j - n / 2) * 0.035));
        if (p <= 0) continue;
        const x1 = lerp(-PX, W + PX, p);
        if (pool && !edge) {
          // lane rope: beads, solid near the walls, alternating mid-pool
          const step = 22, bw = 15, bh = Math.max(8, LH * 0.085);
          for (let x = -PX + 6; x < x1; x += step) {
            const nearWall = x < xs + 60 || x > xf - 60;
            g.globalAlpha = f * (nearWall ? 0.85 : ((x / step) | 0) % 2 ? 0.75 : 0.32);
            g.fillStyle = S.ink; rrect(x, y - bh / 2, bw, bh, bh / 2); g.fill();
          }
        } else {
          g.globalAlpha = f * (edge ? 0.7 : 0.5);
          g.strokeStyle = S.ink; g.lineWidth = edge ? 9 : 3.5;
          line(-PX, y, x1, y);
        }
      }
      // pool floor: the dark T-line down each lane
      if (pool) {
        for (let j = jMin; j <= jMax; j++) {
          const p = ease.outQuart(seg(t, 0.2 + Math.abs(j - n / 2) * 0.035, 0.7));
          if (p <= 0) continue;
          const y = laneY(j), a = xs + 70, b = lerp(a, xf - 70, p);
          g.globalAlpha = fadeOf(j) * 0.14; g.fillStyle = S.ink;
          g.fillRect(a, y - LH * 0.05, b - a, LH * 0.1);
          if (p >= 1) { g.fillRect(xf - 70 - LH * 0.05, y - LH * 0.24, LH * 0.1, LH * 0.48); g.fillRect(a - LH * 0.05, y - LH * 0.24, LH * 0.1, LH * 0.48); }
        }
      }

      // ---- start and finish (walls for the pool), drawn top to bottom
      const sp = ease.outQuart(seg(t, 0.28, 0.66)), fp = ease.outQuart(seg(t, 0.36, 0.76));
      g.globalAlpha = 0.85; g.strokeStyle = S.ink;
      g.lineWidth = pool ? 14 : 5;
      if (sp > 0) line(xs, tTop, xs, lerp(tTop, tBot, sp));
      g.lineWidth = pool ? 14 : 7;
      if (fp > 0) line(xf, tTop, xf, lerp(tTop, tBot, fp));

      // lane numbers painted just past the finish, facing the runners
      g.font = font(S.cond.weight, LH * 0.56, S.cond.font); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let j = jMin; j <= jMax; j++) {
        const p = seg(t, 0.45 + (j - jMin) * 0.025, 0.7 + (j - jMin) * 0.025);
        if (p <= 0) continue;
        const isW = j === win;
        g.save(); g.translate(xf + 52, laneY(j)); g.rotate(Math.PI / 2);
        g.globalAlpha = fadeOf(j) * p * lerp(0.42, 1, isW ? after : 0);
        g.fillStyle = isW ? mixHex(S.ink, S.accent, after) : S.ink;
        g.fillText(String(j - jMin + 1), 0, (1 - ease.outCubic(p)) * 20);
        g.restore();
      }

      // ---- winner lane: green wash fills behind the surge
      const W_ = runners[win], wx = xAt(W_, t), wy = laneY(win);
      if (surge > 0) {
        g.globalAlpha = 0.16 * surge; g.fillStyle = S.accent;
        g.fillRect(xs, wy - LH / 2 + 2, Math.min(wx, xf) - xs, LH - 4);
      }

      // ---- finish flash: the line burns green, a sheet of light opens across the lanes, a ring at the crossing
      const fl = t - T1;
      if (fl > -0.02 && fl < 0.8) {
        const k = Math.exp(-Math.max(0, fl) * 3.6);
        const gw = 30 + 260 * ease.outCubic(clamp(fl / 0.5));
        const gr = g.createLinearGradient(xf - gw, 0, xf + gw, 0);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, S.accent); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.5 * k; g.fillStyle = gr; g.fillRect(xf - gw, top - LH * 0.6, gw * 2, blockH + LH * 1.2);
        g.globalAlpha = 1; g.strokeStyle = S.accent; g.lineWidth = pool ? 14 : 7 + 10 * k;
        line(xf, tTop, xf, tBot);
        const rr = ease.outCubic(clamp(fl / 0.55));
        if (fl > 0) { g.globalAlpha = (1 - rr) * 0.9; g.lineWidth = 2 + 6 * (1 - rr); g.beginPath(); g.arc(xf, wy, R + LH * 0.9 * rr, 0, Math.PI * 2); g.stroke(); }
      } else if (fl >= 0.8) {
        g.globalAlpha = 1; g.strokeStyle = S.accent; g.lineWidth = pool ? 14 : 7; line(xf, tTop, xf, tBot);
      }

      // ---- trails, speed streaks, markers
      for (const R_ of runners) {
        const y = laneY(R_.i), x = xAt(R_, t), isW = R_.isW;
        const pop = ease.outBack(seg(t, 0.42 + R_.i * 0.04, 0.72 + R_.i * 0.04), 2.2);
        if (pop <= 0) continue;
        const col = isW ? mixHex(S.ink, S.accent, surge) : mixHex(S.ink, S.muted, after);
        const v = (x - xAt(R_, t - 0.05)) / 0.05;                      // px per second
        // trail: how far each lane has come (thicker for the winner as it surges)
        if (x > xs + 2) {
          g.globalAlpha = isW ? lerp(0.4, 1, surge) : lerp(0.4, 0.22, after);
          g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = isW ? lerp(4, LH * 0.09, surge) : 4;
          line(xs, y, x - R * 0.6, y);
          g.lineCap = 'butt';
        }
        // motion streak (track) or wake (pool), length from the speed
        const len = clamp(v * 0.16, 0, LH * 1.5);
        if (len > 4) {
          const gr = g.createLinearGradient(x - len, 0, x, 0);
          gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, col);
          g.fillStyle = gr; g.strokeStyle = gr;
          if (pool) {
            g.globalAlpha = 0.55; g.lineWidth = 3;
            g.beginPath(); g.moveTo(x - len, y - R * 1.7); g.quadraticCurveTo(x - R * 1.2, y - R * 0.9, x - R * 0.3, y - R * 0.2);
            g.moveTo(x - len, y + R * 1.7); g.quadraticCurveTo(x - R * 1.2, y + R * 0.9, x - R * 0.3, y + R * 0.2); g.stroke();
          } else {
            g.globalAlpha = 0.5; g.beginPath();
            g.moveTo(x, y - R * 0.95); g.lineTo(x - len, y - R * 0.15); g.lineTo(x - len, y + R * 0.15); g.lineTo(x, y + R * 0.95); g.fill();
          }
        }
        // marker: a disc with a cut-out ring so it reads over the trail
        const s = Math.max(0, pop) * (isW ? 1 + 0.18 * surge : 1);
        g.globalAlpha = 1;
        g.fillStyle = S.bg; g.beginPath(); g.arc(x, y, (R + 5) * s, 0, Math.PI * 2); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(x, y, R * s, 0, Math.PI * 2); g.fill();
        if (isW && surge > 0) {
          g.globalAlpha = 0.35 * surge; g.strokeStyle = S.accent; g.lineWidth = 3;
          g.beginPath(); g.arc(x, y, (R + 12) * s, 0, Math.PI * 2); g.stroke();
        }
      }

      // ---- names at the lane starts; the winner's lands on a green chip
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.letterSpacing = `${ls * fs}px`;
      const cap = fs * 0.36;
      const chipP = spring(t - T1 - 0.06, 2.4, 0.62);
      for (const R_ of runners) {
        const y = laneY(R_.i), q = ease.outQuart(seg(t, 0.2 + R_.i * 0.05, 0.62 + R_.i * 0.05));
        if (q <= 0) continue;
        g.save();
        if (R_.isW && chipP > 0) {
          const room = (xs - nameX - 24 - fs * 0.6) / nameW[R_.i];
          const sc = 1 + (clamp(room, 1.06, 1.45) - 1) * chipP;
          g.translate(nameX, y); g.scale(sc, sc); g.translate(-nameX, -y);
        }
        g.font = font(D.weight, fs, D.font);
        g.globalAlpha = q * (R_.isW ? 1 : lerp(1, 0.42, after));
        g.fillStyle = R_.isW ? S.ink : mixHex(S.ink, S.muted, after);
        const by = y + cap + (1 - q) * fs * 0.5;
        g.fillText(R_.name, nameX, by);
        if (R_.isW && chipP > 0) {
          // chip wipes in from the left; inside it the name flips to the on-accent colour
          const padX = fs * 0.3, cw = (nameW[R_.i] + padX * 2) * clamp(chipP, 0, 1.04), ch = fs * 1.28;
          g.globalAlpha = 1; g.fillStyle = S.accent;
          rrect(nameX - padX, y - ch / 2, cw, ch, ch * 0.16); g.fill();
          g.save(); g.clip();
          g.fillStyle = S.onBand; g.fillText(R_.name, nameX, by);
          g.restore();
        }
        g.restore();
      }
      g.letterSpacing = '0px';
      g.globalAlpha = 1;
    },
  };
}
