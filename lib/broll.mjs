// Real YouTube B-roll in every engine clip (Ben, 2026-11-01: "stelle sicher, dass für alle zukünftigen Clips auch die
// YouTube-B-Roll-Videos gezogen werden"). What was done by hand for the Demme clip, as a pipeline:
//   1. spots   Claude reads the clip and picks 1-2 places (2-3 s, free of the hook, name card and CTA cards) where real
//              footage carries the words: the guest in action, the match/club/event he names, his injury or emotion.
//              He looks up what makes the guest recognisable (clubs, years, shirt numbers, kits). The footage may also
//              show someone the guest talks about (Beate Wagner, a mother: her sons Franz and Moritz, Ben 2026-11-01),
//              and Ben's wish for the clip comes along (project.brollNote or the note field in the editor).
//   2. videos  YouTube search (yt-dlp), Claude ranks the hits, only videos with 1080p or more are downloaded (Ben:
//              "1080p oder 4K"; nothing in 1080p = no B-roll there, never a blurry one)
//   3. scene   contact sheets of the whole video → Claude names the shots that clearly show the guest/the moment
//              (shirt number, name caption, face) → close sheets at 5 fps → exact cut points and where he is across
//              the picture (the 9:16 crop pans with him)
//   4. check   the 9:16 crop as it will run → Claude confirms he is in frame (or moves the crop once), else the next shot
// The footage goes in through lib/footage.mjs (full screen under the captions, source bottom left); graphics it
// overlaps are switched off, not deleted. Ben removes a scene with ✕ or asks for another ("Other scene").
import { mkdir, readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, run, readJSON, writeJSON } from './util.mjs';
import { addFootage } from './footage.mjs';

const CACHE = join(ROOT, 'broll-cache');
const PY = join(ROOT, '.venv', 'bin', 'python');
const STARTERS = ['hooktitle', 'nametag', 'ctaask', 'ctadm'];
const HOOK_END = 3.4; // the hook title's first seconds stay the speaker's (the first 2 s are the hook)
const MAX_SPOTS = 2;

// Claude's JSON; when it corrects itself and writes a second object, the last one that parses counts
function json(s) {
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Claude did not return JSON');
  try { return JSON.parse(s.slice(a, b + 1)); } catch {}
  const found = []; let depth = 0, start = -1, str = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') { if (!depth++) start = i; }
    else if (c === '}' && depth && !--depth) { try { found.push(JSON.parse(s.slice(start, i + 1))); } catch {} }
  }
  if (!found.length) throw new Error('Claude did not return valid JSON');
  return found.at(-1);
}
async function ask(prompt, { tools = '', dirs = [], model = '', timeout = 8 } = {}) {
  const args = ['-p', '--output-format', 'json', ...(model ? ['--model', model] : []), ...(tools ? ['--allowedTools', tools] : []), ...dirs.flatMap(d => ['--add-dir', d])];
  const env = JSON.parse(await run('claude', args, { cwd: dirs[0] || ROOT, input: prompt, timeout: timeout * 60 * 1000 }));
  if (env.is_error) throw new Error(env.result || 'Claude returned an error');
  return json(env.result || '');
}
// node as yt-dlp's JavaScript runtime: without one YouTube hides some formats
const ytdlp = args => run(join(ROOT, '.venv', 'bin', 'yt-dlp'), ['--js-runtimes', 'node', ...args], { timeout: 10 * 60 * 1000 }).catch(() => run('yt-dlp', args, { timeout: 10 * 60 * 1000 }));

// the clip's words with their seconds, one sentence a line
function words(tr) {
  const lines = []; let cur = [];
  for (const w of tr.words || []) { cur.push(`${w.w}@${w.s.toFixed(2)}`); if (/[.!?]$/.test(w.w) || cur.length >= 14) { lines.push(cur.join(' ')); cur = []; } }
  if (cur.length) lines.push(cur.join(' '));
  return lines.join('\n') || '(no speech)';
}

