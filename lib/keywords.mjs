// The DM keyword of a guest: the first name in capitals, so every DM tells Ben which video it came from (Ben,
// 2026-11-01: "wenn jemand von dem Beate-Wagner-Video kommt, dann sollte man als Keyword haben: Beate oder Wagner").
// The surname when the first name isn't clear: two guests share it (Sebastian, Thorsten, Tommy, Marcus), it is the
// host's (Mark Flekken) or it is shorter than 4 letters ("PER per DM"). No guest known: FOLGE.
// Used by the comment replies (lib/comments.mjs) and the DM card at the end of every clip (lib/clipmaker.mjs).
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, readJSON } from './util.mjs';

const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

// every guest's full name by first name, from the mined moments of every episode
let cache = null, cachedAt = 0;
async function firstNames() {
  if (cache && Date.now() - cachedAt < 10 * 60 * 1000) return cache;
  const out = {}, dir = join(ROOT, 'clip-alerts', 'mined');
  for (const f of (await readdir(dir).catch(() => [])).filter(f => f.endsWith('.json'))) {
    const r = await readJSON(join(dir, f));
    for (const n of new Set((r?.moments || []).map(m => m.speaker).filter(n => n && !/hartmann/i.test(n)))) {
      const k = plain(n.split(/\s+/)[0]); (out[k] = out[k] || new Set()).add(plain(n));
    }
  }
  cache = out; cachedAt = Date.now();
  return out;
}

export async function keywordFor(guest) {
  const parts = String(guest || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'FOLGE';
  const firsts = await firstNames();
  const first = parts[0], clash = (firsts[plain(first)]?.size || 0) > 1 || /^mark$/i.test(first) || first.length < 4;
  return (clash && parts.length > 1 ? parts.at(-1) : first).toLocaleUpperCase('de-DE');
}
