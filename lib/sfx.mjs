// Sound effects (Ben, 2026-10-21, test on the Bob Hanning clip): subtle sounds on what happens on screen.
// The graphics say when they want one (a template's sounds: [{t, s}], seconds into the moment: the stamp hits, a step
// pops), every graphic gets its entrance sound by kind (half screen: sweep, full screen: whoosh), and the final render
// mixes them quietly under the voice (lib/render.mjs composite). Clips opt in with project.json sfx.on.
// The sounds: assets/sfx (Mixkit and Freesound CC0, see SOURCES.md); peak = where the sound hits, so it lands on the frame.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, PY, run, readJSON, writeJSON } from './util.mjs';

// The library (assets/sfx/sounds.json, Ben 2026-10-24: "always the same sounds give me a headache"): ~200 sounds,
// each with a role (what it is for: GUIDE.md), a tone (soft, neutral, punchy, dark), where it hits (peak, s) and a gain.
// Graphics ask for a role ('thud'); every cue gets one of that role's variants: one that suits the clip's mood, not used
// yet in this clip, and not heard in the last few clips. The 25 first sounds keep their names, so older cues still work.
export const SFX = JSON.parse(readFileSync(join(ROOT, 'assets', 'sfx', 'sounds.json'), 'utf8'));
export const ROLES = {};
for (const [name, S] of Object.entries(SFX)) (ROLES[S.role] = ROLES[S.role] || []).push(name);
// a cue may name a role or one of the first sounds (sweep-tech): both mean "a sound of that role"
const roleOf = s => (ROLES[s] ? s : SFX[s]?.role) || null;
// what matters most when there's room for only one or two sounds per graphic: the payoff, then the hit, then the rest
const RANK = { boom: 9, impact: 8, thud: 8, 'money-drop': 8, coins: 8, ding: 7, chime: 7, riser: 7, swell: 7, crowd: 7, buzzer: 7, whistle: 7, scratch: 7,
  heartbeat: 6, glitch: 6, shutter: 6, bounce: 6, pop: 5, 'pop-soft': 5, 'pop-dry': 5, page: 4, paper: 4, 'swipe-zoom': 4, whoosh: 3, sweep: 3, tick: 2, click: 2, 'click-soft': 2 };
// how many sounds a clip gets (Ben 2026-10-24, per clip in the editor): own cues per graphic besides its entrance, gap in s
export const LEVELS = { few: { own: 1, gap: 0.5 }, normal: { own: 2, gap: 0.3 }, many: { own: 9, gap: 0.22 } };
export const MOODS = ['emotional', 'light', 'money', 'sport', 'tension', 'neutral'];
// which tones suit which mood (higher = better)
const PREFER = {
  emotional: { soft: 3, neutral: 2, dark: 1.5, punchy: 0 }, light: { neutral: 3, soft: 2, punchy: 1.5, dark: 0 },
  money: { punchy: 3, neutral: 2.5, soft: 1, dark: 1 }, sport: { punchy: 3, neutral: 2.5, dark: 1, soft: 1 },
  tension: { dark: 3, neutral: 2, punchy: 1.5, soft: 0.5 }, neutral: { neutral: 3, soft: 2, punchy: 2, dark: 1 },
};
const ENTER = { half: 'sweep', full: 'whoosh' };
const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

