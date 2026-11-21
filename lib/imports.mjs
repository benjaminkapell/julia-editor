// Julia's videos in (Ben, 2026-11-18: "upload long-form videos as well as short-form videos, and then they get edited
// correspondingly"). One video at a time, in the order they were dropped:
// - short (up to SHORT_MAX s, or "one clip" chosen): the whole file is one clip, in Julia's own order (no cold open)
// - long (or "find all moments" chosen): Whisper on the whole video, Claude finds every strong moment
//   (tools/minelocal.py) and each one becomes a clip right away (Ben: "Cut all moments automatically"). Each clip gets
//   its section of the video cut out exactly like a YouTube section download, so the clip maker works unchanged
//   (hook located, cold open, pauses, camera, captions, hook title, name tag).
// Testimonials (Ben, 2026-11-21): "Clean sound" runs the AI voice cleaner (tools/cleanvoice.py, DeepFilterNet at full
// strength, Ben's pick of four versions) on the sound right after converting, before Whisper hears it. Always through
// tools/guard.py (a voice-model run froze the Mac that day): if the guard refuses or stops it, the original sound stays
// and the import says so.
// The converted video is deleted once its clips have their sections (the original stays where it was; the disk is tight).
// State: sources/<id>/source.json
import { mkdir, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PY, run, readJSON, writeJSON } from './util.mjs';
import { BRANDS, brandEnv } from './brands.mjs';
import { MARGIN, LEAD } from './clipmaker.mjs';

export const SOURCES = join(ROOT, 'sources');
export const SHORT_MAX = 90; // s: a statement this long stays one clip; longer videos are searched for moments
const BRAND = 'julia';
let chain = Promise.resolve();

const dur = async f => +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])).trim();
// phone footage (HEVC .mov) -> the same x264 the BTA editor's YouTube sections get, so every tool reads it the same way
const x264 = (args, out) => run('ffmpeg', ['-y', '-v', 'error', ...args, '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { timeout: 60 * 60 * 1000 });

export async function listImports() {
  const ids = (await readdir(SOURCES).catch(() => [])).filter(f => !f.startsWith('.'));
  const all = await Promise.all(ids.map(id => readJSON(join(SOURCES, id, 'source.json'))));
  return all.filter(Boolean).sort((a, b) => b.created.localeCompare(a.created));
}

// file: the uploaded original (moved here, deleted after converting); kind: auto | one | many
// make(m, { raw, queue }): lib's makeClip in server.mjs (returns the project id)
// who: { speaker, role } for testimonials (Julia, 2026-11-21: "seinen Namen und Firma unten einblenden, Teilnehmer 10. DFC");
// role may hold a line break (company, then the extra line)
export async function startImport(file, name, kind, make, clean = false, who = null) {
  const id = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
  const dir = join(SOURCES, id);
  await mkdir(dir, { recursive: true });
  const S = { id, name, kind, clean: !!clean, who: who?.speaker ? who : null, created: new Date().toISOString(), status: 'waiting', step: 'Waiting for the video before it', projects: [], moments: [] };
  await writeJSON(join(dir, 'source.json'), S);
  const set = async v => { Object.assign(S, v); await writeJSON(join(dir, 'source.json'), S); };
  chain = chain.catch(() => {}).then(() => importOne(dir, file, S, set, make)
    .catch(async e => { console.error('[import]', e); await set({ status: 'error', error: e.message.slice(-500) }); })
    .finally(() => rm(file, { force: true }).catch(() => {})));
  return S;
}

// the AI voice cleaner on src's sound, in place (video copied as it is); the sound levelled to -16 LUFS again after
const AUDIO_PY = join(ROOT, '.venv-audio', 'bin', 'python');
export async function cleanSound(dir, src, set) {
  await set({ step: 'Cleaning the sound (AI voice cleaner, on this Mac)' });
  const raw = join(dir, 'sound.wav'), clean = join(dir, 'sound-clean.wav'), out = join(dir, 'cleaned.mp4');
  try {
    await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '48000', raw]);
    const secs = await dur(raw);
    await run(AUDIO_PY, ['-I', join(ROOT, 'tools', 'guard.py'), '--mem-gb', '3', '--max-load', '10', '--time', String(Math.round(120 + secs)),
      '--', AUDIO_PY, '-I', join(ROOT, 'tools', 'cleanvoice.py'), raw, clean], { timeout: 30 * 60 * 1000 });
    await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-i', clean, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out]);
    await run('mv', [out, src]);
    await set({ cleaned: true });
  } catch (e) {
    console.error('[import] clean sound', e.message);
    await set({ cleaned: false, cleanError: 'Sound not cleaned (the Mac was busy or the cleaner failed): the original sound is used' });
  } finally {
    await Promise.all([raw, clean, out].map(f => rm(f, { force: true })));
  }
}

