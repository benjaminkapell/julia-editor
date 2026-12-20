// "Open in CapCut": an engine clip as an editable CapCut 9.4 project (tools/capcut/draft.py).
//   main track  base.mp4 (the 9:16 framing without zooms, pauses already cut), one piece per cut; the zooms are scale keyframes
//               (+ a y shift that keeps the face where it was), so they can be moved or changed in CapCut
//   text track  the captions as real CapCut text (one block per caption group, same timing as in the app)
//   overlays    every rendered graphic (clips/NN-template.mov, ProRes 4444 with alpha) on its own track
//   brand       the BTA logo (top right, its own track, not under full-screen graphics) and Lucas's outro
//               (assets/outro.mov, its own track), sliding in 0.5 s before the end
// Media is copied to ~/Movies/Julia Editor/CapCut/<clip>/ because CapCut is sandboxed and only reads under ~/Movies.
// CapCut must be closed while a project is added (it rewrites its project list when it quits).
import { copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { ROOT, PY, run, readJSON } from './util.mjs';
import { brandAssets, OUTRO_OVERLAP, WATERMARK } from './render.mjs';
import { brandOf } from './brands.mjs';
import { captionStyle, captionGroups, bandPieces, afterHook, hookEnd, outsideGaps, titleGaps } from '../shared/captions.mjs';
import { safeCenterX } from '../shared/safe.mjs';

const MOVIES = join(homedir(), 'Movies', 'Julia Editor', 'CapCut');
const FACE_Y = 0.38; // tools/reframe.py puts the face here in close-ups
const exists = p => stat(p).then(() => true, () => false);

export const capcutRunning = () => run('pgrep', ['-f', 'CapCut.app/Contents/MacOS/CapCut']).then(() => true, () => false);

export async function quitCapcut() {
  await run('osascript', ['-e', 'tell application "CapCut" to quit']).catch(() => {});
  for (let i = 0; i < 40; i++) { if (!(await capcutRunning())) return true; await new Promise(r => setTimeout(r, 500)); }
  return false;
}

// what the rendered graphics depend on: the approved moments and the look. Saving an unchanged plan
// keeps the same fingerprint (comparing file times did not: every save looked like a change).
export function planHash(plan, style) {
  const ms = (plan?.moments || []).filter(m => m.approved)
    .map(m => [m.template, m.start, m.end, m.type, m.place, m.content]);
  return createHash('sha1').update(JSON.stringify([style || '', ms])).digest('hex').slice(0, 16);
}

// what's missing before the project can go to CapCut: the graphics must be rendered from the current plan
export async function capcutReady(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  if (!P.engine) return 'Only clips made by the engine can open in CapCut';
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  if (!plan.moments.some(m => m.approved)) return null; // no graphics: nothing to render first (captions go as CapCut text)
  const files = new Set(await readdir(join(dir, 'clips')).catch(() => []));
  const stale = !P.rendered || P.renderedHash !== planHash(plan, P.style)
    || plan.moments.some((m, i) => m.approved && !files.has(`${String(i + 1).padStart(2, '0')}-${m.template}.mov`));
  return stale ? 'render' : null;
}

export async function exportToCapcut(dir) {
  const P = await readJSON(join(dir, 'project.json'));
  const edit = await readJSON(join(dir, 'edit.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const cap = await readJSON(join(dir, 'captions.json'), null);
  const stamp = new Date().toLocaleString('sv-SE', { hour12: false }).slice(0, 16).replace(' ', ' ').replace(':', '.');
  const title = (P.name || 'BTA clip').replace(/[^\p{L}\p{N} .,!?&'-]/gu, '').trim().slice(0, 50);
  const name = `BTA ${stamp} ${title}`;
  const media = join(MOVIES, `${P.id}`);
  await mkdir(media, { recursive: true });
  const base = join(media, 'base.mp4');
  await copyFile(join(dir, 'base.mp4'), base);

  // one piece per cut (camera cuts and jump cuts stay visible); each close-up carries its zoom curve as keyframes
  // (tools/reframe.py writes them: jump-cut level x slow creep x the pushes on the picked words). CapCut scales around
  // the centre, so y moves the picture down to keep the face where it was (y up, ±1 = half the canvas)
  const video = edit.shots.map(s => ({ path: base, source_start: s.s, duration: +(s.e - s.s).toFixed(3), start: s.s }));
  const zooms = edit.shots.map((s, video_index) => s.keys?.length ? {
    video_index, keyframes: s.keys.map(([t, scale]) => ({ t, scale, x: 0, y: +(-2 * (0.5 - FACE_Y) * (scale - 1)).toFixed(4) })),
  } : null).filter(Boolean);

  const texts = [];
  const br = brandOf(P)?.outro === false ? null : await brandAssets(); // another brand: no BTA logo/outro (lib/brands.mjs)
  const stopAt = br ? edit.duration - OUTRO_OVERLAP : Infinity;
  if (cap?.on && cap.words?.length) {
    const st = captionStyle(cap);
    const bands = P.layout?.captionBands || [];
    for (const G of outsideGaps(afterHook(captionGroups(cap.words, st), hookEnd(plan)), titleGaps(plan))) {
      const words = cap.words.slice(G.i0, G.i1 + 1).map(w => w.w).join(' ');
      // captions stop where the outro starts (CapCut's text track sits above it), and a caption that runs across a
      // change of picture (a half-screen graphic ends) is split so each piece sits at the right height
      const end = Math.min(G.e, stopAt);
      if (end - G.s < 0.15) continue;
      for (const p of bands.length ? bandPieces(bands, G.s, end) : [{ s: G.s, e: end, y: 0.66 }]) {
        texts.push({ text: st.upper ? words.toUpperCase() : words, start: +p.s.toFixed(3), duration: +(p.e - p.s).toFixed(3),
          x: +((safeCenterX - 0.5) * 2).toFixed(3), y: +((0.5 - p.y) * 2).toFixed(3), size: 11, color: '#FFFFFF', bold: true }); // inside TikTok's safe zone
      }
    }
  }

  const overlays = [];
  for (const [i, m] of plan.moments.entries()) {
    if (!m.approved) continue;
    const f = `${String(i + 1).padStart(2, '0')}-${m.template}.mov`;
    if (!(await exists(join(dir, 'clips', f)))) continue;
    await copyFile(join(dir, 'clips', f), join(media, f));
    overlays.push({ path: join(media, f), start: m.start, duration: +(m.end - m.start).toFixed(3) });
  }

  // the BTA logo (one track, left out under full-screen graphics) and Lucas's outro, sliding in 0.5 s before the end
  if (br) {
    await copyFile(br.logo, join(media, 'logo.png'));
    await copyFile(br.outro, join(media, 'outro.mov'));
    const at = Math.max(0, edit.duration - OUTRO_OVERLAP);
    const full = plan.moments.filter(m => m.approved && m.type === 'cutaway').map(m => [m.start, m.end]).sort((a, b) => a[0] - b[0]);
    let t = 0;
    for (const [s0, e0] of [...full, [at, at]]) {
      if (s0 - t > 0.1) overlays.push({ path: join(media, 'logo.png'), start: +t.toFixed(3), duration: +(Math.min(s0, at) - t).toFixed(3), track: 'logo' });
      t = Math.max(t, e0);
    }
    overlays.push({ path: join(media, 'outro.mov'), start: +at.toFixed(3), duration: +br.outroLength.toFixed(3), track: 'outro' });
  }

  // testimonials: the Digital Founders Camp watermark as its own track over the whole clip (as in the rendered video)
  if (!br && P.engine?.testimonial) {
    await copyFile(WATERMARK, join(media, 'watermark.png'));
    overlays.push({ path: join(media, 'watermark.png'), start: 0, duration: +edit.duration.toFixed(3), track: 'logo' });
  }

  const spec = { canvas: { w: 1080, h: 1920, fps: Math.round(P.fps || 25) }, video, zooms, texts, overlays, audio: [] };
  const specPath = join(media, 'spec.json');
  await writeFile(specPath, JSON.stringify(spec, null, 1));
  // CAPCUT_DRY=1: build and check the project without adding it to CapCut (for testing while CapCut is open)
  const out = await run(PY, [join(ROOT, 'tools', 'capcut', 'draft.py'), specPath, '--name', name, ...(process.env.CAPCUT_DRY ? [] : ['--install'])], { timeout: 120000 });
  return { name, log: out.trim().split('\n').slice(-3) };
}
