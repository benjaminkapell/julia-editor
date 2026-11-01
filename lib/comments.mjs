// Comments: the comments under BTA's TikTok posts, each with a reply Claude drafted for it (Ben, 2026-11-01: "einen
// schlauen Reply zu einem bestimmten Kommentar, der geschickt den Link zur Folge auch schickt").
// tools/comments.py fetches the posts and their comments (public, no login); tools/commentreply.py writes the
// replies. Ben copies a reply and posts it in TikTok himself: nothing is posted from here.
// Links in TikTok comments can't be tapped, so every reply leads to the DM keyword FOLGE (TikTok's keyword reply
// sends the episode links). State: clip-alerts/comments/posts.json + <post id>.json.
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT, PROJECTS, PY, run, readJSON, writeJSON } from './util.mjs';
import { SLIDES } from './slides.mjs';

const HANDLE = 'behindtheathletes';
const DIR = join(ROOT, 'clip-alerts', 'comments');
const DAYS = 30; // posts older than this aren't checked any more
const postFile = id => join(DIR, `${String(id).replace(/\D/g, '')}.json`);

let job = null, state = { running: false, step: '', error: null, done: 0, total: 0 };
export async function commentsStatus() {
  const d = await readJSON(join(DIR, 'posts.json'), { at: null, posts: [] });
  return { ...state, ...d, keywords: await keywordList(d.posts) };
}

// Every keyword needs its own automatic reply in TikTok (Business suite -> Message center -> Keyword reply) with the
// link to that guest's episode: the list of them, with the reply text ready to copy, until Ben ticks one as set up.
const KEYS = join(DIR, 'keywords.json');
async function keywordList(posts) {
  const done = await readJSON(KEYS, {}), seen = new Map();
  for (const p of posts || []) {
    if (!p.keyword || p.keyword === 'FOLGE' || seen.has(p.keyword)) continue;
    const link = p.video_id ? `https://www.youtube.com/watch?v=${p.video_id}` : '';
    // (no role in it: the mined roles are unchecked, "Handball-Olympiasieger, Weltmeister")
    const reply = `Hey, danke dir! 🙌 Hier ist die ganze Folge mit ${p.guest}:\n${link ? `YouTube: ${link}\n` : ''}Auch auf Spotify: einfach „Behind The Athletes“ suchen.\nWelcher Gast soll als Nächstes kommen? Schreib's uns gern hier.`;
    seen.set(p.keyword, { keyword: p.keyword, guest: p.guest, episode_title: p.episode_title, link, reply: reply.slice(0, 500), setup: done[p.keyword]?.at || null });
  }
  return [...seen.values()];
}
export async function setKeyword(kw, setup) {
  const done = await readJSON(KEYS, {});
  if (setup) done[kw] = { at: new Date().toISOString() }; else delete done[kw];
  await mkdir(DIR, { recursive: true }); await writeJSON(KEYS, done);
  return commentsStatus();
}

// ---------------- which clip a post is (for what was said and the episode's other moments) ----------------
// lower case without accents: TikTok captions often drop them ("Tabakovic" for Tabaković)
const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const words = t => new Set(plain(t).match(/[\p{L}\p{N}]{3,}/gu) || []);
const overlap = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.min(A.size, B.size); };

async function sources() {
  const out = { projects: [], shows: [], episodes: {} };
  for (const id of await readdir(PROJECTS).catch(() => [])) {
    const P = await readJSON(join(PROJECTS, id, 'project.json'));
    if (!P) continue;
    const post = await readJSON(join(PROJECTS, id, 'post.json'), {});
    out.projects.push({ id, P, caption: post.caption || '', text: (await readJSON(join(PROJECTS, id, 'transcript.json')))?.text || '' });
  }
  for (const id of await readdir(SLIDES).catch(() => [])) {
    const s = await readJSON(join(SLIDES, id, 'show.json'));
    if (s?.caption) out.shows.push({ id, s, caption: s.caption, text: (s.slides || []).flatMap(x => x.panels || [x]).map(x => x.text).filter(Boolean).join(' ') });
  }
  const mined = join(ROOT, 'clip-alerts', 'mined');
  for (const f of (await readdir(mined).catch(() => [])).filter(f => f.endsWith('.json'))) {
    const r = await readJSON(join(mined, f));
    if (r) out.episodes[r.video_id] = { title: r.title || r.moments?.[0]?.episode_title || '', moments: r.moments || [] };
  }
  return out;
}

