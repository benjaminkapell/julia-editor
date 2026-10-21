// Jersey back: a shirt hangs in soft studio light while the camera eases in; the surname prints across
// the shoulders letter by letter, then the number lands with a heat-press punch (flash, press, ripple).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';
import { STYLES } from '/shared/styles.mjs';

// the engine only preloads the display and body faces: load the condensed face before create() runs,
// so the print is set in the same font whether a frame is rendered fresh or after playing forward
await Promise.all([...new Set(Object.values(STYLES).map(s => `${s.cond.weight} 100px "${s.cond.font}"`))]
  .map(f => document.fonts?.load(f).catch(() => {})));

// jersey in world units and its texture in px (same aspect)
const JW = 4.2, JH = 4.4, TW = 1200, TH = Math.round(TW * JH / JW);
const lum = hex => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const mix = (a, b, p) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), p).getHexString();

// back of a short-sleeved shirt, left half in (u, v); the right half mirrors it
function shirt() {
  const p = new Path2D(), X = u => u * TW, Y = v => v * TH;
  const q = (cu, cv, u, v) => p.quadraticCurveTo(X(cu), Y(cv), X(u), Y(v));
  p.moveTo(X(0.385), Y(0.05));
  q(0.5, 0.085, 0.615, 0.05);                       // back neckline
  q(0.70, 0.066, 0.795, 0.105);                     // right shoulder
  q(0.915, 0.16, 0.972, 0.312);                     // sleeve top
  p.lineTo(X(0.866), Y(0.396));                     // cuff
  q(0.822, 0.362, 0.79, 0.345);                     // underarm
  q(0.806, 0.66, 0.786, 0.962);                     // side seam
  q(0.5, 0.992, 0.214, 0.962);                      // hem, a touch longer at the back
  q(0.194, 0.66, 0.21, 0.345);
  q(0.178, 0.362, 0.134, 0.396);
  p.lineTo(X(0.028), Y(0.312));
  q(0.085, 0.16, 0.205, 0.105);
  q(0.30, 0.066, 0.385, 0.05);
  p.closePath();
  return p;
}

