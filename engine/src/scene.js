// Hosts one B-roll moment. Two modes:
//  ?render  -> window.renderAt(t) poses a frame (the server screenshots it)
//  preview  -> embedded in the review page; the parent posts {type:'moment'} and {type:'time'}
import { stage as S } from './util.js';
import { FONTS, STYLES, DEFAULT_STYLE } from '/shared/styles.mjs';
import { regionPx } from '/shared/layout.mjs';
import { TEMPLATES, imageFile } from '/shared/templates.mjs';
import * as cut from '../templates/cutaways.js';
import * as ov from '../templates/overlays.js';
import * as sp from '../templates/split.js';
import { captionLayer } from './captions.js';
import { safeFit, safeBox } from './safefit.js';

const T = { ...cut, ...ov, ...sp };
delete T.wrap;
const q = new URLSearchParams(location.search);
const project = q.get('project');
const RENDER = q.has('render');
const stageEl = document.getElementById('stage');

// fonts
const css = Object.entries(FONTS).map(([name, f]) => `@font-face{font-family:"${name}";src:url(/assets/fonts/${f.file}) format("truetype");font-weight:${f.weight};}`).join('');
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));

// library checks run without a project: plain 9:16, no faces, a typical stacked BTA layout
const CHECK_LAYOUT = { stacked: true, seam: 0.5, caption: { top: 0.46, bottom: 0.54 }, wordmark: { x: 0.68, y: 0.1, w: 0.23, h: 0.08 }, regions: { top: { y0: 0, y1: 0.452 }, bottom: { y0: 0.552, y1: 1 } } };
const info = project ? await (await fetch(`/api/projects/${project}/info`)).json()
  : { width: 1080, height: Math.round(1080 * (+q.get('aspect') || 16 / 9)), fps: 30, frames: 9999, faces: [], faceFps: 4, style: DEFAULT_STYLE, layout: CHECK_LAYOUT, text: [] };
const FULL_H = Math.round(1080 * info.height / info.width);
S.W = 1080; S.H = FULL_H;
Object.assign(stageEl.style, { width: S.W + 'px', height: S.H + 'px' });
// captions (raw clips): a layer under the stage. Graphics renders (?render&moment) never draw it; the
// captions pass renders it alone (?render&captions); the review page's preview shows both.
const capEl = document.getElementById('captions');
Object.assign(capEl.style, { width: S.W + 'px', height: S.H + 'px' });
const CAPTIONS_ONLY = RENDER && q.has('captions');
const caps = captionLayer(capEl, FULL_H);
if (project && (!RENDER || CAPTIONS_ONLY)) {
  const c = await (await fetch(`/api/projects/${project}/captions`)).json().catch(() => null);
  if (c) await caps.set(c, info.layout);
}
if (CAPTIONS_ONLY) stageEl.style.display = 'none';
window.captionsAt = t => caps.frame(t);
// sample images for library checks (no project)
const SAMPLE_IMG = { person: '/library/_assets/person-cut.png', logo: '/library/_assets/logo.png', photo: '/library/_assets/photo.jpg' };

