// "Open in CapCut": an engine clip as an editable CapCut 9.4 project (tools/capcut/draft.py).
//   main track  base.mp4 (the 9:16 framing without zooms), one piece per shot; the zooms are eased scale keyframes
//               (+ a y shift that keeps the face where it was), so they can be moved or changed in CapCut
//   text track  the captions as real CapCut text (one block per caption group, same timing as in the app)
//   overlays    every rendered graphic (clips/NN-template.mov, ProRes 4444 with alpha) on its own track
//   outro       assets/outro.mp4 at the end, when Lucas's outro is there
// Media is copied to ~/Movies/BTA Editor/<clip>/ because CapCut is sandboxed and only reads under ~/Movies.
// CapCut must be closed while a project is added (it rewrites its project list when it quits).
import { copyFile, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { ROOT, PY, run, readJSON } from './util.mjs';
import { probe } from './analyze.mjs';
import { captionStyle, captionGroups } from '../shared/captions.mjs';

const MOVIES = join(homedir(), 'Movies', 'BTA Editor');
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

  // one piece per shot (the cuts stay visible); each zoom as keyframes: 1.0 → peak (landing on the word) → hold → 1.0.
  // CapCut scales around the centre, so y moves the picture down to keep the face where it was (y up, ±1 = half the canvas)
  const video = edit.shots.map(s => ({ path: base, source_start: s.s, duration: +(s.e - s.s).toFixed(3), start: s.s }));
  const byShot = new Map();
  for (const z of edit.zooms || []) {
    const i = edit.shots.findIndex(s => z.t1 > s.s && z.t1 <= s.e);
    if (i < 0) continue;
    const kf = (t, scale) => ({ t: +t.toFixed(3), scale: +scale.toFixed(4), x: 0, y: +(-2 * (0.5 - FACE_Y) * (scale - 1)).toFixed(4) });
    const end = Math.min(z.t3, edit.shots[i].e - 0.02);
    byShot.set(i, [...(byShot.get(i) || []), kf(z.t0, 1), kf(z.t1, z.scale), kf(Math.min(z.t2, end), z.scale), kf(end, 1)]);
  }
  const zooms = [...byShot].map(([video_index, keyframes]) => ({ video_index, keyframes }));
  const outro = join(ROOT, 'assets', 'outro.mp4');
  if (await exists(outro)) {
    await copyFile(outro, join(media, 'outro.mp4'));
    video.push({ path: join(media, 'outro.mp4'), source_start: 0, duration: +(await probe(outro)).duration.toFixed(3), start: edit.duration });
  }

  const texts = [];
  if (cap?.on && cap.words?.length) {
    const st = captionStyle(cap);
    const bands = P.layout?.captionBands || [];
    for (const G of captionGroups(cap.words, st)) {
      const words = cap.words.slice(G.i0, G.i1 + 1).map(w => w.w).join(' ');
      const band = bands.find(b => G.s + 0.05 >= b.s && G.s + 0.05 < b.e);
      texts.push({ text: st.upper ? words.toUpperCase() : words, start: +G.s.toFixed(3), duration: +Math.max(0.2, G.e - G.s).toFixed(3),
        y: +((0.5 - (band?.y ?? 0.72)) * 2).toFixed(3), size: 11, color: '#FFFFFF', bold: true });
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

  const spec = { canvas: { w: 1080, h: 1920, fps: Math.round(P.fps || 25) }, video, zooms, texts, overlays, audio: [] };
  const specPath = join(media, 'spec.json');
  await writeFile(specPath, JSON.stringify(spec, null, 1));
  // CAPCUT_DRY=1: build and check the project without adding it to CapCut (for testing while CapCut is open)
  const out = await run(PY, [join(ROOT, 'tools', 'capcut', 'draft.py'), specPath, '--name', name, ...(process.env.CAPCUT_DRY ? [] : ['--install'])], { timeout: 120000 });
  return { name, log: out.trim().split('\n').slice(-3) };
}
