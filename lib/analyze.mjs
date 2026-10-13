// Upload -> playable source.mp4, transcript, face track, contact sheets, then the plan.
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { run, PY, ROOT, readJSON, writeJSON } from './util.mjs';
import { planVideo } from './plan.mjs';
import { analyzeLayout } from '../shared/layout.mjs';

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

export async function analyze(dir, update) {
  const P = await readJSON(join(dir, 'project.json'));
  const up = join(dir, P.upload);
  const src = join(dir, 'source.mp4');

  update({ status: 'analyzing', step: 'Preparing the video', progress: 0.05 });
  const p0 = await probe(up);
  const fps = Math.min(60, Math.round(p0.fps)) || 30;
  if (p0.codec === 'h264' && !p0.rot && Math.abs(p0.fps - fps) < 0.01) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', up, '-c', 'copy', '-movflags', '+faststart', src]);
  } else {
    // HEVC / rotated iPhone clips / odd frame rates -> constant-rate H.264 that every browser plays
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', up, '-r', String(fps), '-c:v', 'h264_videotoolbox', '-b:v', '14M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', src]);
  }
  const m = await probe(src);
  const info = { width: m.width, height: m.height, fps, duration: m.duration, frames: Math.floor(m.duration * fps), hasAudio: m.hasAudio, faceFps: FACE_FPS };
  await update(info);

  update({ step: 'Transcribing (Whisper, on this Mac)', progress: 0.15 });
  if (m.hasAudio) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', join(dir, 'audio.wav')]);
    // names are the hard part for Whisper: prime it with the show, the host and the guest
    const hint = `Behind The Athletes Podcast mit Mark Hartmann${P.guest ? ` und ${P.guest}` : ''}.${P.topic ? ' ' + P.topic + '.' : ''}`;
    await run(PY, [join(ROOT, 'tools', 'transcribe.py'), join(dir, 'audio.wav'), join(dir, 'transcript.json'), hint]);
  } else await writeJSON(join(dir, 'transcript.json'), { language: null, text: '', segments: [], words: [] });

  update({ step: 'Looking at every frame', progress: 0.45 });
  const th = join(dir, 'thumbs');
  await rm(th, { recursive: true, force: true }); await mkdir(th, { recursive: true });
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', `fps=${FACE_FPS},scale=480:-2`, '-q:v', '4', join(th, 't_%05d.jpg')]);
  const faces = JSON.parse(await run(PY, [join(ROOT, 'tools', 'faces.py'), th, String(FACE_FPS)]));
  await writeJSON(join(dir, 'faces.json'), faces);

  update({ step: 'Reading the captions and on-screen text', progress: 0.55 });
  const text = JSON.parse(await run(PY, [join(ROOT, 'tools', 'text.py'), th, String(FACE_FPS), String(FACE_FPS)]));
  await writeJSON(join(dir, 'text.json'), text);
  await update({ layout: analyzeLayout(faces, text) });

  update({ step: 'Making contact sheets', progress: 0.6 });
  const sh = join(dir, 'sheets');
  await rm(sh, { recursive: true, force: true }); await mkdir(sh, { recursive: true });
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', `fps=1/${SHEET.every},scale=${SHEET.w}:-2,tile=${SHEET.cols}x${SHEET.rows}:padding=4:color=white`, '-q:v', '3', join(sh, 'sheet_%02d.jpg')]);
  const sheets = (await readdir(sh)).filter(f => f.endsWith('.jpg')).sort();
  await update({ sheets });

  await update({ status: 'planning', step: 'Claude is planning the B-roll', progress: 0.7 });
  await planVideo(dir, update);
  update({ status: 'ready', step: 'Plan ready', progress: 1 });
}