const imgCache = new Map();
const loadImg = src => {
  if (!imgCache.has(src)) imgCache.set(src, new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
  return imgCache.get(src);
};

let libVersion = Date.now();
let current = null, footageImg = null, footageVid = null, momentStart = 0, playing = false;

// Loading is async (fonts, stills, images, the graphic's module); the swap onto the stage is not. When
// scrubbing across several moments quickly, only the newest request gets to swap in, so an older,
// slower load can never replace the graphic that belongs to where the playhead is.
let buildToken = 0;
async function build(moment, styleKey) {
  const my = ++buildToken;
  const style = STYLES[styleKey] || STYLES[DEFAULT_STYLE];
  // every font of the look (display, body and the condensed one) before the first frame, so nothing is
  // ever drawn in a fallback face and then re-laid out
  await Promise.all([style.display, style.body, style.cond].filter(Boolean).map(f => document.fonts.load(`${f.weight} 100px "${f.font}"`)));
  // the hook title's own faces (heavier Inter, Anton for the headline look)
  await Promise.all(['850 100px "Inter"', '400 100px "Anton"', '800 100px "Inter Tight"', '600 100px "Inter"'].map(f => document.fonts.load(f).catch(() => {}))); // + the call-to-action cards' faces
  // preload stills and the logo so templates can use them synchronously
  const stills = new Map();
  // every `times` field (any list of seconds), not just "stills"; review clips (?clip=<Short id>) use that Short's frames
  const times = [...new Set(Object.values(moment.content || {}).filter(v => Array.isArray(v) && v.length && v.every(x => typeof x === 'number' && isFinite(x))).flat())];
  const clip = q.get('clip');
  for (const [i, t] of times.entries()) {
    stills.set(t, await loadImg(project ? `/api/projects/${project}/still?t=${(+t).toFixed(2)}` : clip ? `/api/clipstill?clip=${encodeURIComponent(clip)}&t=${(+t).toFixed(2)}` : `/library/_assets/still${(i % 3) + 1}.jpg`));
  }
  const logo = style.logo ? await loadImg(style.logo) : null;
  // image fields: the downloaded (and for people cut-out) file, or a sample in library checks
  const images = new Map(), photos = new Map();
  const fields = TEMPLATES[moment.template]?.fields || {};
  for (const [k, v] of Object.entries(moment.content || {})) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || !('q' in v || 'file' in v)) continue;
    const f = imageFile(v);
    const src = project && f ? `/projects/${project}/images/${f}` : !project ? SAMPLE_IMG[v.kind || fields[k]?.kind || 'photo'] : null;
    images.set(k, src ? await loadImg(src) : null);
    // the photo itself (not the cut-out) with its face box, for round portraits
    photos.set(k, project && v.file ? { img: await loadImg(`/projects/${project}/images/${v.file}`), face: v.face || null } : null);
  }
  // real footage (engine/templates/cutaways.js footage): its frames, cut beforehand into the project (lib/footage.mjs)
  const frames = moment.template === 'footage' && project && moment.content?.folder
    ? await Promise.all(Array.from({ length: Math.min(400, +moment.content.count || 0) }, (_, i) => loadImg(`/projects/${project}/${moment.content.folder}/f_${String(i + 1).padStart(4, '0')}.jpg`)))
    : [];
  let fn = T[moment.template];
  if (!fn) {
    // library graphic: /library/<slug>/scene.js, default export (ctx) => ({ frame(t), dispose?() })
    const mod = await import(`/library/${moment.template}/scene.js?v=${q.get('v') || libVersion}`);
    fn = mod.default;
  }
  if (!fn) throw new Error('unknown template ' + moment.template);
  if (my !== buildToken) return false;
  // everything is loaded: swap synchronously from here on
  try { current?.tpl.dispose?.(); } catch {}
  stageEl.innerHTML = '';
  // a photo sits under the captions (like footage); every other graphic over them
  stageEl.style.zIndex = moment.template === 'photo' || moment.template === 'footage' ? '0' : '2'; capEl.style.zIndex = '1';
  // half-screen moments: the graphic gets its own stage (1080 x region height) placed in that half
  const place = moment.type === 'half' || ['top', 'bottom'].includes(moment.place) ? (moment.place === 'top' ? 'top' : 'bottom') : 'full';
  const reg = place === 'full' ? { top: 0, h: FULL_H } : regionPx(info.layout, place, FULL_H);
  S.H = reg.h;
  const root = document.createElement('div');
  Object.assign(root.style, { position: 'absolute', left: '0', top: reg.top + 'px', width: S.W + 'px', height: S.H + 'px', overflow: place === 'full' ? 'visible' : 'hidden' });
  stageEl.appendChild(root);
  momentStart = moment.start;
  const d = Math.max(0.3, moment.end - moment.start);
  if (moment.template === 'pip') {
    if (RENDER) footageImg = footageImg || new Image();
    else if (!footageVid) {
      // preview: copy frames straight from the review page's own player (same origin), so the
      // split screen can never drift or stutter from seeking a second video
      footageVid = Object.assign(document.createElement('canvas'), { width: Math.round(info.width / 2), height: Math.round(info.height / 2) });
    }
  }
  const ctx = {
    root, d, id: moment.id, start: moment.start, style, content: moment.content, faces: info.faces || [], faceFps: info.faceFps || 4,
    // TikTok's For You buttons (shared/safe.mjs): safe = the box of this stage they leave free. safeH (the old rule,
    // bottom ~14 %) stays as the library was built with it: those graphics lay out as designed, and safefit.js
    // scales and shifts them into the box as a whole (a tighter layout ran their minimum font sizes into each other)
    place, region: { top: reg.top, h: reg.h, fullH: FULL_H, safeH: Math.min(reg.h, Math.round(FULL_H * 0.86) - reg.top) }, layout: info.layout || null, text: info.text || [],
    safe: safeBox({ top: reg.top, h: reg.h, fullH: FULL_H }, S.W),
    assets: {
      still: t => stills.get(t) || null,
      image: key => images.get(key) || null,
      photo: key => photos.get(key) || null, // { img, face: {x, y, w, h} 0..1 } or null
      logo,
      footage: () => (RENDER ? footageImg : footageVid),
      frames: () => frames,
    },
  };
  current = { tpl: fn(ctx), d, moment };
  // whatever the graphic does, its text ends up clear of TikTok's buttons (engine/src/safefit.js)
  try { current.fit = safeFit(ctx, current.tpl, S.W); } catch (e) { current.fit = { error: String(e.message || e) }; }
  window.safeFitInfo = current.fit;
  return true;
}