// The DM keyword: the guest's first name in capitals, so every DM tells Ben which video it came from (Ben, 2026-11-01:
// "wenn jemand von dem Beate-Wagner-Video kommt, dann sollte man als Keyword haben: Beate oder Wagner"). The surname
// when the first name isn't clear: two guests share it (Sebastian, Thorsten, Tommy, Marcus), it is the host's (Mark
// Flekken) or it is shorter than 4 letters ("PER per DM"). No guest known: FOLGE.
function keywordFor(guest, src) {
  const parts = String(guest || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'FOLGE';
  const firsts = {};
  for (const ep of Object.values(src.episodes)) for (const n of new Set(ep.moments.map(m => m.speaker).filter(n => n && !/hartmann/i.test(n)))) {
    const f = plain(n.split(/\s+/)[0]); (firsts[f] = firsts[f] || new Set()).add(plain(n));
  }
  const first = parts[0], clash = (firsts[plain(first)]?.size || 0) > 1 || /^mark$/i.test(first) || first.length < 4;
  return (clash && parts.length > 1 ? parts.at(-1) : first).toLocaleUpperCase('de-DE');
}

// the post's clip: a project or slideshow whose caption it is (Ben may edit the caption in TikTok, so a share of
// words); else the guest named in it, from every episode's mined moments
function match(post, src) {
  const best = (list) => list.map(x => ({ x, v: overlap(post.desc, x.caption) })).sort((a, b) => b.v - a.v)[0];
  const p = best(src.projects), s = best(src.shows);
  const ctx = (guest, role, vid, text, kind, id) => {
    const ep = src.episodes[vid] || {};
    return { kind, id, guest, role, video_id: vid, episode_title: ep.title || '', clip_text: text, keyword: keywordFor(guest, src),
      moments: (ep.moments || []).filter(m => !m.speaker || m.speaker === guest).slice(0, 14).map(m => ({ hook_title: m.hook_title, hook_line: m.hook_line })) };
  };
  if (p && p.v >= 0.5 && (!s || p.v >= s.v)) {
    const P = p.x.P, e = P.engine || {};
    return ctx(P.guest || e.speaker, e.speaker_role || '', e.video_id, p.x.text, 'clip', p.x.id);
  }
  if (s && s.v >= 0.5) {
    const src0 = s.x.s.sources?.[0] || {};
    return ctx(src0.speaker, src0.speaker_role, src0.video_id, s.x.text, 'slides', s.x.id);
  }
  // a guest's name in the caption (full name, else the surname): the diary clips and older posts
  const low = plain(post.desc);
  for (const [vid, ep] of Object.entries(src.episodes)) {
    const g = ep.moments.find(m => m.speaker && !/hartmann/i.test(m.speaker) && (low.includes(plain(m.speaker)) || (m.speaker.split(' ').at(-1).length >= 5 && low.includes(plain(m.speaker.split(' ').at(-1))))));
    if (g) return ctx(g.speaker, g.speaker_role, vid, '', 'episode', vid);
  }
  return { kind: 'none', guest: '', role: '', episode_title: '', clip_text: '', moments: [], keyword: 'FOLGE' };
}

// ---------------- fetching and drafting ----------------
// What needs an answer: every comment of someone else, and every reply in a thread that answers US (Ben, 2026-11-01:
// "wenn die Person mir ein Reply zurückschreibt, wird das nicht aufgefangen"): a reply to one of our replies (TikTok
// records which one), a reply under a comment of ours, or one that names the account. People talking among
// themselves under a comment are left alone. A follow-up counts as answered once we reply to exactly it.
function threadItems(tops) {
  const items = [];
  for (const c of tops) {
    const { thread = [], mine, ...top } = c;
    if (!mine) items.push(top);
    const ours = new Set(thread.filter(r => r.mine).map(r => r.cid));
    for (const r of thread) {
      if (r.mine) continue;
      if (!(ours.has(r.to) || (mine && r.to === '0') || /@?behind\.?the\.?athletes/i.test(r.text))) continue;
      const ans = thread.find(x => x.mine && x.to === r.cid && (x.created || 0) >= (r.created || 0));
      // the conversation up to it: the comment, then our messages and this person's, the last few
      const history = [{ user: c.user, mine, text: c.text },
        ...thread.filter(x => x.cid !== r.cid && (x.created || 0) <= (r.created || 0) && (x.mine || x.user === r.user)).slice(-4).map(x => ({ user: x.user, mine: x.mine, text: x.text }))];
      items.push({ cid: r.cid, parent: c.cid, followup: true, text: r.text, user: r.user, nickname: '', likes: r.likes, created: r.created,
        replies: 0, answered: !!ans, answer: ans?.text || '', history });
    }
  }
  return items;
}

const py = (args, input) => run(PY, args, { input, timeout: 15 * 60 * 1000 }).then(JSON.parse);
async function draft(post, ctx, list) {
  if (!list.length) return [];
  const r = await py([join(ROOT, 'tools', 'commentreply.py')], JSON.stringify({ post, context: ctx, comments: list }));
  return r.replies;
}

// every post of the last 30 days: new comments in, a reply drafted for each new one; replies and "done" stay
export function refreshComments() {
  if (job) return job;
  state = { running: true, step: 'Reading the latest posts', error: null, done: 0, total: 0 };
  job = (async () => {
    await mkdir(DIR, { recursive: true });
    const all = await py([join(ROOT, 'tools', 'comments.py'), 'posts', HANDLE, '25']);
    const posts = all.filter(p => p.created && Date.now() / 1000 - p.created < DAYS * 86400);
    const src = await sources();
    state.total = posts.length;
    const summary = [];
    for (const post of posts) {
      state.step = `Comments of “${post.desc.slice(0, 40)}”`;
      const old = await readJSON(postFile(post.id), { comments: [] });
      const ctx = match(post, src);
      let comments = old.comments;
      if (post.comments > 0) {
        const fresh = threadItems((await py([join(ROOT, 'tools', 'comments.py'), 'fetch', post.id, HANDLE])).comments);
        const prev = Object.fromEntries(old.comments.map(c => [c.cid, c]));
        comments = fresh.map(c => ({ ...prev[c.cid], ...c, done: prev[c.cid]?.done || c.answered }));
        // new comments, and open ones drafted with another keyword (FOLGE before 2026-11-01)
        const todo = comments.filter(c => !c.answered && (!c.reply || (!c.done && c.keyword !== ctx.keyword)));
        if (todo.length) {
          state.step = `Claude writes ${todo.length} repl${todo.length > 1 ? 'ies' : 'y'} for “${post.desc.slice(0, 40)}”`;
          const reps = Object.fromEntries((await draft(post, ctx, todo)).map(r => [r.cid, r]));
          comments = comments.map(c => reps[c.cid] ? { ...c, reply: reps[c.cid].reply, kind: reps[c.cid].kind, note: reps[c.cid].note, keyword: ctx.keyword, drafted: new Date().toISOString() } : c);
        }
      }
      await writeJSON(postFile(post.id), { post, context: ctx, comments });
      summary.push({ ...post, guest: ctx.guest, role: ctx.role, video_id: ctx.video_id, episode_title: ctx.episode_title, keyword: ctx.keyword, match: ctx.kind, open: comments.filter(c => !c.done).length, total: comments.length });
      state.done++;
    }
    await writeJSON(join(DIR, 'posts.json'), { at: new Date().toISOString(), posts: summary });
  })().catch(e => { console.error('[comments]', e.message); state.error = e.message.slice(-400); })
    .finally(() => { state.running = false; state.step = ''; job = null; });
  return job;
}

export const getPost = id => readJSON(postFile(id));

// one comment: mark it answered, change the reply by hand, or have Claude write another (optionally with a note)
export async function updateComment(id, cid, b) {
  const d = await readJSON(postFile(id));
  const c = d?.comments.find(x => x.cid === cid);
  if (!c) throw Object.assign(new Error('No such comment'), { code: 404 });
  if (typeof b.done === 'boolean') c.done = b.done;
  if (typeof b.reply === 'string') c.reply = b.reply.slice(0, 300);
  if (b.again) {
    const [r] = await draft(d.post, d.context, [{ cid, text: c.text, user: c.user, likes: c.likes, followup: c.followup, history: c.history, previous: c.reply, note: String(b.note || '').slice(0, 300) }]);
    if (r) Object.assign(c, { reply: r.reply, kind: r.kind, note: r.note, keyword: d.context.keyword, drafted: new Date().toISOString() });
  }
  await writeJSON(postFile(id), d);
  // the list's "open" count
  const list = await readJSON(join(DIR, 'posts.json'));
  const p = list?.posts.find(x => x.id === id);
  if (p) { p.open = d.comments.filter(x => !x.done).length; await writeJSON(join(DIR, 'posts.json'), list); }
  return c;
}
