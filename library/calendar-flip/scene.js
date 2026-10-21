// Desk calendar: pages whip over the wire binding and slap down faster and faster, counting up;
// the last one lands with a thud, showing the target in accent with the label rising under it.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const ordinal = x => { const s = ['th', 'st', 'nd', 'rd'], v = Math.abs(x) % 100; return s[(v - 20) % 10] || s[v] || s[0]; };

// what the n pages before the last one show: a count up to a number, a run of years, the days or
// months that lead to a day or month, or else a countdown
function lead(target, n) {
  const up = target.toUpperCase();
  const cased = s => target === up ? s : target === target.toLowerCase() ? s.toLowerCase() : s[0] + s.slice(1).toLowerCase();
  for (const list of [DAYS, MONTHS]) {
    const i = list.findIndex(w => w === up || (up.length >= 3 && w.startsWith(up)));
    if (i < 0) continue;
    const short = up !== list[i] ? up.length : 0;
    return Array.from({ length: n }, (_, k) => {
      const w = list[(i - n + k + list.length * 9) % list.length];
      return cased(short ? w.slice(0, short) : w);
    });
  }
  const m = target.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/);
  if (m) {
    const [, pre, num, post] = m;
    const v = parseFloat(num.replace(/,/g, '')), dec = (num.split('.')[1] || '').length, comma = num.includes(',');
    const ord = /^(st|nd|rd|th)/i.test(post);
    const fmt = x => {
      const s = comma ? x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : x.toFixed(dec);
      const tail = ord ? (post[0] === post[0].toUpperCase() ? ordinal(x).toUpperCase() : ordinal(x)) + post.slice(2) : post;
      return pre + s + tail;
    };
    let vals;
    if (!dec && !comma && v >= 1900 && v <= 2100) vals = Array.from({ length: n }, (_, k) => v - n + k);
    else if (!dec && v >= 1 && v <= n + 1) vals = Array.from({ length: v - 1 || 1 }, (_, k) => (v > 1 ? k + 1 : 0));
    else if (!dec && v < 1) vals = Array.from({ length: n }, (_, k) => n - k);
    else {
      // ease toward the target in round steps, strictly rising, never reaching it
      const step = dec ? Math.pow(10, -dec) : v > 400 ? Math.pow(10, Math.floor(Math.log10(v)) - 1) : 1;
      const lo = dec ? 0 : v > 400 ? step : 1;
      vals = Array.from({ length: n }, (_, k) => Math.round((lo + (v - lo) * (1 - Math.pow(1 - k / n, 2))) / step) * step);
      for (let k = n - 1; k >= 0; k--) vals[k] = Math.min(vals[k], (k === n - 1 ? v : vals[k + 1]) - step);
      vals = vals.filter(x => x >= lo - step * 0.01);
    }
    return vals.map(fmt);
  }
  return Array.from({ length: n }, (_, k) => String(n - k));
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const target = String(ctx.content.text || '').trim().slice(0, 14) || '30';
  const label = String(ctx.content.label || '').trim().slice(0, 40);
  const mix = (a, b, p) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), p).getHexString();

  // a soft pool of light behind the calendar: dark looks glow in the middle, light looks darken at the edges
  const bgc = new THREE.Color(S.bg), dark = 0.2126 * bgc.r + 0.7152 * bgc.g + 0.0722 * bgc.b < 0.3;
  const [c0, c1] = dark ? [mix(S.bg, S.ink, 0.09), S.bg] : [S.bg, mix(S.bg, S.ink, 0.08)];
  el('div', shell.panel, { position: 'absolute', inset: '0', background: `radial-gradient(ellipse 80% 52% at 50% 47%, ${c0} 0%, ${c0} 25%, ${c1} 100%)` });
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  // framed for 1080 × 1920; on a squatter stage narrow the lens so the calendar keeps its size against min(W, 0.68 H)
  const fit = Math.min(W, H * 0.68) / 1080, zoom = fit / (H / 1920);
  // on a short stage lift the calendar so it sits centred above TikTok's caption overlay
  const safeH = (ctx.region && ctx.region.safeH) || H * 0.86, lift = Math.max(0, H / 2 - safeH * 0.58);
  const cam = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(13 * Math.PI / 180) / zoom) * 180 / Math.PI, W / H, 0.1, 100);
  if (lift) cam.setViewOffset(W, H, 0, lift, W, H);
  const key = new THREE.DirectionalLight(0xffffff, 1.25); key.position.set(-5, 11, 9); key.castShadow = true;
  key.target.position.set(0, 2.4, 0); scene.add(key.target);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 40 });
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // ---- the stand: a soft triangular block leaning back, pages on its front slope
  const PW = 4.2, PH = 4.6;          // page size
  const A = 0.31;                    // lean of each slope (18°)
  const R = 0.3, S0 = 0.17;          // wire loop radius; page top edge, measured from the hinge
  const PAD = 0.05, DZ = 0.008;      // pad thickness under the pages, gap between sheets
  const bev = 0.035, zf = -(PAD + 0.006) - bev;
  const Lb = S0 + PH + 0.32;
  const fy = -Lb * Math.cos(A) + zf * Math.sin(A), fz = Lb * Math.sin(A) + zf * Math.cos(A);
  const shape = new THREE.Shape();
  shape.moveTo(-fz, fy); shape.lineTo(0, zf / Math.sin(A)); shape.lineTo(fz, fy); shape.closePath();
  const SWD = PW + 0.34;
  const sg = new THREE.ExtrudeGeometry(shape, { depth: SWD, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 4 });
  sg.rotateY(Math.PI / 2); sg.translate(-SWD / 2, 0, 0);
  const standMat = new THREE.MeshPhysicalMaterial({ color: S.ink, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const cal = new THREE.Group(); scene.add(cal);
  const hinge = new THREE.Group(); hinge.position.y = bev - fy; cal.add(hinge);
  const stand = new THREE.Mesh(sg, standMat); stand.castShadow = stand.receiveShadow = true; hinge.add(stand);
  const front = new THREE.Group(); front.rotation.x = -A; hinge.add(front);

  // twin-loop wire binding
  const metal = new THREE.MeshStandardMaterial({ color: S.muted, metalness: 1, roughness: 0.26 });
  const loopG = new THREE.TorusGeometry(R, 0.026, 10, 56); loopG.rotateY(Math.PI / 2);
  const NP = 10, xs = Array.from({ length: NP }, (_, i) => (i - (NP - 1) / 2) * (PW - 0.56) / (NP - 1));
  for (const x of xs) for (const o of [-0.042, 0.042]) {
    const m = new THREE.Mesh(loopG, metal); m.position.set(x + o, 0, 0.02); m.castShadow = true; front.add(m);
  }

  // the pad of sheets still bound under the top page
  const edge = mix(S.bg, S.ink, 0.14);
  const padTop = R + 0.1;
  const pad = new THREE.Mesh(new THREE.BoxGeometry(PW, S0 + PH - padTop, PAD), new THREE.MeshStandardMaterial({ color: edge, roughness: 0.9 }));
  pad.position.set(0, -(padTop + S0 + PH) / 2, -PAD / 2); pad.castShadow = pad.receiveShadow = true; front.add(pad);

  // ---- page artwork
  const TW = 1024, TH = Math.round(TW * PH / PW);
  const holeY = (R - S0) / PH * TH, perfY = holeY + 44;
  const tx = x => (x / PW + 0.5) * TW;
  const sheet = (g, fill) => {
    g.clearRect(0, 0, TW, TH);
    g.fillStyle = fill; g.beginPath(); g.roundRect(0, 0, TW, TH, [6, 6, 18, 18]); g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (const x of xs) { g.beginPath(); g.roundRect(tx(x) - 24, holeY - 12, 48, 24, 10); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  };
  const dfont = s => `${S.display.weight} ${s}px "${S.display.font}"`, bfont = s => `${S.body.weight} ${s}px "${S.body.font}"`;
  const mc = document.createElement('canvas').getContext('2d');
  const numSize = str => {
    mc.font = dfont(100); mc.letterSpacing = S.display.ls * 100 + 'px';
    return Math.min(600 * (S.display.scale || 1), 100 * 860 / Math.max(1, mc.measureText(str).width));
  };
  // label: one line if it fits at 72, else two balanced lines; bigger on the page when the calendar renders smaller
  const LK = clamp(1 / fit, 1, 1.6);
  const LS = (() => {
    if (!label) return null;
    mc.letterSpacing = '0px';
    const wOf = (s, z) => { mc.font = bfont(z); return mc.measureText(s).width * (1 + 0); };
    for (let z = Math.round(92 * LK); z >= 60 * LK; z -= 4) if (wOf(label, z) <= 860) return { size: z, lines: [label] };
    const words = label.split(' ');
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const w = Math.max(wOf(l[0], 60), wOf(l[1], 60));
      if (!best || w < best.w) best = { w, l };
    }
    const lines = best ? best.l : [label];
    const size = Math.max(48, Math.min(68 * LK, 60 * 860 / Math.max(...lines.map(l => wOf(l, 60)))));
    return { size, lines };
  })();
  const labelH = LS ? LS.size * (0.78 + (LS.lines.length - 1) * 1.15) + 74 : 0;
  const drawPage = (g, str, color, lp) => {
    sheet(g, S.bg);
    // tear-off perforation
    g.fillStyle = mix(S.bg, S.ink, 0.2);
    for (let x = 26; x < TW - 30; x += 24) g.fillRect(x, perfY, 12, 3);
    const z = numSize(str);
    g.font = dfont(z); g.letterSpacing = S.display.ls * z + 'px';
    const m = g.measureText(str), cap = m.actualBoundingBoxAscent;
    const top = perfY + 24, bot = TH - 34;
    const base = (top + bot) / 2 - (cap + labelH) / 2 + cap;
    g.fillStyle = color; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillText(str, TW / 2 - (m.width - S.display.ls * z) / 2, base);
    if (!LS || lp <= 0) return;
    // label rises out of a mask line under the number
    g.letterSpacing = S.body.ls * LS.size + 'px'; g.font = bfont(LS.size); g.textAlign = 'center';
    LS.lines.forEach((ln, i) => {
      const q = ease.outCubic(clamp(lp * 1.25 - i * 0.25)), y = base + 74 + LS.size * 0.78 + i * LS.size * 1.15;
      g.save(); g.beginPath(); g.rect(0, y - LS.size * 1.05, TW, LS.size * 1.4); g.clip();
      g.fillStyle = S.ink; g.fillText(ln, TW / 2, y + (1 - q) * LS.size * 1.2);
      g.restore();
    });
  };

  // ---- the sheets: page 0 is already up, the rest whip over the top one by one
  const n = Math.round(clamp(4 + (d - 1.6) * 3.2, 4, 9));
  const texts = [...lead(target, n), target];
  // the back of a sheet: plain paper with its own number faintly showing through
  const backTex = str => {
    const c = document.createElement('canvas'); c.width = TW / 2; c.height = TH / 2;
    const g = c.getContext('2d'); g.scale(0.5, 0.5);
    sheet(g, mix(S.bg, S.ink, 0.05));
    const z = numSize(str);
    g.font = dfont(z); g.letterSpacing = S.display.ls * z + 'px';
    const m = g.measureText(str), cap = m.actualBoundingBoxAscent, base = (perfY + 24 + TH - 34) / 2 - (cap + labelH) / 2 + cap;
    g.globalAlpha = 0.04; g.fillStyle = S.ink;
    g.fillText(str, TW / 2 - (m.width - S.display.ls * z) / 2, base);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const SEG = 24;
  const pageGeo = () => {
    const g = new THREE.BufferGeometry(), uv = [], idx = [];
    for (let j = 0; j <= SEG; j++) uv.push(0, 1 - j / SEG, 1, 1 - j / SEG);
    for (let j = 0; j < SEG; j++) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  };
  // bend a sheet: hinge angle phi (0 = flat on the pad, π = straight up), the free end trailing by lag
  const bend = (geo, phi, lag) => {
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, ds = PH / SEG;
    let y = -Math.cos(phi) * S0, z = Math.sin(phi) * S0;
    for (let j = 0; j <= SEG; j++) {
      const a = phi + lag * Math.pow(j / SEG, 1.6), o = j * 6;
      P[o] = -PW / 2; P[o + 3] = PW / 2; P[o + 1] = P[o + 4] = y; P[o + 2] = P[o + 5] = z;
      N[o] = N[o + 3] = 0; N[o + 1] = N[o + 4] = Math.sin(a); N[o + 2] = N[o + 5] = Math.cos(a);
      const am = phi + lag * Math.pow((j + 0.5) / SEG, 1.6);
      y -= Math.cos(am) * ds; z += Math.sin(am) * ds;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    geo.computeBoundingSphere();
  };
  const PAPER = new THREE.Color(0.53, 0.53, 0.53);
  const pages = texts.map((str, i) => {
    const c = document.createElement('canvas'); c.width = TW; c.height = TH;
    const g = c.getContext('2d'), last = i === texts.length - 1;
    drawPage(g, str, last ? S.accent : S.ink, 0);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const geo = pageGeo();
    const pivot = new THREE.Group(); pivot.position.z = 0.003 + i * DZ; front.add(pivot);
    // paper skips tone mapping and is dimmed to cancel the lighting, so the accent prints true at rest
    const fm = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: tex, color: PAPER, alphaTest: 0.5, roughness: 0.8, specularIntensity: 0.25, toneMapped: false }));
    const back = backTex(str);
    const bm = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: back, color: PAPER, alphaTest: 0.5, roughness: 0.9, specularIntensity: 0.25, side: THREE.BackSide, toneMapped: false }));
    for (const m of [fm, bm]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; pivot.add(m); }
    bend(geo, 0, 0);
    return { pivot, geo, g, tex, back, str, last, drawn: 0 };
  });

  // ---- timing: flips accelerate, a beat, then the last page slams down
  const hold = Math.max(0.6, 0.36 * d), LAND = d - 0.24 - hold, F0 = 0.18, WN = LAND - F0;
  const nf = pages.length - 1;
  const flips = pages.slice(1).map((p, k) => {
    if (p.last) return { p, land: LAND, dur: WN * 0.42, pow: 2.3, kick: 1 };
    const x = nf > 2 ? k / (nf - 2) : 0;
    return { p, land: F0 + WN * (0.34 + 0.44 * (1 - Math.pow(1 - x, 1.7))), dur: WN * lerp(0.34, 0.2, x), pow: 1.5, kick: 0.22 };
  });
  // from resting on the back slope, accelerating all the way over the top into the slap
  const PHI0 = 2 * Math.PI - 2 * A - 0.12;
  const angle = (f, u) => u <= 0 ? PHI0 : u >= 1 ? 0 : PHI0 * (1 - Math.pow(u, f.pow));
  const LAG = 0.022, LAGMAX = 0.62;
  const lagAt = (f, u) => clamp((angle(f, u - 0.01) - angle(f, u + 0.01)) / (0.02 * f.dur) * LAG, 0, LAGMAX);
  for (const f of flips) f.lagLand = lagAt(f, 0.995);
  const final = pages[pages.length - 1];

  return {
    sounds: [{ t: Math.max(0.3, flips[0].land), s: 'page' }, { t: LAND, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const out = ease.inCubic(seg(t, d - 0.32, d));
      // rise in on a spring, swing toward the lens, square up a little after the thud
      const rise = spring(t - 0.02, 1.6, 0.6);
      const thud = ease.outQuart(seg(t, LAND - 0.02, LAND + 0.5));
      cal.position.set(0, (1 - rise) * -7.5, 0);
      cal.rotation.set(0, lerp(-0.95, -0.34, ease.outCubic(seg(t, 0, 0.75))) + 0.12 * thud + 0.05 * ease.inOutCubic(seg(t, LAND, d)), 0);
      // every landing knocks the block: it rocks back and squashes, the last one hardest
      let rock = 0, sq = 0;
      for (const f of flips) {
        const dt = t - f.land;
        if (dt <= 0) continue;
        rock += f.kick * Math.exp(-dt * 9) * Math.sin(dt * 2 * Math.PI * 4.2);
        sq += f.kick * Math.exp(-dt * 13) * Math.cos(dt * 2 * Math.PI * 5.5);
      }
      cal.rotation.x = -0.028 * rock;
      cal.scale.set(1 + 0.018 * sq, 1 - 0.035 * sq, 1 + 0.018 * sq).multiplyScalar(1 - 0.08 * out);

      for (const f of flips) {
        const u = (t - (f.land - f.dur)) / f.dur, dt = t - f.land;
        f.p.pivot.visible = u > 0;
        if (u <= 0) continue;
        if (u < 1) bend(f.p.geo, angle(f, u), lagAt(f, u));
        else {
          // the hinge side lands first, the free end slaps down after it and rebounds a touch
          const lift = f.kick * 0.05 * Math.exp(-dt * 12) * Math.abs(Math.sin(dt * 2 * Math.PI * 3.5));
          bend(f.p.geo, lift, f.lagLand * Math.exp(-dt * 16) * Math.abs(Math.cos(dt * 2 * Math.PI * 5)));
        }
      }
      // pages buried two deep never show again
      const landed = flips.filter(f => t >= f.land).length;
      pages.forEach((p, i) => { if (i < landed - 1) p.pivot.visible = false; });

      const lp = seg(t, LAND + 0.06, LAND + 0.46), k = Math.round(lp * 48);
      if (k !== final.drawn) { drawPage(final.g, final.str, S.accent, k / 48); final.tex.needsUpdate = true; final.drawn = k; }

      // slow push-in, then a punch on the thud
      const dist = lerp(27.5, 25.6, ease.inOutCubic(seg(t, 0, LAND))) - 3.1 * thud;
      const ty = 3.05 - 0.5 * thud, el9 = 0.15;
      cam.position.set(0, ty + Math.sin(el9) * dist, Math.cos(el9) * dist);
      cam.lookAt(0, ty, 0);
      renderer.render(scene, cam);
    },
    dispose() {
      renderer.dispose(); renderer.forceContextLoss(); pm.dispose();
      pages.forEach(p => { p.tex.dispose(); p.back.dispose(); p.geo.dispose(); });
    },
  };
}