// where footage may go: not over the hook, the name card, the CTA cards or footage that is already in
function freeWindows(plan, dur, skip = null) {
  const taken = plan.moments.filter(m => m.id !== skip && (STARTERS.includes(m.id) || m.template === 'footage')).map(m => [m.start - 0.15, m.end + 0.15]);
  taken.push([0, HOOK_END], [dur - 0.3, dur]);
  taken.sort((a, b) => a[0] - b[0]);
  const out = []; let t = 0;
  for (const [a, b] of taken) { if (a - t >= 2) out.push([+t.toFixed(2), +a.toFixed(2)]); t = Math.max(t, b); }
  if (dur - t >= 2) out.push([+t.toFixed(2), +dur.toFixed(2)]);
  return out;
}

// 1. the spots
async function pickSpots(dir, P, plan, windows, n, note) {
  const tr = await readJSON(join(dir, 'transcript.json'), { words: [] });
  return ask(`You place REAL FOOTAGE from YouTube into a TikTok clip of "Behind The Athletes" (German sports business podcast, host Mark Hartmann).
GUEST: ${P.guest || '(unknown: work it out)'}${P.engine?.speaker_role ? ` (${P.engine.speaker_role})` : ''}
EPISODE: ${P.topic || P.engine?.episode_title || ''}
CLIP: ${P.duration.toFixed(1)} s. Words with their second in the clip:
${words(tr)}

FREE WINDOWS (footage may only run inside these, in seconds): ${windows.map(([a, b]) => `${a}-${b}`).join(', ')}

Pick up to ${n} spots for 2-3 s of real footage, full screen under the captions (Ben's choice, all three kinds allowed):
- "moment": the match, goal, title, club, event or place the guest is talking about right then (e.g. he says "Champions League gegen Real" → that match)
- "injury": he talks about an injury, pain, a setback, tears → footage of exactly that (him hurt, on the ground, subbed off), only if he talks about it
- "action": otherwise the guest himself in action at the club/time he talks about (his goal, a tackle, a sprint, his celebration)
The person in the footage may also be someone the guest talks about (a son, a teammate, a coach) when the words are about that person.
Rules: each spot inside one free window, 2-3 s, starting on the word it illustrates; at least 4 s between spots; the most concrete moments first. Not in the first ${HOOK_END} s. If nobody in the clip has match footage (e.g. a manager talking about himself), use "moment" only, or return no spots.${note ? `
BEN'S WISH FOR THIS CLIP (follow it): ${note}` : ''}
Find out with WebSearch what makes each person in the footage recognisable on video: his clubs with years, shirt numbers, kit colours, position, look. Then write YouTube searches that find OFFICIAL highlight videos (club, league, broadcaster channels: e.g. "Diego Demme Tor Napoli", "Crotone Napoli 0-4 Highlights", "RB Leipzig Demme highlights") where he can be seen up close. Prefer a specific match where he scored or was in the spotlight.
Return ONLY JSON:
{"people":[{"name":"...","clubs":[{"club":"...","years":"...","number":"...","kit":"..."}],"look":"..."}],"spots":[{"at":0.0,"end":0.0,"person":"name of who is seen (one of people)","kind":"action|moment|injury","words":"the words it runs under","show":"exactly what the footage should show","proof":"how to be sure on screen that it is him / that moment (number, name caption, scoreboard)","queries":["3-4 YouTube searches"]}]}`,
  { tools: 'WebSearch,WebFetch', model: 'sonnet', timeout: 6 });
}

// 2. the videos: search, rank, 1080p+ only
async function search(queries, exclude) {
  const seen = new Map();
  for (const q of queries.slice(0, 4)) {
    try {
      const r = JSON.parse(await ytdlp(['--flat-playlist', '-J', '--no-warnings', `ytsearch8:${q}`]));
      for (const e of r.entries || []) if (e?.id && !seen.has(e.id) && !exclude.has(e.id) && (e.duration || 0) >= 20 && (e.duration || 0) <= 1800)
        seen.set(e.id, { id: e.id, title: e.title || '', channel: e.channel || e.uploader || '', duration: Math.round(e.duration || 0), views: e.view_count || 0 });
    } catch (err) { console.log('[broll search]', q, err.message.slice(0, 200)); }
  }
  return [...seen.values()];
}
async function rank(spot, guest, hits) {
  if (hits.length <= 1) return hits;
  const r = await ask(`Which of these YouTube videos most likely contain this footage, shot close enough that the player is recognisable on a phone?
WANTED: ${spot.show} (${spot.kind}). Guest: ${guest.name}; ${(guest.clubs || []).map(c => `${c.club} ${c.years} #${c.number}`).join(', ')}.
Prefer official match highlights (league, club, broadcaster) of the right match/club and time. Avoid fan edits with music text overlays, reaction videos, interviews, press conferences, video games (FIFA/FC), shorts, compilations of other players.
${hits.map(h => `${h.id} | ${h.title} | ${h.channel} | ${h.duration}s | ${h.views} views`).join('\n')}
Return ONLY JSON: {"ids":["up to 5 ids, best first"]}`, { model: 'sonnet', timeout: 3 });
  return (r.ids || []).map(id => hits.find(h => h.id === id)).filter(Boolean);
}
async function download(hit) {
  await mkdir(CACHE, { recursive: true });
  const have = (await readdir(CACHE)).find(f => f.startsWith(hit.id + '.') && !f.endsWith('.part'));
  if (have) return join(CACHE, have);
  const info = JSON.parse(await ytdlp(['-J', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${hit.id}`]));
  // 1080p or more over https (HLS answers 403); a vertical video counts by its width
  const ok = (info.formats || []).filter(f => f.vcodec && f.vcodec !== 'none' && /^https/.test(f.protocol || '') && Math.min(f.width || 0, f.height || 0) >= 1080);
  if (!ok.length) return null;
  await ytdlp(['-f', 'bv*[protocol^=https][height>=1080]/bv*[protocol^=https][width>=1080]', '-S', 'res:2160,fps', '--no-playlist', '--no-warnings', '-o', join(CACHE, '%(id)s.%(ext)s'), `https://www.youtube.com/watch?v=${hit.id}`]);
  const f = (await readdir(CACHE)).find(f => f.startsWith(hit.id + '.') && !f.endsWith('.part'));
  return f ? join(CACHE, f) : null;
}
const sheets = async (video, out, a, b, step, x) => JSON.parse(await run(PY, ['-I', join(ROOT, 'tools', 'brollsheet.py'), video, out, String(a), String(b), String(step), ...(x ? [String(x[0]), String(x[1])] : [])], { timeout: 5 * 60 * 1000 }));
// hard cuts inside a stretch of the video (ffmpeg's scene score): a piece must be one continuous shot, Claude's eye
// alone let a reel of three face close-ups in 1.7 s through (Moritz Wagner, 2026-11-01)
async function cutsIn(video, a, b) {
  let log = ''; // showinfo writes to stderr
  await run('ffmpeg', ['-hide_banner', '-ss', String(a), '-to', String(b), '-i', video, '-an', '-vf', "scale=320:-2,select='gt(scene,0.3)',showinfo", '-f', 'null', '-'], { timeout: 2 * 60 * 1000, onErr: l => { log += l + '\n'; } }).catch(() => {});
  return [...log.matchAll(/pts_time:([\d.]+)/g)].map(m => a + +m[1]);
}
async function oneShot(video, p) {
  const cuts = await cutsIn(video, p.from, p.to);
  if (!cuts.length) return p;
  const edges = [p.from, ...cuts, p.to], parts = edges.slice(1).map((e, i) => [edges[i] + 0.04, e - 0.04]);
  const [a, b] = parts.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
  if (b - a < 0.8) return null;
  const k = (x0, x1, t) => x0 + (x1 - x0) * (t - p.from) / (p.to - p.from); // the pan keeps its line
  return { ...p, from: +a.toFixed(2), to: +b.toFixed(2), x: [k(p.x[0], p.x[1], a), k(p.x[0], p.x[1], b)] };
}
const duration = async f => +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])).trim();
const who = (spot, guest) => `WANTED: ${spot.show} (kind: ${spot.kind}). It runs under the words „${spot.words}“.
THE PERSON TO SEE: ${guest.name}. ${(guest.clubs || []).map(c => `${c.club} (${c.years}) shirt #${c.number}, kit ${c.kit}`).join('; ')}. Look: ${guest.look || '?'}.
HOW TO BE SURE: ${spot.proof}`;

// 3 + 4. the shot in one video, or null
async function scene(video, spot, guest, work, avoid) {
  const len = await duration(video);
  const step = len <= 360 ? 1 : len <= 900 ? 2 : 3;
  const coarse = await sheets(video, join(work, 'coarse'), 0, len, step);
  const r = await ask(`These contact sheets show a whole YouTube video, one frame every ${step} s (the yellow label is the second in the video). Read every sheet:
