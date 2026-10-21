// A soft-edged cube tumbles forward; every quarter turn lands a new word face-on.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { el, stage } from '/engine/src/util.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const words = (ctx.content.lines?.length ? ctx.content.lines : ['Idea', 'Build', 'Launch']).slice(0, 4);
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  // scale the cube from the shorter usable side (full screen keeps the 28° look), and lift it clear of the TikTok overlay
  const safeH = ctx.region?.safeH ?? H, D = Math.hypot(0.9, 15);
  const ppu = 1920 / (2 * D * Math.tan(THREE.MathUtils.degToRad(14))) * Math.min(W, safeH * 1.15) / 1080;
  const cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(2 * Math.atan(H / (2 * D * ppu))), W / H, 0.1, 100);
  cam.position.set(0, 0.9, 15); cam.lookAt(0, 0, 0);
  const cy = Math.min(H / 2, safeH - 2.4 * ppu * 0.75);
  if (cy < H / 2) cam.setViewOffset(W, H, 0, H / 2 - cy, W, H);
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-3, 5, 6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8; scene.add(key);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.18 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.45; floor.receiveShadow = true; scene.add(floor);

  // faces: accent, ink, accent2, accent… each with its word in a readable colour
  const faceCol = [S.accent, S.ink, S.accent2, S.accent];
  const textCol = [S.onBand, S.bg, S.bg, S.onBand];
  const tex = (word, i) => {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = faceCol[i % 4]; g.fillRect(0, 0, 1024, 1024);
    let size = 300; g.font = `${S.display.weight} ${size}px "${S.display.font}"`;
    while (g.measureText(word).width > 860 && size > 80) { size -= 10; g.font = `${S.display.weight} ${size}px "${S.display.font}"`; }
    g.fillStyle = textCol[i % 4]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, 512, 530);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  // rotating -90° about X brings the bottom face (-y) to the front: front -> bottom -> back -> top
  const mats = new Array(6).fill(null).map(() => new THREE.MeshPhysicalMaterial({ color: S.ink, roughness: 0.45, clearcoat: 0.4 }));
  const order = [4, 3, 5, 2]; // BoxGeometry material index: +x,-x,+y,-y,+z,-z
  words.forEach((w, i) => {
    const m = new THREE.MeshPhysicalMaterial({ map: tex(w, i), roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    // back face arrives upside down after two quarter turns
    if (order[i] === 5) { m.map.rotation = Math.PI; m.map.center.set(0.5, 0.5); }
    mats[order[i]] = m;
  });
  mats[0].color.set(S.accent); mats[1].color.set(S.accent);
  const cube = new THREE.Mesh(new RoundedBoxGeometry(2.4, 2.4, 2.4, 6, 0.28), mats);
  cube.castShadow = true; scene.add(cube);

  const hold = Math.max(0.3, (d - 0.9) / words.length); // time per word
  return {
    sounds: Array.from({ length: words.length - 1 }, (_, i) => ({ t: 0.25 + (i + 1) * hold + 0.17, s: 'thud' })).filter(c => c.t <= d - 0.3), // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d);
      const into = spring(t - 0.12, 1.6, 0.6);
      // quarter turns, each one a damped spring for a satisfying thunk
      let turns = 0;
      for (let i = 1; i < words.length; i++) turns += clamp(spring(t - (0.25 + i * hold), 2.4, 0.55), 0, 1.15);
      cube.rotation.x = -turns * Math.PI / 2 + (1 - into) * 1.2;
      cube.rotation.y = lerp(-0.9, -0.22, ease.outCubic(seg(t, 0.1, 0.9))) + Math.sin(t * 1.3) * 0.04;
      cube.position.y = lerp(-4, 0.15, clamp(into)) + (into - clamp(into)) * 0.6;
      const out = ease.inCubic(seg(t, d - 0.35, d));
      cube.scale.setScalar(1 - out * 0.4);
      renderer.render(scene, cam);
    },
    dispose() { renderer.dispose(); renderer.forceContextLoss(); pm.dispose(); },
  };
}
