// Achievement medal: a thick, lathe-turned metal medallion spins in out of the depth, its spin
// winding down on a damped spring until it locks face-on. On the lock a ring pulses out, foil
// shards burst from the rim, a light sweep glints across the metal and the line underneath rises in.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, lerp, clamp } from '/engine/src/kit.js';

const TAU = Math.PI * 2;
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const canvas2d = n => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };

// damped oscillator released at x0 with velocity v0 (closed form, so any t renders the same)
function osc(dt, x0, v0, f, z) {
  const w = TAU * f, wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt);
  return e * (x0 * Math.cos(wd * dt) + ((v0 + z * w * x0) / wd) * Math.sin(wd * dt));
}

// five-point star path centred on (x, y)
function star(g, x, y, r, inner = 0.45) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * inner : r;
    g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

// laurel: two branches climbing from the bottom of the face up both sides
function laurel(g, N, R, lw) {
  const c = N / 2;
  for (const s of [1, -1]) {
    const a = u => Math.PI / 2 + s * (0.2 + u * 1.02);
    g.lineWidth = lw; g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k <= 40; k++) { const q = a(k / 40); g[k ? 'lineTo' : 'moveTo'](c + Math.cos(q) * R, c + Math.sin(q) * R); }
    g.stroke();
    const n = 6;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.6) / n, q = a(u), px = c + Math.cos(q) * R, py = c + Math.sin(q) * R;
      const tang = Math.atan2(Math.cos(q) * s, -Math.sin(q) * s); // direction of growth
      const L = N * 0.064 * (1 - 0.3 * u);
      for (const side of [1, -1]) {
        const ang = tang + side * 0.62;
        g.save(); g.translate(px + Math.cos(ang) * L * 0.55, py + Math.sin(ang) * L * 0.55); g.rotate(ang);
        g.beginPath(); g.ellipse(0, 0, L * 0.6, L * 0.28, 0, 0, TAU); g.fill(); g.restore();
      }
    }
    // tip leaf
    const q = a(1.06), tang = Math.atan2(Math.cos(q) * s, -Math.sin(q) * s), L = N * 0.05;
    g.save(); g.translate(c + Math.cos(q) * R + Math.cos(tang) * L * 0.4, c + Math.sin(q) * R + Math.sin(tang) * L * 0.4); g.rotate(tang);
    g.beginPath(); g.ellipse(0, 0, L * 0.6, L * 0.24, 0, 0, TAU); g.fill(); g.restore();
  }
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d, C = ctx.content || {};
  const shell = cutaway(ctx);
  const title = String(C.title || '').trim().slice(0, 16); // empty: the medal carries a big star instead
  const sub = String(C.subtitle || '').trim();
  const wide = H < W * 0.9;

  // --- layout: medal in pixels, then the world scale that puts it there -------------------------
  // wide (a half of a stacked clip): medal left, line right, both centred in the part above TikTok's overlay
  const SH = (ctx.region && ctx.region.safeH) || H;
  const medalPx = wide ? Math.min(SH * 0.76, W * 0.42) : 680;
  const ppu = medalPx / 2;                       // pixels per world unit (medal radius = 1)
  const textL = 60 + medalPx + 50, textR = W - 110; // right edge clear of TikTok's buttons
  const mx = wide ? (sub ? 60 + medalPx / 2 : W / 2) : W / 2;
  const my = wide ? SH * 0.52 : (sub ? H * 0.415 : H * 0.47);
  const fov = 22, D = H / (2 * Math.tan((fov / 2) * Math.PI / 180) * ppu);
  const MX = (mx - W / 2) / ppu, MY = (H / 2 - my) / ppu;

  // --- backdrop: faint rays + the lock-in ring, behind the canvas --------------------------------
  const rays = el('div', shell.panel, { position: 'absolute', left: mx - 900 + 'px', top: my - 900 + 'px', width: '1800px', height: '1800px', zIndex: 1,
    background: `repeating-conic-gradient(from 0deg, ${rgba(S.ink, 0.055)} 0deg 3.2deg, transparent 3.2deg 15deg)`,
    WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 62%)', maskImage: 'radial-gradient(circle, rgba(0,0,0,1) 18%, rgba(0,0,0,0) 62%)' });
  const back = el('svg', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2, overflow: 'visible' }, { viewBox: `0 0 ${W} ${H}` });
  const rings = [0, 1].map(() => el('circle', back, {}, { cx: mx, cy: my, r: 0, fill: 'none', stroke: S.accent }));
  // soft cast shadow on the backdrop: key light is up-left, so it falls down-right
  const shade = el('div', shell.panel, { position: 'absolute', left: mx - medalPx * 0.6 + 'px', top: my - medalPx * 0.6 + 'px', width: medalPx * 1.2 + 'px', height: medalPx * 1.2 + 'px', zIndex: 3,
    background: 'radial-gradient(closest-side, rgba(0,0,0,.30), rgba(0,0,0,.12) 62%, rgba(0,0,0,0) 100%)', borderRadius: '50%' });

  // --- renderer ----------------------------------------------------------------------------------
  const cv = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 5 });
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  // studio room with darker walls and a wide softbox in front: metal needs dark and bright to read as metal
  const env = new RoomEnvironment();
  env.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) o.material.color.setScalar(0.3); });
  const softbox = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  softbox.material.color.setScalar(7); softbox.position.set(0, 3.2, 13); softbox.scale.set(16, 6, 0.1); env.add(softbox);
  scene.environment = pm.fromScene(env, 0.035).texture;
  env.dispose();
  const cam = new THREE.PerspectiveCamera(fov, W / H, 0.1, 200);
  cam.position.set(0, 0, D); cam.lookAt(0, 0, 0);
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-4, 6, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(5, -2, 3); scene.add(rim);

  // light sweep: a soft band (plus a thin trailing one) added as emission, in view space
  const sweep = { value: -9 }, center = { value: new THREE.Vector2(MX, MY) };
  const glint = m => {
    m.onBeforeCompile = sh => {
      sh.uniforms.uSweep = sweep; sh.uniforms.uC = center;
      sh.fragmentShader = 'uniform float uSweep;\nuniform vec2 uC;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec2 q = -vViewPosition.xy - uC; float s = dot(q, vec2(0.55, 0.835)) - uSweep;
          float b = exp(-s * s * 140.0) * 0.75 + exp(-(s + 0.26) * (s + 0.26) * 900.0) * 0.55;
          totalEmissiveRadiance += vec3(b); }`);
    };
    return m;
  };

  // --- the medal ---------------------------------------------------------------------------------
  const medal = new THREE.Group(); scene.add(medal);
  const spinner = new THREE.Group(); medal.add(spinner);
  const FACE_R = 0.8;
  // lathe profile, back to front: inner lip, rounded crown, outer wall, crown, inner lip
  const crown = (sgn, from, to) => {
    const out = [];
    for (let k = 0; k <= 14; k++) { const a = lerp(from, to, k / 14); out.push(new THREE.Vector2(0.9 + 0.1 * Math.cos(a), sgn * (0.1 + 0.05 * Math.sin(a)))); }
    return out;
  };
  const prof = [new THREE.Vector2(0.8, -0.055), ...crown(-1, Math.PI, 0)];
  const wallA = prof.length - 1;
  for (let k = 1; k < 6; k++) prof.push(new THREE.Vector2(1.0, lerp(-0.1, 0.1, k / 6)));
  const wallB = prof.length;
  prof.push(...crown(1, 0, Math.PI), new THREE.Vector2(0.8, 0.055));
  // reeded edge: vertical ridges only on the outer wall rows of the bump map
  const reed = (() => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 2048, 128);
    const n = prof.length - 1, y0 = (1 - wallB / n) * 128, y1 = (1 - wallA / n) * 128;
    for (let i = 0; i < 180; i++) {
      const gr = g.createLinearGradient(i * 2048 / 180, 0, (i + 1) * 2048 / 180, 0);
      gr.addColorStop(0, '#606060'); gr.addColorStop(0.5, '#d0d0d0'); gr.addColorStop(1, '#606060');
      g.fillStyle = gr; g.fillRect(i * 2048 / 180, y0 + 2, 2048 / 180, y1 - y0 - 4);
    }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
  })();
  const metal = glint(new THREE.MeshPhysicalMaterial({ color: S.accent, metalness: 1, roughness: 0.2, clearcoat: 0.5, clearcoatRoughness: 0.15, bumpMap: reed, bumpScale: 1.2 }));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 160), metal);
  body.rotation.x = Math.PI / 2; spinner.add(body);

  // face artwork: colour, height (bump) and roughness/metalness maps drawn in the style's type
  const N = 1024, c0 = N / 2;
  const fitFont = (lines, maxW, max) => {
    let size = max; const g = document.createElement('canvas').getContext('2d');
    const fnt = s => `${S.display.weight} ${s}px "${S.display.font}"`;
    g.font = fnt(size);
    while (lines.some(l => g.measureText(l).width > maxW) && size > 60) { size -= 6; g.font = fnt(size); }
    return { size, font: fnt(size) };
  };
  const faceMaps = front => {
    const [cc, gc] = canvas2d(N), [cb, gb] = canvas2d(N), [cm, gm] = canvas2d(N), [ce, ge] = canvas2d(N);
    ge.fillStyle = '#000'; ge.fillRect(0, 0, N, N); ge.fillStyle = S.onBand;
    gc.fillStyle = S.accent; gc.fillRect(0, 0, N, N);
    gb.fillStyle = '#000'; gb.fillRect(0, 0, N, N);
    gm.fillStyle = 'rgb(0,70,255)'; gm.fillRect(0, 0, N, N);   // G = roughness, B = metalness
    // spun-metal rings: alternating roughness, a faint ripple in height
    for (let r = 8; r < c0; r += 7) {
      gm.strokeStyle = (r / 7) % 2 < 1 ? 'rgb(0,52,255)' : 'rgb(0,92,255)'; gm.lineWidth = 3.5;
      gm.beginPath(); gm.arc(c0, c0, r, 0, TAU); gm.stroke();
    }
    // raised bead ring near the edge, and a sunk field inside it
    gb.strokeStyle = '#fff'; gb.lineWidth = 10; gb.filter = 'blur(3px)';
    gb.beginPath(); gb.arc(c0, c0, c0 * 0.9, 0, TAU); gb.stroke();
    gb.filter = 'blur(4px)'; gb.fillStyle = '#fff';
    gc.fillStyle = S.onBand;
    if (front) {
      laurel(gb, N, c0 * 0.76, 8);
      gm.fillStyle = 'rgb(0,110,0)'; // printed enamel: rougher, not metallic
      if (!title) for (const g of [gc, gb, gm, ge]) { star(g, c0, c0 - N * 0.035, N * 0.21, 0.46); g.fill(); }
    }
    if (front && title) {
      // title, one line or two
      const words = title.split(/\s+/);
      let lines = [title];
      if (words.length > 1 && title.length > 7) {
        let best = 1, bw = Infinity;
        for (let i = 1; i < words.length; i++) { const w = Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length); if (w < bw) { bw = w; best = i; } }
        lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
      }
      const { size, font } = fitFont(lines, N * (lines.length > 1 ? 0.64 : 0.66), lines.length > 1 ? 230 : 400);
      const lh = size * 0.98, ty = c0 + N * 0.005 - ((lines.length - 1) * lh) / 2;
      for (const g of [gc, gb, gm, ge]) { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; }
      try { gc.letterSpacing = gb.letterSpacing = gm.letterSpacing = ge.letterSpacing = `${S.display.ls * size}px`; } catch { /* older canvas */ }
      lines.forEach((l, i) => {
        const y = ty + i * lh;
        gc.fillText(l, c0, y); gb.fillText(l, c0, y); gm.fillText(l, c0, y); ge.fillText(l, c0, y);
      });
      // a small star crowning the title
      const sy = Math.min(ty - size * 0.36 - N * 0.085, c0 - N * 0.29), sr = N * 0.05;
      for (const g of [gc, gb, gm, ge]) { star(g, c0, sy, sr); g.fill(); }
    } else if (!front) {
      // the back: an embossed star on the spun field
      star(gb, c0, c0, N * 0.25, 0.42); gb.fill();
      gb.filter = 'none'; gb.fillStyle = '#000'; star(gb, c0, c0, N * 0.19, 0.42); gb.fill();
      gb.filter = 'blur(4px)'; gb.fillStyle = '#fff'; star(gb, c0, c0, N * 0.12, 0.42); gb.fill();
    }
    const tex = (cvs, srgb) => { const t = new THREE.CanvasTexture(cvs); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    return glint(new THREE.MeshPhysicalMaterial({ map: tex(cc, true), bumpMap: tex(cb), bumpScale: 2.2, metalness: 1, metalnessMap: tex(cm), roughness: 1, roughnessMap: tex(cm),
      emissive: 0xffffff, emissiveMap: tex(ce, true), emissiveIntensity: 0.4,
      clearcoat: 0.6, clearcoatRoughness: 0.15 }));
  };
  // the face is gently domed, so its reflection runs bright to dark like a struck coin
  const faceGeo = new THREE.RingGeometry(0, FACE_R + 0.01, 160, 32);
  const pos = faceGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)) / (FACE_R + 0.01); pos.setZ(i, 0.05 * (1 - r * r)); }
  faceGeo.computeVertexNormals();
  const face = new THREE.Mesh(faceGeo, faceMaps(true)); face.position.z = 0.055; spinner.add(face);
  const rear = new THREE.Mesh(faceGeo, faceMaps(false)); rear.position.z = -0.055; rear.rotation.y = Math.PI; spinner.add(rear);
  medal.position.set(MX, MY, 0);

  // --- foil shards: strips and triangles, seeded --------------------------------------------------
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.5, -0.5, 0, 0.05, 0.6, 0], 3));
  tri.computeVertexNormals();
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide });
  const palette = [S.accent, S.accent, S.accent2, S.ink, S.accent2, S.accent];
  const NS = wide ? 80 : 120;
  const kinds = [new THREE.PlaneGeometry(1, 1), tri].map((geo, gi) => {
    const n = gi ? Math.round(NS * 0.4) : Math.round(NS * 0.6);
    const mesh = new THREE.InstancedMesh(geo, shardMat, n);
    const parts = [];
    for (let i = 0; i < n; i++) {
      const s = gi * 1000 + i * 17 + 3, r = k => rand(s * 7.3 + k * 13.1);
      const phi = r(1) * TAU, sp = lerp(3.2, 9.5, Math.pow(r(2), 0.8));
      const ax = new THREE.Vector3(r(3) - 0.5, r(4) - 0.5, r(5) - 0.5).normalize();
      parts.push({
        x0: Math.cos(phi) * 0.9, y0: Math.sin(phi) * 0.9, z0: (r(6) - 0.5) * 0.5,
        vx: Math.cos(phi) * sp, vy: Math.sin(phi) * sp + 1.2, vz: lerp(-2.2, 2.6, r(7)),
        ax, w0: r(8) * TAU, w: lerp(7, 17, r(9)) * (r(10) < 0.5 ? -1 : 1),
        sx: gi ? lerp(0.1, 0.17, r(11)) : lerp(0.055, 0.095, r(11)), sy: gi ? lerp(0.1, 0.17, r(12)) : lerp(0.14, 0.24, r(12)),
        delay: r(13) * 0.07, life: lerp(1.0, 1.7, r(14)), ph: r(15) * TAU,
      });
      mesh.setColorAt(i, new THREE.Color(palette[Math.floor(r(16) * palette.length)]));
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, parts };
  });
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), SC = new THREE.Vector3();
  const K = 2.6, G = 7;

  // --- the line underneath ----------------------------------------------------------------------
  let subT = null;
  if (sub) {
    const F = S.display.font, FW = S.display.weight, LS = S.display.ls, scl = S.display.scale || 1;
    const maxW = wide ? textR - textL : 900, cap = (wide ? 100 : 124) * scl;
    let lines = [sub], size = fitSize(lines, F, FW, maxW, cap, LS);
    const words = sub.split(/\s+/);
    // two balanced lines when that reads clearly bigger than one squeezed line
    for (let i = 1; i < words.length; i++) {
      const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')], s2 = fitSize(two, F, FW, maxW, cap, LS);
      const bal = Math.abs(two[0].length - two[1].length), cur = lines.length > 1 ? Math.abs(lines[0].length - lines[1].length) : Infinity;
      if (s2 > size * 1.12 || (lines.length > 1 && s2 >= size - 0.5 && bal < cur)) { lines = two; size = s2; }
    }
    const lh = 1.04, cx = wide ? (textL + textR) / 2 : W / 2;
    const cy = wide ? my : my + medalPx / 2 + 105 + (lines.length * size * lh) / 2;
    subT = new KineticText(shell.panel, [{ at: 0, text: lines.join('\n'), dur: 0.55 }], {
      family: F, weight: FW, size, ls: LS, lh, color: S.ink, x: cx, y: cy - ((lines.length - 1) * size * lh) / 2, z: 20, stagger: 0.012, roll: 0.5, blur: 8 });
  }

  // --- timing -------------------------------------------------------------------------------------
  const k = clamp(d / 2.5, 0.78, 1);          // short slots run the whole entrance a little quicker
  const t0 = 0.06, A = 5 * Math.PI;          // two and a half turns behind the front
  const f = 1.2 / k, zeta = 0.8, v0 = 10 / k;
  const tl = t0 + 0.55 * k;                  // the moment the face locks front
  const tSub = tl + 0.16, tSweep = tl + 0.28;

  return {
    sounds: [{ t: tl, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [mx, my]);
      const u = t - t0;
      // flight: out of the depth on an expo curve, a hint of lift
      const fly = ease.outExpo(seg(t, t0, t0 + 0.62 * k));
      const out = ease.inCubic(seg(t, d - 0.42, d));
      const settle = clamp(seg(t, tl, tl + 0.5));
      medal.position.set(MX, MY + lerp(-0.7, 0, fly) + out * 0.25, lerp(-22, 0, fly));
      // spin: released two and a half turns back, winds down on the spring, one soft overshoot
      const spin = u <= 0 ? -A : osc(u, -A, v0, f, zeta);
      // after the lock it hangs like a held object: slow, small tilts
      const idle = ease.inOutCubic(settle);
      const tx = t - tl;
      spinner.rotation.set(
        (1 - fly) * 0.55 + idle * 0.08 * Math.sin(tx * 1.6 + 0.4) - out * 0.3,
        spin + idle * 0.15 * Math.sin(tx * 1.5) + out * 1.1,
        (1 - fly) * -0.25,
      );
      medal.scale.setScalar(lerp(0.85, 1, fly) * (1 - out * 0.2));
      // the shadow follows the disc's turning width and its distance from the backdrop
      const near = Math.pow(fly, 3) * (1 - out);
      const wsh = Math.max(0.08, Math.abs(Math.cos(spinner.rotation.y)));
      shade.style.opacity = (near * 0.75).toFixed(3);
      shade.style.transform = `translate(${26 + (1 - near) * 30}px, ${54 + (1 - near) * 40}px) scale(${(wsh * 0.95 * medal.scale.x).toFixed(3)}, ${(0.95 * medal.scale.x).toFixed(3)})`;

      // light sweep across the face after the lock (and once more on long holds)
      const sw = (a, dur) => lerp(-1.8, 1.9, ease.inOutCubic(seg(t, a, a + dur)));
      sweep.value = t < tSweep + 0.75 || d < 3 ? sw(tSweep, 0.7) : sw(d - 1.05, 0.6);

      // lock-in rings
      rings.forEach((c, i) => {
        const p = seg(t, tl - 0.02 + i * 0.09, tl + 0.6 + i * 0.12), e = ease.outQuart(p);
        c.setAttribute('r', (lerp(1.0, 1.75 + i * 0.25, e) * medalPx / 2).toFixed(1));
        c.setAttribute('stroke-width', (lerp(14, 1, e) * (1 - i * 0.35)).toFixed(2));
        c.style.opacity = p <= 0 || p >= 1 ? 0 : (1 - p) * (i ? 0.6 : 0.9);
      });
      // rays: open up on the lock and drift
      const rp = ease.outCubic(seg(t, tl - 0.05, tl + 0.6));
      rays.style.opacity = rp * (1 - out);
      rays.style.transform = `rotate(${(t * 6).toFixed(2)}deg) scale(${lerp(0.6, 1, rp)})`;

      // shards
      for (const { mesh, parts } of kinds) {
        parts.forEach((p, i) => {
          const tau = t - tl - p.delay;
          if (tau <= 0 || tau >= p.life) { M.makeScale(0, 0, 0); mesh.setMatrixAt(i, M); return; }
          const e = 1 - Math.exp(-K * tau);
          P.set(MX + p.x0 + (p.vx / K) * e + Math.sin(tau * 5 + p.ph) * 0.06 * Math.min(1, tau * 3),
            MY + p.y0 + ((p.vy + G / K) / K) * e - (G / K) * tau,
            p.z0 + (p.vz / K) * e);
          Q.setFromAxisAngle(p.ax, p.w0 + p.w * tau);
          const env = clamp(tau / 0.06) * (1 - ease.inCubic(seg(tau, p.life * 0.6, p.life)));
          SC.set(p.sx * env, p.sy * env, 1);
          M.compose(P, Q, SC); mesh.setMatrixAt(i, M);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }

      subT?.frame(t - tSub, { dy: -out * 40 });
      renderer.render(scene, cam);
    },
    dispose() { renderer.dispose(); renderer.forceContextLoss(); pm.dispose(); },
  };
}
