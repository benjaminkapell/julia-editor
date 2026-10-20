// Upload -> playable source.mp4, transcript, face track, contact sheets, then the plan.
import { mkdir, readdir, rm, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { run, PY, ROOT, readJSON, writeJSON } from './util.mjs';
import { planVideo } from './plan.mjs';
import { analyzeLayout } from '../shared/layout.mjs';
import { tracker } from './progress.mjs';
import { markKeywords } from './captions.mjs';
import { writeStarterPlan } from './clipmaker.mjs';

// ffmpeg with its real position reported (-progress): onFrac gets 0..1 of the video's duration
const ffmpegP = (args, duration, onFrac) => run('ffmpeg', ['-progress', 'pipe:1', '-nostats', ...args], {
  onLine: l => { const m = l.match(/^out_time_us=(\d+)/); if (m && duration) onFrac(Number(m[1]) / 1e6 / duration); },
});
// "PROGRESS i/n" from our Vision tools, "  45%|...| 1234/2740 [" from Whisper's bar
const fracFrom = l => { const m = l.match(/(?:PROGRESS )?(\d+)\/(\d+)(?: \[|$)/); return m && +m[2] ? +m[1] / +m[2] : null; };

export const FACE_FPS = 4;
export const SHEET = { every: 1, cols: 6, rows: 4, w: 240 };

export async function probe(file) {
  const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
  const v = j.streams.find(s => s.codec_type === 'video');
  const a = j.streams.find(s => s.codec_type === 'audio');
  const [n, dd] = (v.avg_frame_rate || v.r_frame_rate || '30/1').split('/').map(Number);
  const rot = Math.abs(Number(v.side_data_list?.find(s => s.rotation !== undefined)?.rotation || v.tags?.rotate || 0));
  return { codec: v.codec_name, width: v.width, height: v.height, fps: dd ? n / dd : 30, duration: Number(j.format.duration), rot, hasAudio: !!a };
}

// The review page's player gets its own copy: 720 px, a keyframe every 6 frames and no B-frames.
// Phone and camera files often have one keyframe per second or less, so every jump on the timeline
// had to decode up to 30 frames first; now it decodes at most a few, and dragging stays live.
const making = new Map();
// one build per folder at a time, queued: the page asked for a copy while the analysis made one, and two ffmpeg runs
// writing the same review.tmp.mp4 left a broken review.mp4 (a black player). Fixed the same way in B-roll Studio.
export function makeReview(dir) {
  const p = (making.get(dir) || Promise.resolve()).catch(() => {}).then(() => buildReview(dir));
  making.set(dir, p);
  p.catch(() => {}).finally(() => { if (making.get(dir) === p) making.delete(dir); });
  return p;
}
async function buildReview(dir) {
  const tmp = join(dir, `review.tmp-${process.pid}-${Date.now()}.mp4`);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'source.mp4'), '-vf', "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)',format=yuv420p",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '6', '-keyint_min', '6', '-sc_threshold', '0', '-bf', '0', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp]);
    await rename(tmp, join(dir, 'review.mp4'));
  } finally { await rm(tmp, { force: true }); }
}