${coarse.map(s => `${s.file}  (${s.from}-${s.to} s)`).join('\n')}
${who(spot, guest)}
Find the shots that show what is wanted AND where you can be sure it is that person (or that moment): his shirt number or name readable, a name caption on screen, his face clearly his, the scoreboard of the right match. Close shots and replays from near beat wide TV shots: on a phone the player must be big. A celebration of HIS goal counts when you can tell it is him.
${avoid.length ? `Not these (already used): ${avoid.join(', ')}.` : ''}
If nothing is certain, return no ranges: a wrong player is worse than no footage.
Return ONLY JSON: {"ranges":[{"from":0,"to":0,"what":"what is seen","proof":"what proves it is him","score":1-10}]} (up to 4, best first, each 2-8 s)`,
  { tools: 'Read', dirs: [work], timeout: 10 });
  for (const g of (r.ranges || []).filter(g => g.score >= 6).slice(0, 2)) {
    const a = Math.max(0, g.from - 1), b = Math.min(len, Math.max(g.to, g.from + 2) + 1);
    const close = await sheets(video, join(work, `close_${a.toFixed(1)}`), a, Math.min(b, a + 12), 0.2);
    const f = await ask(`Close look, 5 frames a second (yellow label = second in the video):
${close.map(s => s.file).join('\n')}
${who(spot, guest)}
Seen before: ${g.what}. Proof: ${g.proof}.
Choose the footage for a ${(spot.end - spot.at).toFixed(1)} s spot (1.4-3.2 s in total; speed below 1 slows a piece down, 0.6 at the slowest, for a strike or a fall): 1-2 pieces, each ONE continuous shot (no camera cut, no replay wipe, no big graphic inside it), in story order (e.g. the strike, then his celebration). For each piece say where the guest is across the FULL 16:9 picture (0 = left edge, 1 = right edge) at its start (x0) and its end (x1): the 9:16 crop (31.6 % of the width) follows him from x0 to x1.
"ok": false if you are not sure it is him or the shots are too wide, blurred or covered.
Return ONLY JSON: {"ok":true,"pieces":[{"from":0,"to":0,"x0":0.5,"x1":0.5,"speed":1}],"proof":"...","why":"..."}`,
    { tools: 'Read', dirs: [work], timeout: 6 });
    if (!f.ok || !f.pieces?.length) continue;
    const pieces = f.pieces.map(p => ({ from: +p.from, to: +p.to, x: [Math.min(1, Math.max(0, +p.x0)), Math.min(1, Math.max(0, +p.x1))], speed: Math.min(1, Math.max(0.6, +p.speed || 1)) }))
      .filter(p => p.to - p.from >= 0.4 && p.from >= 0 && p.to <= len);
    for (let i = 0; i < pieces.length; i++) pieces[i] = await oneShot(video, pieces[i]);
    pieces.splice(0, pieces.length, ...pieces.filter(Boolean));
    if (!pieces.length || pieces.reduce((t, p) => t + (p.to - p.from) / p.speed, 0) < 1.2) continue;
    // the crop as it will run
    const crops = [];
    for (const p of pieces) crops.push(...await sheets(video, join(work, `crop_${p.from.toFixed(1)}`), p.from, p.to, 0.2, p.x));
    const c = await ask(`These frames are the 9:16 crop that will run full screen in the clip (yellow label = second in the source video), ${pieces.length} piece(s):