function dots(color, alpha, step, r) {
  const c = document.createElement('canvas'); c.width = c.height = step;
  const g = c.getContext('2d');
  g.fillStyle = color; g.globalAlpha = alpha;
  for (const [x, y] of [[step / 4, step / 4], [step * 3 / 4, step * 3 / 4]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  return c;
}

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const name = (ctx.content.name || 'MÜLLER').trim().toUpperCase().slice(0, 16);
  const number = (ctx.content.number || '13').trim().toUpperCase().slice(0, 3);
  const label = (ctx.content.label || '').trim();
  const dark = lum(S.bg) < 0.3;
  const cloth = S.ink, trim = S.bg, light = lum(S.ink) > lum(S.bg) ? S.ink : S.bg;

  // ---- layout: whole shirt + label inside the TikTok-safe height; if the name would get too small
  // (a half stage), frame tighter and let the hem fall away into the background
  const safe = ctx.region?.safeH ?? H * 0.86, m = Math.min(W, H) * 0.06;
  const LS = H > 1200 ? 50 : 44;
  const labH = label ? LS * 2 : 0;
  let crop = false, Jh = Math.min(safe - 2 * m - labH, W * 0.95 * JH / JW);
  if (Jh * 0.08 < 46) { crop = true; Jh = Math.min((safe - m * 0.5 - (label ? LS * 1.7 : 0)) / 0.86, W * 0.98 * JH / JW); }
  const top = crop ? m * 0.5 : Math.max(m, (safe - Jh - labH) / 2);
  const cyJ = top + Jh / 2;
  const labelY = crop ? top + Jh * 0.84 + LS * 0.5 : top + Jh + LS * 1.45;

  // soft key-light pool behind the shirt, lifted from the background colour
  el('div', shell.panel, { position: 'absolute', inset: '0', zIndex: 1,
    background: dark ? `radial-gradient(ellipse ${W * 0.75}px ${Jh * 0.85}px at 50% ${cyJ}px, ${mix(S.bg, S.ink, 0.09)}, ${S.bg})`
      : `radial-gradient(ellipse ${W * 0.8}px ${Jh * 0.9}px at 50% ${cyJ}px, ${S.bg}, ${mix(S.bg, S.ink, 0.06)})` });
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2 });
  if (crop) el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 3,
    background: `linear-gradient(to bottom, ${S.bg}00 ${top + Jh * 0.71}px, ${S.bg} ${top + Jh * 0.82}px)` });

  // ---- three.js
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = dark ? 0.5 : 0.65;
  const D0 = 18, ppu = Jh / JH;
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(H / (2 * D0 * ppu))), W / H, 0.1, 100);
  cam.setViewOffset(W, H, 0, H / 2 - cyJ, W, H);
  const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-7, 6, 6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 14; key.shadow.blurSamples = 16; key.shadow.bias = -0.0006;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  scene.add(key);
  const rig = new THREE.Group(); scene.add(rig);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: dark ? 0.35 : 0.16 }));
  wall.position.z = -0.7; wall.receiveShadow = true; rig.add(wall);

  // ---- textures: base cloth (once), print layer (name + number, per frame) and the heat glow
  const base = document.createElement('canvas'); base.width = TW; base.height = TH;
  {
    const g = base.getContext('2d'), path = shirt();
    g.fillStyle = cloth; g.fill(path);
    g.save(); g.clip(path);
    // knit micro-texture, coarser on the side panels
    g.fillStyle = g.createPattern(dots(trim, 0.07, 10, 1.5), 'repeat'); g.fillRect(0, 0, TW, TH);
    const panel = side => {
      const p = new Path2D(), X = u => (side ? 1 - u : u) * TW, Y = v => v * TH;
      p.moveTo(X(0.15), Y(0.34)); p.lineTo(X(0.238), Y(0.352)); p.quadraticCurveTo(X(0.282), Y(0.62), X(0.268), Y(0.99)); p.lineTo(X(0.15), Y(0.99)); p.closePath();
      return p;
    };
    for (const side of [0, 1]) {
      g.fillStyle = g.createPattern(dots(trim, 0.13, 8, 1.9), 'repeat'); g.fill(panel(side));
    }
    // a whisper of volume baked in: shade under the shoulder blades, darker towards the sides
    const sh = g.createLinearGradient(0, 0, TW, 0);
    sh.addColorStop(0, mix(trim, cloth, 0.6) + '30'); sh.addColorStop(0.3, cloth + '00'); sh.addColorStop(0.7, cloth + '00'); sh.addColorStop(1, mix(trim, cloth, 0.6) + '30');
    g.fillStyle = sh; g.fillRect(0, 0, TW, TH);
    const seam = mix(cloth, trim, 0.22);
    const stroke = (fn, w, col, dash = []) => { g.beginPath(); fn(); g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash); g.stroke(); };
    for (const side of [0, 1]) {
      const X = u => (side ? 1 - u : u) * TW, Y = v => v * TH;
      // armhole and side-panel seams, each with a stitch line beside it
      const arm = (o = 0) => { g.moveTo(X(0.205 + o), Y(0.105)); g.quadraticCurveTo(X(0.252 + o), Y(0.23), X(0.214 + o), Y(0.35)); };
      const pan = (o = 0) => { g.moveTo(X(0.238 + o), Y(0.352)); g.quadraticCurveTo(X(0.282 + o), Y(0.62), X(0.268 + o), Y(0.99)); };
      stroke(() => arm(), 3, seam); stroke(() => arm(0.008), 2, seam, [9, 7]);
      stroke(() => pan(), 3, seam); stroke(() => pan(0.008), 2, seam, [9, 7]);
      // two sleeve stripes in the trim colour, parallel to the cuff
      const c0 = [X(0.028), Y(0.312)], c1 = [X(0.134), Y(0.396)];
      const dx = c1[0] - c0[0], dy = c1[1] - c0[1], L = Math.hypot(dx, dy);
      const n2 = side ? [-dy / L, dx / L] : [dy / L, -dx / L];   // towards the shoulder
      for (const [o, w] of [[34, 17], [66, 17]]) {
        g.beginPath(); g.moveTo(c0[0] + n2[0] * o - dx * 0.3, c0[1] + n2[1] * o - dy * 0.3); g.lineTo(c1[0] + n2[0] * o + dx * 0.3, c1[1] + n2[1] * o + dy * 0.3);
        g.lineWidth = w; g.strokeStyle = trim; g.setLineDash([]); g.stroke();
      }
      // cuff hem stitch
      g.beginPath(); g.moveTo(c0[0] + n2[0] * 12, c0[1] + n2[1] * 12); g.lineTo(c1[0] + n2[0] * 12, c1[1] + n2[1] * 12);
      g.lineWidth = 2; g.strokeStyle = seam; g.setLineDash([9, 7]); g.stroke();
    }
    // ribbed collar band
    const neck = () => { g.moveTo(0.36 * TW, 0.045 * TH); g.quadraticCurveTo(0.5 * TW, 0.087 * TH, 0.64 * TW, 0.045 * TH); };
    stroke(neck, 52, trim);
    g.save(); g.globalAlpha = 0.25;
    for (let i = -6; i <= 6; i++) {
      const u = 0.5 + i * 0.019, v = 0.066 + 0.017 * (1 - (i / 6) ** 2) - 0.013;
      g.beginPath(); g.moveTo(u * TW, v * TH - 6); g.lineTo(u * TW, v * TH + 20); g.lineWidth = 2; g.strokeStyle = cloth; g.setLineDash([]); g.stroke();
    }
    g.restore();
    g.save(); g.translate(0, 34); stroke(neck, 2, seam, [9, 7]); g.restore();
    // hem stitch
    g.save(); g.translate(0, -20);
    stroke(() => { g.moveTo(0.214 * TW, 0.962 * TH); g.quadraticCurveTo(0.5 * TW, 0.992 * TH, 0.786 * TW, 0.962 * TH); }, 2, seam, [9, 7]);
    g.restore();
    g.restore();
  }

  const print = document.createElement('canvas'); print.width = TW; print.height = TH;
  const pg = print.getContext('2d');
  const glow = document.createElement('canvas'); glow.width = TW / 2; glow.height = TH / 2;
  const gg = glow.getContext('2d');
  const map = new THREE.CanvasTexture(print); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const emap = new THREE.CanvasTexture(glow); emap.colorSpace = THREE.SRGBColorSpace;

  // type metrics are taken at draw time: the condensed face may still be loading when create() runs
  const NX = 1.14; // twill digits run a little wider than the font
  const numCy = TH * 0.545;
  const fontOf = size => `${S.cond.weight} ${size}px "${S.cond.font}"`;
  let M = null;
  const metrics = () => {
    if (M?.ok) return M;
    const ok = document.fonts?.check(fontOf(100)) ?? true;
    // name: block capitals arched across the shoulders, tracked tight
    const track = 0.03;
    pg.font = fontOf(100);
    const raw = [...name].reduce((s, ch) => s + pg.measureText(ch).width + track * 100, 0) - track * 100;
    const nSize = Math.min(TH * 0.13, 100 * TW * 0.46 / raw);
    pg.font = fontOf(nSize);
    const nW = [...name].map(ch => pg.measureText(ch).width + track * nSize);
    const nTotal = nW.reduce((a, b) => a + b, 0) - track * nSize;
    // number: tall twill digits with an outline in the trim colour
    let numSize = TH * 0.44;
    pg.font = fontOf(numSize);
    numSize = Math.min(numSize, numSize * TW * 0.44 / (pg.measureText(number).width * NX));
    pg.font = fontOf(numSize);
    const nm = pg.measureText(number);
    M = { ok, track, nSize, nW, nTotal, nBase: TH * 0.215, nR: Math.max(TW * 0.9, nTotal * 1.6), numSize, numFont: fontOf(numSize),
      numCap: nm.actualBoundingBoxAscent, numW: nm.width, numOut: numSize * 0.034 };
    return M;
  };

  const drawPrint = (letter, stamp, heat) => {
    const { track, nSize, nW, nTotal, nBase, nR, numFont, numCap, numW, numOut } = metrics();
    pg.clearRect(0, 0, TW, TH);
    pg.drawImage(base, 0, 0);
    pg.font = `${S.cond.weight} ${nSize}px "${S.cond.font}"`;
    pg.textAlign = 'center'; pg.textBaseline = 'alphabetic'; pg.fillStyle = trim;
    let a = -nTotal / 2;
    [...name].forEach((ch, i) => {
      const mid = a + (nW[i] - track * nSize) / 2; a += nW[i];
      const p = letter(i);
      if (p <= 0) return;
      const s = 1 + 0.45 * (1 - ease.outQuart(p));
      pg.save(); pg.globalAlpha = clamp(p * 3);
      pg.translate(TW / 2, nBase + nR); pg.rotate(mid / nR); pg.translate(0, -nR - nSize * 0.35);
      pg.scale(s, s); pg.fillText(ch, 0, nSize * 0.35);
      pg.lineWidth = nSize * 0.03; pg.strokeStyle = trim; pg.strokeText(ch, 0, nSize * 0.35);
      pg.restore();
    });
    if (stamp > 0) {
      const s = lerp(1.28, 1, ease.outQuart(stamp));
      pg.save(); pg.globalAlpha = clamp(stamp * 4);
      pg.translate(TW / 2, numCy); pg.scale(s * NX, s);
      pg.font = numFont; pg.textAlign = 'center'; pg.lineJoin = 'round';
      pg.lineWidth = numOut * 2; pg.strokeStyle = trim; pg.strokeText(number, 0, numCap / 2);
      pg.fillStyle = mix(S.accent, light, heat * 0.85); pg.fillText(number, 0, numCap / 2);
      pg.restore();
    }
    map.needsUpdate = true;
    // emissive mask: the hot digits and a soft halo of the press plate
    gg.fillStyle = '#000'; gg.fillRect(0, 0, glow.width, glow.height);
    if (heat > 0.002) {
      gg.save(); gg.scale(0.5, 0.5);
      gg.filter = 'blur(26px)'; gg.fillStyle = '#555';
      gg.fillRect(TW / 2 - numW * NX * 0.62, numCy - numCap * 0.62, numW * NX * 1.24, numCap * 1.24);
      gg.filter = 'none'; gg.font = numFont; gg.textAlign = 'center'; gg.fillStyle = '#fff';
      gg.translate(TW / 2, numCy); gg.scale(NX, 1); gg.fillText(number, 0, numCap / 2);
      gg.restore();
    }
    emap.needsUpdate = true;
  };

  // ---- the shirt: a dense plane, bent round a torso with soft drape folds
  const geo = new THREE.PlaneGeometry(JW, JH, 96, 100);
  const pos = geo.attributes.position, rest = Float32Array.from(pos.array);
  const numY = (0.5 - numCy / TH) * JH;
  const drape = (x, y) => {
    const ax = Math.abs(x), bx = Math.min(ax, 1.25);
    let z = -0.32 * (bx / 1.25) ** 2 - Math.max(0, ax - 1.25) * 0.6;           // round the back, sleeves wrap away
    const low = clamp((0.4 - y) / 2.2);
    z += 0.07 * Math.sin(x * 3.3 + 0.7) * low + 0.035 * Math.sin(x * 5.1 - 1.2) * low * low;   // hanging folds
    z += 0.06 * Math.sin((x * 1.3 - y * 1.1) * 2.6) * clamp((ax - 0.6) / 0.6) * clamp((1.0 - y) / 1.4); // pulls from the armpits
    z -= 0.05 * clamp((y - 1.6) / 0.6) * (1 - clamp(ax / 0.9));                // collar falls back
    return z;
  };
  const cloth3 = new THREE.MeshPhysicalMaterial({ map, roughness: 0.82, sheen: 0.8, sheenRoughness: 0.55, sheenColor: new THREE.Color(light).multiplyScalar(0.35),
    emissive: new THREE.Color(light), emissiveMap: emap, emissiveIntensity: 0, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  const jersey = new THREE.Mesh(geo, cloth3);
  jersey.castShadow = true; rig.add(jersey);

  const labelText = label ? new KineticText(shell.panel, [{ at: 0, text: label.toUpperCase(), dur: 0.45 }], {
    family: S.body.font, weight: S.body.weight, ls: 0.12, color: S.ink, z: 20, stagger: 0.012, x: W / 2, y: labelY,
    size: Math.max(44, fitSize([label.toUpperCase()], S.body.font, S.body.weight, W * 0.8, LS, 0.12)) }) : null;

  // ---- timing: name prints, number presses, label settles; stretches gently with the moment
  const k = clamp((d - 1.8) / 1.6);
  const tName = lerp(0.34, 0.46, k), tNum = lerp(0.76, 1.0, k);
  const st = Math.min(0.05, 0.3 / name.length);

  return {
    sounds: [{ t: tNum, s: 'thud' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const letter = i => seg(t, tName + i * st, tName + i * st + 0.16);
      const dn = t - tNum, stamp = seg(t, tNum, tNum + 0.13);
      const heat = dn <= 0 ? 0 : clamp(dn / 0.03) * Math.exp(-Math.max(0, dn - 0.03) * 5.5);
      drawPrint(letter, stamp, heat);
      cloth3.emissiveIntensity = heat * 1.3;

      // fabric: the press pushes the number in, then a ripple runs out through the shirt
      const press = dn > 0 ? Math.exp(-dn * 7) * clamp(dn / 0.06) : 0;
      for (let i = 0; i < pos.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1];
        let z = drape(x, y);
        if (dn > 0) {
          const r = Math.hypot(x, (y - numY) * 0.9);
          z -= 0.1 * press * Math.exp(-r * r * 1.1);
          const front = clamp((dn * 4.2 - r) / 0.6 + 1);
          z += 0.028 * Math.sin(r * 6.5 - dn * 24) * Math.exp(-dn * 3.2) * Math.exp(-r * 0.5) * front * clamp(r / 0.4);
        }
        pos.array[i * 3 + 2] = z;
      }
      pos.needsUpdate = true; geo.computeVertexNormals();

      // entrance: the shirt swings up into the light; then a slow dolly and orbit, kicked by the press
      const into = spring(t - 0.04, 1.35, 0.72);
      rig.position.y = (1 - into) * -2.6;
      rig.rotation.y = (1 - clamp(into)) * -0.5 + Math.sin(t * 1.1) * 0.012;
      rig.rotation.z = (1 - clamp(into)) * 0.06;
      const dol = ease.outCubic(seg(t, 0, d));
      const kick = dn > 0 ? Math.sin(Math.min(dn * 18, Math.PI)) * Math.exp(-dn * 4) : 0;
      const D = D0 * (lerp(1.1, 1.0, dol) - 0.018 * kick), th = lerp(0.36, 0.13, dol);
      cam.position.set(Math.sin(th) * D, D * 0.05, Math.cos(th) * D);
      cam.lookAt(0, 0, 0);
      renderer.render(scene, cam);
      labelText?.frame(t - tNum - 0.24);
    },
    dispose() { renderer.dispose(); renderer.forceContextLoss(); pm.dispose(); map.dispose(); emap.dispose(); geo.dispose(); },
  };
}