// render mode: the server calls renderAt(t) for every (sub)frame
window.renderAt = async (t) => {
  if (current?.tpl.footage && RENDER) {
    const f = Math.min(info.frames - 1, Math.max(0, Math.round((momentStart + t) * info.fps)));
    const src = `/projects/${project}/frames/${current.moment.id}/f_${String(f).padStart(6, '0')}.jpg`;
    if (footageImg.getAttribute('src') !== src) { footageImg.src = src; await footageImg.decode().catch(() => {}); }
  }
  current?.tpl.frame(t);
  return true;
};
window.loadMoment = async (moment, style) => { await build(moment, style); return true; };
// sound effects (lib/sfx.mjs): when the graphic on stage wants a sound, [{t, s}] in seconds of the moment
window.soundCues = () => current?.tpl.sounds || [];

if (RENDER) {
  if (q.get('moment') && project) {
    const r = await fetch(`/api/projects/${project}/moment/${q.get('moment')}`);
    if (r.ok) await build(await r.json(), q.get('style') || info.style);
  }
  window.READY = true;
} else {
  // preview: fit the stage into the iframe and follow the parent's clock
  const fit = () => { const s = innerWidth / S.W; stageEl.style.transform = capEl.style.transform = `scale(${s})`; };
  addEventListener('resize', fit); fit();
  // the last time the parent sent, for which moment; drawn whenever it or the graphic changes.
  // A time for another moment than the one on stage hides the stage instead of drawing the wrong graphic.
  // (The library page's hover previews send no id: they always mean the graphic on stage.)
  let last = null, lastCap = 0;
  const show = () => {
    if (!current || !last || last.t < 0 || (last.id && last.id !== current.moment.id)) { stageEl.style.display = 'none'; return; }
    const t = last.t, inside = t >= 0 && t <= current.d;
    stageEl.style.display = inside ? '' : 'none';
    if (footageVid && current.tpl.footage && inside) {
      const src = parent.document.querySelector('.screen video');
      if (src?.readyState >= 2) footageVid.getContext('2d').drawImage(src, 0, 0, footageVid.width, footageVid.height);
    }
    if (inside) current.tpl.frame(t);
  };
  addEventListener('message', async (e) => {
    const m = e.data || {};
    if (m.type === 'reload-library') { libVersion = Date.now(); return; }
    if (m.type === 'captions') { await caps.set(m.captions, info.layout); caps.frame(lastCap); return; }
    // the clip was framed again for its half-screen graphics: new caption heights and halves (the page sends the
    // moment again, so a graphic is rebuilt in its new region)
    if (m.type === 'layout') { info.layout = m.layout; caps.place(m.layout); caps.frame(lastCap); return; }
    if (m.type === 'captime') { lastCap = m.t; caps.frame(m.t); return; }
    if (m.type === 'moment') {
      if (await build(m.moment, m.style)) { show(); parent.postMessage({ type: 'ready', id: m.moment.id }, '*'); }
    } else if (m.type === 'time') {
      last = { id: m.id, t: m.t };
      show();
    }
  });
  parent.postMessage({ type: 'scene-ready' }, '*');
}
