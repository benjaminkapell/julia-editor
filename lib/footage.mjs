// Real footage in a clip (Ben, 2026-11-01): short cuts of a video from elsewhere, cropped to 9:16 around the subject,
// cut into frames at the clip's frame rate (the scene preloads them: every rendered frame is exact) and added to the
// plan as a "footage" cutaway with the source bottom left. Muted: the clip's own sound plays on.
// pieces: [{ src (a local video file), from, to (seconds in it), x (0..1: where the subject is across the picture, or
// [start, end] when the camera pans and the subject runs across it), speed, cut (0..0.3: share of the height cut off
// at the bottom, so a broadcaster's subtitle band or ticker doesn't show) }]
import { mkdir, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { run, readJSON, writeJSON } from './util.mjs';

export async function addFootage(dir, { id, at, pieces, credit, source = '' }) {
  const P = await readJSON(join(dir, 'project.json'));
  const fps = P.fps || 25, folder = `footage/${id}`, out = join(dir, folder);
  await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
  let n = 0;
  for (const [i, pc] of pieces.entries()) {
    const tmp = join(out, `p${i}`); await mkdir(tmp, { recursive: true });
    const sp = pc.speed || 1;
    // 9:16 out of the source's full height, centred on the subject; slower pieces are stretched in time
    const x = Array.isArray(pc.x) ? `(${pc.x[0]}+${pc.x[1] - pc.x[0]}*min(1\\,t/${pc.to - pc.from}))` : pc.x ?? 0.5;
    const k = 1 - Math.min(0.3, Math.max(0, pc.cut || 0));
    const crop = `crop=trunc(ih*${k}*9/16/2)*2:trunc(ih*${k}/2)*2:max(0\\,min(iw-ih*${k}*9/16\\,iw*${x}-ih*${k}*9/32)):0`;
    await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(pc.from), '-to', String(pc.to), '-i', pc.src, '-an', '-vf', `${crop},scale=1080:1920:flags=lanczos,setpts=PTS/${sp},fps=${fps}`, '-q:v', '3', join(tmp, 'f_%04d.jpg')]);
    for (const f of (await readdir(tmp)).sort()) await run('mv', [join(tmp, f), join(out, `f_${String(++n).padStart(4, '0')}.jpg`)]);
    await rm(tmp, { recursive: true, force: true });
  }
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  const m = { id, start: +at.toFixed(2), end: +(at + n / fps).toFixed(2), type: 'cutaway', place: 'full', template: 'footage',
    content: { credit, folder, count: String(n), fps: String(fps), source }, reason: 'Real footage', approved: true, facts: [], factsOk: true };
  plan.moments = [...plan.moments.filter(x => x.id !== id), m].sort((a, b) => a.start - b.start);
  await writeJSON(join(dir, 'plan.json'), plan);
  return m;
}
