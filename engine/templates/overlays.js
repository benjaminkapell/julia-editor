// Transparent overlays: they sit on the footage and keep clear of the face.
import { el, stage } from '../src/util.js';
import { SAFE, safeWidth, safeCenterX } from '/shared/safe.mjs';
import { KineticText, fitSize } from '../src/text.js';
import { Stroke, loop, wave, sparkle } from '../src/paint.js';
import { Odometer, band, faceTools, shadow, ease, seg, lerp, clamp, spring, textWidth } from '../src/kit.js';

const disp = S => ({ family: S.display.font, weight: S.display.weight, ls: S.display.ls, k: S.display.scale || 1 });
function layer(ctx) {
  const root = el('div', ctx.root, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px' });
  const paint = el('svg', root, { position: 'absolute', left: '0', top: '0', width: stage.W + 'px', height: stage.H + 'px', overflow: 'visible', zIndex: 5 }, { viewBox: `0 0 ${stage.W} ${stage.H}` });
  return { root, paint };
}
// last 0.2 s: everything wipes away
const outP = (t, d) => ease.inCubic(seg(t, d - 0.2, d));

// Where a card under the face sits (Julia, 2026-12-20: "weiter unten"): "chest" just under the face as before, "lowest"
// with its bottom edge on the line where TikTok's own caption block starts (the lowest safe place), "low" halfway.
const lowered = (top, maxTop, pos) => pos === 'lowest' ? Math.max(top, maxTop) : pos === 'low' ? top + Math.max(0, maxTop - top) / 2 : top;

export function keyword(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx), z = F.zone();
  const text = C.text || 'Keyword';
  const size = fitSize([text], D.family, D.weight, 860, 150 * D.k, D.ls);
  const y = z.y + size * 0.35;
  const tx = new KineticText(L.root, [{ at: 0.1, text, dur: 0.3 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.onBand, x: W / 2, y, z: 10, stagger: 0.016 });
  const b = tx.subBox(0, '');
  const bd = band(L.paint, b.x0, b.x1, y - size * 0.34, size, S.band, 3);
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      bd.draw(ease.outQuart(seg(t, 0, 0.22)), 1, outP(t, d));
      tx.frame(t);
    },
  };
}

export function highlight(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx);
  const g = el('g', L.paint);
  const f0 = F.at(0) || { w: 300, h: 300, cx: W / 2, cy: H * 0.4 };
  const ring = new Stroke(g, loop(0, 0, f0.w * 0.85, f0.h * 0.95, { turns: 1.12, start: -2.3, seed: 5 }), { width: 18, color: S.paint });
  const avg = F.avg || { cx: f0.cx, cy: f0.cy, bottom: f0.cy + f0.h / 2, top: f0.cy - f0.h / 2 };
  const below = avg.cy < H * 0.55;
  const label = C.label || 'me';
  const size = fitSize([label], D.family, D.weight, 600, 110 * D.k, D.ls);
  const lx = clamp(avg.cx + (avg.cx < W / 2 ? 170 : -170), 320, W - 320);
  const ly = below ? Math.min(H * 0.85, avg.bottom + f0.h * 0.95 + size) : Math.max(H * 0.12 + size, avg.top - f0.h * 0.95);
  const tx = new KineticText(L.root, [{ at: 0.3, text: label, dur: 0.28 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.onBand, x: lx, y: ly, z: 10 });
  const b = tx.subBox(0, '');
  const bd = band(L.paint, b.x0, b.x1, ly - size * 0.34, size, S.band, 7);
  // arrow from the label towards the ring
  const ax0 = lx, ay0 = below ? ly - size * 1.05 : ly + size * 0.45;
  const ax1 = lerp(ax0, avg.cx, 0.62), ay1 = below ? avg.bottom + f0.h * 0.2 : avg.top - f0.h * 0.2;
  const arrow = new Stroke(L.paint, [[ax0, ay0], [lerp(ax0, ax1, 0.5) + 40, lerp(ay0, ay1, 0.5)], [ax1, ay1]], { width: 14, color: S.paint, taperIn: 0.2 });
  const ang = Math.atan2(ay1 - lerp(ay0, ay1, 0.5), ax1 - lerp(ax0, ax1, 0.5) - 40);
  const head = [-0.6, 0.6].map(a => new Stroke(L.paint, [[ax1, ay1], [ax1 - Math.cos(ang + a) * 50, ay1 - Math.sin(ang + a) * 50]], { width: 12, color: S.paint, smooth: false, taperOut: 0.4 }));
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const f = F.at(t) || f0, o = 1 - outP(t, d);
      g.setAttribute('transform', `translate(${f.cx} ${f.cy})`);
      ring.draw(ease.inOutCubic(seg(t, 0, 0.36)), o);
      bd.draw(ease.outQuart(seg(t, 0.22, 0.4)), 1, outP(t, d));
      tx.frame(t);
      arrow.draw(ease.outCubic(seg(t, 0.38, 0.56)), o);
      head.forEach(h => h.draw(ease.outCubic(seg(t, 0.54, 0.62)), o));
    },
  };
}