${crops.map(s => s.file).join('\n')}
${who(spot, guest)}
Is the guest (or the wanted moment) in frame and big enough in every piece, without being cut off at the side? If a piece is off, give corrected x0/x1 for it (where he is across the FULL 16:9 picture, 0..1; the crop is 31.6 % of the width).
Burned-in text of the source (subtitles, a ticker, a broadcaster band, half words at the edge) must not show: if it sits at the BOTTOM of a piece, give "cut" = the share of the picture height to cut off at the bottom (up to 0.3) so none of it is left; the logo of the channel in a top corner may stay. Text across the middle of the picture or over the player: ok false.
Return ONLY JSON: {"ok":true,"fix":[{"piece":0,"x0":0.5,"x1":0.5}],"cut":[{"piece":0,"cut":0}],"why":"..."} (ok false only if it can't be fixed by moving the crop or cutting the bottom)`,
    { tools: 'Read', dirs: [work], timeout: 5 });
    if (!c.ok) continue;
    for (const x of c.fix || []) if (pieces[x.piece]) pieces[x.piece].x = [+x.x0, +x.x1];
    for (const x of c.cut || []) if (pieces[x.piece] && +x.cut > 0) pieces[x.piece].cut = Math.min(0.3, +x.cut);
    return { pieces, proof: f.proof || g.proof, what: g.what };
  }
  return null;
}

