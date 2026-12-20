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
    await set({ cleaned: true, cleanError: null });
    return true;
  } catch (e) {
    console.error('[import] clean sound', e.message);
    // why (tools/guard.py says it): on 2026-12-20 the cleaner was skipped for 18 GB free disk and only one grey line said so
    const why = /free disk/.test(e.message) ? 'the Mac has under 20 GB of free disk space. Free some space, then import the video again.'
      : /stayed busy/.test(e.message) ? 'the Mac stayed busy for 10 minutes. Close heavy apps, then import the video again.'
      : 'the voice cleaner failed. Import the video again; if it fails again, tell Ben.';
    await set({ cleaned: false, cleanError: `Sound NOT cleaned: ${why}` });
    return false;
  } finally {
    await Promise.all([raw, clean, out].map(f => rm(f, { force: true })));
  }
}

// Testimonials (Ben, 2026-11-21: a format of its own, "eine komplett unterschiedliche Herangehensweise"): a participant
// talks to the camera, Julia asks from behind it. One best-of per person (30-60 s, strongest statement first;
// tools/testimonial.py), the parts cut out on word gaps and joined; then the clip maker as for a short video (whole file,
// no cold open) with the DFC card at the end. Ben's test (2026-11-21) had three versions (A calm / B with
// Julia's questions audible / C with motion graphics); since Julia's verdict of 2026-11-30 it is one clip, see below.
export async function testimonial(dir, src, length, S, set, make, base) {
  await set({ step: 'Transcribing the testimonial (Whisper, on this Mac)' });
  const wav = join(dir, 'audio.wav'), tr = join(dir, 'transcript.json');
  const firm = (S.who?.role || '').split('\n')[0];
  const hint = `${S.who?.speaker || ''}${firm ? `, ${firm}` : ''}. Digital Founders Camp mit Julia Derndinger. Gründer, Unternehmer.`;
  await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', wav]);
  await run(PY, [join(ROOT, 'tools', 'transcribe.py'), wav, tr, hint], { timeout: 60 * 60 * 1000 });
  await rm(wav, { force: true });
  await set({ step: 'Claude is choosing the best-of (and which words are Julia\'s questions)' });
  const out = join(dir, 'bestof.json');
  await run(PY, [join(ROOT, 'tools', 'testimonial.py'), tr, S.who?.speaker || 'the participant', S.who?.role || '', out], { timeout: 15 * 60 * 1000, env: brandEnv({ brand: BRAND }) });
  const best = await readJSON(out);
  const words = (await readJSON(tr, { words: [] })).words || [];
  // a part's edges sit in the silence around it: a little air, never into the word before or after
  const edges = ([s, e]) => {
    const before = words.filter(w => w.e <= s + 0.01).pop(), after = words.find(w => w.s >= e - 0.01);
    // never INSIDE the passage's own first or last word: where Whisper ends the word before exactly at s, "+ 0.03" started
    // 0.03 s into the word (Fabian Baumann, 2026-12-20: "das" came out chopped, Ben: no chopped words). Then 0.04 s of the
    // neighbour's tail is the lesser evil; the pause cut (tools/reframe.py settle) moves its own edges into the silence
    return [Math.max(0, before ? Math.min(s - 0.04, Math.max(before.e + 0.03, s - 0.15)) : s - 0.15),
      Math.min(length, after ? Math.max(e + 0.04, Math.min(after.s - 0.03, e + 0.35)) : e + 0.35)];
  };
  const answers = best.spans.map(sp => edges(sp.answer));
  const withQ = best.spans.flatMap(sp => [...(sp.question ? [edges(sp.question)] : []), edges(sp.answer)]);
  await set({ step: 'Cutting the best-of', bestof: { title: best.hook_title, seconds: best.answer_seconds, parts: best.spans.length } });
  const cutA = join(dir, 'bestof-a.mp4'), cutB = join(dir, 'bestof-b.mp4');
  await joinParts(src, answers, cutA);
  // (B, with Julia's questions: joinParts(src, withQ, cutB); Ben chose A and C)
  const who = S.who?.speaker || 'Testimonial';
  const m = (v, file) => ({ ...base, testimonial: true, local: true, style: 'dfc', captions: 'dfc', // the DFC look, nothing of Julia's red key: `import:${S.id}:${v}`, start_seconds: 0, end_seconds: 0,
    hook_title: best.hook_title, hook_line: '', caption: best.caption, hashtags: best.hashtags, file });
  // Julia, 2026-11-30 (after the test versions A/C and five style samples: "zu viel Auswahl", graphics too much, the pop
  // sound at the hook title irritating): ONE clip per person. DFC pop captions, normal zoom, no motion graphics, no
  // sound effects; name card and DFC card stay (they are the starter plan, not the graphics plan).
  const d = await dur(cutA);
  const projects = [await make({ ...m('final', cutA), name: who, end_seconds: d, zoom: 'normal', sfx: false }, { raw: cutA, queue: true, plan: false })];
  await set({ projects });
  await Promise.all([cutA, cutB, src].map(f => rm(f, { force: true })));
  return set({ status: 'done', step: `Testimonial clip started (best-of ${Math.round(best.answer_seconds)} s)` });
}

// the parts of src one after another (each with a 20 ms fade in and out, so a join never clicks)
async function joinParts(src, parts, out) {
  const f = parts.map(([s, e], i) => `[0:v]trim=${s.toFixed(3)}:${e.toFixed(3)},setpts=PTS-STARTPTS[v${i}];` +
    `[0:a]atrim=${s.toFixed(3)}:${e.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, e - s - 0.02).toFixed(3)}:d=0.02[a${i}]`).join(';');
  const cat = parts.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${parts.length}:v=1:a=1[v][a]`;
  await x264(['-i', src, '-filter_complex', `${f};${cat}`, '-map', '[v]', '-map', '[a]'], out);
}

async function importOne(dir, file, S, set, make) {
  const b = BRANDS[BRAND], title = S.name.replace(/\.\w+$/, '');
  await set({ status: 'working', step: 'Converting the video' });
  const src = join(dir, 'source.mp4');
  // her lapel mic is quiet (-36.7 LUFS on 15-11 12-58, Ben 2026-11-18): at that level the pause cut heard quiet syllables
  // as silence and cut "Eltern" out of a sentence. Normal TikTok loudness first: everything after works on it
  await x264(['-i', file, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000'], src);
  await rm(file, { force: true });
  const cleaned = S.clean ? await cleanSound(dir, src, set) : null;
  const length = await dur(src);
  const kind = S.kind === 'auto' ? (length <= SHORT_MAX ? 'one' : 'many') : S.kind;
  await set({ duration: +length.toFixed(1), kind });
  const base = { brand: BRAND, source: 'import', import: S.id, episode_title: title, speaker: S.who?.speaker || b.speaker, speaker_role: S.who ? S.who.role || '' : b.role,
    ...(cleaned === false ? { soundNotCleaned: true } : {}) }; // the clip page warns: this clip has the original camera sound

  if (kind === 'testimonial') return testimonial(dir, src, length, S, set, make, base);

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