export function counter(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, D = disp(S);
  const L = layer(ctx), F = faceTools(ctx), z = F.zone();
  const val = C.value || '1';
  const card = el('div', L.root, { position: 'absolute', left: '0', top: '0', background: S.band, borderRadius: '44px', boxShadow: '0 24px 60px rgba(0,0,0,.25)', transformOrigin: '50% 50%' });
  const odo = new Odometer(card, val, { size: 150 * D.k, family: D.family, weight: D.weight, color: S.onBand, ls: D.ls });
  odo.root.style.position = 'relative';
  const lab = el('div', card, { fontFamily: `"${S.body.font}"`, fontWeight: 600, fontSize: '40px', color: S.onBand, opacity: 0.85, marginTop: '-6px', whiteSpace: 'nowrap', textAlign: 'center' });
  lab.textContent = C.label || '';
  Object.assign(card.style, { padding: '30px 52px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center' });
  const cx = (F.avg && F.avg.cx < W / 2) ? W * 0.68 : W * 0.32;
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const s = spring(t, 2.6, 0.5) * (1 - ease.inBack(seg(t, d - 0.22, d)));
      odo.frame(seg(t, 0.1, Math.min(d - 0.3, 1.2)), odo.w / 2, odo.lh * 0.78);
      odo.root.style.transform = 'none';
      const w = card.offsetWidth, h = card.offsetHeight;
      card.style.transform = `translate(${cx - w / 2}px, ${z.y - h / 2}px) rotate(-5deg) scale(${Math.max(0, s)})`;
    },
  };
}

// Hook title looks (research 2026-10-21: DOAC, Front Office Sports, Tom Junkersdorf, Kicken & Kohle):
// boxes = each line in a white box, black type; green = each line in a BTA-green box, white type;
// headline = big condensed caps on a dark fade. In all three the key word gets its own box.
const HOOK_LOOKS = {
  boxes: { family: 'Inter', weight: 850, ls: -0.035, padW: 0.7, caps: false, box: '#FFFFFF', ink: '#0B0B0B', keyBox: S => S.accent, keyInk: '#FFFFFF' },
  green: { family: 'Inter', weight: 850, ls: -0.035, padW: 0.7, caps: false, box: S => S.accent, ink: '#FFFFFF', keyBox: '#0B0B0B', keyInk: '#FFFFFF' },
  headline: { family: 'Anton', weight: 400, ls: 0.005, padW: 0.3, caps: true, box: null, ink: '#FFFFFF', keyBox: S => S.accent, keyInk: '#FFFFFF' },
};

