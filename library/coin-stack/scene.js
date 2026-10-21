// Coins rain into three growing stacks, each one landing with a springy thunk, while the amount counts up above them.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText } from '/engine/src/text.js';
import { Stroke, wave } from '/engine/src/paint.js';
import { cutaway, textWidth, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const CUR = /[€$£¥₹₩₽₺₿¢₪₫฿]/;

// "€10,000" / "$2.4M" / "10.000 €" -> prefix, number, decimals, separators, suffix
function parseAmount(s) {
  const m = s.match(/^(.*?)(\d(?:[\d.,' ]*\d)?)(.*)$/);
  if (!m) return null;
  const [, pre, num, post] = m;
  const has = c => num.includes(c);
  let group = '', point = '.';
  if (has(',') && has('.')) { point = num.lastIndexOf(',') > num.lastIndexOf('.') ? ',' : '.'; group = point === ',' ? '.' : ','; }
  else for (const c of [',', '.']) {
    if (!has(c)) continue;
    const parts = num.split(c);
    if (parts.length > 2 || parts[parts.length - 1].length === 3) group = c; else point = c;
  }
  if (!group && /[' ]/.test(num)) group = num.match(/[' ]/)[0];
  const clean = num.split(group || '\u0000').join('').replace(point, '.').replace(/[' ]/g, '');
  const n = parseFloat(clean);
  if (!isFinite(n)) return null;
  const dec = clean.includes('.') ? clean.split('.')[1].length : 0;
  const fmt = v => {
    const [i, f] = v.toFixed(dec).split('.');
    const ig = group ? i.replace(/\B(?=(\d{3})+(?!\d))/g, group) : i;
    return pre + ig + (f ? point + f : '') + post;
  };
  return { n, fmt };
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const land = W > H * 1.5;
  const half = !land && H < W * 1.3; // one half of a stacked clip: number on top, stacks below, both scaled to the short side
  const shell = cutaway(ctx);
  const SH = Math.min(H, ctx.region?.safeH || H * 0.86); // keep text and stacks above TikTok's own overlay
  const raw = (ctx.content.value || '').trim() || '€10,000';
  const amt = parseAmount(raw);
  const sym = (raw.match(CUR) || ['€'])[0];
  const labelText = (ctx.content.label ?? 'saved in year one').trim();

  // ---------- timing: three columns rain in parallel, the tallest one gets the last word ----------
  const kd = clamp((d - 1.8) / 1.0);
  const counts = [Math.round(lerp(4, 5, kd)), Math.round(lerp(6, 8, kd)), Math.round(lerp(9, 12, kd))];
  const hold = clamp(d * 0.27, 0.6, 0.9);
  const L0 = 0.36, gap = 0.1, Lend = d - 0.22 - hold;
  const iv = (Lend - L0 - 0.1 - gap) / (counts[2] - 1);
  const fall = clamp(iv * 2.4, 0.22, 0.3);

  // ---------- coin geometry: lathe body (bevelled rim + reeded edge) and two embossed face discs ----------
  const R = 1, T = 0.27, h = T / 2, rec = 0.03, fieldR = 0.79, b = 0.075;
  // one quarter of the profile, from the recessed field out over the rim and round the bevel
  const q = [[fieldR, h - rec], [fieldR + 0.012, h - rec * 0.35], [fieldR + 0.035, h], [R - b, h]];
  for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 - (i / 6) * Math.PI / 2; q.push([R - b + b * Math.cos(a), h - b + b * Math.sin(a)]); }
  // bottom-inner -> outward -> up the edge -> inward over the top (keeps normals pointing out)
  const prof = [...q.map(([x, y]) => new THREE.Vector2(x, -y)), ...q.slice().reverse().map(([x, y]) => new THREE.Vector2(x, y))];
  const body = new THREE.LatheGeometry(prof, 112);
  const vEdge = [(q.length - 1) / (prof.length - 1), q.length / (prof.length - 1)];

  const canvasTex = (w, hh, draw, color = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = hh;
    draw(c.getContext('2d'), w, hh);
    const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  // reeding: fine vertical ridges only on the edge band
  const reed = canvasTex(1024, 64, (g, w, hh) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, hh);
    const y0 = (1 - vEdge[1]) * hh, y1 = (1 - vEdge[0]) * hh;
    for (let i = 0; i < 128; i++) { g.fillStyle = '#fff'; g.fillRect(i * 8 + 1, y0, 4, y1 - y0); }
  }, false);
  reed.wrapS = THREE.RepeatWrapping;

  // face: currency symbol in relief, a beaded ring, a lathe-turned field
  const N = 1024, C = N / 2;
  const glyph = (g, fill) => {
    let fs = 640; g.font = `${S.display.weight} ${fs}px "${S.display.font}"`;
    let m = g.measureText(sym);
    const gh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || fs * 0.7, gw = m.width || fs * 0.6;
    fs *= Math.min(500 / gh, 560 / gw); g.font = `${S.display.weight} ${fs}px "${S.display.font}"`;
    m = g.measureText(sym);
    // centre the ink, not the advance box
    g.fillStyle = fill; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(sym, C + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, C + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  };
  const beads = (g, fill, r = 9) => {
    g.fillStyle = fill;
    for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; g.beginPath(); g.arc(C + Math.cos(a) * 452, C + Math.sin(a) * 452, r, 0, Math.PI * 2); g.fill(); }
  };
  const faceMap = canvasTex(N, N, g => {
    g.fillStyle = '#b9b9b9'; g.fillRect(0, 0, N, N);
    beads(g, '#ffffff'); glyph(g, '#ffffff');
  });
  const faceBump = canvasTex(N, N, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.filter = 'blur(5px)'; beads(g, '#fff', 10); glyph(g, '#fff'); g.filter = 'none';
  }, false);
  const faceRough = canvasTex(N, N, g => {
    for (let r = 512; r > 0; r -= 3) { const v = 120 + ((r * 7919) % 23) * 2; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2); g.fill(); }
    beads(g, 'rgb(45,45,45)'); glyph(g, 'rgb(40,40,40)');
  }, false);

  const tint = new THREE.Color(S.accent);
  const rimMat = new THREE.MeshPhysicalMaterial({ color: tint, metalness: 1, roughness: 0.2, bumpMap: reed, bumpScale: 1.2, clearcoat: 0.3, clearcoatRoughness: 0.2 });
  const faceMat = new THREE.MeshPhysicalMaterial({ color: tint, map: faceMap, metalness: 1, roughness: 1, roughnessMap: faceRough, bumpMap: faceBump, bumpScale: 3, clearcoat: 0.3, clearcoatRoughness: 0.2 });
  const disc = new THREE.CircleGeometry(fieldR + 0.004, 96);

  // ---------- renderer ----------
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 24 });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 1.05;
  const cam = new THREE.PerspectiveCamera(24, W / H, 0.5, 200);
  const key = new THREE.DirectionalLight(0xffffff, 2.8); key.position.set(-3.5, 14, 6); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(6, 5, -8); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // a soft pool of light under the stacks so they sit on something in every look
  const poolTex = canvasTex(256, 256, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 6.5), new THREE.MeshBasicMaterial({ map: poolTex, color: S.ink, transparent: true, opacity: 0.07, depthWrite: false, toneMapped: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.002; pool.renderOrder = -1; scene.add(pool);

  // ---------- coins: deterministic per-coin timing ----------
  const SP = 2.2;
  const colX = [-SP, 0, SP], colZ = [0.35, 0, -0.35];
  const az1 = 0.1; // where the orbit ends: top coins face this way
  const coins = [];
  counts.forEach((n, c) => {
    for (let j = 0; j < n; j++) {
      const s = c * 97 + j * 13 + 1, last = j === n - 1;
      const g = new THREE.Group(); g.rotation.order = 'XZY';
      const mb = new THREE.Mesh(body, rimMat), mt = new THREE.Mesh(disc, faceMat), mbo = new THREE.Mesh(disc, faceMat);
      mt.rotation.x = -Math.PI / 2; mt.position.y = h - rec; mbo.rotation.x = Math.PI / 2; mbo.position.y = -(h - rec);
      for (const m of [mb, mt, mbo]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
      scene.add(g);
      let L = L0 + c * 0.05 + j * iv + (rand(s) - 0.5) * iv * 0.3;
      if (c === 2 && last) L += gap;
      coins.push({
        g, c, j, L, last,
        ox: (rand(s + 1) - 0.5) * 0.08, oz: (rand(s + 2) - 0.5) * 0.08,
        ry: last ? az1 + (rand(s + 3) - 0.5) * 0.3 : rand(s + 3) * Math.PI * 2,
        flips: (0.6 + rand(s + 4) * 0.7) * (rand(s + 5) > 0.5 ? 1 : -1),
        dx: (rand(s + 6) - 0.5) * 0.9, dz: (rand(s + 7) - 0.5) * 0.6, roll: (rand(s + 8) - 0.5) * 1.4,
        m0: (last ? 0.16 : 0.1) + rand(s + 9) * 0.04, phi0: rand(s + 10) * Math.PI * 2,
        decay: last ? 5.5 : 13, kick: c === 2 && last ? 0.075 : last ? 0.05 : 0.035,
      });
    }
  });
  const byCol = [0, 1, 2].map(c => coins.filter(k => k.c === c));
  const Lfin = byCol[2][byCol[2].length - 1].L;
  const total = coins.length;
  const Hf = 14;

  // stack compression: every landing sends a damped ripple through its column
  const squash = (c, t) => {
    let s = 0;
    for (const k of byCol[c]) {
      const dt = t - k.L; if (dt <= 0) continue;
      s += k.kick * Math.exp(-dt * 13) * Math.sin(dt * 2 * Math.PI * 6.5);
    }
    return 1 - s;
  };
  // the landed coin rocks on its rim and precesses down flat (Euler's disk), damped once it's buried
  const wob = (k, t) => {
    const dt = t - k.L;
    let m = k.m0 * Math.exp(-Math.max(0, dt) * k.decay);
    const next = byCol[k.c][k.j + 1];
    if (next && t > next.L) m *= Math.exp(-(t - next.L) * 40);
    const phi = k.phi0 + Math.max(0, dt) * 26;
    return { x: m * Math.cos(phi), z: m * Math.sin(phi), lift: R * Math.sin(m) * 0.9 };
  };

  // ---------- type ----------
  const fam = S.display.font, wgt = S.display.weight, ls = (S.display.ls || 0);
  const digitW = sz => Math.max(...'0123456789'.split('').map(c => textWidth(c, sz, fam, wgt)));
  const strW = (s, sz) => [...s].reduce((a, ch) => a + (/\d/.test(ch) ? digitW(sz) : textWidth(ch, sz, fam, wgt)) + ls * sz, -ls * sz);
  let fs = (land ? 150 : 250) * (S.display.scale || 1);
  if (half) fs = Math.min(fs, SH * 0.22);
  fs = Math.min(fs, fs * (land ? W * 0.4 : Math.min(920, W - 160)) / strW(raw, fs));
  const DW = digitW(fs), charW = {};
  for (const ch of new Set(raw + '0123456789,.-')) charW[ch] = /\d/.test(ch) ? DW : textWidth(ch, fs, fam, wgt);
  const mc = document.createElement('canvas').getContext('2d'); mc.font = `${wgt} ${fs}px "${fam}"`;
  const fm = mc.measureText('0');
  const base = (fs - (fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent)) / 2 + fm.fontBoundingBoxAscent;
  const capH = fm.actualBoundingBoxAscent;
  const NX = land ? W * 0.26 : W / 2, NY = land ? H * 0.44 : half ? SH * 0.07 + capH / 2 : H * 0.26;
  const numBox = el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', zIndex: 20, pointerEvents: 'none' });
  const spans = [];
  const span = i => {
    while (spans.length <= i) spans.push(el('span', numBox, { position: 'absolute', left: '0', top: '0', whiteSpace: 'pre', lineHeight: '1', fontFamily: `"${fam}"`, fontWeight: wgt, fontSize: fs + 'px', color: S.ink, textAlign: 'center' }));
    return spans[i];
  };
  const setNumber = str => {
    const ws = [...str].map(ch => charW[ch] ?? (charW[ch] = textWidth(ch, fs, fam, wgt)));
    const wTot = ws.reduce((a, w) => a + w + ls * fs, -ls * fs);
    let x = -wTot / 2, i = 0;
    for (const ch of str) {
      const s = span(i), st = s.style;
      if (s.textContent !== ch) { s.textContent = ch; st.color = CUR.test(ch) ? S.accent : S.ink; }
      st.display = ''; st.width = ws[i] + 'px';
      st.transform = `translate(${x}px, ${-base + capH / 2}px)`;
      x += ws[i] + ls * fs; i++;
    }
    for (; i < spans.length; i++) spans[i].style.display = 'none';
    return wTot;
  };
  const finalW = strW(raw, fs);
  const ulY = NY + capH / 2 + fs * 0.2;
  const ul = new Stroke(shell.paint, wave(NX - finalW / 2 + 8, ulY + 4, NX + finalW / 2 - 8, ulY - 4, { amp: 7, waves: 1.2 }), { width: Math.max(14, fs * 0.07), color: S.paint, taperOut: 0.3 });
  let lsz = 60; const lw = textWidth(labelText, lsz, S.body.font, S.body.weight);
  if (lw > (land ? W * 0.4 : 900)) lsz = Math.max(44, lsz * (land ? W * 0.4 : 900) / lw);
  const label = labelText ? new KineticText(shell.panel, [{ at: 0, text: labelText, dur: 0.5 }], {
    family: S.body.font, weight: S.body.weight, size: lsz, ls: S.body.ls, color: S.muted, x: NX, y: ulY + fs * 0.16 + lsz * 0.9, z: 20, stagger: 0.012 }) : null;

  // ---------- camera framing: stacks fill the lower part of the frame (right half in landscape) ----------
  const tallest = counts[2] * T;
  // half: the stacks fill the band between the label and the safe line
  const bandTop = ulY + fs * 0.16 + lsz * 1.5 + SH * 0.03, bandH = SH * 0.96 - bandTop;
  const cx = land ? W * 0.72 : W / 2;
  const ppu = land ? Math.min(W * 0.4 / 6.4, H * 0.6 / (tallest + 1.6)) : Math.min(Math.min(930, W - 150) / 6.4, half ? bandH / (tallest + 1.1) : H * 0.42 / (tallest + 1.6));
  const cy = land ? H * 0.56 : half ? bandTop + (tallest * 0.58 + 0.45) * ppu : H * 0.7;
  const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const D0 = H / (2 * tanV * ppu);
  cam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
  const aim = new THREE.Vector3(0, tallest * 0.42, 0);

  return {
    sounds: [{ t: (L0 + Lfin) / 2, s: 'coins' }, { t: Lfin, s: 'money-drop' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      // slow orbit + gentle push, a small dip when the last coin hits
      const p = 0.5 - 0.5 * Math.cos(Math.PI * clamp(t / d));
      const az = lerp(-0.36, az1, p), el_ = lerp(0.44, 0.36, p);
      const fdt = t - Lfin, thud = fdt > 0 ? Math.exp(-fdt * 9) * Math.sin(fdt * 2 * Math.PI * 4) * 0.06 : 0;
      const D = D0 * lerp(1.05, 0.97, p);
      cam.position.set(Math.sin(az) * Math.cos(el_) * D, aim.y + Math.sin(el_) * D + thud, Math.cos(az) * Math.cos(el_) * D);
      cam.lookAt(aim.x, aim.y + thud, aim.z);

      const sq = [0, 1, 2].map(c => squash(c, t));
      let landed = 0;
      for (const k of coins) {
        const u = (k.L - t) / fall; // 1 at spawn, 0 at impact
        const g = k.g;
        if (u > 1) { g.visible = false; continue; }
        g.visible = true;
        const s = sq[k.c], w = wob(k, t);
        const yRest = (k.j + 0.5) * T * s;
        g.scale.set(1 + (1 - s) * 0.6, s, 1 + (1 - s) * 0.6);
        if (u > 0) {
          // falling: gravity-ish drop, drift and tumble all converge on the resting pose
          const fu = Math.pow(u, 1.8);
          g.position.set(colX[k.c] + k.ox + k.dx * u * u, yRest + w.lift + Hf * fu, colZ[k.c] + k.oz + k.dz * u * u);
          g.rotation.set(w.x + k.flips * Math.PI * 2 * u, k.ry + k.roll * u, w.z + k.roll * 0.5 * u);
        } else {
          g.position.set(colX[k.c] + k.ox, yRest + w.lift, colZ[k.c] + k.oz);
          g.rotation.set(w.x, k.ry, w.z);
        }
        landed += ease.outCubic(seg(t, k.L, k.L + 0.12));
      }

      // the count rides the landings; the very end is the amount exactly as written
      const enter = ease.outQuart(seg(t, 0.22, 0.6));
      const done = landed >= total - 1e-4;
      const str = !amt || done ? raw : amt.fmt(amt.n * landed / total);
      setNumber(str);
      const pdt = t - Lfin, pop = pdt > 0 ? Math.exp(-pdt * 6) * Math.sin(pdt * 2 * Math.PI * 2.2) * 0.09 : 0;
      const ns = numBox.style;
      ns.opacity = clamp(enter * 1.4);
      ns.filter = enter < 0.98 ? `blur(${(1 - enter) * 14}px)` : 'none';
      ns.transform = `translate(${NX}px, ${NY + (1 - enter) * 90}px) scale(${(0.9 + 0.1 * enter) * (1 + pop)})`;
      ul.draw(ease.inOutCubic(seg(t, Lfin + 0.04, Lfin + 0.34)));
      label?.frame(t - 0.42);
      renderer.render(scene, cam);
    },
    dispose() {
      renderer.dispose(); renderer.forceContextLoss(); pm.dispose();
      for (const x of [body, disc, reed, faceMap, faceBump, faceRough, rimMat, faceMat, poolTex, pool.geometry, pool.material, floor.geometry, floor.material]) x.dispose();
    },
  };
}