// one spot: the first video that has the shot. exclude: video ids not to use again
async function fill(dir, spot, guest, exclude, update, label) {
  const all = await search(spot.queries || [], exclude);
  const hits = await rank(spot, guest, all).catch(e => (console.log('[broll rank]', e.message.slice(0, 200)), all.slice(0, 4)));
  for (const [i, hit] of hits.slice(0, 4).entries()) {
    await update({ step: `${label}: checking video ${i + 1} of ${Math.min(4, hits.length)} (${hit.channel})` });
    let video;
    try { video = await download(hit); } catch (e) { console.log('[broll download]', hit.id, e.message.slice(0, 200)); continue; }
    if (!video) { console.log('[broll] under 1080p:', hit.id); continue; }
    const work = join(dir, 'broll-work', hit.id);
    await rm(work, { recursive: true, force: true });
    try {
      const s = await scene(video, spot, guest, work, []);
      if (s) return { ...s, video, hit };
    } catch (e) { console.log('[broll scene]', hit.id, e.message.slice(0, 300)); }
    finally { await rm(work, { recursive: true, force: true }); }
  }
  return null;
}

// into the plan: the footage moment, and graphics under it switched off (Ben can switch them back on)
async function place(dir, id, spot, room, found, used) {
  let total = 0; const pieces = [];
  for (const p of found.pieces) {
    const left = room - total; if (left < 0.4) break;
    const len = Math.min((p.to - p.from) / p.speed, left);
    pieces.push({ src: found.video, from: p.from, to: +(p.from + len * p.speed).toFixed(2), x: p.x, speed: p.speed, cut: p.cut || 0 });
    total += len;
  }
  const m = await addFootage(dir, { id, at: spot.at, pieces, credit: `Video: ${found.hit.channel || 'YouTube'} / YouTube`, source: `https://www.youtube.com/watch?v=${found.hit.id} (${found.hit.title})` });
  const plan = await readJSON(join(dir, 'plan.json'));
  for (const x of plan.moments) {
    if (x.id === id) Object.assign(x, { reason: `Real footage: ${found.what}. Proof: ${found.proof}`, broll: { spot, used: [...used, found.hit.id] } });
    else if (!STARTERS.includes(x.id) && x.template !== 'footage' && x.start < m.end && x.end > m.start) x.approved = false;
  }
  await writeJSON(join(dir, 'plan.json'), plan);
}