// the clip's mood, read once by Claude from the hook and what is said (sfx-mood.json)
async function clipMood(dir, P) {
  const have = await readJSON(join(dir, 'sfx-mood.json'), null);
  if (have?.mood) return have.mood;
  const said = (await readJSON(join(dir, 'transcript.json'), { text: '' })).text || '';
  const prompt = `Ein TikTok-Clip aus dem Sport-Podcast „Behind The Athletes“. Welche Stimmung hat er? Die Soundeffekte werden danach gewählt.
emotional = ernst, persönlich, Familie, Druck, Reue, Gefühle · light = locker, lustig, Anekdote · money = Geld, Gehalt, Verträge, Business ·
sport = Spiel, Training, Wettkampf, Action · tension = Krise, Angst, Konflikt, Skandal · neutral = sachlich, nichts davon klar
Hook: "${P.hook?.text || P.engine?.hook_title || P.name || ''}"
Gesagt: "${said.slice(0, 1800)}"
OUTPUT: nur JSON: {"mood":"emotional|light|money|sport|tension|neutral"}`;
  let mood = 'neutral';
  try {
    const env = JSON.parse(await run('claude', ['-p', '--output-format', 'json', '--model', 'haiku'], { input: prompt, timeout: 90 * 1000 }));
    const r = env.result || '', m = JSON.parse(r.slice(r.indexOf('{'), r.lastIndexOf('}') + 1)).mood;
    if (MOODS.includes(m)) mood = m;
  } catch (e) { console.log('[sfx mood]', e.message.slice(0, 200)); }
  await writeJSON(join(dir, 'sfx-mood.json'), { mood, at: new Date().toISOString() });
  return mood;
}

// how often each sound was heard in the last clips (their sfx-cues.json, newest first)
async function recentSounds(dir, n = 6) {
  const root = join(dir, '..'), list = [];
  for (const d of await readdir(root).catch(() => [])) {
    const f = join(root, d, 'sfx-cues.json');
    if (join(root, d) === dir) continue;
    const st = await stat(f).catch(() => null);
    if (st) list.push({ f, t: st.mtimeMs });
  }
  const seen = {};
  for (const { f } of list.sort((a, b) => b.t - a.t).slice(0, n)) for (const c of (await readJSON(f, {})).cues || []) seen[c.s] = (seen[c.s] || 0) + 1;
  return seen;
}

// picks a variant of a role: fits the mood, fresh in this clip, not heard lately; the clip id breaks ties the same way every time
function chooser(id, mood, recent) {
  const used = {}, last = {};
  const score = (role, name) => (PREFER[mood] || PREFER.neutral)[SFX[name].tone] - 3 * (used[name] || 0) - 1.2 * Math.min(3, recent[name] || 0)
    - (last[role] === name ? 4 : 0) + (hash(id + name) % 100) / 200;
  const pick = (role, from = ROLES[role]) => {
    const name = [...from].sort((a, b) => score(role, b) - score(role, a))[0];
    used[name] = (used[name] || 0) + 1; last[role] = name;
    return name;
  };
  return { pick, score };
}

// every sound of the clip: [{t (clip seconds, where it hits), s (the sound), role}]
export async function soundCues(P, plan, port, dir = null) {
  const ms = plan.moments.filter(m => m.approved);
  if (!ms.length) return [];
  const level = LEVELS[P.sfx?.level] || LEVELS.few;
  const mood = dir ? await clipMood(dir, P) : 'neutral';
  const recent = dir ? await recentSounds(dir) : {};
  const ch = chooser(P.id, mood, recent);
  // the entrances rotate through the three variants that suit this clip best: varied, but of one piece
  const enter = Object.fromEntries(Object.entries(ENTER).map(([k, role]) => [k, [...ROLES[role]].sort((a, b) => ch.score(role, b) - ch.score(role, a)).slice(0, 3)]));
  const out = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: Math.round(1080 * P.height / P.width) } });
    for (const m of ms) {
      await page.goto(`http://127.0.0.1:${port}/engine/scene.html?project=${P.id}&moment=${m.id}&style=${P.style}&render`);
      await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
      const own = (await page.evaluate(() => window.soundCues?.() || [])).filter(c => roleOf(c.s) && c.t >= 0 && c.t <= m.end - m.start)
        .map(c => ({ t: m.start + c.t, role: roleOf(c.s) }));
      // the entrance: half-screen graphics sweep in, full-screen ones whoosh; overlays (the hook) bring their own
      if ((m.type === 'half' || m.type === 'cutaway') && m.template !== 'photo' && m.template !== 'footage') out.push({ t: m.start + 0.12, role: m.type === 'half' && m.place !== 'full' ? 'half' : 'full', enter: true });
      // fewer sounds: only the graphic's most important ones
      out.push(...[...own].sort((a, b) => (RANK[b.role] || 0) - (RANK[a.role] || 0)).slice(0, level.own));
    }
  } finally { await browser.close(); }
  out.sort((a, b) => a.t - b.t);
  const kept = [];
  for (const c of out) {
    if (kept.length && c.t - kept[kept.length - 1].t < level.gap) continue;
    const role = c.enter ? ENTER[c.role] : c.role;
    const s = c.enter ? ch.pick(role, enter[c.role]) : ch.pick(role);
    kept.push({ t: +c.t.toFixed(3), s, role });
  }
  return kept;
}

