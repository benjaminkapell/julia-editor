// Clips the team already cut (Ben, 2026-10-27): one long 9:16 video with the clips one after another and a black
// pause between them -> one engine project per clip (zooms, captions, hook, name tag, motion graphics), each found in
// its archived episode for the guest's name. tools/splitshorts.py does the splitting and finds the episode.
// The same clips uploaded again (Ben's version without burned-in captions: same count, same lengths, same sound) don't
// make new projects: each project gets the new video and is cut again with its plan, hook and captions kept.
// A clean export of clips that had their captions burned in (Ben, 2026-10-27: "188_Shorts_Blank.mp4") switches the
// projects to added captions.
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PY, run, readJSON, writeJSON, projDir } from './util.mjs';

export const IMPORTS = join(ROOT, 'clip-alerts', 'imports');
const BATCHES = join(IMPORTS, 'batches.json');
const SPLIT = join(ROOT, 'tools', 'splitshorts.py');
let state = { running: false };

export const shortsStatus = () => ({ running: state.running, step: state.step || '', error: state.error || null, mode: state.mode || null, projects: state.projects || [], log: (state.log || []).slice(-6) });

export function startShorts(file, name, { make, swap, burned = false }) {
  if (state.running) throw Object.assign(new Error('Already splitting a video'), { code: 409 });
  const id = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  state = { running: true, step: 'Finding the clips between the black pauses', log: [], projects: [] };
  const s = state;
  (async () => {
    const dir = join(IMPORTS, id);
    await mkdir(dir, { recursive: true });
    const out = await run(PY, [SPLIT, 'split', file, dir], { timeout: 30 * 60 * 1000, onErr: l => { if (/^clip \d|clips,/.test(l)) { s.log.push(l); s.step = `Finding the episode: ${l}`; } } });
    const clips = JSON.parse(out);
    await rm(file, { force: true }); // the long video: its clips are cut out
    if (!clips.length) throw new Error('No clips found: the video needs a black pause between the clips.');
    const batches = await readJSON(BATCHES, []);
    // an earlier upload with the same clips: same count and lengths, and the sound lines up
    const same = async b => {
      if (b.clips.length !== clips.length || b.clips.some((c, i) => Math.abs(c.duration - clips[i].duration) > 0.4)) return null;
      const shifts = [];
      for (const [i, c] of clips.entries()) {
        const r = JSON.parse(await run(PY, [SPLIT, 'offset', join(projDir(b.clips[i].project), 'raw.mp4'), c.file]).catch(() => '{"score":0}'));
        if (!(r.score > 0.6)) return null;
        shifts.push(r.offset);
      }
      return shifts;
    };
    let prev = null, shifts = null;
    for (const b of [...batches].reverse()) if ((shifts = await same(b))) { prev = b; break; }
    if (prev) {
      s.mode = 'swap';
      for (const [i, c] of clips.entries()) {
        const project = prev.clips[i].project;
        s.step = `New video for clip ${i + 1} of ${clips.length}`;
        // the new export starts a few frames later or earlier: line its sound up with the old one (the cut is planned on it)
        const sh = shifts[i];
        if (Math.abs(sh) > 0.02) {
          const fixed = c.file.replace(/\.mp4$/, '-aligned.mp4');
          const enc = ['-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', fixed];
          await run('ffmpeg', sh > 0 ? ['-v', 'error', '-y', '-ss', String(sh), '-i', c.file, ...enc]
            : ['-v', 'error', '-y', '-i', c.file, '-vf', `tpad=start_duration=${-sh}:start_mode=clone`, '-af', `adelay=${Math.round(-sh * 1000)}:all=1`, ...enc]);
          c.file = fixed;
        }
        await swap(project, c.file, burned);
        s.projects.push(project);
      }
      prev.swapped = new Date().toISOString();
    } else {
      s.mode = 'new';
      const batch = { id, name, created: new Date().toISOString(), clips: [] };
      for (const c of clips) {
        s.step = `Starting clip ${c.i} of ${clips.length}`;
        const m = {
          local: true, key: `import:${id}#${c.i}`, name: `${c.guest || 'Clip'} · Shorts ${c.i}/${clips.length}`,
          video_id: c.video_id, episode_title: c.episode_title, start_seconds: c.ep_start ?? 0, end_seconds: (c.ep_start ?? 0) + c.duration,
          speaker: c.guest, speaker_role: c.role, hook_title: '', hook_line: '', source: 'import', burned, // burned: the clips have their captions
        };
        const project = await make(m, c.file);
        batch.clips.push({ i: c.i, duration: c.duration, project });
        s.projects.push(project);
      }
      await writeJSON(BATCHES, [...batches, batch]);
    }
    if (prev) await writeJSON(BATCHES, batches);
    await rm(dir, { recursive: true, force: true }).catch(() => {}); // each project has its own copy (raw.mp4)
    s.step = s.mode === 'swap' ? `New video in ${clips.length} clips: cutting again` : `${clips.length} clips started`;
  })().catch(e => { console.error('[shorts]', e); s.error = e.message.slice(-400); })
    .finally(() => { s.running = false; });
  return shortsStatus();
}