async function cleanCache() {
  for (const f of await readdir(CACHE).catch(() => [])) {
    const s = await stat(join(CACHE, f)).catch(() => null);
    if (s && Date.now() - s.mtimeMs > 10 * 24 * 3600 * 1000) await rm(join(CACHE, f), { force: true });
  }
}

// the clip's YouTube B-roll: up to 2 new scenes, or (redo) another scene for one of them
export async function findBroll(dir, update, { redo = null, note = '' } = {}) {
  await cleanCache();
  const P = await readJSON(join(dir, 'project.json'));
  const plan = await readJSON(join(dir, 'plan.json'), { moments: [] });
  if (redo) {
    const m = plan.moments.find(x => x.id === redo);
    if (!m?.broll) throw new Error('This scene wasn’t found automatically, so there is nothing to search again');
    const room = Math.max(...freeWindows(plan, P.duration, redo).filter(([a, b]) => m.start >= a - 0.01 && m.start < b).map(([, b]) => b - m.start), 0);
    const guest = m.broll.spot.guest;
    await update({ step: 'Searching YouTube for another scene' });
    const found = await fill(dir, m.broll.spot, guest, new Set(m.broll.used), update, 'Another scene');
    if (!found) throw new Error('No other scene in 1080p where the guest is clearly recognisable. The current one stays.');
    await place(dir, redo, { ...m.broll.spot, at: m.start }, Math.min(room, 3.4), found, m.broll.used);
    return 1;
  }
  const have = plan.moments.filter(m => m.template === 'footage').length;
  const windows = freeWindows(plan, P.duration);
  if (have >= MAX_SPOTS || !windows.length) return 0;
  await update({ step: 'Finding real B-roll on YouTube: where it fits' });
  const r = await pickSpots(dir, P, plan, windows, MAX_SPOTS - have, note || P.brollNote || '');
  const people = r.people?.length ? r.people : [r.guest || { name: P.guest }];
  let n = 0; const exclude = new Set();
  for (const [i, sp] of (r.spots || []).slice(0, MAX_SPOTS - have).entries()) {
    const at = +sp.at, w = windows.find(([a, b]) => at >= a && at < b - 1.4);
    if (!w) continue;
    const guest = people.find(x => x.name === sp.person) || people[0];
    const spot = { ...sp, at, end: Math.min(+sp.end || at + 2.6, w[1]), guest };
    const found = await fill(dir, spot, guest, exclude, update, `Real B-roll ${i + 1}/${Math.min(r.spots.length, MAX_SPOTS - have)}`).catch(e => (console.log('[broll fill]', e.message.slice(0, 300)), null));
    if (!found) { console.log('[broll] nothing certain for', sp.show); continue; }
    exclude.add(found.hit.id);
    await place(dir, `yt${Date.now().toString(36).slice(-4)}${i}`, spot, Math.min(w[1] - at - 0.1, 3.4), found, []);
    n++;
  }
  return n;
}

// a re-plan writes a new plan.json: the footage in it stays
export const footageOf = async dir => ((await readJSON(join(dir, 'plan.json'), { moments: [] })).moments || []).filter(m => m.template === 'footage');
export async function keepFootage(dir, kept) {
  if (!kept.length) return;
  const plan = await readJSON(join(dir, 'plan.json'));
  const clash = x => kept.some(m => m.approved && x.start < m.end && x.end > m.start);
  plan.moments = [...plan.moments.filter(x => x.template !== 'footage').map(x => (!STARTERS.includes(x.id) && clash(x) ? { ...x, approved: false } : x)), ...kept].sort((a, b) => a.start - b.start);
  await writeJSON(join(dir, 'plan.json'), plan);
}