// the clip's cues, worked out once per plan and level (sfx-cues.json), so the preview and the render play exactly the
// same sounds. A bigger library (earshot, 2026-10-25) doesn't pick a clip's sounds again: only a sound that left the
// library is swapped for another of its role
export async function clipCues(dir, P, plan, port) {
  const ms = plan.moments.filter(m => m.approved).map(m => [m.template, m.start, m.end, m.type, m.place, m.content]);
  const key = `${createHash('sha1').update(JSON.stringify([P.style || '', ms])).digest('hex').slice(0, 16)}|${P.sfx?.level || 'few'}`;
  const have = await readJSON(join(dir, 'sfx-cues.json'));
  if (have && have.hash.split('|').slice(0, 2).join('|') === key) {
    const gone = have.cues.filter(c => !SFX[c.s]);
    if (gone.length) {
      for (const c of gone) {
        const role = ROLES[c.role] ? c.role : 'pop';
        c.s = [...ROLES[role]].sort((a, b) => hash(P.id + a) - hash(P.id + b))[0];
        delete c.g;
      }
      await writeJSON(join(dir, 'sfx-cues.json'), have);
    }
    return { cues: have.cues, mood: have.mood, heard: have.heard };
  }
  const picked = await soundCues(P, plan, port, dir);
  const mood = (await readJSON(join(dir, 'sfx-mood.json'), {})).mood || 'neutral';
  const { cues, heard } = await levelCues(dir, P, picked);
  await writeJSON(join(dir, 'sfx-cues.json'), { hash: key, cues, mood, heard });
  return { cues, mood, heard };
}

// every cue at its level against the voice, checked to be heard (tools/sfxlevel.py, earshot): g = its gain, over = by
// how many dB it beats the voice in its best band, heard = over >= 0. Without the voice (or on an error) the
// catalogue gains stay
async function levelCues(dir, P, cues) {
  if (!cues.length) return { cues, heard: null };
  const voice = await stat(join(dir, P.upload || 'source.mp4')).then(() => join(dir, P.upload || 'source.mp4'), () => join(dir, 'source.mp4'));
  try {
    const r = JSON.parse(await run(PY, [join(ROOT, 'tools', 'sfxlevel.py'), voice], { input: JSON.stringify({ cues }), timeout: 120 * 1000 }));
    return { cues: r.cues, heard: { n: r.cues.filter(c => c.heard).length, of: r.cues.filter(c => 'heard' in c).length } };
  } catch (e) {
    console.log('[sfx level]', e.message.slice(0, 300));
    return { cues, heard: null };
  }
}

// ffmpeg inputs + filter that mix the cues into the clip's sound (input `voice`, e.g. '1:a') as [aout]
export function sfxMix(cues, voice, firstInput) {
  const args = [], parts = [];
  cues.forEach((c, i) => {
    const S = SFX[c.s], ms = Math.max(0, Math.round((c.t - S.peak) * 1000));
    args.push('-i', join(ROOT, 'assets', 'sfx', S.file));
    parts.push(`[${firstInput + i}:a]adelay=${ms}|${ms},volume=${c.g ?? S.gain}[sx${i}]`); // c.g: its level against the voice (levelCues)
  });
  const filter = `${parts.join(';')};[${voice}]${cues.map((_, i) => `[sx${i}]`).join('')}amix=inputs=${cues.length + 1}:duration=first:normalize=0,alimiter=limit=0.891:attack=5:release=60:level=0:latency=1[aout]`; // the voice is mastered loud: a sound on a peak must not clip (-1 dBFS)
  return { args, filter };
}
