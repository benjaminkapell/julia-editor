// An isometric staircase builds itself out of the floor; a ball hops up each step as it lands, then a flag plants on top.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const rgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, p) => '#' + rgb(a).map((v, i) => Math.round(lerp(v, rgb(b)[i], p)).toString(16).padStart(2, '0')).join('');
const lum = h => {
  const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  // half-screen stage (wide and short): wider, shallower steps so the staircase fills the width and the labels stay big
  const half = H < W * 1.3;
  const SAFE = Math.min(H, (ctx.region && ctx.region.safeH) || H);
  const shell = cutaway(ctx);
  let items = ctx.content.items;
  if (typeof items === 'string') items = items.split('\n');
  items = (items || []).map(s => String(s).trim()).filter(Boolean).slice(0, 4);
  const steps = items.length >= 2 ? items : items.length === 1 ? ['Start', items[0]] : ['Idea', 'MVP', 'Users', 'Scale'];
  const N = steps.length;

  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  // stair dimensions (world units): width across, tread depth, rise per step
  const SW = half ? 3.9 : 2.4, D = half ? 0.52 : 0.76, RISE = half ? 0.6 : 0.9, GAP = 0.03, BALL = 0.19;
  const Z0 = (N * (D + GAP) - GAP) / 2;
  const zf = i => Z0 - i * (D + GAP);   // front face of step i
  const zc = i => zf(i) - D / 2;        // middle of its tread
  const top = i => (i + 1) * RISE;
  const BX = SW / 2 - 0.55;             // the ball travels up the right-hand side

  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-3, 7, 6); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 30 });
  scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // labels: one type size for every step, the largest that fits the longest word
  const PPU = 420, LW = SW - 0.16, LH = RISE - 0.1, PAD = 0.16;
  const dsc = S.display.scale || 1;
  const fontAt = sz => `${S.display.weight} ${sz}px "${S.display.font}"`;
  const mc = document.createElement('canvas').getContext('2d');
  let fs = LH * 0.8 * PPU * dsc;
  const widthAt = (w, sz) => { mc.font = fontAt(sz); mc.letterSpacing = `${S.display.ls * sz}px`; return mc.measureText(w).width; };
  for (const w of steps) while (widthAt(w, fs) > (LW - PAD * 2 - 0.1) * PPU && fs > 40) fs -= 4;
  const textures = [];
  const labelTex = (word, color) => {
    const c = document.createElement('canvas'); c.width = Math.round(LW * PPU); c.height = Math.round(LH * PPU);
    const g = c.getContext('2d');
    g.font = fontAt(fs); g.letterSpacing = `${S.display.ls * fs}px`;
    const cap = g.measureText('H').actualBoundingBoxAscent;
    g.fillStyle = color; g.textBaseline = 'alphabetic';
    g.fillText(word, PAD * PPU, c.height / 2 + cap / 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    textures.push(t); return t;
  };

  // blocks rise out of the floor: everything below y = 0 is clipped away
  const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  const blocks = steps.map((word, i) => {
    const p = N > 1 ? i / (N - 1) : 1;
    const col = mixHex(S.bg, S.ink, lerp(0.16, 0.9, p));
    const txt = [S.ink, S.bg, S.onBand].reduce((m, c) => (contrast(col, c) > contrast(col, m) ? c : m));
    const h = top(i);
    const g = new THREE.Group(); g.position.z = zc(i); scene.add(g);
    const box = new THREE.Mesh(new RoundedBoxGeometry(SW, h, D, 5, 0.07),
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35, clippingPlanes: clip, clipShadows: true }));
    box.position.y = h / 2; box.castShadow = box.receiveShadow = true; g.add(box);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH),
      new THREE.MeshStandardMaterial({ map: labelTex(word, txt), transparent: true, roughness: 0.5, clippingPlanes: clip }));
    lab.position.set(0, h - RISE / 2, D / 2 + 0.004); lab.receiveShadow = true; g.add(lab);
    return { g, h };
  });

  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 48, 32),
    new THREE.MeshPhysicalMaterial({ color: S.accent, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 }));
  ball.castShadow = true; scene.add(ball);

  // contact ripple: a crisp ring that widens and thins away (no muddy fade)
  const ring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: S.accent, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; scene.add(ring);
  let ringKey = '';

  // flag: pole, knob and a waving cloth
  const POLE = 1.15;
  const flag = new THREE.Group(); scene.add(flag);
  const mast = new THREE.Group(); flag.add(mast);
  const inkMat = new THREE.MeshPhysicalMaterial({ color: S.ink, roughness: 0.35, clearcoat: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, POLE, 16), inkMat);
  pole.position.y = POLE / 2; pole.castShadow = true; mast.add(pole);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), inkMat); knob.position.y = POLE; mast.add(knob);
  const CW = 0.7, CH = 0.44;
  const clothGeo = new THREE.PlaneGeometry(CW, CH, 24, 6); clothGeo.translate(CW / 2, 0, 0);
  const base = clothGeo.attributes.position.array.slice();
  const cloth = new THREE.Mesh(clothGeo, new THREE.MeshPhysicalMaterial({ color: S.accent, roughness: 0.55, side: THREE.DoubleSide, sheen: 0.4 }));
  cloth.position.set(0.02, POLE - CH / 2 - 0.03, 0); cloth.castShadow = true; mast.add(cloth);
  const FX = -0.42;

  // timing: the ball lands on each step as that step finishes rising; the flag gets a readable hold
  const tail = 0.22;
  const hold = clamp(0.2 * d + 0.12, 0.6, 0.95);
  const F = d - tail - hold;
  const L0 = 0.5;
  const Llast = Math.max(L0 + 0.3 * (N - 1), F - 0.1);
  const gapT = N > 1 ? (Llast - L0) / (N - 1) : 0;
  const L = steps.map((_, i) => L0 + i * gapT);
  const J = Math.min(0.42, gapT * 0.8);                       // flight time
  const R = L.map((l, i) => (i === 0 ? 0.08 : l - J - 0.04)); // block i starts rising just before the ball leaves
  const DROP = 0.36;
  const ARC = RISE * 0.6 + 0.5;
  const FH = F + 0.04;                                        // little victory hop with the flag

  const off = new Array(N).fill(0);
  const dip = dt => (dt > 0 ? -0.06 * Math.exp(-dt * 9) * Math.sin(dt * 26) : 0);
  const impact = dt => (dt >= 0 ? 0.3 * Math.exp(-dt * 16) * Math.cos(dt * 30) : 0);

  // camera: orthographic 3/4 view that reframes as the staircase grows
  const V = new THREE.Vector3();
  const basis = (yaw, pitch) => {
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3().crossVectors(dir, right);
    return { dir, right, up };
  };
  const pts = m => {
    const out = [];
    for (let i = 0; i < m; i++) for (const x of [-SW / 2, SW / 2]) for (const y of [0, top(i)]) for (const z of [zf(i), zf(i) - D]) out.push([x, y, z]);
    const k = m - 1;
    out.push([BX, top(k) + BALL * 2.6, zc(k)]);
    if (m === N) out.push([FX, top(k) + POLE + 0.1, zc(k)], [FX + CW, top(k) + POLE, zc(k)]);
    return out;
  };
  const frameFor = (m, B) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts(m)) {
      V.set(...p); const a = V.dot(B.right), b = V.dot(B.up);
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    }
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.min(W * (half ? 0.9 : 0.86) / (x1 - x0), (half ? SAFE * 0.94 : H * 0.7) / (y1 - y0)) };
  };

  return {
    sounds: [...L.slice(0, -1).map(t => ({ t, s: 'click-soft' })), { t: Math.max(F, L[N - 1]), s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);

      // camera
      const yaw = lerp(0.62, 0.52, ease.inOutCubic(seg(t, 0, d))), pitch = half ? 0.32 : 0.44;
      const B = basis(yaw, pitch);
      let k = 1;
      for (let i = 1; i < N; i++) k += ease.inOutCubic(seg(t, R[i] - 0.3, R[i] + 0.4)); // reframe ahead of each new step
      const a = frameFor(Math.floor(k), B), b = frameFor(Math.min(N, Math.floor(k) + 1), B), fk = k - Math.floor(k);
      const full = frameFor(N, B);
      const push = 1 + 0.05 * ease.inOutCubic(seg(t, F - 0.4, d));
      const s = Math.min(lerp(a.s, b.s, fk), full.s * 1.3) * push;
      const cx = lerp(a.cx, b.cx, fk), cy = lerp(a.cy, b.cy, fk) - (half ? H / 2 - SAFE / 2 : H * 0.03) / s;
      cam.left = -W / 2 / s; cam.right = W / 2 / s; cam.top = H / 2 / s; cam.bottom = -H / 2 / s;
      cam.updateProjectionMatrix();
      const T = B.right.clone().multiplyScalar(cx).add(B.up.clone().multiplyScalar(cy));
      cam.position.copy(T).addScaledVector(B.dir, 30); cam.up.copy(B.up); cam.lookAt(T);

      // blocks spring up out of the floor and dip when the ball lands
      blocks.forEach((bk, i) => {
        const r = spring(t - R[i], 2.1, 0.68);
        off[i] = -(bk.h + 0.1) * (1 - r) + dip(t - L[i]) + (i === N - 1 ? dip(t - F) * 0.6 + dip(t - FH - 0.3) * 0.6 : 0);
        bk.g.position.y = off[i];
        bk.g.visible = t > R[i];
      });
      const surf = i => top(i) + off[i];

      // ball: drop in, then hop step to step with squash and stretch
      let by, bz = zc(0), q = 0;
      ball.visible = t >= L[0] - DROP;
      if (t < L[0]) {
        const u = seg(t, L[0] - DROP, L[0]);
        by = surf(0) + 4.5 * (1 - u * u); q = -0.16 * u;
      } else {
        let c = 0;
        for (let i = 1; i < N; i++) if (t >= L[i]) c = i;
        const nx = c + 1 < N ? c + 1 : -1;
        const T0 = nx >= 0 ? L[nx] - J : Infinity;
        if (t >= T0) {
          const u = (t - T0) / J;
          by = lerp(surf(c), surf(nx), u) + ARC * 4 * u * (1 - u);
          bz = lerp(zc(c), zc(nx), u);
          q = -0.14 * Math.pow(Math.abs(Math.sin(2 * Math.PI * u)), 0.8);
        } else {
          by = surf(c); bz = zc(c);
          q = impact(t - L[c]) + (nx >= 0 ? 0.2 * Math.sin(Math.PI * seg(t, T0 - 0.12, T0)) : 0);
          if (c === N - 1 && t >= FH) {
            const u = seg(t, FH, FH + 0.3);
            by += 0.34 * 4 * u * (1 - u);
            q = u < 1 ? -0.1 * Math.abs(Math.sin(2 * Math.PI * u)) : impact(t - FH - 0.3) * 0.8;
          }
        }
      }
      ball.scale.set(1 + q * 0.55, 1 - q, 1 + q * 0.55);
      ball.position.set(BX, by + BALL * (1 - q), bz);

      ring.visible = false;
      for (let i = N - 1; i >= 0; i--) {
        const p = seg(t, L[i], L[i] + 0.42);
        if (p <= 0) continue;
        if (p < 1) {
          const ro = BALL * lerp(1.05, 2.2, ease.outCubic(p)), w = 0.055 * Math.pow(1 - p, 1.4);
          const k = ro.toFixed(4) + '/' + w.toFixed(4);
          if (k !== ringKey) { ring.geometry.dispose(); ring.geometry = new THREE.RingGeometry(ro - w, ro, 56); ringKey = k; }
          ring.position.set(BX, surf(i) + 0.006, zc(i)); ring.visible = true;
        }
        break;
      }

      // flag shoots up, then the cloth unfurls and waves
      const pg = spring(t - F, 2.6, 0.5), cg = spring(t - F - 0.1, 2.2, 0.55);
      flag.visible = t > F;
      flag.position.set(FX, surf(N - 1), zc(N - 1) - 0.08);
      mast.scale.set(1, Math.max(0.001, pg), 1);
      mast.rotation.z = (1 - clamp(pg)) * 0.25;
      cloth.scale.set(Math.max(0.001, cg), 1, 1);
      const pos = clothGeo.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const x = base[j * 3], y = base[j * 3 + 1], w = x / CW;
        pos.setXYZ(j, x, y - w * w * 0.04 + Math.sin(x * 7 - t * 8) * 0.012 * w, Math.sin(x * 9 - t * 10 + y * 2) * 0.06 * w);
      }
      pos.needsUpdate = true; clothGeo.computeVertexNormals();

      renderer.render(scene, cam);
    },
    dispose() {
      textures.forEach(x => x.dispose());
      ring.geometry.dispose(); renderer.dispose(); renderer.forceContextLoss(); pm.dispose();
    },
  };
}