// What must stay on one line (Ben, 2026-11-05: "Deutsche Nr." | "1 im Padel" read wrong; the hook is the most important
// part of the clip): glue[i] = no line break between word i and i + 1.
//  - the key phrase (the green box) and the guest's name (content.names);
//  - "Nr. 1", "Platz 3", "Top 100", "Folge 186": a label and its number;
//  - a number and its unit or currency: "50.000 €", "100 Mio.", "€ 50", "3 Jahre", "90 %".
const LABEL = /^(nr\.?|no\.?|nummer|platz|rang|top|folge|teil|tag|runde|#)$/i;
const UNIT = /^(€|euro|\$|dollar|mio\.?|mrd\.?|millionen?|milliarden?|%|prozent|jahre?n?|monate?n?|wochen?|tage?n?|stunden?|minuten?|sekunden?|k|km|kg|kilo|meter|m|grand|punkte?n?|tore?n?|spiele?n?|siege?n?|titel|euro\.?|chf|pfund|£)[.,:!?]?$/i;
const NUM = /^[€$£]?[\d][\d.,]*[kKmM]?[.,:!?]?$|^(eins|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|hundert|tausend)$/i;
const plainW = w => w.replace(/[„“"'.,:!?]/g, '').toLowerCase();
function hookGlue(words, keyRange, names) {
  const glue = words.map(() => false);
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i], b = words[i + 1];
    if (LABEL.test(a.replace(/[:,]$/, '')) && NUM.test(b)) glue[i] = true;
    if (NUM.test(a) && UNIT.test(b)) glue[i] = true;
    if (/^[€$£]$/.test(a) && NUM.test(b)) glue[i] = true;
  }
  if (keyRange) for (let i = keyRange[0]; i < keyRange[1] - 1; i++) glue[i] = true;
  for (const n of names || []) {
    const nw = String(n).trim().split(/\s+/).map(plainW);
    if (nw.length < 2) continue;
    for (let i = 0; i + nw.length <= words.length; i++) if (nw.every((x, j) => plainW(words[i + j]) === x)) for (let j = 0; j < nw.length - 1; j++) glue[i + j] = true;
  }
  return glue;
}
// a line shouldn't end on a little word that belongs to the next one ("im", "der", "so" …): allowed, but it costs
const WEAK_END = /^(im|in|am|an|auf|aus|bei|beim|mit|nach|von|vom|zu|zum|zur|für|über|unter|vor|der|die|das|den|dem|des|ein|eine|einen|einem|einer|und|oder|aber|so|wie|als|wenn|weil|dass|sein|seine|ihr|ihre|the|a|an|of|to|in|on|for|and|with|how|why|what|so)$/i;

// the words split into 1-3 lines and sized so the widest line fills maxW (capped at maxSize):
// big type stops the scroll; a third line only when it buys clearly bigger type. Never across a glued pair.
function hookLines(words, L, maxW, maxSize, glue = []) {
  const ref = 100, w = t => textWidth(t, ref, L.family, L.weight) + ref * L.ls * t.length + ref * L.padW;
  let best = null;
  for (let n = 1; n <= Math.min(3, words.length); n++) {
    const tries = (n === 1 ? [[]] : n === 2 ? words.slice(1).map((_, i) => [i + 1]) : words.slice(1).flatMap((_, i) => words.slice(i + 2).map((_, j) => [i + 1, i + 2 + j])))
      .filter(cuts => cuts.every(c => !glue[c - 1]));
    for (const cuts of tries) {
      const at = [0, ...cuts, words.length], lines = at.slice(1).map((e, i) => words.slice(at[i], e).join(' '));
      const widths = lines.map(w), max = Math.max(...widths);
      const size = Math.min(maxSize, ref * maxW / max);
      const weak = cuts.filter(c => WEAK_END.test(plainW(words[c - 1]))).length;
      const score = size * [1, 1, 0.97, 0.72][n] * (1 - 0.12 * weak) - (max - Math.min(...widths)) * 0.01; // fewer lines, then even lines
      if (!best || score > best.score) best = { lines, size: Math.floor(size), score };
    }
  }
  return best;
}

export function title(ctx) {
  const { style: S, content: C, d } = ctx;
  const L0 = HOOK_LOOKS[C.look];
  // the boxes take the look's own display face (Julia Editor: not BTA's Inter); Anton stays for the headline look
  const look = L0 && L0.family === 'Inter' && S.display.font !== 'Inter' ? { ...L0, family: S.display.font, weight: Math.min(900, S.display.weight + 50) } : L0;
  return look ? hookTitle(ctx, look) : classicTitle(ctx);
}

function hookTitle(ctx, look) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H;
  const L = layer(ctx);
  const val = v => typeof v === 'function' ? v(S) : v;
  const text = (C.text || 'Title').trim();
  const words = (look.caps ? text.toUpperCase() : text).split(/\s+/);
  // the key word(s): a run of whole words inside the title
  const keyWords = (C.key || '').trim().split(/\s+/).filter(Boolean).map(k => (look.caps ? k.toUpperCase() : k));
  let k0 = -1;
  for (let i = 0; keyWords.length && i + keyWords.length <= words.length; i++) if (keyWords.every((k, j) => words[i + j].replace(/[„“"'.,:!?]/g, '') === k.replace(/[„“"'.,:!?]/g, ''))) { k0 = i; break; }
  const isKey = i => k0 >= 0 && i >= k0 && i < k0 + keyWords.length;
  const maxW = W * safeWidth; // TikTok's For You buttons (shared/safe.mjs)
  const fit = hookLines(words, look, maxW, look.caps ? 150 : 124, hookGlue(words, k0 >= 0 ? [k0, k0 + keyWords.length] : null, C.names));
  const size = fit.size, lines = fit.lines;
  const padX = size * 0.34, padY = size * (look.caps ? 0.1 : 0.17), lh = size * (look.caps ? 1.12 : 1.22) + (look.box ? padY * 2 - size * 0.2 : 0);
  const wm = ctx.layout?.wordmark;
  // chest (default, Ben 2026-10-21): just under the face, where the captions go (they wait for the hook);
  // top: under the BTA logo (no wordmark box measured on older clips: the logo layer still sits top right)
  const blockH = lines.length * lh;
  const under = (C.pos || 'chest') !== 'top'; // chest, low or lowest: under the face (the captions wait)
  const face = under ? faceTools(ctx).avg : null;
  const maxTop = H * Math.min(SAFE.bottom, ctx.layout?.burnedBand ? ctx.layout.burnedBand.y0 - 0.012 : 1) - blockH;
  const top = under
    ? lowered(clamp(face ? face.bottom + H * 0.035 : H * 0.56, H * 0.42, maxTop), maxTop, C.pos)
    : (wm ? wm.y + wm.h : 0.161) * H + H * 0.03; // burnedBand: captions burned into the clip, the hook never covers them
  // headline: a dark fade behind the top of the frame keeps white caps readable on any footage
  let scrim = null;
  if (!look.box) scrim = under
    ? el('div', L.root, { position: 'absolute', left: '0', top: top - H * 0.07 + 'px', width: W + 'px', height: blockH + H * 0.14 + 'px', background: 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.55) 30%, rgba(0,0,0,.55) 70%, rgba(0,0,0,0))' })
    : el('div', L.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: top + blockH + H * 0.08 + 'px', background: 'linear-gradient(rgba(0,0,0,.62), rgba(0,0,0,.45) 70%, rgba(0,0,0,0))' });
  // all lines in one group, so a title that came out too wide can shrink as a whole (around its top centre)
  const group = el('div', L.root, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', transformOrigin: `${safeCenterX * W}px ${top}px`, zIndex: 10 });
  let wi = 0;
  const rows = lines.map((line, r) => {
    const row = el('div', group, { position: 'absolute', left: (safeCenterX - 0.5) * W + 'px', width: W + 'px', top: top + r * lh + 'px', display: 'flex', justifyContent: 'center', zIndex: 10 });
    const box = el('div', row, { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: size * 0.24 + 'px', padding: look.box ? `${padY}px ${padX}px` : '0', background: val(look.box) || 'transparent', borderRadius: size * 0.2 + 'px',
      fontFamily: `"${look.family}"`, fontWeight: look.weight, fontSize: size + 'px', letterSpacing: look.ls + 'em', lineHeight: '1', color: look.ink, whiteSpace: 'nowrap',
      textShadow: look.box ? 'none' : '0 4px 18px rgba(0,0,0,.55)', boxShadow: look.box ? '0 6px 24px rgba(0,0,0,.18)' : 'none', transformOrigin: '50% 60%' });
    const keys = [];
    for (const w of line.split(' ')) {
      const key = isKey(wi++);
      const span = el('span', box, { position: 'relative', display: 'inline-block', color: key ? look.keyInk : look.ink, zIndex: 1 });
      span.textContent = w;
      if (key) keys.push(span);
    }
    // one green (or black) box behind the key word(s) of this line, wiped in left to right
    let kb = null;
    if (keys.length) kb = el('div', box, { position: 'absolute', background: val(look.keyBox), borderRadius: size * 0.14 + 'px', zIndex: 0, transformOrigin: '0 50%' });
    return { row, box, keys, kb };
  });
  const placeKeys = () => rows.forEach(({ box, keys, kb }) => {
    if (!kb) return;
    const a = keys[0], b = keys[keys.length - 1];
    const x0 = a.offsetLeft - size * 0.14, x1 = b.offsetLeft + b.offsetWidth + size * 0.14;
    Object.assign(kb.style, { left: x0 + 'px', width: x1 - x0 + 'px', top: a.offsetTop - size * 0.1 + 'px', height: a.offsetHeight + size * 0.2 + 'px' });
  });
  return {
    sounds: [{ t: 0.08, s: 'pop' }], // lib/sfx.mjs: the hook pops in
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      placeKeys(); // every frame: the first frames can still be laid out in the fallback font
      const widest = Math.max(...rows.map(r => r.box.offsetWidth));
      group.style.transform = widest > maxW ? `scale(${maxW / widest})` : 'none';
      const out = ease.inCubic(seg(t, d - 0.18, d));
      if (scrim) scrim.style.opacity = clamp(seg(t, 0, 0.2)) * (1 - out);
      rows.forEach(({ box, kb, keys }, r) => {
        const sp = spring(t - 0.04 - r * 0.08, 2.8, 0.55);
        box.style.transform = `translateY(${(1 - Math.min(1, sp)) * size * 0.35}px) scale(${(0.9 + 0.1 * sp) * (1 - out * 0.12)})`;
        box.style.opacity = clamp(seg(t, 0.04 + r * 0.08, 0.14 + r * 0.08)) * (1 - out);
        if (kb) {
          const k = ease.outCubic(seg(t, 0.3 + r * 0.08, 0.48 + r * 0.08));
          kb.style.transform = `scaleX(${k})`;
          // the key word keeps the line's colour until its box is under it (white on a white box would vanish)
          keys.forEach((sp, i) => { sp.style.color = k > (i + 0.6) / keys.length ? look.keyInk : look.ink; });
        }
      });
    },
  };
}

function classicTitle(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H, D = disp(S);
  const L = layer(ctx);
  const text = C.text || 'Title';
  const size = fitSize([text], D.family, D.weight, 960, 120 * D.k, D.ls);
  // always at the top (Ben, 2026-10-21), just under the BTA logo when the clip has one
  const wm = ctx.layout?.wordmark;
  const y = wm ? (wm.y + wm.h) * H + H * 0.035 + size * 0.5 : H * 0.14 + size * 0.5;
  const tx = new KineticText(L.root, [{ at: 0.05, text, dur: 0.38 }, { at: d - 0.2, text: '', dur: 0.2 }], { family: D.family, weight: D.weight, size, ls: D.ls, color: S.overlayInk, accent: S.accent, x: W / 2, y, z: 10, shadow, stagger: 0.014 });
  const b = tx.subBox(0, '');
  const sw = new Stroke(L.paint, wave(b.x0 + 10, y + size * 0.26, b.x1 - 10, y + size * 0.2, { amp: 10, waves: 1.2 }), { width: Math.max(10, size * 0.11), color: S.paint, taperOut: 0.35 });
  const sp = sparkle(b.x1 + 26, y - size * 0.8, 26, 3, -0.8, 0.9).map((p, i) => new Stroke(L.paint, p, { width: 10, color: S.paint, smooth: false, taperOut: 0.5, seed: i }));
  return {
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      tx.frame(t);
      const o = 1 - outP(t, d);
      sw.draw(ease.inOutCubic(seg(t, 0.3, 0.55)), o);
      sp.forEach((s, i) => s.draw(ease.outCubic(seg(t, 0.5 + i * 0.04, 0.62 + i * 0.04)), o));
    },
  };
}

// Calls to action (Ben, 2026-11-01): the title look read as an editing mistake ("Ups, da habe ich einen Editing-Fehler
// gemacht"), so they are stickers that are obviously meant for the viewer. Ben picked from mockups on a Demme frame:
// "ask": white card, green label „💬 Kommentiere!“, the question, two answers and an arrow towards TikTok's comment
// button; "dm": the same card with „✈️ Ganze Folge“, „Schreib uns BEATE per DM“ and a line on what they get.
// Placed under the face like the hook title (the captions pause meanwhile, shared/captions.mjs titleGaps).
export function cta(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H;
  const L = layer(ctx);
  const left = SAFE.left * W, width = safeWidth * W;
  const card = el('div', L.root, { position: 'absolute', left: left + 'px', width: width + 'px', boxSizing: 'border-box', padding: '30px 36px 34px', background: '#FFFFFF',
    borderRadius: '34px', boxShadow: '0 18px 50px rgba(0,0,0,.35)', fontFamily: `"${S.display.font}", "Inter", sans-serif`, color: '#111111', transformOrigin: '50% 100%', zIndex: 10 });
  const pill = el('div', card, { display: 'inline-flex', alignItems: 'center', gap: '10px', background: S.hot || '#02E576', color: S.hotInk || '#0B2A17', fontWeight: '800', fontSize: '30px', letterSpacing: '.01em', padding: '10px 20px', borderRadius: '99px' });
  pill.textContent = C.label || (C.kind === 'dm' ? '✈️ Ganze Folge' : '💬 Kommentiere!');
  const q = el('div', card, { marginTop: '18px', fontWeight: '800', fontSize: '58px', lineHeight: '1.08', letterSpacing: '-.025em', position: 'relative' });
  // the key word(s) get the green box, like the hook title's
  const text = String(C.text || ''), key = String(C.key || '').trim();
  const at = key ? text.indexOf(key) : -1;
  let keySpan = null;
  if (at >= 0) {
    q.append(document.createTextNode(text.slice(0, at)));
    keySpan = el('span', q, { background: S.hot || '#02E576', ...(S.hot ? { color: S.hotInk } : {}), borderRadius: '12px', padding: '0 10px', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' });
    keySpan.textContent = key;
    q.append(document.createTextNode(text.slice(at + key.length)));
  } else q.textContent = text;
  // a long question gets smaller until it fits 3 lines
  for (let fs = 58; fs > 38 && q.scrollHeight > fs * 1.08 * 3 + 4; fs -= 4) q.style.fontSize = fs + 'px';
  const chips = [];
  if (C.kind !== 'dm' && (C.answers || []).length) {
    const row = el('div', card, { display: 'flex', gap: '16px', marginTop: '24px' });
    for (const a of C.answers.slice(0, 2)) {
      const c = el('div', row, { flex: '1', textAlign: 'center', fontWeight: '750', fontSize: '36px', padding: '18px 8px', borderRadius: '20px', background: '#F1F1EE', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
      c.textContent = a; chips.push(c);
    }
  }
  let foot = null;
  if (C.foot) { foot = el('div', card, { marginTop: '16px', fontWeight: '600', fontSize: '32px', color: '#333333', fontFamily: `"${S.body.font}", sans-serif` }); foot.textContent = C.foot; }
  // under the face, inside TikTok's safe zone. In the stacked split (guest on top, Mark below) the card sits on the
  // seam between the two pictures: under the face it covered Mark's face (20-Millionen clip, 2026-11-01)
  const face = faceTools(ctx).avg, ch = card.offsetHeight;
  const bands = (ctx.layout?.captionBands || []).filter(b => b.s < ctx.start + ctx.d && b.e > ctx.start);
  const split = bands.reduce((a, b) => a + (Math.abs(b.y - 0.5) < 0.03 ? Math.min(b.e, ctx.start + ctx.d) - Math.max(b.s, ctx.start) : 0), 0) > ctx.d * 0.5;
  const top = split ? clamp(H * ((ctx.layout?.seam || 0.5)) - ch / 2, H * 0.3, H * SAFE.bottom - ch)
    : lowered(clamp(face ? face.bottom + H * 0.02 : H * 0.52, H * 0.4, H * SAFE.bottom - ch), H * SAFE.bottom - ch, C.pos);
  card.style.top = top + 'px';
  // the arrow towards the comment button (TikTok's right column), for the question only
  const arrow = C.kind === 'dm' ? null : el('div', L.root, { position: 'absolute', left: left + width + 12 + 'px', top: top + ch / 2 - 48 + 'px', fontSize: '84px', fontWeight: '900', color: '#FFFFFF', textShadow: '0 4px 20px rgba(0,0,0,.55)', zIndex: 10, fontFamily: '"Inter Tight", sans-serif' });
  if (arrow) arrow.textContent = '➜';
  return {
    sounds: [{ t: 0.06, s: 'pop' }],
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const out = ease.inCubic(seg(t, d - 0.2, d));
      const sp = spring(t - 0.02, 3, 0.5);
      card.style.opacity = String(clamp(seg(t, 0.02, 0.12)) * (1 - out));
      card.style.transform = `translateY(${(1 - Math.min(1, sp)) * 60}px) scale(${(0.86 + 0.14 * sp) * (1 - out * 0.1)})`;
      if (keySpan) keySpan.style.backgroundSize = '100%';
      chips.forEach((c, i) => {
        const s = spring(t - 0.35 - i * 0.12, 3.2, 0.55);
        c.style.opacity = String(clamp(seg(t, 0.35 + i * 0.12, 0.45 + i * 0.12)));
        c.style.transform = `scale(${0.8 + 0.2 * Math.min(1.05, s)})`;
      });
      if (foot) foot.style.opacity = String(clamp(seg(t, 0.4, 0.55)));
      if (arrow) {
        arrow.style.opacity = String(clamp(seg(t, 0.6, 0.75)) * (1 - out));
        arrow.style.transform = `translateX(${Math.sin(Math.max(0, t - 0.6) * 7) * 10}px)`;
      }
    },
  };
}

// "xmark": Ben's red X (Downloads/x-30465_1280.png, the same 12-point shape, #EB0000) slams onto the picture under the
// face for a "no", a myth, a number that's wrong (Ben, 2026-11-17, Julia Derndinger's clips). Overshoot in, small
// settle wobble, hold, quick shrink out. content.label: an optional word in a box under it.
export function xmark(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, D = disp(S);
  const L = layer(ctx);
  const size = 460, cx = W / 2, cy = stage.H * 0.4; // over the middle, like the TikTok "wrong" X: one beat, then gone
  const P = '0,243 243,0 640,396 1036,0 1280,243 883,640 1280,1036 1036,1280 640,883 243,1280 0,1036 396,640';
  const g = el('g', L.paint);
  el('polygon', g, {}, { points: P, fill: 'rgba(0,0,0,0.35)', transform: 'translate(22 26)' });
  el('polygon', g, {}, { points: P, fill: S.accent === '#51A051' ? '#EB0000' : S.accent });
  // the word under it: one box with its text, moving with the X (a band drawn on its own showed empty, like a censor bar)
  const label = (C.label || '').trim();
  const box = label ? el('div', L.root, { position: 'absolute', left: cx + 'px', top: (cy + size * 0.5 + 40) + 'px', transform: 'translate(-50%, 0)',
    background: S.band, color: S.onBand, fontFamily: `"${D.family}", sans-serif`, fontWeight: String(D.weight), letterSpacing: D.ls + 'em',
    fontSize: Math.round(84 * D.k) + 'px', lineHeight: '1.1', padding: '10px 26px 14px', borderRadius: '14px', whiteSpace: 'nowrap', zIndex: 10, transformOrigin: '50% 0' }) : null;
  if (box) box.textContent = label;
  return {
    sounds: [{ t: 0.04, s: 'buzzer' }], // lib/sfx.mjs: the "wrong" buzzer as it lands
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const sIn = spring(t, 2.6, 0.42), out = ease.inCubic(seg(t, d - 0.16, d));
      const s = Math.max(0, (0.2 + 0.8 * sIn) * (1 - out)) * size / 1280;
      const rot = -12 * (1 - clamp(t / 0.3)) + Math.sin(Math.max(0, t - 0.3) * 18) * 2.5 * Math.exp(-Math.max(0, t - 0.3) * 6);
      g.setAttribute('transform', `translate(${cx} ${cy}) rotate(${rot}) scale(${s}) translate(-640 -640)`);
      g.setAttribute('opacity', String(clamp(t / 0.06) * (1 - out)));
      if (box) {
        const b = spring(Math.max(0, t - 0.1), 3, 0.55);
        box.style.opacity = String(clamp((t - 0.1) / 0.08) * (1 - out));
        box.style.transform = `translate(-50%, 0) scale(${Math.max(0, (0.6 + 0.4 * b) * (1 - out * 0.3))})`;
      }
    },
  };
}

// "nametag": who is speaking, the calm way (Julia Editor, Ben 2026-11-18: the BTA "Athlete intro" looked like a sports
// card). A white card under the face, inside the For You safe zone: a round portrait from the clip itself (framed on the
// face, ring in the look's accent), the name in the display font, the role under it. The captions wait while it shows
// (shared/captions.mjs titleGaps).
export function nametag(ctx) {
  const { style: S, content: C, d } = ctx, W = stage.W, H = stage.H;
  const L = layer(ctx);
  const left = SAFE.left * W, width = safeWidth * W, disc = 180;
  const accent = S.accent === '#51A051' ? '#EB0000' : S.accent;
  const card = el('div', L.root, { position: 'absolute', left: left + 'px', width: width + 'px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '30px',
    padding: '30px 36px 30px 30px', background: '#FFFFFF', borderRadius: '36px', boxShadow: '0 18px 50px rgba(0,0,0,.28)', zIndex: 10, transformOrigin: '50% 100%' });
  const ph = ctx.assets.photo?.('image'), img = ph?.img || ctx.assets.image('image');
  let pic = null;
  if (img) {
    pic = el('canvas', card, { width: disc + 'px', height: disc + 'px', flex: `0 0 ${disc}px`, borderRadius: '50%', boxShadow: `0 0 0 6px #FFFFFF, 0 0 0 11px ${accent}` });
    pic.width = pic.height = disc * 2;
    const g = pic.getContext('2d'), iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1, f = ph?.face;
    // the face fills well over half the disc (Ben 2026-11-30: at half, Michael's face was small and the shelf behind him
    // took the eye); without a face box, the top middle of the picture
    const side = f ? Math.min(iw, ih, Math.max(f.w * iw, f.h * ih) * 1.55) : Math.min(iw, ih) * 0.6;
    const cx = f ? (f.x + f.w / 2) * iw : iw / 2, cy = f ? (f.y + f.h * 0.58) * ih : ih * 0.3;
    g.drawImage(img, clamp(cx - side / 2, 0, iw - side), clamp(cy - side / 2, 0, ih - side), side, side, 0, 0, disc * 2, disc * 2);
  }
  const text = el('div', card, { minWidth: '0', flex: '1' });
  const name = el('div', text, { fontFamily: `"${S.display.font}", sans-serif`, fontWeight: String(S.display.weight), letterSpacing: S.display.ls + 'em', fontSize: '72px', lineHeight: '1.02', color: '#0B0B0B' });
  name.textContent = C.name || 'Name';
  const bar = el('div', text, { width: '64px', height: '7px', borderRadius: '4px', background: accent, margin: '14px 0 12px', transformOrigin: '0 50%' });
  const role = el('div', text, { fontFamily: `"${S.body.font}", sans-serif`, fontWeight: '600', fontSize: '44px', lineHeight: '1.15', color: '#4A4A4F', whiteSpace: 'pre-line' });
  role.textContent = C.label || ''; // a testimonial's role has two lines: company, then e.g. "Teilnehmer 10. DFC"
  for (let fs = 72; fs > 44 && name.scrollWidth > name.clientWidth + 2; fs -= 2) name.style.fontSize = fs + 'px';
  // a testimonial's role may have three lines (Julia 2026-11-30: role + firm, what the firm does, the DFC line): each line
  // stays one line, the role text gets smaller instead of wrapping
  role.style.whiteSpace = 'pre';
  for (let fs = 44; fs > 30 && role.scrollWidth > role.clientWidth + 2; fs -= 2) role.style.fontSize = fs + 'px';
  if (role.scrollWidth > role.clientWidth + 2) role.style.whiteSpace = 'pre-line';
  // under the face (like the comment card), inside TikTok's safe zone
  const face = faceTools(ctx).avg, ch = card.offsetHeight || 210;
  card.style.top = lowered(clamp(face ? face.bottom + H * 0.02 : H * 0.52, H * 0.4, H * SAFE.bottom - ch), H * SAFE.bottom - ch, C.pos) + 'px';
  return {
    sounds: [{ t: 0.06, s: 'pop' }],
    frame(t) {
      L.root.style.display = t < 0 || t > d ? 'none' : '';
      const out = ease.inCubic(seg(t, d - 0.22, d)), sp = spring(t, 2.2, 0.62);
      card.style.opacity = String(clamp(t / 0.12) * (1 - out));
      card.style.transform = `translateY(${(1 - Math.min(1, sp)) * 70 + out * 30}px) scale(${0.92 + 0.08 * Math.min(1.02, sp)})`;
      if (pic) pic.style.transform = `scale(${Math.max(0, spring(t - 0.08, 2.6, 0.5))})`;
      bar.style.transform = `scaleX(${ease.outQuart(seg(t, 0.25, 0.6))})`;
      name.style.opacity = String(clamp((t - 0.1) / 0.15));
      role.style.opacity = String(clamp((t - 0.3) / 0.2));
    },
  };
}