async function importOne(dir, file, S, set, make) {
  const b = BRANDS[BRAND], title = S.name.replace(/\.\w+$/, '');
  await set({ status: 'working', step: 'Converting the video' });
  const src = join(dir, 'source.mp4');
  // her lapel mic is quiet (-36.7 LUFS on 15-11 12-58, Ben 2026-11-18): at that level the pause cut heard quiet syllables
  // as silence and cut "Eltern" out of a sentence. Normal TikTok loudness first: everything after works on it
  await x264(['-i', file, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000'], src);
  await rm(file, { force: true });
  if (S.clean) await cleanSound(dir, src, set);
  const length = await dur(src);
  const kind = S.kind === 'auto' ? (length <= SHORT_MAX ? 'one' : 'many') : S.kind;
  await set({ duration: +length.toFixed(1), kind });
  const base = { brand: BRAND, source: 'import', import: S.id, episode_title: title, speaker: S.who?.speaker || b.speaker, speaker_role: S.who ? S.who.role || '' : b.role };

  if (kind === 'one') {
    const m = { ...base, key: `import:${S.id}`, local: true, name: title, start_seconds: 0, end_seconds: length, hook_title: '', hook_line: '' };
    const pid = await make(m, { raw: src, queue: true });
    await rm(src, { force: true });
    return set({ status: 'done', step: 'One clip started', projects: [pid] });
  }

  await set({ step: 'Transcribing the whole video (Whisper, on this Mac)' });
  const wav = join(dir, 'audio.wav'), tr = join(dir, 'transcript.json');
  await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', wav]);
  await run(PY, [join(ROOT, 'tools', 'transcribe.py'), wav, tr, b.hint], { timeout: 60 * 60 * 1000 });
  await rm(wav, { force: true });
  await set({ step: 'Claude is finding every strong moment' });
  const out = join(dir, 'moments.json');
  await run(PY, [join(ROOT, 'tools', 'minelocal.py'), tr, title, out], { timeout: 15 * 60 * 1000, env: brandEnv({ brand: BRAND }) });
  const { moments } = await readJSON(out, { moments: [] });
  if (!moments.length) { await rm(src, { force: true }); return set({ status: 'done', step: 'No moment strong enough for a clip in this video', moments: [] }); }
  await set({ step: `Cutting ${moments.length} clips`, moments: moments.map(m => ({ start: m.start_seconds, end: m.end_seconds, title: m.hook_title, score: m.score })) });
  const projects = [];
  for (const [i, mm] of moments.entries()) {
    // the same section a YouTube download would give (lib/clipmaker.mjs prepareClip: from = start - MARGIN - LEAD)
    const from = Math.max(0, mm.start_seconds - MARGIN - LEAD), to = Math.min(length, mm.end_seconds + MARGIN);
    const sec = join(dir, `section-${i}.mp4`);
    await x264(['-ss', from.toFixed(3), '-to', to.toFixed(3), '-i', src], sec);
    const m = { ...base, ...mm, key: `import:${S.id}:${i}`, name: mm.hook_title || `${title} ${i + 1}`, section: { from: +from.toFixed(2), to: +to.toFixed(2) } };
    projects.push(await make(m, { raw: sec, queue: true }));
    await rm(sec, { force: true });
    await set({ projects: [...projects] });
  }
  await rm(src, { force: true });
  return set({ status: 'done', step: `${projects.length} clips started` });
}