export async function analyze(dir, update) {
  const P = await readJSON(join(dir, 'project.json'));
  const up = join(dir, P.upload);
  const src = join(dir, 'source.mp4');

  update({ status: 'analyzing', step: 'Preparing the video', progress: 0.05 });
  const tr = tracker(update, () => readJSON(join(dir, 'project.json')));
  await tr.reset(['prepare', 'transcribe', 'frames', 'text', 'sheets', 'plan', 'images']);
  const p0 = await probe(up);
  await update({ duration: p0.duration });
  await tr.start('prepare');
  const fps = Math.min(60, Math.round(p0.fps)) || 30;
  if (p0.codec === 'h264' && !p0.rot && Math.abs(p0.fps - fps) < 0.01) {
    await ffmpegP(['-y', '-loglevel', 'error', '-i', up, '-c', 'copy', '-movflags', '+faststart', src], p0.duration, f => tr.frac('prepare', f));
  } else {
    // HEVC / rotated iPhone clips / odd frame rates -> constant-rate H.264 that every browser plays
    await ffmpegP(['-y', '-loglevel', 'error', '-i', up, '-r', String(fps), '-c:v', 'h264_videotoolbox', '-b:v', '14M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', src], p0.duration, f => tr.frac('prepare', f));
  }
  await makeReview(dir);
  const m = await probe(src);
  const info = { width: m.width, height: m.height, fps, duration: m.duration, frames: Math.floor(m.duration * fps), hasAudio: m.hasAudio, faceFps: FACE_FPS };
  await update(info);
  await tr.done('prepare');

  update({ step: 'Transcribing (Whisper, on this Mac)', progress: 0.15 });
  await tr.start('transcribe');
  // engine clips arrive transcribed (lib/clipmaker.mjs)
  if (P.engine && await readJSON(join(dir, 'transcript.json'))) { /* already done */ }
  else if (m.hasAudio) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', join(dir, 'audio.wav')]);
    // names are the hard part for Whisper: prime it with the show, the host and the guest
    const hint = `Behind The Athletes Podcast mit Mark Hartmann${P.guest ? ` und ${P.guest}` : ''}.${P.topic ? ' ' + P.topic + '.' : ''}`;
    await run(PY, [join(ROOT, 'tools', 'transcribe.py'), join(dir, 'audio.wav'), join(dir, 'transcript.json'), hint], { onErr: l => { const f = /frames/.test(l) && fracFrom(l); if (f) tr.frac('transcribe', f); } });
  } else await writeJSON(join(dir, 'transcript.json'), { language: null, text: '', segments: [], words: [] });
  await tr.done('transcribe');
  // raw clip: captions from the transcript; Claude marks the keywords while the frames are analysed
  const keywords = P.captionsMode === 'add' ? markKeywords(dir).catch(e => console.log('[captions] keywords', e.message)) : null;

  update({ step: 'Looking at every frame', progress: 0.45 });
  await tr.start('frames');
  const th = join(dir, 'thumbs');
  await rm(th, { recursive: true, force: true }); await mkdir(th, { recursive: true });
  // pulling the frames is about a third of this phase, finding the faces the rest
  await ffmpegP(['-y', '-loglevel', 'error', '-i', src, '-vf', `fps=${FACE_FPS},scale=480:-2`, '-q:v', '4', join(th, 't_%05d.jpg')], m.duration, f => tr.frac('frames', f * 0.35));
  const faces = JSON.parse(await run(PY, [join(ROOT, 'tools', 'faces.py'), th, String(FACE_FPS)], { onErr: l => { const f = fracFrom(l); if (f !== null) tr.frac('frames', 0.35 + 0.65 * f); } }));
  await writeJSON(join(dir, 'faces.json'), faces);
  await tr.done('frames');

  update({ step: 'Reading the captions and on-screen text', progress: 0.55 });
  await tr.start('text');
  const text = JSON.parse(await run(PY, [join(ROOT, 'tools', 'text.py'), th, String(FACE_FPS), String(FACE_FPS)], { onErr: l => { const f = fracFrom(l); if (f !== null) tr.frac('text', f); } }));
  await writeJSON(join(dir, 'text.json'), text);
  await update({ layout: analyzeLayout(faces, text, P.captionsMode === 'add') });
  await tr.done('text');

  update({ step: 'Making contact sheets', progress: 0.6 });
  await tr.start('sheets');
  const sh = join(dir, 'sheets');
  await rm(sh, { recursive: true, force: true }); await mkdir(sh, { recursive: true });
  await ffmpegP(['-y', '-loglevel', 'error', '-i', src, '-vf', `fps=1/${SHEET.every},scale=${SHEET.w}:-2,tile=${SHEET.cols}x${SHEET.rows}:padding=4:color=white`, '-q:v', '3', join(sh, 'sheet_%02d.jpg')], m.duration, f => tr.frac('sheets', f));
  const sheets = (await readdir(sh)).filter(f => f.endsWith('.jpg')).sort();
  await update({ sheets });
  await tr.done('sheets');

  if (P.engine) {
    // engine clips: hook title + name tag only; Claude's motion graphics come on click ("Add motion graphics")
    await writeStarterPlan(dir);
    await keywords;
    return update({ status: 'ready', step: 'Ready to edit', progress: 1 });
  }
  await update({ status: 'planning', step: 'Claude is planning the B-roll', progress: 0.7 });
  await planVideo(dir, update, '', tr);
  await keywords;
  update({ status: 'ready', step: 'Plan ready', progress: 1 });
}
