// Sound effects (Ben, 2026-10-21, test on the Bob Hanning clip): subtle sounds on what happens on screen.
// The graphics say when they want one (a template's sounds: [{t, s}], seconds into the moment: the stamp hits, a step
// pops), every graphic gets its entrance sound by kind (half screen: sweep, full screen: whoosh), and the final render
// mixes them quietly under the voice (lib/render.mjs composite). Clips opt in with project.json sfx.on.
// The sounds: assets/sfx (Mixkit, free licence, see SOURCES.md); peak = where the sound hits, so it lands on the frame.
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from './util.mjs';

// group: what the sound is for (the guide for graphics, assets/sfx/GUIDE.md); peak: where it hits, in s
export const SFX = {
  // pops: something appears
  pop: { file: 'pop.wav', peak: 0.034, gain: 0.35, group: 'pop' },
  'pop-soft': { file: 'pop-soft.wav', peak: 0.037, gain: 0.45, group: 'pop' },
  'pop-dry': { file: 'pop-dry.wav', peak: 0.134, gain: 0.35, group: 'pop' },
  // movement: a panel or card comes in
  sweep: { file: 'sweep.wav', peak: 0.337, gain: 0.4, group: 'move' },
  'sweep-fast': { file: 'sweep-fast.wav', peak: 0.115, gain: 0.35, group: 'move' },
  'sweep-tech': { file: 'sweep-tech.wav', peak: 0.121, gain: 0.3, group: 'move' },
  whoosh: { file: 'whoosh.wav', peak: 0.164, gain: 0.5, group: 'move' },
  'whoosh-cine': { file: 'whoosh-cine.wav', peak: 1.077, gain: 0.35, group: 'move' },
  'swipe-zoom': { file: 'swipe-zoom.wav', peak: 0.233, gain: 0.3, group: 'move' },
  paper: { file: 'paper.wav', peak: 0.361, gain: 0.4, group: 'move' },
  page: { file: 'page.wav', peak: 0.142, gain: 0.4, group: 'move' },
  // hits: something lands hard
  thud: { file: 'thud.wav', peak: 0.06, gain: 0.45, group: 'hit' },
  impact: { file: 'impact.wav', peak: 0.189, gain: 0.4, group: 'hit' },
  'money-drop': { file: 'money-drop.wav', peak: 0.116, gain: 0.4, group: 'hit' },
  // ticks: small steps (list items, digits, a counter)
  click: { file: 'click.wav', peak: 0.005, gain: 0.28, group: 'tick' },
  'click-soft': { file: 'click-soft.wav', peak: 0.112, gain: 0.4, group: 'tick' },
  tick: { file: 'tick.wav', peak: 0.136, gain: 0.3, group: 'tick' },
  shutter: { file: 'shutter.wav', peak: 0.194, gain: 0.35, group: 'tick' },
  // payoffs: a result, a win, a reveal
  ding: { file: 'ding.wav', peak: 0.027, gain: 0.25, group: 'payoff' },
  chime: { file: 'chime.wav', peak: 0.121, gain: 0.25, group: 'payoff' },
  coins: { file: 'coins.wav', peak: 0.516, gain: 0.35, group: 'payoff' },
  riser: { file: 'riser.wav', peak: 1.647, gain: 0.3, group: 'payoff' },
  // themed
  whistle: { file: 'whistle.wav', peak: 0.153, gain: 0.25, group: 'theme' },
  heartbeat: { file: 'heartbeat.wav', peak: 0.046, gain: 0.5, group: 'theme' },
  glitch: { file: 'glitch.wav', peak: 0.201, gain: 0.3, group: 'theme' },
};
// the entrance of every half-screen / full-screen graphic: one variant per clip (picked from its id), so a clip
// sounds of one piece and the next clip doesn't sound the same
const ENTER = { half: ['sweep', 'sweep-fast', 'sweep-tech'], full: ['whoosh', 'whoosh-cine', 'swipe-zoom'] };
const pick = (list, id) => list[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % list.length];
const MIN_GAP = 0.22; // s between two sounds; a later one that close is dropped

// every sound of the clip: [{t (clip seconds, where it hits), s}]
export async function soundCues(P, plan, port) {
  const ms = plan.moments.filter(m => m.approved);
  if (!ms.length) return [];
  const out = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: Math.round(1080 * P.height / P.width) } });
    for (const m of ms) {
      await page.goto(`http://127.0.0.1:${port}/engine/scene.html?project=${P.id}&moment=${m.id}&style=${P.style}&render`);
      await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 });
      const own = (await page.evaluate(() => window.soundCues?.() || [])).filter(c => SFX[c.s] && c.t >= 0 && c.t <= m.end - m.start);
      // the entrance: half-screen graphics sweep in, full-screen ones whoosh; overlays (the hook) bring their own
      if ((m.type === 'half' || m.type === 'cutaway') && m.template !== 'photo') out.push({ t: m.start + 0.12, s: pick(ENTER[m.type === 'half' && m.place !== 'full' ? 'half' : 'full'], P.id) });
      for (const c of own) out.push({ t: m.start + c.t, s: c.s });
    }
  } finally { await browser.close(); }
  out.sort((a, b) => a.t - b.t);
  const kept = [];
  for (const c of out) if (!kept.length || c.t - kept[kept.length - 1].t >= MIN_GAP) kept.push({ t: +c.t.toFixed(3), s: c.s });
  return kept;
}

// ffmpeg inputs + filter that mix the cues into the clip's sound (input `voice`, e.g. '1:a') as [aout]
export function sfxMix(cues, voice, firstInput) {
  const args = [], parts = [];
  cues.forEach((c, i) => {
    const S = SFX[c.s], ms = Math.max(0, Math.round((c.t - S.peak) * 1000));
    args.push('-i', join(ROOT, 'assets', 'sfx', S.file));
    parts.push(`[${firstInput + i}:a]adelay=${ms}|${ms},volume=${S.gain}[sx${i}]`);
  });
  const filter = `${parts.join(';')};[${voice}]${cues.map((_, i) => `[sx${i}]`).join('')}amix=inputs=${cues.length + 1}:duration=first:normalize=0,alimiter=limit=0.891:attack=5:release=60:level=0:latency=1[aout]`; // the voice is mastered loud: a sound on a peak must not clip (-1 dBFS)
  return { args, filter };
}
