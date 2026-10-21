// First-person sprint: lane lines rush in, lane numbers flash past, the camera hits the finish tape,
// the tape tears and both halves whip away on springs while the word on it lifts off and holds.
import * as THREE from 'three';
import { el, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { cutaway, ease, seg, spring, lerp, clamp } from '/engine/src/kit.js';

const LANE = 1.22, LANES = 8, TW = LANE * LANES;
// mix two colours in sRGB (what the eye sees), not in linear light
const mixHex = (a, b, p) => {
  const A = new THREE.Color(a).getRGB(new THREE.Color(), THREE.SRGBColorSpace), B = new THREE.Color(b).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
  return `rgb(${[A.r + (B.r - A.r) * p, A.g + (B.g - A.g) * p, A.b + (B.b - A.b) * p].map(v => Math.round(v * 255)).join(',')})`;
};

export default function create(ctx) {
  const S = ctx.style, W = stage.W, H = stage.H, d = ctx.d;
  const shell = cutaway(ctx);
  const text = (ctx.content.text || 'ZIEL').toUpperCase().slice(0, 14);
  const labelTxt = (ctx.content.label || '').trim();
  const safe = ctx.region?.safeH ?? H * 0.86;
  const D = S.display, ls = D.ls ?? -0.04;

  // ---- layout: the word holds centred in the safe area, label under it
  const fs = fitSize([text], D.font, D.weight, W * 0.82, Math.min(W, H) * 0.3 * (D.scale || 1), ls);
  const m2 = document.createElement('canvas').getContext('2d');
  m2.font = `${D.weight} ${fs}px "${D.font}"`;
  const capH = m2.measureText('H').actualBoundingBoxAscent;
  const mB = m2.measureText('Hg');
  const baseFrac = ((fs - (mB.fontBoundingBoxAscent + mB.fontBoundingBoxDescent)) / 2 + mB.fontBoundingBoxAscent) / fs;
  const labSize = Math.max(48, Math.min(60, fs * 0.21));
  const labGap = fs * 0.3 + 34;
  const groupH = capH + (labelTxt ? labGap + labSize * 0.75 : 0);
  // the label sits inside lane 4, whose width grows with the distance below the horizon (≈ LANE / eye height):
  // keep the horizon far enough above the word that the lane lines clear the label in any stage height
  m2.font = `${S.body.weight} ${labSize}px "${S.body.font}"`;
  const labW = labelTxt ? m2.measureText(labelTxt).width + (S.body.ls || 0) * labSize * labelTxt.length : 0;
  m2.font = `${D.weight} ${fs}px "${D.font}"`;
  const above = Math.max(fs * 0.62, labW * 1.25 * 1.25 / LANE - capH / 2 - labGap); // horizon height above the word's cap centre
  const YwMax = safe - groupH - 30 + capH / 2;
  const Yw = Math.min(YwMax, Math.max(clamp(safe * 0.48, groupH / 2 + 40, safe - groupH / 2 - 30) - groupH / 2 + capH / 2, H * 0.06 + above)); // cap centre of the word
  const Yh = Math.max(H * 0.03, Yw - above); // horizon above the word

  // ---- camera: fixed horizontal fov, principal point (horizon) shifted to Yh with a view offset
  const f = (W / 2) / Math.tan((76 / 2) * Math.PI / 180);
  const fullH = 2 * Math.max(Yh, H - Yh), offY = fullH / 2 - Yh;
  const cam = new THREE.PerspectiveCamera(2 * Math.atan(fullH / 2 / f) * 180 / Math.PI, W / fullH, 0.05, 200);
  cam.setViewOffset(W, fullH, 0, offY, W, H);

  // ---- timing + run: accelerate into the tape, then glide out
  const snapT = clamp(d * 0.36, 0.55, 1.1);
  const rs = 1.5, eyeY = 1.25;            // distance to the tape at contact, eye height
  const Dist = 16, Zf = Dist + rs;          // camera starts Zf from the tape
  const camX0 = -LANE / 2;                  // centre of lane 4
  const aLin = 0.3, vEnd = Dist * (aLin + 2 * (1 - aLin)) / snapT, tau = 0.38;
  const runS = t => {
    if (t <= snapT) { const u = Math.max(0, t) / snapT; return Dist * (aLin * u + (1 - aLin) * u * u); }
    return Dist + vEnd * tau * (1 - Math.exp(-(t - snapT) / tau));
  };
  const speed = t => (t <= snapT ? Dist * (aLin + 2 * (1 - aLin) * Math.max(0, t) / snapT) / snapT : vEnd * Math.exp(-(t - snapT) / tau));

  // tape: word on it is 62 % of its hold size at contact; tape is ~1.8x the cap height
  const kOn = 0.62;
  const tapeY = eyeY - (Yw - Yh) * rs / f;
  const tapeH = 0.82 * fs * rs / f * 1.0;
  const postX = TW / 2 + 0.2;

  // ---- renderer
  const canvas = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 2 });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const bgC = new THREE.Color(S.bg), inkC = new THREE.Color(S.ink);
  scene.fog = new THREE.Fog(bgC, 7, 34);
  const disposables = [];
  const mat = o => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...o }); disposables.push(m); return m; };
  const geo = g => (disposables.push(g), g);
  const canvasTex = (c, opts = {}) => {
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    Object.assign(t, opts); disposables.push(t); return t;
  };

  // track surface: lane lines, hurdle ticks and a fine grain, tiled along the run
  const MW = TW + 0.6, TILE = 8;
  const tc = document.createElement('canvas'); tc.width = 1024; tc.height = 1024;
  {
    const g = tc.getContext('2d'), px = 1024 / MW, pz = 1024 / TILE;
    g.fillStyle = mixHex(S.bg, S.ink, 0.07); g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = S.ink;
    for (let i = 0; i < 9000; i++) { g.globalAlpha = 0.03 + rand(i * 3.1) * 0.05; g.fillRect(rand(i * 7.7) * 1024, rand(i * 1.3 + 9) * 1024, 1.6, 1.6); }
    g.globalAlpha = 0.92;
    for (let k = 0; k <= LANES; k++) {
      const x = (0.3 + k * LANE) * px, w = (k === 0 || k === LANES ? 0.1 : 0.05) * px;
      g.fillRect(x - w / 2, 0, w, 1024);
      if (k > 0 && k < LANES) for (let z = 0; z < TILE; z += 4) g.fillRect(x - 0.14 * px, (z + 1.3) * pz, 0.28 * px, 0.06 * pz);
    }
  }
  const trackTex = canvasTex(tc, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });
  const TL = Zf + 80;
  trackTex.repeat.set(1, TL / TILE);
  const track = new THREE.Mesh(geo(new THREE.PlaneGeometry(MW, TL)), mat({ map: trackTex }));
  track.rotation.x = -Math.PI / 2; track.position.set(0, 0, 6 - TL / 2); scene.add(track);

  // lane numbers painted in each lane: one row mid-run, one just before the finish
  const laneNum = n => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 384;
    const g = c.getContext('2d'); g.fillStyle = S.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `${D.weight} 330px "${D.font}"`; g.fillText(String(n), 128, 352);
    return canvasTex(c);
  };
  const numGeo = geo(new THREE.PlaneGeometry(0.72, 1.08));
  const numMats = Array.from({ length: LANES }, (_, i) => mat({ map: laneNum(i + 1), transparent: true, opacity: 0.9, depthWrite: false }));
  for (const zRow of [Zf - 8.5, Zf - 1.9]) for (let i = 0; i < LANES; i++) {
    const m = new THREE.Mesh(numGeo, numMats[i]);
    m.rotation.x = -Math.PI / 2; m.position.set(-TW / 2 + (i + 0.5) * LANE, 0.004, -zRow); scene.add(m);
  }
  // finish line + tape posts
  const inkMat = mat({ color: S.ink });
  const fin = new THREE.Mesh(geo(new THREE.PlaneGeometry(TW + 0.1, 0.1)), inkMat);
  fin.rotation.x = -Math.PI / 2; fin.position.set(0, 0.005, -Zf); scene.add(fin);
  const postGeo = geo(new THREE.BoxGeometry(0.07, tapeY + tapeH / 2 + 0.12, 0.07));
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(postGeo, inkMat); p.position.set(sx * postX, (tapeY + tapeH / 2 + 0.12) / 2, -Zf); scene.add(p); }

  // ---- the tape: two ribbon halves (tear point = runner's lane), posed in closed form every frame
  const N = 90;
  const accentC = new THREE.Color(S.accent);
  const tapeMat = mat({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, fog: false });
  const halves = [-1, 1].map(sgn => {
    const L = sgn < 0 ? camX0 + postX : postX - camX0;
    const g = geo(new THREE.BufferGeometry());
    const pos = new Float32Array((N + 1) * 2 * 3), col = new Float32Array((N + 1) * 2 * 3), idx = [];
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(g, tapeMat); mesh.frustumCulled = false; scene.add(mesh);
    return { sgn, L, g, pos, col };
  });
  // samples along a half get denser near the tear (that's what the camera sees)
  const aAt = (i, L) => L * Math.pow(i / N, 1.8);
  const pt = new THREE.Vector3(), tmp = [];
  // local pose (relative to the tear point) of a point `a` metres from the tear, dt seconds after the snap
  const pose = (sgn, a, dt, t) => {
    if (dt <= 0) return [sgn * a, 0.012 * Math.sin(a * 2.2 - t * 7), 0, 0];
    const e = Math.exp(-a / 1.1), on = clamp(dt * 7);
    const rec = 1.5 * spring(dt, 0.85, 0.4);                    // elastic recoil outwards
    const x = sgn * (a + rec * e);
    const y = -(0.45 * spring(dt - 0.05, 0.9, 0.35) + 1.6 * dt * dt) * e * e   // droop on a spring, then gravity
      + 0.11 * Math.sin(a * 6 - dt * 26) * e * on * Math.exp(-dt * 2.2);    // whip wave running down the tape
    const z = 0.9 * ease.outCubic(clamp(dt / 0.6)) * e;          // trails back past the runner
    const roll = 2.2 * Math.sin(a * 4.2 - dt * 19) * e * on;      // ribbon twist
    return [x, y, z, roll];
  };

  // ---- speed lines (2D, projected from world streaks)
  const dpr = window.devicePixelRatio || 1;
  const sl = el('canvas', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: 3 });
  sl.width = Math.round(W * dpr); sl.height = Math.round(H * dpr);
  const g2 = sl.getContext('2d');
  const STREAKS = Array.from({ length: 54 }, (_, i) => {
    const side = rand(i * 5.3) < 0.5 ? -1 : 1;
    const hi = rand(i * 2.9 + 4) < 0.2;
    return { x: camX0 + side * (hi ? rand(i * 8.1) * 4 : 1.1 + rand(i * 8.1) * 4.2), y: hi ? 2.1 + rand(i * 3.7) * 2.2 : 0.25 + rand(i * 3.7) * 1.9, ph: rand(i * 11.3 + 1), w: 0.6 + rand(i * 6.6) };
  });
  const SP = 24;

  // ---- the word: an onBand copy rides on the tape, the ink copy takes over as the tape tears
  const layer = (z) => el('div', shell.panel, { position: 'absolute', left: '0', top: '0', width: W + 'px', height: H + 'px', zIndex: z, pointerEvents: 'none' });
  const wordEl = (parent, color) => {
    const e = el('div', parent, { position: 'absolute', left: '0', top: '0', width: W + 'px', textAlign: 'center', whiteSpace: 'nowrap',
      fontFamily: `"${D.font}"`, fontWeight: D.weight, fontSize: fs + 'px', lineHeight: fs + 'px', letterSpacing: ls + 'em', color,
      transformOrigin: `50% ${baseFrac * fs - capH / 2}px`, textIndent: (ls * fs) + 'px' });
    e.textContent = text; return e;
  };
  const cL = layer(20), cI = layer(21);
  const words = [wordEl(cL, S.onBand), wordEl(cI, S.ink)];
  // after the tear the tape lives on as a thin finish rule under the word
  const wordW = m2.measureText(text).width + ls * fs * (text.length - 1);
  const ruleH = Math.max(8, fs * 0.035), ruleY = Yw + capH / 2 + labGap * 0.42;
  const rule = el('div', shell.panel, { position: 'absolute', left: W / 2 - wordW / 2 + 'px', top: ruleY - ruleH / 2 + 'px', width: wordW + 'px', height: ruleH + 'px', background: S.accent, zIndex: 21, transformOrigin: '50% 50%' });
  const label = labelTxt ? new KineticText(shell.panel, [{ at: 0, text: labelTxt, dur: 0.45 }], {
    family: S.body.font, weight: S.body.weight, size: labSize, ls: S.body.ls, color: S.muted, x: W / 2,
    y: Yw + capH / 2 + labGap + labSize * 0.72, z: 22, stagger: 0.012 }) : null;

  const project = (x, y, z, cx, cy, cz) => { const r = cz - z; return [W / 2 + f * (x - cx) / r, Yh + f * (cy - y) / r, r]; };

  return {
    sounds: [{ t: snapT, s: 'swipe-zoom' }, { t: snapT + 0.35, s: 'chime' }], // lib/sfx.mjs
    frame(t) {
      shell.frame(t, d, [W / 2, Yh]);
      const s = runS(t), v = speed(t), dt = t - snapT;
      // stride bob, calming down into the contact so the word lands steady
      const bob = clamp(1 - seg(t, snapT - 0.3, snapT - 0.04));
      const camX = camX0 + 0.025 * Math.sin(t * Math.PI * 3.4) * bob;
      const camY = eyeY + 0.035 * Math.sin(t * Math.PI * 6.8 + 1) * bob;
      const camZ = -s;
      cam.position.set(camX, camY, camZ);
      cam.updateMatrixWorld();

      // tape tear point: world-fixed until contact, then carried along with the runner
      const tz = dt <= 0 ? -Zf : -s - rs;
      for (const h of halves) {
        const { pos, col, sgn, L } = h;
        for (let i = 0; i <= N; i++) {
          const a = aAt(i, L);
          const [x, y, z, roll] = pose(sgn, a, dt, t);
          const a2 = aAt(Math.min(N, i + 1), L) + (i === N ? 0.01 : 0), a1 = aAt(Math.max(0, i - 1), L);
          const p2 = pose(sgn, a2, dt, t), p1 = pose(sgn, a1 === a2 ? a - 0.01 : a1, dt, t);
          // tangent, then the ribbon's "up" twisted around it
          let tx = p2[0] - p1[0], ty = p2[1] - p1[1], tzz = p2[2] - p1[2];
          const tl = Math.hypot(tx, ty, tzz) || 1; tx /= tl; ty /= tl; tzz /= tl;
          // n = T x up(0,1,0) = (-tz, 0, tx); up' = cos*up + sin*n (orthogonalised enough for a ribbon)
          const c = Math.cos(roll), sn = Math.sin(roll);
          const ux = sn * -tzz, uy = c, uz = sn * tx;
          const hh = tapeH / 2;
          const X = camX0 + x, Y = tapeY + y, Z = tz + z;
          const o = i * 6;
          pos[o] = X + ux * hh; pos[o + 1] = Y + uy * hh; pos[o + 2] = Z + uz * hh;
          pos[o + 3] = X - ux * hh; pos[o + 4] = Y - uy * hh; pos[o + 5] = Z - uz * hh;
          // shade: the back of the twisting ribbon and its lower edge sit a touch darker
          const sh = 0.7 + 0.3 * Math.abs(c);
          col[o] = accentC.r * sh; col[o + 1] = accentC.g * sh; col[o + 2] = accentC.b * sh;
          col[o + 3] = accentC.r * sh * 0.9; col[o + 4] = accentC.g * sh * 0.9; col[o + 5] = accentC.b * sh * 0.9;
        }
        h.g.attributes.position.needsUpdate = true; h.g.attributes.color.needsUpdate = true;
      }
      renderer.render(scene, cam);

      // speed lines
      g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, H);
      const vn = clamp(v / vEnd);
      if (vn > 0.03) {
        g2.lineCap = 'round';
        for (const k of STREAKS) {
          const r0 = SP * (((k.ph - s / SP) % 1 + 1) % 1);
          if (r0 < 0.35) continue;
          const len = clamp(v * 0.05 * (0.6 + k.w * 0.6), 0.05, 4.5);
          const [x0, y0] = project(k.x, k.y, camZ - r0, camX, camY, camZ);
          const [x1, y1] = project(k.x, k.y, camZ - r0 - len, camX, camY, camZ);
          const a = vn * vn * 0.8 * clamp((15 - r0) / 7) * clamp(r0 / 1.2);
          if (a < 0.01) continue;
          const gr = g2.createLinearGradient(x0, y0, x1, y1);
          gr.addColorStop(0, S.ink); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g2.strokeStyle = gr; g2.globalAlpha = a;
          g2.lineWidth = clamp(f * 0.016 * k.w / r0, 1.2, 9);
          g2.beginPath(); g2.moveTo(x0, y0); g2.lineTo(x1, y1); g2.stroke();
        }
        g2.globalAlpha = 1;
      }

      // the word: rides on the tape, then lifts off and settles to its hold size
      let sc, wx, wy;
      if (dt <= 0) {
        const [px, py, r] = project(camX0, tapeY, -Zf, camX, camY, camZ);
        sc = kOn * rs / Math.max(r, 0.2); wx = px - W / 2; wy = py - Yw;
      } else {
        const sp = spring(dt, 2.3, 0.55);
        const punch = 0.035 * Math.exp(-dt * 5) * Math.sin(dt * 2 * Math.PI * 3);
        sc = lerp(kOn, 1, sp) + punch + 0.025 * ease.outCubic(seg(t, snapT, d));
        wx = 0; wy = 0;
      }
      const tf = `translate(${wx}px, ${wy + Yw - (baseFrac * fs - capH / 2)}px) scale(${sc})`;
      for (const w of words) w.style.transform = tf;
      // colour hand-off: onBand while on the tape, ink once the tape has torn away
      const cx = seg(dt, 0.02, 0.12);
      cL.style.display = cx < 1 && t > 0.02 ? '' : 'none'; cL.style.opacity = 1 - cx;
      cI.style.display = cx > 0 ? '' : 'none'; cI.style.opacity = cx;
      const rp = ease.outExpo(seg(dt, 0.12, 0.6));
      rule.style.display = rp > 0 ? '' : 'none';
      rule.style.transform = `scaleX(${rp * sc})`;
      label?.frame(t - snapT - 0.2);
    },
    dispose() {
      for (const x of disposables) x.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
