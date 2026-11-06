import { TEMPLATES, defaultsFor, registerLibrary, KINDS, BUILTIN, IMAGE_KINDS, imageFile, pickOf } from '/shared/templates.mjs';
import { STYLES, DEFAULT_STYLE } from '/shared/styles.mjs';
import { CAPTION_PRESETS, CAPTION_FONTS, VARIABLE_FONTS, CAPTION_ANIMS, CAPTION_EFFECTS, KEY_LOOKS, captionStyle, captionGroups } from '/shared/captions.mjs';

const app = document.getElementById('app'), crumbs = document.getElementById('crumbs');
const api = async (path, opts = {}) => {
  const r = await fetch('/api' + path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body && typeof opts.body !== 'string' && !(opts.body instanceof Blob) ? JSON.stringify(opts.body) : opts.body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const toast = msg => { const el = h(`<div class="toast">${esc(msg)}</div>`); document.body.appendChild(el); setTimeout(() => el.remove(), 3200); };
const WORKING = ['uploaded', 'analyzing', 'planning'];
const openLink = url => api('/open', { method: 'POST', body: { url } }).catch(e => toast(e.message));
let stopView = () => {};
// app setting: make new graphics for every clip (off = pick from the library, like before)
let settings = { madeForClip: false };
const madeToggle = document.getElementById('madeToggle');
api('/settings').then(s => { settings = s; madeToggle.checked = s.madeForClip; document.body.classList.toggle('made-on', s.madeForClip); }).catch(() => {});
madeToggle.onchange = async () => {
  settings = await api('/settings', { method: 'PUT', body: { madeForClip: madeToggle.checked } }).catch(e => (toast(e.message), settings));
  madeToggle.checked = settings.madeForClip; document.body.classList.toggle('made-on', settings.madeForClip);
  toast(settings.madeForClip ? '✦ On: every new clip gets graphics made just for it (uses more Claude)' : 'Off: Claude picks graphics from the library, like before');
};

// ---------------- setup check ----------------
// shown on the home page when something the editor needs is missing on this Mac
async function setupBanner(into) {
  const d = await api('/doctor').catch(() => null);
  if (!d || d.ok) return;
  const el = h(`<div class="card panel setupwarn"><h2>The editor isn’t fully set up on this Mac</h2><ul>${d.checks.filter(c => !c.ok).map(c => `<li><b>${esc(c.label)}</b><span>${esc(c.fix)}</span></li>`).join('')}</ul>
    <button class="btn small">Check again</button></div>`);
  el.querySelector('button').onclick = async () => { const d2 = await api('/doctor?fresh').catch(() => null); if (d2?.ok) { el.remove(); toast('All set'); } else { el.remove(); setupBanner(into); } };
  into.prepend(el);
}

// ---------------- progress: one bar from upload to the last made-for-this graphic ----------------
const leftText = s => s < 45 ? 'less than a minute left' : s < 90 ? 'about 1 min left' : `about ${Math.round(s / 60)} min left`;
function progressHTML(g, compact = false, hideDone = false) {
  const pct = Math.round(g.overall * 100);
  const rows = g.phases.filter(p => !hideDone || p.state !== 'done').map(p => `<li class="${p.state}"><i></i><span>${esc(p.label)}</span><em>${p.state === 'active' ? (p.detail ? esc(p.detail) : `${Math.round(p.frac * 100)} %`) : p.state === 'done' ? (p.detail ? esc(p.detail) : '') : p.detail ? esc(p.detail) : ''}</em></li>`).join('');
  return `<div class="pg ${compact ? 'compact' : ''}"><div class="pghead"><b>${pct} %</b><span>${g.done ? 'Done' : esc(g.active?.label || '')}${g.done ? '' : ' · ' + (g.over ? 'taking a little longer than usual' : leftText(g.left))}</span></div>
    <div class="bar"><i style="width:${(g.overall * 100).toFixed(1)}%"></i></div>${compact ? '' : `<ul class="phases">${rows}</ul>`}</div>`;
}

// ---------------- routing ----------------
async function route() {
  stopView(); stopView = () => {};
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', location.hash.startsWith(a.getAttribute('href'))));
  if (location.hash.startsWith('#/library')) return libraryView();
  if (location.hash.startsWith('#/review')) return reviewView();
  if (location.hash.startsWith('#/clips') || location.hash.startsWith('#/rendered')) return clipsView();
  if (location.hash.startsWith('#/trends')) return trendsView();
  const sm = location.hash.match(/^#\/slides\/([\w-]+)/);
  if (sm) return slideView(sm[1]);
  if (location.hash.startsWith('#/slides')) return slidesView();
  if (location.hash.startsWith('#/comments')) return commentsView();
  if (location.hash.startsWith('#/analytics')) return analyticsView();
  if (location.hash.startsWith('#/today') || location.hash.startsWith('#/alerts')) return todayView();
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  if (m) return projectView(m[1]);
  return homeView();
}
const refreshLib = async () => registerLibrary(await api('/library').catch(() => []));
// <option>s grouped: basic templates, then the library by kind
const typeLabel = t => t === 'cutaway' ? 'half / full' : t;
let currentProject = null; // made-for-this-video graphics only show up in their own project
function templateOptions(selected, suggested = []) {
  const groups = suggested.length ? { 'Suggested for this moment': suggested.filter(k => TEMPLATES[k]).map(k => `<option value="${k}">✦ ${esc(TEMPLATES[k].label)} · ${typeLabel(TEMPLATES[k].type)}</option>`), Basic: [] } : { Basic: [] };
  for (const [k, t] of Object.entries(TEMPLATES)) {
    if (t.project && t.project !== currentProject && k !== selected) continue;
    const g = BUILTIN.has(k) ? 'Basic' : t.project ? 'Made for this clip' : (KINDS[t.kind] || 'Library') + (t.status === 'draft' ? ' (draft)' : '');
    (groups[g] = groups[g] || []).push(`<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(t.label)} · ${typeLabel(t.type)}</option>`);
  }
  return Object.entries(groups).map(([g, o]) => `<optgroup label="${esc(g)}">${o.join('')}</optgroup>`).join('');
}
addEventListener('hashchange', route);

// ---------------- home ----------------
let chosenStyle = STYLES[localStorage.getItem('bta-style')] ? localStorage.getItem('bta-style') : DEFAULT_STYLE;
async function homeView() {
  crumbs.innerHTML = '';
  app.innerHTML = '';
  const page = h(`<div>
    <h1>Motion graphics for Behind The Athletes clips.</h1>
    <p class="sub">Drop a podcast clip (finished with captions, or raw). It's transcribed and studied on this Mac, Claude plans sports and business graphics (and checks the facts), you review, then it renders.</p>
    <div class="home">
      <label class="drop" id="drop">
        <input type="file" accept="video/*" hidden>
        <div>
          <svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="10" width="44" height="36" rx="10"/><path d="M28 36V20M21 27l7-7 7 7"/></svg>
          <div class="big">Drop a BTA clip here</div>
          <div class="sub" style="margin:0 0 18px">The 9:16 clip, MP4 or MOV</div>
          <span class="btn primary">Choose a file</span>
        </div>
      </label>
      <div><h2>What's in the video</h2><div class="capmode" id="vidkind" style="margin:0 0 22px">
        <button data-k="one"><b>One clip</b><span>One clip from a BTA episode. You get one project.</span></button>
        <button data-k="many"><b>Several clips, black between them</b><span>Clips the team already cut, one after another, a black pause between them. Each clip gets its own project with zooms, hook, name tag and motion graphics (and captions, unless they are burned in already); the episode and the guest are found by themselves. The same clips again (e.g. without burned-in captions) only swap the video and keep everything else.</span></button></div>
      <div id="onlyone"><h2>Who and what</h2><div class="fields2" style="margin:0 0 22px"><label>Guest<input class="field" id="guest" placeholder="e.g. Sebastian Vollmer"></label><label>Topic (optional)<input class="field" id="topic" placeholder="e.g. Pünktlichkeit in der NFL"></label></div></div>
      <div><h2>Captions</h2><div class="capmode" id="capmode" style="margin:0 0 22px">
        <button data-m="burned"><b>Clip already has captions</b><span>Burned in, like the finished BTA clips. BTA Studio finds them and keeps graphics clear of them.</span></button>
        <button data-m="add"><b>Raw clip: add captions</b><span>BTA Studio makes the captions from the transcript. You can change the look, the keywords and the text.</span></button></div>
        <div id="looks"><h2>Pick a look</h2><div class="styles" id="styles"></div></div></div>
    </div>
    <div class="recent"><h2>Recent</h2><div class="grid" id="recent"><div class="empty">Nothing yet.</div></div></div>
  </div>`);
  app.appendChild(page);
  setupBanner(page);
  const sl = page.querySelector('#styles');
  for (const [k, s] of Object.entries(STYLES)) {
    const b = h(`<button class="style ${k === chosenStyle ? 'sel' : ''}"><div class="sw" style="background:${s.bg};color:${s.ink}">Aa<i style="background:${s.accent}"></i></div><div><b>${esc(s.name)}</b><span>${esc(s.blurb)}</span></div></button>`);
    b.onclick = () => { chosenStyle = k; localStorage.setItem('bta-style', k); sl.querySelectorAll('.style').forEach(x => x.classList.toggle('sel', x === b)); };
    sl.appendChild(b);
  }
  let capMode = localStorage.getItem('bta-capmode') === 'add' ? 'add' : 'burned';
  const cm = page.querySelector('#capmode');
  const drawCm = () => cm.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.m === capMode));
  cm.querySelectorAll('button').forEach(b => b.onclick = () => { capMode = b.dataset.m; localStorage.setItem('bta-capmode', capMode); drawCm(); });
  drawCm();
  // one clip, or a long video of clips with black pauses between them (lib/shorts.mjs, Ben 2026-10-27)
  let kind = localStorage.getItem('bta-vidkind') === 'many' ? 'many' : 'one';
  const vk = page.querySelector('#vidkind');
  const drawVk = () => { vk.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.k === kind)); page.querySelector('#onlyone').hidden = page.querySelector('#looks').hidden = kind === 'many'; };
  vk.querySelectorAll('button').forEach(b => b.onclick = () => { kind = b.dataset.k; localStorage.setItem('bta-vidkind', kind); drawVk(); });
  drawVk();
  const drop = page.querySelector('#drop'), input = drop.querySelector('input');
  const shorts = async file => {
    const show = (big, sub, spin = true) => drop.innerHTML = `<div>${spin ? '<div class="spin" style="margin:0 auto 14px;width:28px;height:28px"></div>' : ''}<div class="big">${esc(big)}</div><div class="sub">${esc(sub)}</div></div>`;
    show('Uploading…', file.name);
    try {
      await api(`/shorts?name=${encodeURIComponent(file.name)}&captions=${capMode}`, { method: 'POST', body: file, headers: {} });
      for (;;) {
        const st = await api('/shorts');
        if (st.error) return show('That didn’t work', st.error, false);
        if (!st.running) {
          show(st.mode === 'swap' ? 'New video is in' : `${st.projects.length} clips started`, st.mode === 'swap' ? 'Each clip is cut again with the new video; hook, captions and graphics stay.' : 'They are prepared one after another (about 10 min each). Opening Clips…', false);
          return setTimeout(() => { location.hash = '#/clips'; }, 2500);
        }
        show(st.mode === 'swap' ? 'Swapping the video…' : 'Splitting the video…', st.step);
        await new Promise(r => setTimeout(r, 2000));
      }
    } catch (e) { show('That didn’t work', e.message, false); }
  };
  const go = async file => {
    if (!file) return;
    if (kind === 'many') return shorts(file);
    drop.innerHTML = `<div><div class="spin" style="margin:0 auto 14px;width:28px;height:28px"></div><div class="big">Uploading…</div><div class="sub">${esc(file.name)}</div></div>`;
    const guest = page.querySelector('#guest').value.trim(), topic = page.querySelector('#topic').value.trim();
    const { id } = await api(`/upload?name=${encodeURIComponent(file.name)}&style=${chosenStyle}&guest=${encodeURIComponent(guest)}&topic=${encodeURIComponent(topic)}&captions=${capMode}`, { method: 'POST', body: file, headers: {} });
    location.hash = `#/p/${id}`;
  };
  input.onchange = () => go(input.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); go(e.dataTransfer.files[0]); };

  const list = await api('/projects');
  const rec = page.querySelector('#recent');
  if (list.length) rec.innerHTML = '';
  for (const p of list) {
    const st = p.status === 'error' ? 'error' : WORKING.includes(p.status) || p.status === 'rendering' ? 'work' : 'ready';
    const label = { ready: 'Ready to review', done: 'Rendered', error: 'Needs attention', rendering: 'Rendering' }[p.status] || 'Working';
    rec.appendChild(h(`<a class="proj" href="#/p/${p.id}"><div class="th" style="background-image:url('${p.duration ? `/api/projects/${p.id}/still?t=${Math.min(3, p.duration / 2)}` : ''}')"></div><b>${esc(p.guest || p.name)}</b><span class="pill ${st}"><i class="dot"></i>${label}</span></a>`));
  }
}

// ---------------- Clips: every clip by where it stands (Ben, 2026-10-24: "die gehen dann irgendwann verloren") ----------------
// In progress -> Ready to render -> Rendered, not posted -> Posted. Posted is set by hand ("Mark as posted").
const CLIP_COLS = [
  { k: 'work', t: 'In progress', sub: 'Being cut, planned or rendered' },
  { k: 'todo', t: 'Ready to render', sub: 'Made, not rendered yet (or changed since)' },
  { k: 'done', t: 'Rendered, not posted', sub: 'Waiting to go on TikTok' },
  { k: 'posted', t: 'Posted', sub: 'On TikTok' },
];
const clipCol = p => p.posted ? 'posted'
  : p.busy || p.status === 'error' || WORKING.includes(p.status) || p.status === 'rendering' || p.status === 'queued' ? 'work'
  : p.rendered && p.final && !p.stale ? 'done' : 'todo';
const whenLabel = iso => {
  if (!iso) return '';
  const d = new Date(iso), key = x => x.toLocaleDateString('sv-SE'), now = new Date();
  const hm = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return key(d) === key(now) ? `Today ${hm}` : key(d) === key(new Date(now - 864e5)) ? `Yesterday ${hm}` : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};
async function clipsView() {
  crumbs.innerHTML = '<b>Clips</b>';
  app.innerHTML = '';
  let showAway = false, timer = null, alive = true;
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="clpage"><div class="libhead"><div><h1>Clips</h1><p class="sub" style="margin:0">Every clip by where it stands, the newest first. Hover a rendered clip to play it.</p></div>
    <label class="row" style="gap:8px;font-size:14px;cursor:pointer"><input type="checkbox" id="clAway"> Show put away</label></div>
    <div class="row clpeople" id="clPeople" style="flex-wrap:wrap;gap:6px;margin:0 0 14px"></div><div class="clboard" id="clBoard"></div></div>`);
  app.appendChild(page);
  const board = page.querySelector('#clBoard'), people = page.querySelector('#clPeople');
  // one person's clips (Ben, 2026-10-25: "habe den Überblick verloren"); the choice stays for the next visit
  let person = ''; try { person = localStorage.getItem('bta-clperson') || ''; } catch {}
  const drawPeople = list => {
    const n = {};
    for (const p of list) n[p.person || ''] = (n[p.person || ''] || 0) + 1;
    if (person && !n[person === '?' ? '' : person]) person = '';
    const names = Object.keys(n).filter(Boolean).sort((a, b) => n[b] - n[a] || a.localeCompare(b, 'de'));
    people.innerHTML = '';
    for (const [k, label, c] of [['', 'All people', list.length], ...names.map(x => [x, x, n[x]]), ...(n[''] ? [['?', 'No person', n['']]] : [])]) {
      const b = h(`<button class="btn small ${k === person ? 'primary' : ''}">${esc(label)} <span style="opacity:.6">${c}</span></button>`);
      b.onclick = () => { person = k; try { localStorage.setItem('bta-clperson', k); } catch {} load(); };
      people.appendChild(b);
    }
  };
  page.querySelector('#clAway').onchange = e => { showAway = e.target.checked; load(); };
  const act = async (id, path, body) => { try { await api(`/projects/${id}/${path}`, { method: 'PUT', body }); } catch (e) { toast(e.message); } load(); };
  const card = p => {
    const col = clipCol(p);
    const still = p.duration ? `/api/projects/${p.id}/still?t=${Math.min(3, p.duration / 2)}` : '';
    const when = col === 'posted' ? `Posted ${whenLabel(p.posted.at)}` : col === 'done' ? `Rendered ${whenLabel(p.rendered)}` : `Made ${whenLabel(p.created)}`;
    const state = col === 'work' ? (p.status === 'error' ? `<span class="pill error">Didn’t work</span>` : `<span class="pill work"><i class="dot"></i>${esc(p.step || 'Working')}</span>`)
      : col === 'todo' && p.stale ? '<span class="pill">Changed since the render</span>' : '';
    const btns = col === 'done' ? `<button class="btn small" data-a="finder">Show in Finder</button><button class="btn small accent" data-a="post">Mark as posted</button>`
      : col === 'posted' ? `${p.posted.url ? `<button class="btn small" data-a="tiktok">TikTok ↗</button>` : `<button class="btn small ghost" data-a="link">Add TikTok link</button>`}<button class="btn small ghost" data-a="unpost">Not posted</button>`
      : '';
    const c = h(`<a class="clcard${p.archived ? ' away' : ''}" href="#/p/${p.id}">
      <div class="clth" style="background-image:url('${still}')">${col === 'done' ? `<video muted loop playsinline preload="none" data-src="/projects/${p.id}/final.mp4?v=${encodeURIComponent(p.rendered)}"></video>` : ''}</div>
      <div class="clbody"><b>${esc(p.name || p.guest)}</b><span class="clmeta">${esc(p.person && p.person !== p.name ? p.person + ' · ' : '')}${esc(when)}</span>${state}
        <div class="clbtns">${btns}<button class="btn small ghost clx" data-a="away" title="${p.archived ? 'Bring back' : 'Put away (tests, clips you won’t post): hidden from the board'}">${p.archived ? 'Bring back' : 'Put away'}</button></div></div></a>`);
    const v = c.querySelector('video');
    if (v) {
      c.addEventListener('mouseenter', () => { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); });
      c.addEventListener('mouseleave', () => v.pause());
    }
    c.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const a = b.dataset.a;
      if (a === 'finder') api(`/projects/${p.id}/reveal`, { method: 'POST', body: { path: 'final.mp4' } }).catch(x => toast(x.message));
      if (a === 'tiktok') openLink(p.posted.url);
      if (a === 'unpost') act(p.id, 'posted', { posted: false });
      if (a === 'away') act(p.id, 'archive', { archived: !p.archived });
      if (a === 'post' || a === 'link') {
        // the TikTok link is optional: a click on Save without one still marks it posted
        const box = b.closest('.clbtns');
        box.innerHTML = `<input class="field" placeholder="TikTok link (optional)" style="height:34px;font-size:13px"><button class="btn small accent">Save</button>`;
        const inp = box.querySelector('input'); inp.focus();
        inp.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); };
        const save = ev => { ev?.preventDefault(); ev?.stopPropagation(); act(p.id, 'posted', { posted: true, url: inp.value }); };
        box.querySelector('button').onclick = save;
        inp.onkeydown = ev => { if (ev.key === 'Enter') save(ev); };
      }
    });
    return c;
  };
  const sortKey = { work: p => p.created, todo: p => p.created, done: p => p.rendered, posted: p => p.posted.at };
  async function load() {
    clearTimeout(timer);
    const all = (await api('/projects').catch(() => [])).filter(p => showAway || !p.archived);
    if (!alive) return;
    // keep a link being typed: no refresh while an input on the board has focus
    if (board.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { timer = setTimeout(load, 5000); return; }
    drawPeople(all);
    const list = !person ? all : all.filter(p => person === '?' ? !p.person : p.person === person);
    board.innerHTML = '';
    for (const col of CLIP_COLS) {
      const items = list.filter(p => clipCol(p) === col.k).sort((a, b) => (sortKey[col.k](b) || '').localeCompare(sortKey[col.k](a) || ''));
      const el = h(`<section class="clcol ${col.k}"><div class="clhead"><h2>${col.t} <span>${items.length}</span></h2><p>${col.sub}</p></div><div class="cllist"></div></section>`);
      const box = el.querySelector('.cllist');
      items.forEach(p => box.appendChild(card(p)));
      if (!items.length) box.appendChild(h('<div class="clempty">Nothing here.</div>'));
      board.appendChild(el);
    }
    // something running: follow it
    if (list.some(p => clipCol(p) === 'work' && p.status !== 'error')) timer = setTimeout(load, 8000);
  }
  load();
}

// ---------------- Trends: what is trending in sport, and the BTA moments that ride it (lib/trends.mjs) ----------------
// Step 1 (Ben, 2026-10-26): Google's search trends for Germany + the sports news of the last 48 h, named by Claude.
const heatBar = n => `<span class="heat" title="Heat ${n} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const sinceLabel = (first, started) => {
  const days = Math.round((new Date(started.slice(0, 10)) - new Date(first)) / 864e5);
  return days <= 0 ? '<span class="pill work">New</span>' : `<span class="pill">Trending for ${days + 1} days</span>`;
};
async function trendsView() {
  crumbs.innerHTML = '<b>Trends</b>';
  app.innerHTML = '';
  let alive = true, timer = null, shown = null;
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="trpage"><div class="libhead"><div><h1>Trends</h1><p class="sub" style="margin:0" id="trSub">What Germany searches and the sports news report right now, and the BTA moments that ride it.</p></div>
    <div class="row" style="gap:8px;flex-wrap:nowrap"><select class="field" id="trRuns" style="height:40px;font-size:13px;width:auto;max-width:260px"></select><button class="btn accent" id="trRun">Measure now</button></div></div>
    <div id="trProg"></div><div id="trOut" class="trlist"></div></div>`);
  app.appendChild(page);
  const $ = sel => page.querySelector(sel);
  page.addEventListener('click', e => {
    const a = e.target.closest('[data-open]');
    if (a) { e.preventDefault(); openLink(a.dataset.open); }
    const mk = e.target.closest('[data-make]');
    if (mk) makeClipFrom(mk.dataset.make, mk, 'trends:' + shown.id);
  });
  const pick = (m, why = 'Why today') => `<li class="capick">
      <div class="row" style="justify-content:space-between;align-items:start"><b>${esc((m.trend_hook || m.hook_title || short(m.hook_line)).replace(/\p{Extended_Pictographic}\uFE0F?\s*/gu, ''))}</b><span class="cascore">${m.score}<small>/10</small></span></div>
      <span class="sub" style="margin:0">${esc(m.speaker || '')} · ${esc(short(m.episode_title, 70))}</span>
      <div><a href="#" class="catc" data-open="${esc(ytLink(m))}">▶ ${clock(m.start_seconds)}–${clock(m.end_seconds)}</a>${m.via === 'episode' ? '<span class="sub" style="margin:0"> · from the guest’s own episode</span>' : ''}</div>
      <blockquote>„${esc(m.hook_line)}“</blockquote>
      ${m.fit_why ? `<p class="trfit"><span class="tag" style="--c:var(--accent)">${why}</span> ${esc(m.fit_why)}</p>` : ''}
      ${m.used ? `<a class="btn small" href="#/p/${esc(m.used)}">Open clip</a>` : `<button class="btn small accent" data-make="${esc(m.video_id + '@' + Math.round(m.start_seconds))}">Make clip</button>`}</li>`;
  const src = s => s.url ? `<a href="#" data-open="${esc(s.url)}">${esc(s.source)}${s.traffic ? ` · ${esc(s.traffic)} searches` : ''}</a>` : esc(s.source);
  const draw = r => {
    shown = r;
    const out = $('#trOut');
    if (!r) { out.innerHTML = `<div class="card panel empty">No measurement yet. Press Measure now (about 1–4 min).</div>`; return; }
    $('#trSub').innerHTML = `Measured ${esc(whenLabel(r.started))} from ${r.signals.google} Google search trends (Germany), ${r.signals.news} sports headlines of the last 48 h (kicker, Sportschau, SZ, Spiegel)${r.peers ? ` and ${r.peers.breakouts.length} TikTok breakouts of comparable accounts` : ''}. Searched in ${r.episodes} BTA episodes.`;
    const linked = r.trends.filter(t => t.moments?.length), rest = r.trends.filter(t => !t.moments?.length);
    out.innerHTML = '';
    for (const t of linked) out.appendChild(h(`<div class="card panel trcard">
      <div class="row trhead">${heatBar(t.heat)}<h2>${esc(t.name)}</h2><span class="pill">${esc(t.sport)}</span>${sinceLabel(t.first_seen, r.started)}</div>
      <p class="trwhy">${esc(t.why_now)}</p>
      ${t.moments.some(m => t.video_ids?.includes(m.video_id)) ? `<p class="trlink"><span class="tag" style="--c:var(--accent)">BTA angle</span> ${esc(t.bta_link)}</p>` : ''}
      <ol class="capicks">${t.moments.map(m => pick(m)).join('')}</ol>
      <p class="trsrc">Sources: ${t.sources.map(src).join(' · ')}</p></div>`));
    // step 2: what goes viral for comparable accounts, and BTA clips of exactly that kind
    const P = r.peers;
    if (P) {
      const bv = Object.fromEntries(P.breakouts.map(v => [v.id, v]));
      const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
      const ex = v => `<a href="#" class="trex" data-open="${esc(v.url)}">${v.thumb ? `<img src="${esc(v.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : ''}<span><b>${fmt(v.views)} views · ${v.ratio}×</b> @${esc(v.handle)}<br>${esc(short(v.caption || v.opening || '', 80))}</span></a>`;
      out.appendChild(h(`<div class="trsec"><h2>Going viral for comparable accounts</h2><p class="sub" style="margin:0">${P.breakouts.length} videos of the last 14 days with at least twice their account's usual views, from ${P.accounts.length} accounts. What they have in common, and BTA clips of exactly that kind.</p></div>`));
      const KIND = { topic: 'Topic', hook: 'Hook', format: 'Format' };
      for (const p of P.patterns) out.appendChild(h(`<div class="card panel trcard">
        <div class="row trhead"><span class="pill">${KIND[p.kind] || esc(p.kind)}</span><h2>${esc(p.name)}</h2></div>
        <p class="trwhy">${esc(p.what)}</p>
        <p class="trlink"><span class="tag" style="--c:var(--accent)">For BTA</span> ${esc(p.bta_idea)}</p>
        <div class="trexs">${p.evidence.map(i => bv[i]).filter(Boolean).slice(0, 4).map(ex).join('')}</div>
        ${p.moments?.length ? `<ol class="capicks">${p.moments.map(m => pick(m, 'Why it fits')).join('')}</ol>` : `<p class="sub" style="margin:0">${p.search_term ? 'No BTA moment fits this well enough yet.' : 'A hook style: it works with any strong moment.'}</p>`}</div>`));
      const all = P.breakouts.slice().sort((a, b) => b.ratio - a.ratio);
      out.appendChild(h(`<details class="card panel trall"><summary>All ${all.length} breakouts</summary><div class="trexs">${all.map(ex).join('')}</div></details>`));
    }
    if (rest.length) out.appendChild(h(`<div class="card panel trrest"><h2>Trending, but no BTA moment</h2><p class="sub" style="margin:0 0 10px">No clip from the archive fits these well enough: a loose link would look random on TikTok.</p>
      <ul>${rest.map(t => `<li>${heatBar(t.heat)}<div><b>${esc(t.name)}</b> <span class="sub" style="margin:0">${esc(t.sport)}</span>${t.first_seen ? ' ' + sinceLabel(t.first_seen, r.started) : ''}<p>${esc(t.why_now)}</p><p class="trsrc">${t.sources.map(src).join(' · ')}</p></div></li>`).join('')}</ul></div>`));
  };
  const poll = async (first = false) => {
    if (!alive) return;
    const s = await api('/trends').catch(e => (toast(e.message), null));
    if (!s || !alive) return;
    $('#trRuns').innerHTML = s.runs.length ? s.runs.map(r => `<option value="${r.id}">${esc(whenLabel(r.started))} · ${r.withClip} of ${r.trends} with a clip</option>`).join('') : '<option value="">No measurements yet</option>';
    $('#trRun').disabled = s.running;
    $('#trProg').innerHTML = s.running && s.progress ? `<div class="card panel caprog" style="margin-bottom:14px">${progressHTML(s.progress)}${s.log?.length ? `<p class="calog">${esc(s.log[s.log.length - 1])}</p>` : ''}</div>`
      : s.error ? `<div class="card panel caprog caerr" style="margin-bottom:14px"><b>The measurement stopped.</b> ${esc(s.error)}</div>` : '';
    if (first || (!s.running && s.latest && s.latest.id !== shown?.id && s.run === s.latest.id)) draw(s.latest);
    if (shown) $('#trRuns').value = shown.id;
    if (s.running) timer = setTimeout(poll, 1500);
  };
  $('#trRuns').onchange = async e => draw(await api(`/trends/runs/${e.target.value}`).catch(x => (toast(x.message), null)));
  $('#trRun').onclick = async () => { try { await api('/trends/run', { method: 'POST' }); } catch (e) { return toast(e.message); } clearTimeout(timer); poll(); };
  poll(true);
}

// ---------------- Slides: TikTok photo-mode slideshows from the episodes (lib/slides.mjs, shared/slides.mjs) ----------------
// Ben, 2026-10-31: a slideshow builder that doesn't look like AI slop. Stills from the episode + what was said, in the
// look of the slideshows that work right now (Diary of a CEO, OneFootball). Two formats: Talk and Quotes.
const FORMAT = { talk: 'Talk', quotes: 'Quotes' };
const FORMAT_SUB = { talk: 'One moment as a conversation: two stills per slide, a line under each', quotes: 'One theme, one person per slide, a quote and the name' };
const accentHTML = t => esc(t).replace(/\*([^*]+)\*/g, '<em>$1</em>');
const bust = () => `?v=${Date.now()}`;
async function slidesView() {
  crumbs.innerHTML = '<b>Slides</b>';
  app.innerHTML = '';
  let alive = true, timer = null;
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="slpage"><div class="libhead"><div><h1>Slides</h1><p class="sub" style="margin:0">Photo-mode slideshows for TikTok, made only from the episodes: stills of the guest and what they said.</p></div>
    <button class="btn accent" id="slIdeas">Suggest ideas</button></div>
    <div id="slIdeaBox"></div>
    <h2 style="margin-top:26px">Your slideshows</h2><div class="slgrid" id="slList"></div></div>`);
  app.appendChild(page);
  const $ = sel => page.querySelector(sel);
  const drawIdeas = d => {
    const box = $('#slIdeaBox');
    $('#slIdeas').disabled = d.running;
    $('#slIdeas').textContent = d.running ? 'Claude is reading the episodes …' : d.ideas.length ? 'New ideas' : 'Suggest ideas';
    if (d.error && !d.running) { box.innerHTML = `<div class="card panel caerr">The ideas didn’t work: ${esc(d.error)}</div>`; return; }
    if (!d.ideas.length) { box.innerHTML = d.running ? '<div class="card panel empty">Claude reads the strongest moments of every episode and plans slideshows (about 1–2 min).</div>' : '<div class="card panel empty">No ideas yet. Press Suggest ideas: Claude reads the strongest moments of every episode and plans 8 slideshows.</div>'; return; }
    box.innerHTML = `<p class="sub" style="margin:0 0 10px">Ideas from ${esc(whenLabel(d.at))}. Each takes about 3–5 minutes to make.</p><div class="slideas">${d.ideas.map(i => `<div class="card slidea">
      <div class="row" style="justify-content:space-between;gap:8px"><span class="pill ${i.format === 'talk' ? '' : 'work'}">${FORMAT[i.format]}</span><span class="sub" style="margin:0;font-size:12px">${i.moments.length} moment${i.moments.length > 1 ? 's' : ''}</span></div>
      <b class="sltitle">${accentHTML(i.title)}</b>
      <p class="slwhy">${esc(i.why)}</p>
      <p class="slwho">${esc([...new Set(i.moments.map(m => m.speaker))].join(' · '))}</p>
      <button class="btn small primary" data-idea="${esc(i.id)}">Make slideshow</button></div>`).join('')}</div>`;
  };
  const drawList = list => {
    const el = $('#slList');
    el.innerHTML = list.length ? '' : '<div class="card panel empty" style="grid-column:1/-1">None yet. Pick an idea above.</div>';
    for (const s of list) {
      const st = s.status === 'error' ? 'error' : s.status === 'ready' ? 'ready' : 'work';
      const label = s.posted ? 'Posted' : { ready: `${s.count} slides`, error: 'Needs attention' }[s.status] || `${Math.round((s.progress || 0) * 100)} % · ${s.step || 'Waiting'}`;
      el.appendChild(h(`<a class="slcard" href="#/slides/${s.id}"><div class="th" style="${s.status === 'ready' ? `background-image:url('/slides/${s.id}/out/01.jpg${bust()}')` : ''}"></div>
        <b>${esc(s.title)}</b><span class="sub" style="margin:0;font-size:12px">${FORMAT[s.format]} · ${esc(s.guests.join(', '))}</span><span class="pill ${s.posted ? 'ready' : st}"><i class="dot"></i>${esc(label)}</span></a>`));
    }
  };
  page.addEventListener('click', async e => {
    const b = e.target.closest('[data-idea]');
    if (!b) return;
    b.disabled = true;
    try { const s = await api('/slides', { method: 'POST', body: { ideaId: b.dataset.idea } }); location.hash = `#/slides/${s.id}`; }
    catch (x) { toast(x.message); b.disabled = false; }
  });
  $('#slIdeas').onclick = async () => { drawIdeas(await api('/slides/ideas', { method: 'POST' }).catch(x => (toast(x.message), { running: false, ideas: [] }))); clearTimeout(timer); poll(); };
  const poll = async () => {
    if (!alive) return;
    const [d, list] = await Promise.all([api('/slides/ideas').catch(() => null), api('/slides').catch(() => [])]);
    if (!alive) return;
    if (d) drawIdeas(d);
    drawList(list);
    if (d?.running || list.some(s => s.status === 'building' || s.status === 'queued')) timer = setTimeout(poll, 2500);
  };
  poll();
}

async function slideView(id) {
  app.innerHTML = '';
  let alive = true, timer = null, S = null, cur = 0;
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="slshow"></div>`);
  app.appendChild(page);
  const pic = (o, k) => o.options?.[k] ? `/slides/${id}/stills/${o.options[k].file.replace('.jpg', '.thumb.jpg')}` : '';
  const slideImg = i => `/slides/${id}/out/${String(i + 1).padStart(2, '0')}.jpg`;
  const kindLabel = (sl, i) => sl.kind === 'cover' ? 'Cover' : sl.kind === 'end' ? 'Last slide' : sl.panels ? (i === 0 ? 'Cover' : `Slide ${i + 1}`) : `Quote ${i}`;
  const edit = async (b, btn) => {
    if (btn) btn.disabled = true;
    page.classList.add('busy');
    try { S = await api(`/slides/${id}/edit`, { method: 'POST', body: { slide: cur, ...b } }); draw(); }
    catch (x) { toast(x.message); }
    finally { page.classList.remove('busy'); if (btn) btn.disabled = false; }
  };
  // one text + its stills: a panel of a Talk slide, or a whole Quotes slide
  const block = (o, panel, title) => {
    const isPanel = panel != null;
    const said = o.translated ? `<p class="slsaid"><span class="tag" style="--c:var(--warn)">Translated from English</span> Said: „${esc(o.said)}“</p>` : o.said && o.match != null && o.match < 0.9 ? `<p class="slsaid"><span class="tag" style="--c:var(--warn)">Shortened</span> Said: „${esc(o.said)}“</p>` : o.said ? `<p class="slsaid">Said: „${esc(o.said)}“</p>` : '';
    const sub = o.kind === 'cover' || o.kind === 'end' ? `<label class="sllab">Line under it</label><input class="field" data-k="sub" value="${esc(o.sub || '')}">` : '';
    const who = !isPanel && !o.kind ? `<label class="sllab">Name under the quote</label><input class="field" data-k="who" value="${esc(o.who || '')}">` : '';
    const zoom = o.crop?.zoom || 1;
    return `<div class="slblock" data-panel="${panel ?? ''}"><div class="row" style="justify-content:space-between"><b>${esc(title)}</b>${isPanel && o.who ? `<span class="pill">${o.who === 'host' ? 'Mark' : 'Guest'}</span>` : ''}</div>
      <textarea class="field sltext" data-k="text" rows="2">${esc(o.text || '')}</textarea>
      ${said}${sub}${who}
      <label class="sllab">Picture <span class="sub" style="margin:0;font-weight:400">· the best stills of when it was said</span></label>
      <div class="slpicks">${(o.options || []).map((x, k) => `<button class="${k === (o.still ?? 0) ? 'on' : ''}" data-still="${k}" style="background-image:url('${pic(o, k)}')" title="${x.t.toFixed(1)} s"></button>`).join('')}</div>
      <div class="row" style="gap:6px;margin-top:8px"><span class="sub" style="margin:0;font-size:12px">Framing</span><button class="btn small" data-zoom="${(zoom / 1.15).toFixed(3)}">Wider</button><button class="btn small" data-zoom="${(zoom * 1.15).toFixed(3)}">Closer</button>${zoom !== 1 ? '<button class="btn small ghost" data-zoom="1">Reset</button>' : ''}</div></div>`;
  };
  const draw = () => {
    if (!S) return;
    crumbs.innerHTML = `<a href="#/slides">Slides</a> / <b>${esc(S.title)}</b>`;
    if (S.status !== 'ready') {
      page.innerHTML = `<div class="card panel slbuild">${S.status === 'error'
        ? `<h2>Something went wrong</h2><p class="sub">${esc(S.error || '')}</p><div class="row" style="gap:8px"><button class="btn accent" id="slRetry">Try again</button><button class="btn ghost" id="slDel">Delete</button></div>`
        : `<h2>${esc(S.title)}</h2><p class="sub" style="margin:0 0 12px">${FORMAT[S.format]} · ${esc(S.sources.map(x => x.speaker).join(', '))}</p>
          <div class="pg"><div class="pghead"><b>${Math.round((S.progress || 0) * 100)} %</b><span>${esc(S.step || 'Waiting')}</span></div><div class="bar"><i style="width:${((S.progress || 0) * 100).toFixed(1)}%"></i></div></div>
          <p class="sub" style="margin:12px 0 0">Takes about 3–5 minutes. You can leave this page.</p>`}</div>`;
      page.querySelector('#slRetry')?.addEventListener('click', async () => { S = await api(`/slides/${id}/retry`, { method: 'POST' }).catch(x => (toast(x.message), S)); draw(); poll(); });
      page.querySelector('#slDel')?.addEventListener('click', async () => { await api(`/slides/${id}`, { method: 'DELETE' }); location.hash = '#/slides'; });
      return;
    }
    cur = Math.min(cur, S.slides.length - 1);
    const sl = S.slides[cur], v = `?v=${encodeURIComponent(S.rendered || '')}`;
    const blocks = sl.panels ? sl.panels.map((p, j) => block(p, j, j ? 'Bottom line' : 'Top line')).join('') : block(sl, null, kindLabel(sl, cur));
    const tags = (S.hashtags || []).map(t => '#' + String(t).replace(/^#/, '')).join(' ');
    page.innerHTML = `<div class="slhead"><div><h1>${esc(S.title)}</h1><p class="sub" style="margin:0">${FORMAT[S.format]} · ${esc(S.sources.map(x => x.speaker).join(', '))} · ${S.slides.length} slides${S.posted ? ' · <b style="color:var(--ok)">Posted</b>' : ''}</p></div>
      <div class="row" style="gap:8px"><button class="btn" id="slFinder">Show in Finder</button><button class="btn ${S.posted ? '' : 'accent'}" id="slPosted">${S.posted ? 'Not posted' : 'Mark as posted'}</button></div></div>
      <div class="slwork">
        <div class="slstage">
          <div class="slphone"><img src="${slideImg(cur)}${v}" alt="">
            <button class="slnav prev" ${cur ? '' : 'disabled'} aria-label="Previous">‹</button><button class="slnav next" ${cur < S.slides.length - 1 ? '' : 'disabled'} aria-label="Next">›</button>
            <div class="sldots">${S.slides.map((_, i) => `<i class="${i === cur ? 'on' : ''}"></i>`).join('')}</div></div>
          <div class="slstrip">${S.slides.map((x, i) => `<button class="${i === cur ? 'on' : ''}" data-go="${i}" style="background-image:url('${slideImg(i)}${v}')"><span>${i + 1}</span></button>`).join('')}</div>
        </div>
        <div class="sledit card">
          <div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">${esc(kindLabel(sl, cur))}</h2>
            <div class="row" style="gap:4px"><button class="btn small" data-move="-1" ${cur ? '' : 'disabled'} title="Move left">←</button><button class="btn small" data-move="1" ${cur < S.slides.length - 1 ? '' : 'disabled'} title="Move right">→</button><button class="btn small ghost" id="slDrop">Delete slide</button></div></div>
          <p class="sub" style="margin:0 0 12px;font-size:13px">Changes show after you click outside the text. *Stars* around words make them green.</p>
          ${blocks}
        </div>
        <div class="slpost card">
          <h2>Posting</h2>
          <label class="sllab">Caption</label><textarea class="field" id="slCap" rows="4">${esc(S.caption || '')}</textarea>
          <label class="sllab">Hashtags</label><input class="field" id="slTags" value="${esc(tags)}">
          <label class="sllab">Search keywords <span class="sub" style="margin:0;font-weight:400">· TikTok Studio → Manage keywords</span></label><input class="field" id="slKeys" value="${esc((S.keywords || []).join(', '))}">
          <div class="row" style="gap:8px;margin-top:12px"><button class="btn small primary" id="slCopy">Copy caption + hashtags</button></div>
          <p class="sub" style="margin:14px 0 0;font-size:13px">In TikTok: upload the slides as photos, pick a calm trending sound in the app, paste the caption. The slides and caption.txt are in Movies → Ben's BTA Editor → Slides.</p>
          <button class="btn small ghost" id="slDelShow" style="margin-top:10px;color:var(--err)">Delete slideshow</button>
        </div>
      </div>`;
    const $ = s => page.querySelector(s);
    const go = i => { cur = Math.max(0, Math.min(S.slides.length - 1, i)); draw(); };
    $('.slnav.prev').onclick = () => go(cur - 1);
    $('.slnav.next').onclick = () => go(cur + 1);
    page.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(+b.dataset.go); });
    page.querySelectorAll('.slblock').forEach(bl => {
      const panel = bl.dataset.panel === '' ? undefined : +bl.dataset.panel;
      bl.querySelectorAll('[data-k]').forEach(f => { f.onchange = () => edit({ panel, [f.dataset.k]: f.value }); });
      bl.querySelectorAll('[data-still]').forEach(b => { b.onclick = () => edit({ panel, still: +b.dataset.still }, b); });
      bl.querySelectorAll('[data-zoom]').forEach(b => { b.onclick = () => edit({ panel, crop: { zoom: +b.dataset.zoom } }, b); });
    });
    page.querySelectorAll('[data-move]').forEach(b => { b.onclick = async () => {
      const to = cur + +b.dataset.move; page.classList.add('busy');
      try { S = await api(`/slides/${id}/move`, { method: 'POST', body: { from: cur, to } }); cur = to; draw(); } catch (x) { toast(x.message); } finally { page.classList.remove('busy'); }
    }; });
    $('#slDrop').onclick = async () => { page.classList.add('busy'); try { S = await api(`/slides/${id}/slide/${cur}`, { method: 'DELETE' }); draw(); } catch (x) { toast(x.message); } finally { page.classList.remove('busy'); } };
    const savePost = async () => { S = await api(`/slides/${id}`, { method: 'PUT', body: { caption: $('#slCap').value, hashtags: $('#slTags').value.split(/[\s,]+/).map(t => t.replace(/^#/, '')).filter(Boolean), keywords: $('#slKeys').value.split(',').map(t => t.trim()).filter(Boolean) } }).catch(x => (toast(x.message), S)); };
    ['#slCap', '#slTags', '#slKeys'].forEach(k => { $(k).onchange = savePost; });
    $('#slCopy').onclick = async e => { await savePost(); const ok = await navigator.clipboard?.writeText(`${$('#slCap').value}\n\n${$('#slTags').value}`).then(() => true, () => false); toast(ok ? 'Caption copied' : 'Copy didn’t work: select the text by hand'); };
    $('#slFinder').onclick = () => api(`/slides/${id}/reveal`, { method: 'POST' }).catch(x => toast(x.message));
    $('#slPosted').onclick = async () => { S = await api(`/slides/${id}`, { method: 'PUT', body: { posted: !S.posted } }).catch(x => (toast(x.message), S)); draw(); };
    $('#slDelShow').onclick = async () => { if (!confirmDelete(S.title)) return; await api(`/slides/${id}`, { method: 'DELETE' }).catch(x => toast(x.message)); location.hash = '#/slides'; };
  };
  // the page's own confirm (no browser dialog): a second click within 4 s
  let armed = 0;
  const confirmDelete = () => { if (Date.now() - armed < 4000) return true; armed = Date.now(); toast('Click Delete slideshow again to delete it for good'); return false; };
  const keys = e => { if (!S || S.status !== 'ready' || /input|textarea/i.test(document.activeElement?.tagName)) return; if (e.key === 'ArrowLeft' && cur) { cur--; draw(); } if (e.key === 'ArrowRight' && cur < S.slides.length - 1) { cur++; draw(); } };
  document.addEventListener('keydown', keys);
  const stop0 = stopView; stopView = () => { stop0(); document.removeEventListener('keydown', keys); };
  const poll = async () => {
    if (!alive) return;
    const s = await api(`/slides/${id}`).catch(x => (toast(x.message), null));
    if (!alive) return;
    if (!s) { location.hash = '#/slides'; return; }
    const changed = !S || s.status !== S.status || s.step !== S.step || s.progress !== S.progress;
    S = s; if (changed) draw();
    if (s.status === 'building' || s.status === 'queued') timer = setTimeout(poll, 2000);
  };
  poll();
}

// ---------------- Comments: replies to the comments under BTA's TikTok posts (lib/comments.mjs) ----------------
// Ben, 2026-11-01: a smart reply to each comment that still gets the person to the full episode. Links in TikTok
// comments can't be tapped, so every reply leads to the DM keyword FOLGE. Nothing is posted from here: copy, paste in TikTok.
const histHTML = c => c.followup && c.history?.length ? `<div class="cmhist">${c.history.map(m => `<p><b>${m.mine ? 'We' : '@' + esc(m.user)}</b> ${esc(m.text)}</p>`).join('')}</div>` : '';
const KIND = { question: 'Question', opinion: 'Opinion', praise: 'Praise', joke: 'Joke', critic: 'Criticism', hate: 'Hate', spam: 'Spam', sticker: 'Sticker', other: 'Other' };
const ago = sec => { const m = Math.round((Date.now() / 1000 - sec) / 60); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n);
async function commentsView() {
  crumbs.innerHTML = '<b>Comments</b>';
  app.innerHTML = '';
  let alive = true, timer = null, openOnly = true;
  try { openOnly = localStorage.getItem('bta-cmopen') !== '0'; } catch {}
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="cmpage"><div class="libhead"><div><h1>Comments</h1><p class="sub" style="margin:0" id="cmSub">Every comment under BTA's TikTok posts of the last 30 days, each with a reply that answers it and leads to the full episode (FOLGE per DM). Copy it, paste it in TikTok.</p></div>
    <div class="row" style="gap:10px"><label class="row" style="gap:6px;font-size:14px;cursor:pointer"><input type="checkbox" id="cmOpen" ${openOnly ? 'checked' : ''}> Only open</label><button class="btn accent" id="cmRefresh">Fetch new comments</button></div></div>
    <div id="cmProg"></div><div id="cmKeys"></div><div id="cmList" class="cmlist"></div></div>`);
  app.appendChild(page);
  const $ = s => page.querySelector(s);
  const cache = {};
  const row = (pid, c) => `<div class="cmrow ${c.done ? 'done' : ''}" data-pid="${pid}" data-cid="${esc(c.cid)}">
      ${histHTML(c)}<div class="cmhead"><b>@${esc(c.user)}</b><span class="sub" style="margin:0;font-size:12px">${c.likes ? `♥ ${c.likes} · ` : ''}${c.created ? ago(c.created) : ''}</span>${c.followup ? '<span class="pill work">Answered our reply</span>' : ''}${c.kind ? `<span class="pill ${c.kind === 'hate' || c.kind === 'spam' ? 'error' : ''}">${KIND[c.kind] || esc(c.kind)}</span>` : ''}
        <label class="cmdone"><input type="checkbox" data-done ${c.done ? 'checked' : ''}> Answered</label></div>
      <p class="cmtext">${c.text ? esc(c.text) : '<i>Sticker or picture</i>'}</p>
      ${c.answered ? `<p class="cmsaid"><span class="tag" style="--c:var(--ok)">Already answered in TikTok</span> ${esc(c.answer)}</p>` : `
      ${c.note ? `<p class="cmnote">${esc(c.note)}</p>` : ''}
      <textarea class="field cmreply" rows="2" data-reply>${esc(c.reply || '')}</textarea>
      <div class="row cmbtns"><span class="cmcount ${(c.reply || '').length > 150 ? 'over' : ''}">${(c.reply || '').length}/150</span>
        <button class="btn small primary" data-copy>Copy reply</button>
        <input class="field cmhint" data-hint placeholder="What should change? (optional)"><button class="btn small" data-again>Write again</button></div>`}
    </div>`;
  const draw = async d => {
    const list = $('#cmList');
    $('#cmSub').innerHTML = d.at ? `Fetched ${esc(whenLabel(d.at))} · ${d.posts.length} posts of the last 30 days · ${d.posts.reduce((n, p) => n + (p.open || 0), 0)} comments open. Replies lead to the full episode via the guest's DM keyword (e.g. <b>BEATE per DM</b>; TikTok's keyword reply sends the link).` : 'Nothing fetched yet. Press Fetch new comments (about 1–3 min).';
    const keys = (d.keywords || []).filter(k => !k.setup);
    $('#cmKeys').innerHTML = keys.length ? `<div class="card panel cmkeys"><h2>Set up in TikTok: ${keys.length} keyword${keys.length > 1 ? 's' : ''}</h2>
      <p class="sub" style="margin:0 0 10px">Every guest has their own DM keyword, so you know which video a DM came from. In the TikTok app: Business suite → Message center → Keyword reply → Create new. Add the word in capitals and in small letters too (TikTok only reacts to an exact match).</p>
      ${keys.map(k => `<div class="cmkey"><b>${esc(k.keyword)}</b><span class="sub" style="margin:0">${esc(k.guest)}</span><div class="row" style="gap:6px;margin-left:auto"><button class="btn small" data-kcopy="${esc(k.keyword)}">Copy word</button><button class="btn small" data-kreply="${esc(k.keyword)}">Copy reply</button><button class="btn small accent" data-kset="${esc(k.keyword)}">Set up ✓</button></div></div>`).join('')}</div>` : '';
    $('#cmKeys').querySelectorAll('[data-kcopy]').forEach(b => { b.onclick = async () => toast(await navigator.clipboard?.writeText(b.dataset.kcopy).then(() => true, () => false) ? 'Keyword copied' : 'Copy didn’t work'); });
    $('#cmKeys').querySelectorAll('[data-kreply]').forEach(b => { b.onclick = async () => { const k = keys.find(x => x.keyword === b.dataset.kreply); toast(await navigator.clipboard?.writeText(k.reply).then(() => true, () => false) ? 'Reply text copied' : 'Copy didn’t work'); }; });
    $('#cmKeys').querySelectorAll('[data-kset]').forEach(b => { b.onclick = async () => draw(await api(`/comments/keywords/${encodeURIComponent(b.dataset.kset)}`, { method: 'PUT', body: { setup: true } })); });
    const posts = d.posts.filter(p => p.total && (!openOnly || p.open));
    if (!posts.length) { list.innerHTML = `<div class="card panel empty">${d.at ? (openOnly ? 'No open comments. Nice.' : 'No comments yet.') : 'Press Fetch new comments.'}</div>`; return; }
    list.innerHTML = '';
    for (const p of posts) {
      const full = cache[p.id] || (cache[p.id] = await api(`/comments/${p.id}`).catch(() => null));
      if (!full || !alive) continue;
      const cs = full.comments.filter(c => !openOnly || !c.done);
      list.appendChild(h(`<div class="card cmpost"><div class="cmposthead"><div><b>${esc(short(p.desc, 90))}</b>
          <span class="sub" style="margin:0;font-size:13px">${num(p.views)} views · ${p.total} comments${p.open ? ` · <b>${p.open} open</b>` : ''}${p.guest ? ` · ${esc(p.guest)}` : ''}${p.match === 'none' ? ' · <span style="color:var(--warn)">no episode found: replies stay general</span>' : ''}</span></div>
          <button class="btn small" data-open="${esc(p.url)}">Open in TikTok</button></div>
        ${cs.map(c => row(p.id, c)).join('')}</div>`));
    }
  };
  page.addEventListener('click', async e => {
    const o = e.target.closest('[data-open]'); if (o) return openLink(o.dataset.open);
    const r = e.target.closest('.cmrow'); if (!r) return;
    const pid = r.dataset.pid, cid = r.dataset.cid, ta = r.querySelector('[data-reply]');
    if (e.target.closest('[data-copy]')) {
      const ok = await navigator.clipboard?.writeText(ta.value).then(() => true, () => false);
      toast(ok ? 'Reply copied: paste it under the comment in TikTok' : 'Copy didn’t work: select the text by hand');
    }
    if (e.target.closest('[data-again]')) {
      const b = e.target.closest('[data-again]'); b.disabled = true; b.textContent = 'Writing …';
      try { const c = await api(`/comments/${pid}/${cid}`, { method: 'PUT', body: { again: true, note: r.querySelector('[data-hint]').value } });
        const f = cache[pid]; Object.assign(f.comments.find(x => x.cid === cid), c); r.outerHTML = row(pid, f.comments.find(x => x.cid === cid)); }
      catch (x) { toast(x.message); b.disabled = false; b.textContent = 'Write again'; }
    }
  });
  page.addEventListener('change', async e => {
    const r = e.target.closest('.cmrow'); if (!r) return;
    const pid = r.dataset.pid, cid = r.dataset.cid, f = cache[pid], c = f?.comments.find(x => x.cid === cid);
    if (e.target.matches('[data-done]')) {
      Object.assign(c, await api(`/comments/${pid}/${cid}`, { method: 'PUT', body: { done: e.target.checked } }).catch(x => (toast(x.message), {})));
      r.classList.toggle('done', c.done);
      if (openOnly && c.done) setTimeout(() => r.remove(), 600);
    }
    if (e.target.matches('[data-reply]')) Object.assign(c, await api(`/comments/${pid}/${cid}`, { method: 'PUT', body: { reply: e.target.value } }).catch(x => (toast(x.message), {})));
  });
  page.addEventListener('input', e => {
    if (!e.target.matches('[data-reply]')) return;
    const n = e.target.value.length, el = e.target.closest('.cmrow').querySelector('.cmcount');
    el.textContent = `${n}/150`; el.classList.toggle('over', n > 150);
  });
  $('#cmOpen').onchange = async e => { openOnly = e.target.checked; try { localStorage.setItem('bta-cmopen', openOnly ? '1' : '0'); } catch {} draw(await api('/comments')); };
  $('#cmRefresh').onclick = async () => { await api('/comments', { method: 'POST' }).catch(x => toast(x.message)); clearTimeout(timer); poll(); };
  let wasRunning = false;
  const poll = async () => {
    if (!alive) return;
    const d = await api('/comments').catch(x => (toast(x.message), null));
    if (!d || !alive) return;
    $('#cmRefresh').disabled = d.running;
    $('#cmProg').innerHTML = d.running ? `<div class="card panel caprog" style="margin-bottom:14px"><b>${d.total ? `${d.done} of ${d.total} posts` : 'Starting'}</b> <span class="sub" style="margin:0">${esc(d.step || '')}</span></div>`
      : d.error ? `<div class="card panel caerr" style="margin-bottom:14px"><b>Fetching stopped.</b> ${esc(d.error)}</div>` : '';
    if (!d.running && (wasRunning || !$('#cmList').children.length)) { for (const k in cache) delete cache[k]; await draw(d); }
    wasRunning = d.running;
    if (d.running) timer = setTimeout(poll, 2000);
  };
  poll();
}

// ---------------- Analytics: why some TikToks work and others don't (lib/analytics.mjs) ----------------
// Ben, 2026-11-06: once a week (Monday's morning job, or the button) a report on every post made with the editor:
// the numbers, what each post looks like in its first seconds, and the patterns Claude found, each with its posts.
const STRENGTH = { klar: 'ready', Hinweis: '', prüfen: 'error' };
const thumb = (r, w = 54) => r.sheet ? `<span class="anthumb" style="--w:${w}px;background-image:url('/api/analytics/media/${r.id}.jpg')"></span>` : `<span class="anthumb none" style="--w:${w}px"></span>`;
async function analyticsView() {
  crumbs.innerHTML = '<b>Analytics</b>';
  app.innerHTML = '';
  let alive = true, timer = null, shown = null;
  stopView = () => { alive = false; clearTimeout(timer); };
  const page = h(`<div class="anpage"><div class="libhead"><div><h1>Analytics</h1><p class="sub" style="margin:0" id="anSub">Why some of our TikToks work and others don’t: every post made with the editor, its public numbers and its first seconds. Runs by itself every Monday morning.</p></div>
    <div class="row anctl"><select class="field" id="anPick"></select><button class="btn accent" id="anRun">Run analysis now</button></div></div>
    <div id="anProg"></div><div id="anBody"></div></div>`);
  app.appendChild(page);
  const $ = s => page.querySelector(s);
  const byId = {};
  const chip = id => { const r = byId[id]; return r ? `<button class="anchip" data-url="${esc(r.url)}" title="${esc(r.hook || r.desc)}">${thumb(r, 30)}<span><b>${num(r.views)}</b><small>${esc(short(r.hook || r.name || r.desc, 34))}</small></span></button>` : ''; };
  const draw = R => {
    const body = $('#anBody');
    if (!R) { body.innerHTML = `<div class="card panel empty">No report yet. Press Run analysis now (about 10–20 min: every post’s first seconds, then Claude reads them all).</div>`; return; }
    for (const r of R.posts) byId[r.id] = r;
    const ok = R.posts.filter(r => !r.young), best = [...ok].sort((a, b) => b.views - a.views)[0], ai = R.ai || {};
    const maxV = Math.max(...R.posts.map(r => r.views), 1), maxG = Math.max(...R.groups.flatMap(g => g.groups.map(x => x.medianViews || 0)), 1);
    const delta = r => { const hs = r.history || [], last = hs.at(-1), wk = [...hs].reverse().find(x => Date.parse(last?.[0]) - Date.parse(x[0]) >= 6 * 864e5); return wk ? last[1] - wk[1] : null; };
    $('#anSub').innerHTML = `Report of ${esc(new Date(R.at).toLocaleString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))} · ${R.posts.length} posts since the editor (${ok.length} counted, posts younger than ${R.youngHours} h are shown but not counted) · public numbers only. Runs by itself every Monday morning.`;
    const sec = (title, inner) => inner ? `<section class="ansec"><h2>${title}</h2>${inner}</section>` : '';
    body.innerHTML = `
      ${R.error ? `<div class="card panel caerr" style="margin-bottom:14px">${esc(R.error)}</div>` : ''}
      <div class="antiles">
        <div class="card antile"><small>Median views since the editor</small><b>${num(R.editor.median ?? 0)}</b><span>before: ${num(R.baseline.median ?? 0)} (${R.baseline.n} posts since January)</span></div>
        <div class="card antile"><small>Posts over 10,000 views</small><b>${R.editor.share10k} %</b><span>before: ${R.baseline.share10k} %</span></div>
        <div class="card antile"><small>Posts counted</small><b>${R.editor.n}</b><span>${R.posts.length - ok.length} still too young</span></div>
        ${best ? `<div class="card antile"><small>Best post</small><b>${num(best.views)}</b><span>${esc(short(best.hook || best.desc, 48))}</span></div>` : ''}
      </div>
      ${ai.headline ? `<div class="card panel anhead"><p class="anheadline">${esc(ai.headline)}</p>${(ai.summary || []).length ? `<ul>${ai.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${ai.caution ? `<p class="sub" style="margin:10px 0 0">${esc(ai.caution)}</p>` : ''}</div>` : ''}
      ${sec('Patterns', (ai.patterns || []).length ? `<div class="anpats">${ai.patterns.map(p => `<div class="card anpat ${p.effect === 'bad' ? 'bad' : 'good'}">
          <div class="row" style="gap:8px;flex-wrap:wrap"><span class="tag" style="--c:${p.effect === 'bad' ? 'var(--err)' : 'var(--ok)'}">${p.effect === 'bad' ? 'Hurts' : 'Helps'}</span><span class="pill ${STRENGTH[p.strength] ?? ''}">${esc(p.strength)}</span></div>
          <h3>${esc(p.title)}</h3><p>${esc(p.explain)}</p>
          <div class="anchips">${p.evidence.map(chip).join('')}</div>
          ${p.against?.length ? `<p class="sub anagainst">Against it:</p><div class="anchips">${p.against.map(chip).join('')}</div>` : ''}</div>`).join('')}</div>` : '')}
      <div class="ancols">
        ${sec('What to do', (ai.recommendations || []).length ? `<ol class="anlist">${ai.recommendations.map(x => `<li><b>${esc(x.text)}</b><span>${esc(x.why)}</span></li>`).join('')}</ol>` : '')}
        ${sec('What explains nothing', (ai.noEffect || []).length ? `<ul class="anlist">${ai.noEffect.map(x => `<li><b>${esc(x.title)}</b><span>${esc(x.explain)}</span></li>`).join('')}</ul>` : '')}
        ${sec('Since last week', (ai.changes || []).length ? `<ul class="anlist">${ai.changes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')}
        ${sec('Watch next week', (ai.next || []).length ? `<ul class="anlist">${ai.next.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '')}
      </div>
      ${sec('The numbers by feature', `<p class="sub" style="margin:-6px 0 12px">Median views per group, computed from the posts (not by Claude). Small groups say little.</p><div class="angroups">${R.groups.map(g => `<div class="card angroup"><b>${esc(g.name)}</b>${g.groups.map(x => `<div class="anbarrow"><span>${esc(x.label)} <small>(${x.n})</small></span><i><em style="width:${(100 * (x.medianViews || 0) / maxG).toFixed(1)}%"></em></i><b>${num(Math.round(x.medianViews || 0))}</b></div>`).join('')}</div>`).join('')}</div>`)}
      ${sec('Every post', `<div class="card antable"><table><thead><tr><th>First seconds</th><th>Post</th><th class="r">Views</th><th class="r">Last 7 days</th><th class="r">Likes</th><th class="r">Shares</th><th class="r">Saves</th><th class="r">Comments</th></tr></thead><tbody>
        ${[...R.posts].sort((a, b) => b.views - a.views).map(r => { const d = delta(r); return `<tr class="${r.young ? 'young' : ''}">
          <td>${thumb(r, 34).replace('anthumb', 'anthumb strip')}</td>
          <td class="anpost"><b>${esc(short(r.hook || r.name || r.desc, 70))}</b><small>${esc(r.guest || '')}${r.guest ? ' · ' : ''}${esc({ clip: 'Clip', slides: 'Slideshow', diary: 'Diary', episode: 'Other clip', other: 'Other' }[r.kind] || r.kind)} · ${esc(r.posted)}${r.young ? ' · <b>too young to count</b>' : ''}${r.media?.w && r.media.h < 1920 ? ` · <b style="color:var(--warn)">${r.media.w > r.media.h ? '4:3, ' : ''}${r.media.w}×${r.media.h}</b>` : ''}</small>${r.media?.first8 ? `<small class="anfirst">„${esc(short(r.media.first8, 140))}“</small>` : ''}<button class="btn small ghost" data-url="${esc(r.url)}">Open in TikTok</button></td>
          <td class="r"><b>${num(r.views)}</b><i class="anbar"><em style="width:${(100 * r.views / maxV).toFixed(1)}%"></em></i></td>
          <td class="r">${d == null ? '<span class="sub" style="margin:0">–</span>' : `+${num(d)}`}</td>
          <td class="r">${r.likeRate} %</td><td class="r">${num(r.shares)}</td><td class="r">${num(r.saves)}</td><td class="r">${num(r.comments)}</td></tr>`; }).join('')}
        </tbody></table></div>`)}`;
  };
  const load = async date => { shown = await api(`/analytics/report${date ? '/' + date : ''}`).catch(() => null); if (alive) draw(shown); };
  page.addEventListener('click', e => { const u = e.target.closest('[data-url]'); if (u) openLink(u.dataset.url); });
  $('#anPick').onchange = e => load(e.target.value);
  $('#anRun').onclick = async () => { await api('/analytics', { method: 'POST' }).catch(x => toast(x.message)); clearTimeout(timer); poll(); };
  let wasRunning = false, first = true;
  const poll = async () => {
    if (!alive) return;
    const d = await api('/analytics').catch(x => (toast(x.message), null));
    if (!d || !alive) return;
    $('#anRun').disabled = d.running;
    $('#anPick').innerHTML = d.reports.length ? d.reports.map(r => `<option value="${r}">${esc(new Date(r).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }))}</option>`).join('') : '<option>No report yet</option>';
    $('#anPick').disabled = !d.reports.length;
    $('#anProg').innerHTML = d.running ? `<div class="card panel caprog" style="margin-bottom:14px"><b>${d.total ? `${d.done} of ${d.total} posts` : 'Starting'}</b> <span class="sub" style="margin:0">${esc(d.step || '')}</span></div>`
      : d.error ? `<div class="card panel caerr" style="margin-bottom:14px"><b>The analysis stopped.</b> ${esc(d.error)}</div>` : '';
    if (first || (wasRunning && !d.running)) { first = false; await load(); }
    wasRunning = d.running;
    if (d.running) timer = setTimeout(poll, 3000);
  };
  poll();
}

// ---------------- review: new graphics, one at a time, over the real BTA clip they were built for ----------------
const reviewCount = async () => {
  const list = await api('/library?all').catch(() => []);
  const n = list.filter(g => g.status === 'review').length;
  document.getElementById('revcount').textContent = n || '';
  return list;
};
setInterval(() => reviewCount(), 30000); reviewCount();
let revIdx = 0;
async function reviewView() {
  crumbs.innerHTML = '<b>Review new graphics</b>';
  app.innerHTML = '';
  const page = h(`<div class="revpage"><div class="libhead"><div><h1>New graphics</h1><p class="sub" style="margin:0">Each one plays over the real BTA clip it was made for: in the listener's half, and full screen. Keep it, ask for a redo, or drop it. Only kept graphics go into the library Claude picks from.</p></div><div id="revstat" class="sub" style="margin:0"></div></div><div id="rev"></div></div>`);
  app.appendChild(page);
  let alive = true, list = [], decided = 0;
  stopView = () => { alive = false; removeEventListener('keydown', keys); };
  const box = page.querySelector('#rev'), stat = page.querySelector('#revstat');
  const load = async () => {
    const all = await reviewCount();
    list = all.filter(g => g.status === 'review');
    const building = all.filter(g => g.status === 'building' && !g.project).length;
    stat.innerHTML = [list.length ? `<b>${list.length}</b> to review` : '', building ? `<span class="pill work"><i class="dot"></i>${building} being built</span>` : '', decided ? `${decided} done this session` : ''].filter(Boolean).join(' · ');
    return building;
  };
  const draw = () => {
    if (!list.length) { box.innerHTML = `<div class="card panel revempty"><h2>Nothing to review right now</h2><p class="sub" style="margin:0">New graphics show up here as soon as they're built and have passed their checks.</p></div>`; return; }
    revIdx = Math.min(revIdx, list.length - 1);
    const g = list[revIdx], mo = g.moment;
    const vid = (src, label) => src ? `<figure><video src="${src}" loop playsinline autoplay muted></video><figcaption>${label}</figcaption></figure>` : `<figure><div class="novid">Clip is being rendered</div><figcaption>${label}</figcaption></figure>`;
    box.innerHTML = '';
    const card = h(`<div class="card revcard">
      <div class="vids">${g.type === 'overlay' ? vid(g.reviewFull, 'Overlay') : vid(g.reviewHalf, 'Half screen') + vid(g.reviewFull, 'Full screen')}</div>
      <div class="revinfo">
        <div class="row" style="justify-content:space-between"><span class="sub" style="margin:0">${revIdx + 1} of ${list.length}</span><span><button class="btn small ghost" data-a="prev" title="Previous (←)">‹</button><button class="btn small ghost" data-a="next" title="Next (→)">›</button></span></div>
        <h2>${esc(g.name)}</h2>
        <span class="pill">${esc(KINDS[g.kind] || g.kind)} · ${g.type === 'overlay' ? 'overlay' : 'half / full'}</span>
        ${mo?.quote ? `<blockquote>„${esc(mo.quote)}“<cite>${esc(mo.title || '')}</cite></blockquote>` : ''}
        <p class="reason"><b>Claude uses it when:</b> ${esc(g.use)}</p>
        ${/HyperFrames/.test(g.credit?.notes || "") ? `<p class="reason">${esc(g.credit.notes)}</p>` : ''}
        <label class="sndrow"><input type="checkbox" id="snd"> Sound</label>
        <div class="revbtns"><button class="btn accent" data-a="keep">Keep <kbd>K</kbd></button><button class="btn" data-a="redo">Redo… <kbd>R</kbd></button><button class="btn" data-a="drop">Drop <kbd>D</kbd></button></div>
        <div class="redo" hidden><textarea class="field" rows="3" placeholder="What should change? e.g. “Numbers bigger, slower entrance, less green”"></textarea><div class="row"><button class="btn primary small" data-a="send">Rebuild with this note</button><button class="btn small ghost" data-a="cancel">Cancel</button></div></div>
      </div></div>`);
    box.appendChild(card);
    const vids = [...card.querySelectorAll('video')];
    card.querySelector('#snd').onchange = e => vids.forEach((v, i) => { v.muted = !e.target.checked || i > 0; v.currentTime = 0; v.play(); });
    const act = async a => {
      if (a === 'prev') { revIdx = (revIdx - 1 + list.length) % list.length; return draw(); }
      if (a === 'next') { revIdx = (revIdx + 1) % list.length; return draw(); }
      if (a === 'redo') { card.querySelector('.redo').hidden = false; card.querySelector('textarea').focus(); return; }
      if (a === 'cancel') { card.querySelector('.redo').hidden = true; return; }
      if (a === 'keep') { await api(`/library/${g.slug}/keep`, { method: 'POST' }); toast(`Kept: ${g.name} is in the library`); }
      if (a === 'drop') { await api(`/library/${g.slug}/drop`, { method: 'POST' }); toast(`Dropped: ${g.name}`); }
      if (a === 'send') { await api(`/library/${g.slug}/redo`, { method: 'POST', body: { note: card.querySelector('textarea').value.trim() } }); toast('Claude is rebuilding it. It comes back here when it’s done'); }
      decided++; await load(); draw();
    };
    card.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b.dataset.a));
    current = act;
  };
  let current = null;
  const keys = e => {
    if (e.target.closest('textarea, input') || !current) return;
    const a = { k: 'keep', r: 'redo', d: 'drop', ArrowLeft: 'prev', ArrowRight: 'next' }[e.key];
    if (a) { e.preventDefault(); current(a); }
  };
  addEventListener('keydown', keys);
  await load(); draw();
  // pick up graphics that finish building while the page is open
  (async () => { while (alive) { await new Promise(r => setTimeout(r, 15000)); if (!alive) break; const before = list.map(g => g.slug + g.reviewHalf + g.reviewFull).join(); await load(); if (list.map(g => g.slug + g.reviewHalf + g.reviewFull).join() !== before && !box.querySelector('.redo:not([hidden])')) draw(); } })();
}

// ---------------- library ----------------
let libLook = STYLES[localStorage.getItem('bta-liblook')] ? localStorage.getItem('bta-liblook') : DEFAULT_STYLE, libKind = 'all';
async function libraryView() {
  crumbs.innerHTML = '<b>Motion-graphics library</b>';
  app.innerHTML = '';
  const page = h(`<div>
    <div class="libhead"><div><h1>Library</h1><p class="sub" style="margin:0">Sports and business motion graphics Claude picks from for every clip. Hover a card to play it.</p></div>
      <div class="row" id="looks"></div></div>
    <div class="card panel" style="margin-bottom:22px"><h2>Make a new graphic</h2>
      <div class="gen"><input class="field" id="gname" placeholder="Name, e.g. Penalty shootout"><input class="field" id="gdesc" placeholder="Describe it: what it shows, how it moves, when to use it">
        <select class="field" id="gtype" style="width:auto"><option value="cutaway">Half / full screen</option><option value="overlay">Overlay</option></select>
        <select class="field" id="gkind" style="width:auto">${Object.entries(KINDS).filter(([k]) => k !== 'custom').map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn primary" id="gbtn">Generate</button></div>
      <div id="jobs" class="clips"></div></div>
    <div class="chips" id="kinds" style="margin-bottom:16px"></div>
    <div class="libgrid" id="grid"></div></div>`);
  app.appendChild(page);
  let alive = true; stopView = () => { alive = false; };
  const looks = page.querySelector('#looks');
  for (const [k, st] of Object.entries(STYLES)) {
    const b = h(`<button class="btn small ${k === libLook ? 'primary' : ''}"><span style="width:12px;height:12px;border-radius:4px;background:${st.accent}"></span>${esc(st.name)}</button>`);
    b.onclick = () => { libLook = k; localStorage.setItem('bta-liblook', k); looks.querySelectorAll('button').forEach(x => x.classList.toggle('primary', x === b)); };
    looks.appendChild(b);
  }
  const kinds = page.querySelector('#kinds');
  const drawKinds = list => {
    kinds.innerHTML = '';
    for (const [k, label] of [['all', 'All'], ...Object.entries(KINDS)]) {
      const n = k === 'all' ? list.length : list.filter(g => g.kind === k).length;
      if (!n && k !== 'all') continue;
      const b = h(`<button class="btn small ${k === libKind ? 'primary' : ''}">${esc(label)} <span style="opacity:.6">${n}</span></button>`);
      b.onclick = () => { libKind = k; draw(); };
      kinds.appendChild(b);
    }
  };
  // one live preview iframe that hops to whichever card is hovered
  const pv = h(`<iframe src="/engine/scene.html"></iframe>`);
  let pvReady = false, pvSlug = null, pvT0 = 0, raf;
  addEventListener('message', e => { if (e.data?.type === 'scene-ready') pvReady = true; });
  const loop = () => {
    if (pvSlug && pvReady) {
      const g = TEMPLATES[pvSlug], d = Math.min(g.max, Math.max(g.min, (g.min + g.max) / 2));
      pv.contentWindow.postMessage({ type: 'time', t: ((performance.now() - pvT0) / 1000) % (d + 0.6), playing: true }, '*');
    }
    raf = requestAnimationFrame(loop);
  };
  loop();
  const prevStop = stopView; stopView = () => { prevStop(); cancelAnimationFrame(raf); };
  async function draw() {
    const list = await api('/library?all');
    registerLibrary(list.filter(g => g.status === 'ready' || g.status === 'draft'));
    drawKinds(list.filter(g => !['review', 'dropped'].includes(g.status) && !g.project));
    const grid = page.querySelector('#grid'); grid.innerHTML = '';
    const waiting = list.filter(g => g.status === 'review').length;
    if (waiting) grid.appendChild(h(`<a class="card panel revlink" href="#/review"><b>${waiting} new graphic${waiting > 1 ? 's' : ''} waiting for your review</b><span>Keep, redo or drop →</span></a>`));
    for (const g of list.filter(g => (libKind === 'all' || g.kind === libKind) && !['review', 'dropped'].includes(g.status) && !g.project)) {
      const usable = g.status === 'ready' || g.status === 'draft';
      const card = h(`<div class="gfx ${usable ? '' : 'state'}"><div class="th" style="${g.thumb && usable ? `background-image:url('${g.thumb}')` : ''}">${usable ? '' : g.status === 'failed' ? 'Didn’t pass its checks' : '<div><div class="spin" style="margin:0 auto 10px"></div>Claude is building this</div>'}</div>
        <b>${esc(g.name)}</b><span>${esc(KINDS[g.kind] || g.kind)} · ${g.type === 'overlay' ? 'overlay' : 'half / full'}${g.status === 'draft' ? ' · draft' : ''}</span>
        ${['split-flap', 'word-cube'].includes(g.slug) ? '' : '<button class="btn small del" title="Remove from library">✕</button>'}</div>`);
      if (usable) card.querySelector('.th').onmouseenter = () => {
        card.querySelector('.th').appendChild(pv); pvSlug = g.slug; pvT0 = performance.now();
        const d = Math.min(g.max, Math.max(g.min, (g.min + g.max) / 2));
        const send = () => pv.contentWindow.postMessage({ type: 'moment', moment: { id: 'lib-' + g.slug, start: 0, end: d, template: g.slug, type: g.type, content: g.sample || {} }, style: libLook }, '*');
        pvReady ? send() : pv.addEventListener('load', () => setTimeout(send, 300), { once: true });
      };
      card.querySelector('.del')?.addEventListener('click', async () => { if (card.dataset.armed) { await api(`/library/${g.slug}`, { method: 'DELETE' }); draw(); } else { card.dataset.armed = 1; card.querySelector('.del').textContent = 'Remove?'; } });
      grid.appendChild(card);
    }
    const jobs = await api('/library/jobs');
    page.querySelector('#jobs').innerHTML = jobs.filter(j => j.status !== 'done').map(j => `<div><b>${esc(j.slug)}</b><span class="pill ${j.status === 'failed' ? 'error' : 'work'}"><i class="dot"></i>${j.status}</span></div>`).join('');
  }
  page.querySelector('#gbtn').onclick = async () => {
    const name = page.querySelector('#gname').value.trim(), description = page.querySelector('#gdesc').value.trim();
    if (!description) return toast('Describe the graphic first');
    await api('/library/generate', { method: 'POST', body: { name: name || 'New graphic', description, type: page.querySelector('#gtype').value, kind: page.querySelector('#gkind').value } });
    toast('Claude is building it. It will show up here in a few minutes');
    page.querySelector('#gname').value = page.querySelector('#gdesc').value = '';
    draw();
  };
  await draw();
  // keep the grid fresh while things are building
  (async () => { while (alive) { await new Promise(r => setTimeout(r, 8000)); if (alive) await draw().catch(() => {}); } })();
}

// ---------------- project ----------------
async function projectView(id) {
  let P = await api(`/projects/${id}`).catch(() => null);
  if (!P) { location.hash = '#/'; return; }
  crumbs.innerHTML = `<a href="#/">Projects</a> / <b>${esc(P.name)}</b>`;
  let alive = true; stopView = () => { alive = false; };
  if (WORKING.includes(P.status)) {
    app.innerHTML = '';
    const pr = h(`<div class="progress card panel"><h2>${esc(P.name || 'Your clip')}</h2><div id="pg"></div><p class="sub" style="margin:14px 0 0">Transcription, face tracking and frame analysis run on this Mac. The time left is learned from earlier clips on this Mac.</p></div>`);
    app.appendChild(pr);
    while (alive) {
      const g = await api(`/projects/${id}/progress`).catch(() => null);
      if (g) pr.querySelector('#pg').innerHTML = progressHTML(g);
      await new Promise(r => setTimeout(r, 800));
      P = await api(`/projects/${id}`).catch(() => P);
      if (!WORKING.includes(P.status)) return alive && route();
    }
    return;
  }
  if (P.status === 'error' && !P.plan?.moments?.length) {
    app.innerHTML = '';
    const e = h(`<div class="progress card panel"><h2>Something went wrong</h2><p class="sub">${esc(P.error || '')}</p><button class="btn primary">Try again</button></div>`);
    e.querySelector('button').onclick = async () => { await api(`/projects/${id}/analyze`, { method: 'POST' }); route(); };
    app.appendChild(e);
    return;
  }
  review(P);
}

function review(P) {
  const id = P.id;
  currentProject = id;
  let moments = P.plan.moments.map(m => ({ ...m }));
  let style = P.style;
  const words = P.transcript?.words || [];
  app.innerHTML = '';
  const page = h(`<div class="review">
    <div class="player">
      <div class="screen"><video playsinline preload="auto" src="/projects/${id}/${P.review ? 'review' : 'source'}.mp4"></video><iframe src="/engine/scene.html?project=${id}"></iframe></div>
      <div class="controls"><button class="play" title="Play / pause (space)"></button><span class="time"></span><div class="scrub"><div class="track"></div></div></div>
      <div class="legend"><span class="half">Half screen</span><span class="cutaway">Full screen</span><span class="overlay">Overlay</span><span class="split">Split</span></div>
    </div>
    <div class="right">
      <div id="pgcard" class="card panel" hidden></div>
      <div id="engcard" class="card panel engcard" hidden></div>
      <div id="postkit" class="card panel"></div>
      <div id="results"></div>
      <div class="card panel">
        <div class="row" style="justify-content:space-between;margin-bottom:12px"><h2 style="margin:0">Look</h2><div class="row" id="stylepick"></div></div>
        <div class="fields2" style="margin:0 0 12px"><label>Guest<input class="field" id="pguest" value="${esc(P.guest || '')}"></label><label>Topic<input class="field" id="ptopic" value="${esc(P.topic || '')}"></label></div>
        <div class="row"><input class="field grow" id="note" placeholder="Note for Claude, e.g. “more stats, show his clubs”"><button class="btn" id="replan">Re-plan everything</button></div>
      </div>
      <div class="card panel" id="capcard"></div>
      <div class="card panel"><h2>Transcript</h2><div class="transcript"></div></div>
      <div class="row" style="justify-content:space-between"><h2 style="margin:0" id="mcount"></h2>
        <div class="row"><button class="btn" id="ytbroll" hidden title="Claude searches YouTube for real footage of the guest (his goal, the match he talks about, his injury) in 1080p or more, checks frame by frame that it is really him, and puts 1-2 scenes in (a few minutes)">▶ YouTube B-roll</button><button class="btn" id="makeall" hidden title="Claude makes a new graphic for every moment of this clip, inspired by the current picks (about 5–8 min each, 3 at a time)">✦ Make graphics for this clip</button><select class="field" id="addtpl" style="width:auto"></select><button class="btn" id="add">Add at playhead</button></div></div>
      <div class="moments"></div>
    </div>
  </div>`);
  app.appendChild(page);
  const bar = h(`<div class="renderbar"><span id="rtext"></span><div class="bar" hidden><i></i></div><button class="btn" id="capcut" hidden title="An editable CapCut project: cuts and zooms on the timeline, captions as CapCut text, every graphic on its own track">Open in CapCut</button><button class="btn accent" id="render">Render</button></div>`);
  // in the right column, sticky at its bottom: over the whole window it covered the player's timeline (Ben, 2026-10-22)
  page.querySelector('.right').appendChild(bar);

  const video = page.querySelector('video'), frame = page.querySelector('iframe');
  const playBtn = page.querySelector('.play'), timeEl = page.querySelector('.time'), scrub = page.querySelector('.scrub');
  const list = page.querySelector('.moments'), tr = page.querySelector('.transcript');
  const ICON_PLAY = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>';
  const ICON_PAUSE = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2h3v12H4zM9 2h3v12H9z" fill="currentColor"/></svg>';

  // style picker
  const sp = page.querySelector('#stylepick');
  for (const [k, s] of Object.entries(STYLES)) {
    const b = h(`<button class="btn small ${k === style ? 'primary' : ''}" title="${esc(s.blurb)}"><span style="width:12px;height:12px;border-radius:4px;background:${s.accent};box-shadow:0 0 0 2px ${s.bg === '#FFFFFF' ? '#ddd' : s.bg}"></span>${esc(s.name)}</button>`);
    b.onclick = () => { style = k; sp.querySelectorAll('button').forEach(x => x.classList.toggle('primary', x === b)); loaded = null; save(); };
    sp.appendChild(b);
  }

  // ---- captions (raw clips): look, keywords, text and timing; the scene draws them under the graphics ----
  let cap = null, capSaveT = null, capEdit = -1, capPosted = null;
  const capcard = page.querySelector('#capcard');
  const capPost = () => frame.contentWindow?.postMessage({ type: 'captions', captions: cap }, '*');
  const capSave = (redraw = true) => {
    capPost(); if (redraw) drawCaptions(); updateBar();
    clearTimeout(capSaveT);
    capSaveT = setTimeout(() => api(`/projects/${id}/captions`, { method: 'PUT', body: { on: cap.on, preset: cap.preset, style: cap.style, words: cap.words, cut: cap.cut } }).catch(e => toast(e.message)), 500);
  };
  async function loadCaptions() { cap = await api(`/projects/${id}/captions`).catch(() => null); drawCaptions(); updateBar(); if (cap?.mode === 'add' && cap.keywords === 'todo') setTimeout(waitKeywords, 3000); }
  async function waitKeywords() {
    const c = await api(`/projects/${id}/captions`).catch(() => null);
    if (!c || !alive()) return;
    if (c.keywords === 'todo') return setTimeout(waitKeywords, 3000);
    cap.words.forEach((w, i) => { if (c.words[i]?.w === w.w) { if (c.words[i].k) w.k = 1; else delete w.k; } });
    cap.keywords = c.keywords; capPost(); drawCaptions();
  }
  function drawCaptions() {
    if (!cap) { capcard.hidden = true; return; }
    capcard.hidden = false;
    if (cap.mode !== 'add') {
      capcard.innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">Captions</h2><button class="btn small" data-c="toadd">Raw clip? Add captions</button></div><p class="sub" style="margin:8px 0 0">This clip has its own captions burned in. BTA Studio keeps the graphics clear of them.</p>`;
      capcard.querySelector('[data-c=toadd]').onclick = () => switchMode('add');
      return;
    }
    const st = captionStyle(cap), groups = captionGroups(cap.words, st);
    const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
    capcard.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:12px"><h2 style="margin:0">Captions</h2>
        <div class="row"><button class="btn small ghost" data-c="toburned" title="Use this if the clip already has captions burned in">Clip has its own captions</button>
        <label class="madetoggle" style="margin:0"><input type="checkbox" data-c="on" ${cap.on ? 'checked' : ''}><span class="sw"></span>${cap.on ? 'On' : 'Off'}</label></div></div>
      <div class="cappresets">${Object.entries(CAPTION_PRESETS).map(([k, p]) => `<button data-preset="${k}" class="${cap.preset === k ? 'sel' : ''}"><b>${esc(p.name)}</b><span>${esc(p.blurb)}</span></button>`).join('')}</div>
      <div class="capctl">
        <label>Font<select class="field" data-s="font">${CAPTION_FONTS.map(f => `<option ${f === st.font ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Weight<select class="field" data-s="weight" ${VARIABLE_FONTS.has(st.font) ? '' : 'disabled'}>${[500, 600, 700, 800, 900].map(w => `<option value="${w}" ${w === +st.weight ? 'selected' : ''}>${{ 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }[w]}</option>`).join('')}</select></label>
        <label>Size <em>${st.size}px</em><input type="range" min="28" max="110" step="1" value="${st.size}" data-s="size"></label>
        <label>Animation<select class="field" data-s="anim">${opt(CAPTION_ANIMS, st.anim)}</select></label>
        <label>Text<input type="color" value="${st.color}" data-s="color"></label>
        <label>${st.mode === 'fill' ? 'Fill' : 'Spoken word'}<input type="color" value="${st.hi}" data-s="hi" ${st.mode === 'none' ? 'disabled title="This style doesn’t highlight the spoken word"' : ''}></label>
        <label>Keywords<input type="color" value="${st.key}" data-s="key"></label>
        <label>Keyword look<select class="field" data-s="keyLook">${opt(KEY_LOOKS, st.keyLook)}</select></label>
        <label>Edge<select class="field" data-s="effect">${opt(CAPTION_EFFECTS, st.effect)}</select></label>
        <label class="chk"><input type="checkbox" data-s="upper" ${st.upper ? 'checked' : ''}> ALL CAPS</label>
        <button class="btn small ghost" data-c="reset">Reset to ${esc(CAPTION_PRESETS[cap.preset].name)}</button>
      </div>
      <div class="row capkw">${cap.keywords === 'todo' ? '<span class="spin"></span><span class="sub" style="margin:0">Claude is marking the keywords…</span>' : `<span class="sub" style="margin:0"><b>${cap.words.filter(w => w.k).length}</b> keywords highlighted. Click a word to change it.</span>`}
        <button class="btn small" data-c="kw" ${cap.keywords === 'todo' ? 'disabled' : ''}>✦ Let Claude mark them again</button></div>
      <div class="caplist">${groups.map((g, gi) => `<div class="cg" data-g="${gi}"><span class="ct">${fmt(g.s)}</span><span class="cw">${cap.words.slice(g.i0, g.i1 + 1).map((w, j) => `<span class="${w.k ? 'k' : ''} ${g.i0 + j === capEdit ? 'ed' : ''}" data-w="${g.i0 + j}">${esc(w.w)}</span>`).join(' ')}</span></div>${capEdit >= g.i0 && capEdit <= g.i1 ? editorHTML(capEdit) : ''}`).join('') || '<p class="sub">No words found in this clip.</p>'}</div>`;
    capcard.querySelector('[data-c=on]').onchange = e => { cap.on = e.target.checked; capSave(); };
    capcard.querySelector('[data-c=toburned]').onclick = () => switchMode('burned');
    capcard.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { cap.preset = b.dataset.preset; cap.style = {}; capSave(); });
    capcard.querySelectorAll('[data-s]').forEach(el => {
      const k = el.dataset.s;
      el[el.type === 'range' || el.type === 'color' ? 'oninput' : 'onchange'] = () => {
        cap.style = { ...cap.style, [k]: el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : k === 'weight' ? +el.value : el.value };
        if (k === 'font' && !VARIABLE_FONTS.has(el.value)) delete cap.style.weight;
        if (el.type === 'range') { el.previousElementSibling.textContent = el.value + 'px'; capSave(false); } else capSave(el.type !== 'color');
      };
      if (el.type === 'color') el.onchange = () => capSave();
    });
    capcard.querySelector('[data-c=reset]').onclick = () => { cap.style = {}; capSave(); };
    capcard.querySelector('[data-c=kw]').onclick = async e => {
      e.target.innerHTML = '<span class="spin"></span> Marking…'; e.target.disabled = true;
      try { const c = await api(`/projects/${id}/captions/keywords`, { method: 'POST' }); cap.words = c.words; cap.keywords = c.keywords; capPost(); drawCaptions(); toast('Keywords marked'); }
      catch (err) { toast(err.message); drawCaptions(); }
    };
    capcard.querySelectorAll('[data-w]').forEach(el => el.onclick = () => { const i = +el.dataset.w; capEdit = capEdit === i ? -1 : i; seekTo(cap.words[i].s + 0.01); drawCaptions(); });
    const ed = capcard.querySelector('.capedit');
    if (ed) wireEditor(ed, capEdit);
  }
  // one word: its text, keyword, a new caption from here, timing, merge, delete
  function editorHTML(i) {
    const w = cap.words[i];
    return `<div class="capedit"><input class="field" value="${esc(w.w)}" data-e="text">
      <label class="chk"><input type="checkbox" data-e="k" ${w.k ? 'checked' : ''}> Keyword</label>
      <label class="chk"><input type="checkbox" data-e="br" ${w.br ? 'checked' : ''}> New caption starts here</label>
      <span class="nudge">Start <button data-e="s-">−</button><em>${w.s.toFixed(2)}s</em><button data-e="s+">+</button></span>
      <span class="nudge">End <button data-e="e-">−</button><em>${w.e.toFixed(2)}s</em><button data-e="e+">+</button></span>
      <button class="btn small" data-e="merge" ${i < cap.words.length - 1 ? '' : 'disabled'}>Merge with next</button>
      <button class="btn small" data-e="del">Delete word</button>
      <button class="btn small ghost" data-e="play">▶ Play</button><button class="btn small ghost" data-e="close">Done</button></div>`;
  }
  function wireEditor(ed, i) {
    const w = cap.words[i], step = 0.05;
    const text = ed.querySelector('[data-e=text]');
    text.oninput = () => { w.w = text.value; capSave(false); ed.closest('.caplist').querySelector(`[data-w="${i}"]`).textContent = text.value; };
    text.onkeydown = e => { if (e.key === 'Enter') { capEdit = -1; capSave(); } };
    ed.querySelector('[data-e=k]').onchange = e => { if (e.target.checked) w.k = 1; else delete w.k; capSave(); };
    ed.querySelector('[data-e=br]').onchange = e => { if (e.target.checked) w.br = 1; else delete w.br; capSave(); };
    const prev = cap.words[i - 1], next = cap.words[i + 1];
    const nudge = (k, d) => {
      if (k === 's') w.s = Math.max(prev ? prev.s + 0.02 : 0, Math.min(w.e - 0.05, +(w.s + d).toFixed(3)));
      else w.e = Math.min(next ? next.e - 0.02 : P.duration, Math.max(w.s + 0.05, +(w.e + d).toFixed(3)));
      seekTo((k === 's' ? w.s : w.e) + 0.01); capSave();
    };
    ed.querySelector('[data-e="s-"]').onclick = () => nudge('s', -step); ed.querySelector('[data-e="s+"]').onclick = () => nudge('s', step);
    ed.querySelector('[data-e="e-"]').onclick = () => nudge('e', -step); ed.querySelector('[data-e="e+"]').onclick = () => nudge('e', step);
    ed.querySelector('[data-e=merge]').onclick = () => { if (!next) return; w.w = `${w.w} ${next.w}`; w.e = next.e; if (next.k) w.k = 1; cap.words.splice(i + 1, 1); capSave(); };
    ed.querySelector('[data-e=del]').onclick = () => { cap.words.splice(i, 1); capEdit = -1; capSave(); };
    ed.querySelector('[data-e=play]').onclick = () => { seekTo(Math.max(0, w.s - 1)); video.play(); };
    ed.querySelector('[data-e=close]').onclick = () => { capEdit = -1; drawCaptions(); };
  }
  async function switchMode(mode) {
    try { await api(`/projects/${id}/captions`, { method: 'PUT', body: { mode } }); toast(mode === 'add' ? 'Captions on. The half-screen areas now leave room for them' : 'Captions off'); route(); }
    catch (e) { toast(e.message); }
  }
  loadCaptions();

  // transcript
  words.forEach((w, i) => { const s = h(`<span>${esc(w.w)}</span>`); s.onclick = () => seekTo(w.s + 0.01); s.dataset.i = i; tr.appendChild(s); tr.append(' '); });
  if (!words.length) tr.innerHTML = '<span class="empty">No speech found.</span>';
  const paintTranscript = () => {
    tr.querySelectorAll('span[data-i]').forEach(s => {
      const w = words[s.dataset.i], m = moments.find(m => m.approved && w.s < m.end && w.e > m.start);
      s.className = m ? `in ${m.type}` : '';
    });
  };

  // guest / topic (used by re-planning and custom graphics)
  for (const sel of ['#pguest', '#ptopic']) page.querySelector(sel).onchange = () => api(`/projects/${id}/details`, { method: 'PUT', body: { guest: page.querySelector('#pguest').value, topic: page.querySelector('#ptopic').value } }).then(() => toast('Saved')).catch(e => toast(e.message));

  // add-at-playhead
  const addSel = page.querySelector('#addtpl');
  addSel.innerHTML = templateOptions('statement');
  page.querySelector('#add').onclick = () => {
    const k = addSel.value, T = TEMPLATES[k], s = +video.currentTime.toFixed(2);
    moments.push({ id: Math.random().toString(36).slice(2, 9), start: s, end: +Math.min(P.duration, s + (T.min + T.max) / 2).toFixed(2), type: T.type === 'cutaway' ? 'half' : T.type, place: T.type === 'cutaway' ? 'bottom' : 'full', template: k, content: defaultsFor(k), approved: true, reason: 'Added by you', facts: [], factsOk: true });
    moments.sort((a, b) => a.start - b.start); drawMoments(); save();
  };

  // replan
  // two-step confirm (native confirm() dialogs don't show inside the app window)
  const rp = page.querySelector('#replan');
  rp.onclick = async () => {
    if (!rp.dataset.armed) { rp.dataset.armed = 1; rp.textContent = 'Click again to replace the plan'; rp.classList.add('accent'); setTimeout(() => { delete rp.dataset.armed; rp.textContent = 'Re-plan everything'; rp.classList.remove('accent'); }, 3500); return; }
    await api(`/projects/${id}/replan`, { method: 'POST', body: { note: page.querySelector('#note').value } });
    route();
  };
  // real footage from YouTube (lib/broll.mjs): new clips get it on their own; this is for older ones or one more try
  const yb = page.querySelector('#ytbroll');
  yb.hidden = !P.engine;
  yb.onclick = async () => { yb.disabled = true; try { await api(`/projects/${id}/broll`, { method: 'POST', body: { note: page.querySelector('#note').value } }); route(); } catch (err) { toast(err.message); yb.disabled = false; } };
  if (P.ytBroll && /^(No real B-roll|Real B-roll|No other scene)/.test(P.step || '')) setTimeout(() => toast(P.step), 300);

  // saving (debounced)
  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      const r = await api(`/projects/${id}/plan`, { method: 'PUT', body: { moments, style } }).catch(e => (toast(e.message), null));
      // keep the same objects (the cards hold them); only take over what the server clamps or derives
      if (r) { const byId = new Map(r.moments.map(m => [m.id, m])); for (const m of moments) { const sv = byId.get(m.id); if (sv) Object.assign(m, { start: sv.start, end: sv.end, type: sv.type, place: sv.place }); } }
      paintTranscript(); drawScrub(); updateBar(); pollPreviews(); loadSfx?.(); if (P.engine) pollFraming();
    }, 450);
    paintTranscript(); drawScrub(); updateBar();
  }

  // moments list
  function fieldEditor(m, key, f) {
    if (f.type === 'image') return imageEditor(m, key, f);
    const v = m.content[key];
    let input;
    if (f.type === 'lines') input = h(`<textarea class="field" rows="${Math.max(2, (v || []).length)}">${esc((v || []).join('\n'))}</textarea>`);
    else if (f.type === 'times') input = h(`<input class="field" value="${esc((v || []).join(', '))}">`);
    else if (f.type === 'select') input = h(`<select class="field">${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`);
    else input = h(`<input class="field" value="${esc(v)}">`);
    input.oninput = input.onchange = () => {
      const raw = input.value;
      m.content[key] = f.type === 'lines' ? raw.split('\n').map(s => s.trim()).filter(Boolean) : f.type === 'times' ? raw.split(/[ ,]+/).map(Number).filter(Number.isFinite) : raw;
      loaded = null; save();
    };
    const lab = h(`<label>${esc(f.label)}</label>`);
    lab.appendChild(input);
    if (f.type === 'times') {
      const b = h(`<button class="btn small" style="justify-self:start">+ Add the playhead time</button>`);
      b.onclick = e => { e.preventDefault(); m.content[key] = [...(m.content[key] || []), +video.currentTime.toFixed(2)]; input.value = m.content[key].join(', '); loaded = null; save(); };
      lab.appendChild(b);
    }
    return lab;
  }
  // image field: the picture, where it's from, other candidates, a link or an upload
  function imageEditor(m, key, f) {
    const v = m.content[key] = m.content[key] && typeof m.content[key] === 'object' ? m.content[key] : { q: String(m.content[key] || ''), kind: f.kind || 'photo' };
    const file = imageFile(v);
    const wrap = h(`<label>${esc(f.label)}<div class="imgfield"><div class="pic">${file ? `<img src="/projects/${id}/images/${file}">` : v.error ? esc(v.error) : 'No image'}</div>
      <div class="meta">
        <div class="row"><input class="field grow" data-r="q" value="${esc(v.q || '')}" placeholder="Search, e.g. Diego Demme"><select class="field" data-r="kind" style="width:auto">${Object.entries(IMAGE_KINDS).map(([k, l]) => `<option value="${k}" ${k === (v.kind || f.kind) ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn small" data-r="search">Search</button></div>
        ${file ? `<div class="credit">${v.web ? '<b style="color:var(--err)">Web image, check the rights</b> · ' : ''}${v.page ? `<a data-r="src">${esc(v.credit || v.page)}</a>` : esc(v.credit || '')}</div>` : ''}
        <div class="row"><input class="field grow" data-r="link" placeholder="…or paste any image / page link"><button class="btn small" data-r="use">Use link</button><button class="btn small" data-r="up">Upload</button><input type="file" accept="image/*" hidden data-r="file">
          ${v.cut ? `<button class="btn small" data-r="cut">${v.noCut ? 'Cut out' : 'Full photo'}</button>` : ''}${file ? '<button class="btn small ghost" data-r="clear" title="No image">✕</button>' : ''}</div>
        <div class="cands" hidden></div>
      </div></div></label>`);
    const $ = r => wrap.querySelector(`[data-r=${r}]`);
    const set = nv => { m.content[key] = nv; loaded = null; drawMoments(); save(); };
    const busy = (b, on) => { b.disabled = on; if (on) b.dataset.t = b.textContent, b.innerHTML = '<span class="spin"></span>'; else b.textContent = b.dataset.t; };
    $('q').onchange = () => { v.q = $('q').value; save(); };
    $('kind').onchange = () => { v.kind = $('kind').value; save(); };
    $('search').onclick = async e => {
      e.preventDefault(); const b = e.currentTarget; busy(b, true);
      try {
        const list = await api(`/projects/${id}/images/search?q=${encodeURIComponent($('q').value)}&kind=${$('kind').value}${f.web ? '&web' : ''}`);
        const box = wrap.querySelector('.cands'); box.hidden = false;
        box.innerHTML = list.length ? '' : '<span class="sub" style="margin:0">Nothing found. Paste a link instead.</span>';
        list.forEach((c, i) => { const cb = h(`<button title="${esc(c.title + ' · ' + c.credit)}" style="background-image:url('${esc(c.url)}')"></button>`); cb.onclick = async ev => { ev.preventDefault(); busy(cb, true); try { set(await api(`/projects/${id}/images/pick`, { method: 'POST', body: { cand: c, kind: $('kind').value, q: $('q').value, pick: i } })); } catch (err) { toast(err.message); busy(cb, false); } }; box.appendChild(cb); });
      } catch (err) { toast(err.message); }
      busy(b, false);
    };
    $('use').onclick = async e => { e.preventDefault(); const b = e.currentTarget; if (!$('link').value.trim()) return toast('Paste a link first'); busy(b, true); try { set(await api(`/projects/${id}/images/link`, { method: 'POST', body: { url: $('link').value.trim(), kind: $('kind').value, q: $('q').value } })); } catch (err) { toast(err.message); busy(b, false); } };
    $('up').onclick = e => { e.preventDefault(); $('file').click(); };
    $('file').onchange = async () => { const fl = $('file').files[0]; if (!fl) return; try { set(await api(`/projects/${id}/images/upload?name=${encodeURIComponent(fl.name)}&kind=${$('kind').value}&q=${encodeURIComponent($('q').value)}`, { method: 'POST', body: fl, headers: {} })); } catch (err) { toast(err.message); } };
    $('cut')?.addEventListener('click', e => { e.preventDefault(); set({ ...v, noCut: !v.noCut }); });
    $('clear')?.addEventListener('click', e => { e.preventDefault(); set({ q: v.q, kind: v.kind }); });
    $('src')?.addEventListener('click', e => { e.preventDefault(); openLink(v.page); });
    return wrap;
  }

  // facts Claude added that weren't said: Ben ticks them off before rendering
  function factsBox(m) {
    if (!m.facts?.length) return null;
    const box = h(`<div class="facts ${m.factsOk ? 'ok' : ''}"><b>${m.factsOk ? '✓ Facts checked' : '⚠️ Not said in the clip: check before rendering'}</b><ul>${m.facts.map((f, i) => `<li>${esc(f.text)}${f.source ? `<a data-i="${i}">source</a>` : ' <i>(no source)</i>'}</li>`).join('')}</ul>
      <label><input type="checkbox" ${m.factsOk ? 'checked' : ''}> I checked these facts</label></div>`);
    box.querySelectorAll('a[data-i]').forEach(a => a.onclick = () => openLink(m.facts[+a.dataset.i].source));
    box.querySelector('input').onchange = e => { m.factsOk = e.target.checked; drawMoments(); save(); };
    return box;
  }

  function drawMoments() {
    list.innerHTML = '';
    page.querySelector('#mcount').textContent = `${moments.length} B-roll moment${moments.length === 1 ? '' : 's'}`;
    if (!moments.length) list.appendChild(h(`<div class="card empty">No moments. Add one at the playhead or re-plan.</div>`));
    moments.forEach(m => {
      const T = TEMPLATES[m.template];
      const card = h(`<div class="card moment ${m.type} ${m.approved ? '' : 'off'}" data-id="${m.id}">
        <div class="head">
          <input type="checkbox" class="check" ${m.approved ? 'checked' : ''} title="Include in render">
          <span class="tag">${m.type === 'half' ? 'half' : m.type}</span>
          <select class="field" style="width:auto;height:32px;max-width:260px">${templateOptions(m.template, (m.alternatives || []).map(a => a.template))}</select>
          ${T.type === 'cutaway' ? `<span class="place">${[['bottom', 'Bottom half'], ['top', 'Top half'], ['full', 'Full']].map(([k, l]) => `<button data-place="${k}" class="${(m.place || 'full') === k ? 'on' : ''}">${l}</button>`).join('')}</span>` : ''}
          <span class="times"><input class="field" type="number" step="0.05" min="0" value="${m.start}"> → <input class="field" type="number" step="0.05" min="0" value="${m.end}"></span>
          <span style="flex:1"></span>
          <button class="btn small" data-a="play">▶ Preview</button>
          <button class="btn small ghost" data-a="del" title="Remove">✕</button>
        </div>
        <div class="alts"></div>
        <div class="body"></div>
        ${m.reason ? `<p class="reason">${esc(m.reason)}</p>` : ''}
        ${m.template === 'footage' ? `<div class="row" style="margin-top:8px">${m.content?.source ? `<button class="btn small ghost" data-a="src">Source on YouTube</button>` : ''}${m.broll ? `<button class="btn small" data-a="other" title="Claude searches YouTube again for a different scene of the same thing (a few minutes)">Other scene</button>` : ''}</div>`
          : `<div class="redo"><input class="field grow" placeholder="Tell Claude what to change, or describe a custom graphic"><button class="btn small" data-a="redo">Redo with Claude</button><button class="btn small" data-a="custom" title="Claude designs a brand-new motion graphic just for this moment, inspired by the current pick and its suggestions (a few minutes)">✦ New graphic for this moment</button></div>`}
        ${T.status === 'draft' ? `<div class="row" style="margin-top:10px"><span class="pill ready">✦ Made for this clip</span><span class="sub" style="margin:0;font-size:13px">${T.from && TEMPLATES[T.from] ? `Inspired by ${esc(TEMPLATES[T.from].label)}. ` : ''}${T.kept ? `Kept in the library as “${esc(TEMPLATES[T.kept]?.label || T.kept)}”.</span>` : 'Really good? Keep it so Claude can use it in other videos too.</span><button class="btn small" data-a="keep">Keep in library</button>'}</div>` : ''}
        ${made[m.id]?.status === 'building' ? `<div class="row" style="margin-top:10px"><span class="pill work"><span class="spin"></span> ✦ Claude is making a graphic just for this moment</span><span class="sub" style="margin:0;font-size:13px">About 5–8 min. It replaces this one when it’s ready; this one stays as a suggestion.</span></div>` : ''}
        ${made[m.id]?.status === 'failed' && made[m.id].from === m.template ? `<div class="row" style="margin-top:10px"><span class="pill error">The made-for-this graphic didn’t pass its checks</span><span class="sub" style="margin:0;font-size:13px">Try ✦ again, or keep this one.</span></div>` : ''}
      </div>`);
      const body = card.querySelector('.body');
      if (filling.has(m.id)) body.appendChild(h(`<div class="row sub" style="margin:0;font-size:13px"><span class="spin"></span> Claude is writing the text for this graphic (and checking any facts)…</div>`));
      for (const [k, f] of Object.entries(T.fields)) { const l = fieldEditor(m, k, f); if (filling.has(m.id)) l.querySelectorAll('input,textarea,select,button').forEach(x => x.disabled = true); body.appendChild(l); }
      const fb = factsBox(m); if (fb) card.querySelector('.body').after(fb);
      card.querySelectorAll('[data-place]').forEach(b => b.onclick = () => { m.place = b.dataset.place; m.type = m.place === 'full' ? 'cutaway' : 'half'; loaded = null; drawMoments(); save(); });
      card.querySelector('.check').onchange = e => { m.approved = e.target.checked; card.classList.toggle('off', !m.approved); save(); };
      card.querySelector('select').onchange = e => pickTemplate(m, e.target.value);
      const [ts, te] = card.querySelectorAll('.times input');
      ts.onchange = () => { m.start = Math.max(0, +ts.value); loaded = null; save(); };
      te.onchange = () => { m.end = Math.min(P.duration, +te.value); loaded = null; save(); };
      card.querySelector('[data-a=play]').onclick = () => { seekTo(Math.max(0, m.start - 0.6)); video.play(); };
      card.querySelector('[data-a=del]').onclick = () => { moments = moments.filter(x => x !== m); drawMoments(); save(); };
      card.querySelector('[data-a=src]')?.addEventListener('click', () => openLink(m.content.source.split(' ')[0]));
      card.querySelector('[data-a=other]')?.addEventListener('click', async e => {
        e.currentTarget.disabled = true;
        try { await api(`/projects/${id}/broll`, { method: 'POST', body: { redo: m.id } }); route(); } catch (err) { toast(err.message); e.currentTarget.disabled = false; }
      });
      if (card.querySelector('[data-a=redo]')) card.querySelector('[data-a=redo]').onclick = async e => {
        const b = e.currentTarget, note = card.querySelector('.redo input').value;
        b.innerHTML = '<span class="spin"></span> Claude is on it'; b.disabled = true;
        try {
          const nm = await api(`/projects/${id}/redo`, { method: 'POST', body: { moment: m, note } });
          Object.assign(m, nm); loaded = null; drawMoments(); save(); toast('Updated');
        } catch (err) { toast(err.message); b.textContent = 'Redo with Claude'; b.disabled = false; }
      };
      if (card.querySelector('[data-a=custom]')) card.querySelector('[data-a=custom]').onclick = e => customGraphic(m, card.querySelector('.redo input').value, e.currentTarget);
      card.querySelector('[data-a=keep]')?.addEventListener('click', async () => { await api(`/library/${m.template}/keep`, { method: 'POST' }); await refreshLib(); drawMoments(); toast('Saved to the library'); });
      if (made[m.id]?.status === 'building') { const b = card.querySelector('[data-a=custom]'); b.innerHTML = '<span class="spin"></span> Designing…'; b.disabled = true; }
      list.appendChild(card);
    });
    paintTranscript(); drawScrub(); updateBar(); paintAlts();
  }

  // ---- suggested alternatives ----
  const filling = new Set(), asking = new Set();
  let pv = { moments: {} }, pvTimer = null, viewer = null;
  const placeLabel = a => a.type === 'overlay' ? 'overlay' : a.type === 'split' ? 'split' : a.place === 'top' ? 'top half' : a.place === 'bottom' ? 'bottom half' : 'full screen';

  // switch to suggestion i; the previous pick takes its place in the list, so Ben can switch back.
  // An alternative's own facts come with it, still unchecked unless they were checked before.
  function useAlt(m, i) {
    const a = m.alternatives[i];
    m.alternatives = m.alternatives.slice(); m.alternatives[i] = pickOf(m);
    Object.assign(m, { template: a.template, type: a.type, place: a.place, content: structuredClone(a.content), facts: a.facts || [], factsOk: a.facts?.length ? a.factsOk === true : true, reason: a.reason });
    loaded = null; drawMoments(); save();
    // show it where it goes: jump to just before the moment and play
    seekTo(Math.max(0, m.start - 0.5)); video.play().catch(() => {});
    toast(`Switched to ${TEMPLATES[a.template]?.label || a.template}${m.facts.length && !m.factsOk ? ': check its facts before rendering' : ''}`);
  }

  // picked from the full list: show it right away, then Claude writes the text that fits this moment
  async function pickTemplate(m, k) {
    const i = (m.alternatives || []).findIndex(a => a.template === k);
    if (i >= 0) return useAlt(m, i);
    const old = m.content, oldT = m.template, T = TEMPLATES[k];
    m.alternatives = [pickOf(m), ...(m.alternatives || []).filter(a => a.template !== k)].slice(0, 4);
    m.template = k; m.reason = 'Picked by you'; m.facts = []; m.factsOk = true;
    // placement: a full-screen-type graphic goes into a half unless the moment was already full screen
    if (T.type === 'cutaway') { m.place = m.type === 'cutaway' ? 'full' : m.place === 'top' ? 'top' : 'bottom'; m.type = m.place === 'full' ? 'cutaway' : 'half'; }
    else { m.type = T.type; m.place = 'full'; }
    // until Claude answers: the graphic's sample for selects, Ben's own text carried over where it fits, no sample pictures
    m.content = { ...defaultsFor(k), ...Object.fromEntries(Object.entries(T.sample || {}).filter(([fk]) => T.fields[fk] && T.fields[fk].type !== 'image')) };
    const oldF = TEMPLATES[oldT]?.fields || {};
    const texts = Object.entries(old).filter(([fk]) => ['text', 'lines'].includes(oldF[fk]?.type)).flatMap(([, v]) => Array.isArray(v) ? v : [v]).filter(v => typeof v === 'string' && v.trim());
    let ti = 0;
    for (const [fk, f] of Object.entries(T.fields)) {
      if (f.type === 'image') { const img = Object.values(old).find(x => x && typeof x === 'object' && !Array.isArray(x) && x.file && (x.kind || 'photo') === (f.kind || 'photo')); if (img) m.content[fk] = img; }
      else if (f.type === 'lines' && ti < texts.length) { m.content[fk] = texts.slice(ti, ti + (f.max || 3)); ti += m.content[fk].length; }
      else if (f.type === 'text' && ti < texts.length) m.content[fk] = texts[ti++];
    }
    filling.add(m.id); loaded = null; drawMoments(); save();
    try {
      const r = await api(`/projects/${id}/fill`, { method: 'POST', body: { moment: { ...m, alternatives: undefined }, template: k } });
      if (m.template === k && r?.content) Object.assign(m, { content: r.content, start: r.start, end: r.end, reason: r.reason, facts: r.facts || [], factsOk: !r.facts?.length });
    } catch (err) { toast('Claude could not write the text: ' + err.message); }
    filling.delete(m.id);
    if (alive()) { loaded = null; drawMoments(); save(); }
  }

  // older projects (or moments added by hand) have no suggestions yet: ask Claude
  async function askAlts(ids) {
    const targets = ids || moments.filter(m => !m.alternatives?.length).map(m => m.id);
    targets.forEach(x => asking.add(x)); paintAlts();
    try {
      const r = await api(`/projects/${id}/alternatives`, { method: 'POST', body: ids ? { ids } : {} });
      for (const m of moments) if (r.alternatives?.[m.id] && targets.includes(m.id)) m.alternatives = r.alternatives[m.id];
    } catch (err) { toast(err.message); }
    targets.forEach(x => asking.delete(x));
    if (alive()) { drawMoments(); pollPreviews(); }
  }

  const tileMedia = (pic, url, playing) => {
    pic.innerHTML = !url ? '<div class="wait"><span class="spin"></span></div>'
      : playing ? `<video src="${url.mp4}" poster="${url.jpg}" muted loop playsinline autoplay></video>` : `<img src="${url.jpg}" alt="">`;
  };
  function paintAlts() {
    for (const card of list.querySelectorAll('.moment')) {
      const m = moments.find(x => x.id === card.dataset.id), box = card.querySelector('.alts');
      if (!m || !box) continue;
      const st = pv.moments?.[m.id] || { main: null, alts: [] };
      const sig = JSON.stringify([m.template, (m.alternatives || []).map(a => [a.template, a.place]), st, asking.has(m.id)]);
      if (box.dataset.sig === sig) continue;
      box.dataset.sig = sig; box.innerHTML = '';
      if (m.alternatives?.length) {
        box.appendChild(h(`<div class="lbl">Suggested alternatives <span style="font-weight:500">· hover to play, click to compare</span></div>`));
        const strip = h('<div class="strip"></div>');
        m.alternatives.forEach((a, i) => {
          const T = TEMPLATES[a.template]; if (!T) return;
          const t = h(`<button class="alt ${a.type}" title="${esc(a.reason)}"><div class="pic"></div><span class="name">${a.facts?.length ? '⚠️ ' : ''}${esc(T.label)}</span><span class="kind">${esc(T.library ? KINDS[T.kind] || 'Library' : 'Basic')} · ${placeLabel(a)}</span></button>`);
          const pic = t.querySelector('.pic');
          tileMedia(pic, st.alts[i], false);
          t.onmouseenter = () => tileMedia(pic, st.alts[i], true);
          t.onmouseleave = () => tileMedia(pic, st.alts[i], false);
          t.onclick = () => openViewer(m, i + 1);
          strip.appendChild(t);
        });
        box.appendChild(strip);
      } else if (asking.has(m.id)) {
        box.appendChild(h(`<div class="lbl"><span class="spin"></span> Claude is suggesting alternatives…</div>`));
      } else {
        const b = h(`<button class="btn small">✦ Suggest alternatives</button>`);
        b.onclick = () => askAlts([m.id]);
        box.appendChild(b);
      }
    }
  }

  // the project's bar stays up until the last made-for-this graphic is in
  let pgTimer = null;
  async function pollProgress() {
    clearTimeout(pgTimer);
    if (!alive()) return;
    const g = await api(`/projects/${id}/progress`).catch(() => null), el = page.querySelector('#pgcard');
    if (g) { el.hidden = g.done; if (!g.done) el.innerHTML = progressHTML(g, false, true); }
    if (g && !g.done) pgTimer = setTimeout(pollProgress, 2000);
  }

  async function pollPreviews() {
    clearTimeout(pvTimer);
    if (!alive()) return;
    const r = await api(`/projects/${id}/previews`).catch(() => null);
    if (r) { pv = r; paintAlts(); showViewer(); await applyMade(r.bespoke || {}); if (Object.values(r.bespoke || {}).some(b => b.status === 'building') && page.querySelector('#pgcard').hidden) pollProgress(); }
    pvTimer = setTimeout(pollPreviews, r && (r.pending || r.running || Object.values(r.bespoke || {}).some(b => b.status === 'building')) ? 2500 : 10000);
  }

  // viewer over the player: the current pick first, then each suggestion
  function openViewer(m, idx) {
    closeViewer(); video.pause();
    const el = h(`<div class="altview"><div class="media" style="flex:1;min-height:0;display:flex"></div><div class="bar2">
      <button class="btn small ghost" data-v="prev" title="Previous">‹</button><div class="t"></div><button class="btn small ghost" data-v="next" title="Next">›</button>
      <button class="btn small accent" data-v="use">Use this</button><button class="btn small ghost" data-v="close" title="Close">✕</button></div></div>`);
    page.querySelector('.screen').appendChild(el);
    viewer = { el, m, idx, shown: null };
    const n = () => 1 + (viewer.m.alternatives || []).length;
    el.querySelector('[data-v=prev]').onclick = () => { viewer.idx = (viewer.idx + n() - 1) % n(); showViewer(); };
    el.querySelector('[data-v=next]').onclick = () => { viewer.idx = (viewer.idx + 1) % n(); showViewer(); };
    el.querySelector('[data-v=close]').onclick = closeViewer;
    el.querySelector('[data-v=use]').onclick = () => { const i = viewer.idx - 1; closeViewer(); if (i >= 0) useAlt(m, i); };
    showViewer();
  }
  // stop its sound for sure before it goes (a detached video can keep playing in WebKit)
  function closeViewer() {
    const v = viewer?.el.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    viewer?.el.remove(); viewer = null;
  }
  function showViewer() {
    if (!viewer) return;
    const { el, m, idx } = viewer, st = pv.moments?.[m.id] || { main: null, alts: [] };
    const item = idx === 0 ? pickOf(m) : m.alternatives[idx - 1], url = idx === 0 ? st.main : st.alts[idx - 1];
    if (!item) return closeViewer();
    const key = idx + '|' + (url?.mp4 || '') + '|' + item.template;
    if (viewer.shown !== key) {
      viewer.shown = key;
      const media = el.querySelector('.media');
      media.innerHTML = url ? `<video src="${url.mp4}" poster="${url.jpg}" autoplay playsinline style="flex:1;min-height:0;width:100%;object-fit:contain;background:#000"></video><button class="replay" hidden>↻ Play again</button>`
        : `<div class="wait"><div><span class="spin" style="display:inline-block"></span><br><br>Rendering this preview…<br>${pv.pending || ''} left in the queue</div></div>`;
    }
    // plays once with sound; click the clip (or Space) to pause, play again from the start when it ended
    const cv = el.querySelector('.media video'), rb = el.querySelector('.media .replay');
    if (cv && !cv.dataset.wired) {
      cv.dataset.wired = 1;
      cv.onended = () => { rb.hidden = false; };
      cv.onplay = () => { rb.hidden = true; };
      cv.onclick = rb.onclick = () => viewerToggle();
    }
    const T = TEMPLATES[item.template] || { label: item.template };
    el.querySelector('.t').innerHTML = `<b>${esc(T.label)} · ${placeLabel(item)}</b><span>${idx === 0 ? 'Current pick' : `Suggestion ${idx} of ${m.alternatives.length}`}${item.facts?.length ? ' · ⚠️ adds facts (with sources) you check before rendering' : ''}${item.reason ? ' · ' + esc(item.reason) : ''}</span>`;
    el.querySelector('[data-v=use]').disabled = idx === 0;
  }
  function viewerToggle() {
    const cv = viewer?.el.querySelector('.media video'); if (!cv) return;
    if (cv.paused || cv.ended) { if (cv.ended) cv.currentTime = 0; cv.play().catch(() => {}); } else cv.pause();
  }
  const onEsc = e => { if (e.key === 'Escape') closeViewer(); };
  addEventListener('keydown', onEsc);

  // made for this clip: the server builds a new graphic per moment (lib/bespoke.mjs). When one is ready it
  // takes the moment's place and the old pick moves into the suggestions, once (bespokeSeen), so Ben can switch back.
  let made = {};
  async function applyMade(state) {
    const was = JSON.stringify(made); made = state;
    let changed = false;
    for (const m of moments) {
      const b = state[m.id];
      if (!b || b.status !== 'ready' || m.bespokeSeen === b.slug) continue;
      if (!TEMPLATES[b.slug]) await refreshLib();
      const T = TEMPLATES[b.slug]; if (!T) continue;
      // the graphic's sample is this moment's content; pictures Ben already picked carry over by field name
      const content = { ...defaultsFor(b.slug), ...T.sample };
      for (const [k, f] of Object.entries(T.fields)) if (f.type === 'image' && m.content?.[k]?.file) content[k] = m.content[k];
      const item = { template: b.slug, type: T.type === 'cutaway' ? (m.place && m.place !== 'full' ? 'half' : 'cutaway') : T.type, place: T.type === 'cutaway' ? m.place : 'full', content, facts: m.facts || [], factsOk: m.factsOk, reason: 'Made for this moment' };
      if (m.template === b.from) {
        m.alternatives = [pickOf(m), ...(m.alternatives || []).filter(a => a.template !== b.slug)].slice(0, 4);
        Object.assign(m, item);
        toast(`✦ New graphic made for the moment at ${fmt(m.start)}. Press play to see it`);
      } else {
        // Ben picked something else meanwhile: offer it as a suggestion instead
        m.alternatives = [item, ...(m.alternatives || []).filter(a => a.template !== b.slug)].slice(0, 4);
      }
      m.bespokeSeen = b.slug; changed = true;
    }
    if (changed) { loaded = null; frame.contentWindow.postMessage({ type: 'reload-library' }, '*'); drawMoments(); save(); }
    else if (JSON.stringify(made) !== was) drawMoments();
    // older clips (planned before this existed) get a button to start it
    const mk = page.querySelector('#makeall');
    mk.hidden = Object.keys(state).length > 0 || !settings.madeForClip;
    mk.onclick = async () => { mk.disabled = true; const r = await api(`/projects/${id}/made`, { method: 'POST' }).catch(e => (toast(e.message), null)); if (r) toast(r.started ? `✦ Claude is making ${r.started} new graphic${r.started > 1 ? 's' : ''} for this clip` : 'Nothing to make here'); pollPreviews(); };
  }
  async function customGraphic(m, note, btn) {
    btn.innerHTML = '<span class="spin"></span> Designing…'; btn.disabled = true;
    try {
      await api(`/projects/${id}/custom`, { method: 'POST', body: { moment: m, note } });
      toast('Claude is making a new graphic just for this moment. It takes a few minutes, keep working meanwhile.');
      pollPreviews();
    } catch (err) { toast(err.message); btn.textContent = '✦ New graphic for this moment'; btn.disabled = false; }
  }

  // scrub bar with coloured moments
  function drawScrub() {
    scrub.querySelectorAll('.seg').forEach(s => s.remove());
    for (const m of moments) if (m.approved) scrub.appendChild(h(`<div class="seg ${m.type}" style="left:${m.start / P.duration * 100}%;width:${(m.end - m.start) / P.duration * 100}%;background:var(--c)"></div>`));
  }
  const head = h('<div class="head"></div>'); scrub.appendChild(head);
  const seek = e => { const r = scrub.getBoundingClientRect(); seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * P.duration); };
  // while dragging, graphics that aren't loaded yet wait until the finger rests (see tick)
  let dragging = false, movedAt = 0;
  const drag = e => { movedAt = performance.now(); seek(e); };
  scrub.onpointerdown = e => { dragging = true; drag(e); scrub.setPointerCapture(e.pointerId); scrub.onpointermove = drag; };
  scrub.onpointerup = scrub.onpointercancel = () => { dragging = false; scrub.onpointermove = null; };
  playBtn.onclick = () => (video.paused ? video.play() : video.pause());
  video.onclick = playBtn.onclick;
  const onKey = e => {
    if (e.code !== 'Space' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    e.preventDefault();
    viewer ? viewerToggle() : playBtn.onclick();
  };
  addEventListener('keydown', onKey);

  // live preview: the scene iframe follows the video clock
  let loaded = null, sceneReady = false, lastActive = null, posted = null, lastWord = -2;
  addEventListener('message', e => { if (e.data?.type === 'scene-ready') sceneReady = true; });

  // Seeking: one seek at a time. Dragging on the timeline used to start a new seek on every mouse
  // move before the last one had finished; now the latest position waits for the current seek.
  let seekTarget = null;
  function seekTo(t) {
    seekTarget = Math.max(0, Math.min(P.duration, t));
    if (!video.seeking) video.currentTime = seekTarget;
  }
  video.addEventListener('seeked', () => {
    if (seekTarget !== null && Math.abs(video.currentTime - seekTarget) > 0.02) { video.currentTime = seekTarget; return; }
    seekTarget = null; anchor(video.currentTime); posted = null;
  });

  // A smooth clock for the graphics. WebKit's (the Mac app's) video.currentTime stutters while
  // playing and even jumps back by up to ~0.3 s, which made the graphics jitter. So: while playing,
  // run on the wall clock, anchored to the frames the video actually shows (requestVideoFrameCallback),
  // corrected gently and never going backwards. Paused or seeking: the exact video time.
  const clock = { media: 0, wall: 0, t: 0 };
  let shown = null; // the last frame the video presented: { media, wall }
  const anchor = media => { clock.media = media; clock.wall = performance.now(); clock.t = media; shown = null; };
  if (video.requestVideoFrameCallback) {
    const onFrame = (now, md) => { shown = { media: md.mediaTime, wall: now }; video.requestVideoFrameCallback(onFrame); };
    video.requestVideoFrameCallback(onFrame);
  }
  for (const ev of ['play', 'playing', 'pause']) video.addEventListener(ev, () => { anchor(video.currentTime); posted = null; });
  video.addEventListener('play', () => closeViewer()); // only ever one sound: the main video playing closes the comparison
  function clockNow() {
    if (seekTarget !== null) return seekTarget;              // dragging: follow the finger
    if (video.paused || video.seeking) return video.currentTime;
    const now = performance.now(), rate = video.playbackRate || 1;
    const ref = shown ? shown.media + Math.max(0, now - shown.wall) / 1000 * rate : video.currentTime;
    let t = clock.media + (now - clock.wall) / 1000 * rate;
    if (Math.abs(ref - t) > 0.5) { anchor(ref); return ref; } // a real jump (stall, buffering)
    clock.media += (ref - t) * 0.08;                            // drift correction, no visible jumps
    t = Math.max(clock.t, clock.media + (now - clock.wall) / 1000 * rate);
    clock.t = t;
    return Math.min(t, P.duration);
  }
  // sound effects in the preview (lib/sfx.mjs): the same sounds the render mixes in, played in sync with the video.
  // A sound fires when the playhead passes its start (its hit minus its peak); jumps and pauses never fire a burst.
  const sfx = { on: false, cues: [], sounds: {}, buffers: new Map(), playing: new Set(), last: null, ctx: null, gen: 0 };
  async function loadSfx() {
    const gen = ++sfx.gen;
    const r = await api(`/projects/${id}/sfx`).catch(() => null);
    if (!r || gen !== sfx.gen) return;
    Object.assign(sfx, { on: !!r.on, cues: r.cues || [], sounds: r.sounds || {} });
    // the sound picker's read of the clip (lib/sfx.mjs): the sounds are chosen to fit it
    const moodEl = document.getElementById('sfxmood');
    // and earshot's check against the voice (tools/sfxlevel.py): how many are heard over it
    const heard = r.heard?.of ? ` · ${r.heard.n === r.heard.of ? `all ${r.heard.of}` : `${r.heard.n} of ${r.heard.of}`} heard over the voice` : '';
    if (moodEl) moodEl.textContent = r.mood === 'old library' ? `${sfx.cues.length} sounds · the first 25-sound library` : r.mood ? `${sfx.cues.length} sounds · picked for a ${{ emotional: 'serious, personal', light: 'light', money: 'money', sport: 'sport', tension: 'tense', neutral: 'neutral' }[r.mood] || r.mood} clip${heard}` : '';
    if (!sfx.on || !sfx.ctx) return;
    for (const name of new Set(sfx.cues.map(c => c.s))) {
      if (sfx.buffers.has(name) || !sfx.sounds[name]) continue;
      sfx.buffers.set(name, null);
      fetch(`/assets/sfx/${sfx.sounds[name].file}`).then(x => x.arrayBuffer()).then(b => sfx.ctx.decodeAudioData(b))
        .then(buf => sfx.buffers.set(name, buf)).catch(() => sfx.buffers.delete(name));
    }
  }
  // browsers only allow sound after a click: every click, key or play wakes the audio up again. The Mac app's WebKit is
  // strict (Ben 2026-10-24 heard nothing): it only counts click/keydown/touchend, and a silent first sound unlocks it
  const unlock = () => {
    if (!sfx.ctx) { sfx.ctx = new (window.AudioContext || window.webkitAudioContext)(); loadSfx(); }
    if (sfx.ctx.state !== 'running') {
      sfx.ctx.resume().catch(() => {});
      const src = sfx.ctx.createBufferSource(); src.buffer = sfx.ctx.createBuffer(1, 1, 22050); src.connect(sfx.ctx.destination); src.start(0);
    }
  };
  for (const ev of ['pointerdown', 'click', 'keydown', 'touchend']) page.addEventListener(ev, unlock, { capture: true });
  video.addEventListener('play', unlock);
  const stopSfx = () => { for (const src of sfx.playing) { try { src.stop(); } catch {} } sfx.playing.clear(); };
  function sfxTick(t) {
    const prev = sfx.last;
    sfx.last = video.paused || video.seeking || seekTarget !== null ? null : t;
    if (prev === null || sfx.last === null || !sfx.on || !sfx.ctx || video.muted || t - prev > 0.25 || t < prev) return;
    if (sfx.ctx.state === 'suspended') sfx.ctx.resume();
    for (const c of sfx.cues) {
      const S = sfx.sounds[c.s], buf = sfx.buffers.get(c.s);
      if (!S || !buf) continue;
      const at = c.t - S.peak;
      if (at > prev && at <= t) {
        const src = sfx.ctx.createBufferSource(), g = sfx.ctx.createGain();
        src.buffer = buf; g.gain.value = (c.g ?? S.gain) * (video.volume ?? 1); // c.g: its level against the voice
        src.connect(g).connect(sfx.ctx.destination);
        src.onended = () => sfx.playing.delete(src);
        src.start(0, Math.max(0, t - at));
        sfx.playing.add(src);
      }
    }
  }
  video.addEventListener('pause', stopSfx);
  video.addEventListener('seeking', stopSfx);
  loadSfx();

  // the footage follows the half-screen graphics (the speaker moves into the free half): after a plan change the server
  // re-frames the clip in the background; the preview says so and reloads the video when it's done
  let framingKey = null, framingPolling = false;
  const fbadge = h(`<div class="framing" hidden>Updating the preview: the speaker moves into the free half…</div>`);
  page.querySelector('.player').appendChild(fbadge);
  async function pollFraming() {
    if (framingPolling) return;
    framingPolling = true;
    try {
      for (let i = 0; i < 400; i++) {
        const f = await api(`/projects/${id}/framing`).catch(() => null);
        if (!f) break;
        if (framingKey === null) framingKey = f.key;
        fbadge.hidden = f.state === 'idle';
        if (f.state === 'idle') {
          if (f.key !== framingKey) {
            framingKey = f.key;
            const t = video.currentTime, playing = !video.paused;
            video.src = `/projects/${id}/${P.review ? 'review' : 'source'}.mp4?v=${Date.now()}`;
            video.addEventListener('loadedmetadata', () => { video.currentTime = t; if (playing) video.play(); }, { once: true });
            toast('Preview updated');
            api(`/projects/${id}`).then(q => {
              P.facecheck = q.facecheck; const el = page.querySelector('#facecheck'); if (el) el.innerHTML = faceCheckHTML(q.facecheck);
              // the captions follow the new framing too (a hidden half-screen graphic left them at its height,
              // in the guest's face, until the page was reloaded; Ben, 2026-10-23)
              P.layout = q.layout; frame.contentWindow?.postMessage({ type: 'layout', layout: q.layout }, '*'); loaded = null;
            }).catch(() => {});
          }
          break;
        }
        await new Promise(r => setTimeout(r, 2000));
      }
    } finally { framingPolling = false; fbadge.hidden = true; }
  }
  if (P.engine) api(`/projects/${id}/framing`).then(f => { framingKey = f.key; if (f.state !== 'idle') pollFraming(); }).catch(() => {});

  let raf;
  const tick = () => {
    const t = clockNow();
    sfxTick(t);
    const icon = video.paused ? ICON_PLAY : ICON_PAUSE;
    if (playBtn.dataset.icon !== icon) { playBtn.dataset.icon = icon; playBtn.innerHTML = icon; }
    timeEl.textContent = `${fmt(t)} / ${fmt(P.duration)}`;
    head.style.left = (t / P.duration * 100) + '%';
    const m = moments.find(m => m.approved && t >= m.start - 0.4 && t <= m.end + 0.05);
    if (sceneReady && m) {
      const key = m.id + JSON.stringify(m) + style;
      // dragging across the timeline: a graphic still has to be built (3D ones freeze the page for
      // 0.1-1 s), so that waits until the finger rests for a moment or lets go
      const resting = !dragging || performance.now() - movedAt > 180;
      if (loaded !== key && resting) { loaded = key; posted = null; frame.contentWindow.postMessage({ type: 'moment', moment: m, style }, '*'); }
      // only when something changed: a paused 3D graphic no longer re-renders 60 times a second
      const msg = m.id + '|' + (t - m.start).toFixed(4);
      if (msg !== posted) { posted = msg; frame.contentWindow.postMessage({ type: 'time', id: m.id, t: t - m.start, playing: !video.paused }, '*'); }
    } else if (sceneReady && posted !== 'none') { posted = 'none'; frame.contentWindow.postMessage({ type: 'time', t: -1 }, '*'); }
    const active = m && t >= m.start ? m.id : null;
    if (active !== lastActive) {
      lastActive = active;
      list.querySelectorAll('.moment').forEach(c => c.classList.toggle('active', c.dataset.id === active));
    }
    if (sceneReady && cap?.on && cap.mode === 'add') {
      const ct = t.toFixed(3);
      if (ct !== capPosted) { capPosted = ct; frame.contentWindow.postMessage({ type: 'captime', t }, '*'); }
      const ci = cap.words.findIndex(w => t >= w.s && t < w.e);
      if (ci !== capcard._now) { capcard._now = ci; capcard.querySelectorAll('.caplist .now').forEach(s => s.classList.remove('now')); if (ci >= 0) capcard.querySelector(`[data-w="${ci}"]`)?.classList.add('now'); }
    }
    const wi = words.findIndex(w => t >= w.s && t < w.e);
    if (wi !== lastWord) {
      lastWord = wi;
      tr.querySelectorAll('span.now').forEach(s => s.classList.remove('now'));
      if (wi >= 0) tr.querySelector(`span[data-i="${wi}"]`)?.classList.add('now');
    }
    raf = requestAnimationFrame(tick);
  };
  tick();

  // render bar + results
  const rtext = bar.querySelector('#rtext'), rbtn = bar.querySelector('#render'), rbar = bar.querySelector('.bar');
  function updateBar() {
    const n = moments.filter(m => m.approved).length, open = moments.filter(m => m.approved && m.facts?.length && !m.factsOk).length;
    // no graphics is fine when the clip has captions: then Render makes the captions over the footage
    if (P.status !== 'rendering') rtext.textContent = open ? `⚠️ Check the facts in ${open} moment${open === 1 ? '' : 's'} first` : n ? `${n} moment${n === 1 ? '' : 's'} approved` : cap?.on ? 'No graphics yet: renders the captions' : 'No graphics approved';
    rbtn.disabled = (!n && !cap?.on) || !!open || P.status === 'rendering';
  }
  rbtn.onclick = async () => {
    clearTimeout(saveT);
    try {
      await api(`/projects/${id}/plan`, { method: 'PUT', body: { moments, style } });
      await api(`/projects/${id}/render`, { method: 'POST', body: {} });
    } catch (e) { return toast(e.message); }
    P.status = 'rendering'; poll();
  };
  async function poll() {
    rbar.hidden = false; rbtn.disabled = true;
    while (alive()) {
      const q = await api(`/projects/${id}`).catch(() => null);
      if (q) {
        P.status = q.status;
        rtext.textContent = q.step || 'Rendering';
        rbar.querySelector('i').style.width = (q.progress || 0) * 100 + '%';
        if (q.status !== 'rendering') { rbar.hidden = true; showResults(q); updateBar(); if (q.status === 'error') toast(q.error || 'Render failed'); else toast('Rendered'); if (q.status !== 'error') afterRender?.(); afterRender = null; return; }
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  const alive = () => document.body.contains(page);
  let afterRender = null;

  // ---- engine clips: what to post, Claude's graphics on click, Open in CapCut ----
  const engcard = page.querySelector('#engcard'), capBtn = bar.querySelector('#capcut');
  const faceCheckHTML = fc => !fc ? '' : fc.problems.length
    ? `<div class="quality warn"><b>⚠️ Face check</b> The speaker's face isn't free: ${fc.problems.map(p => `${p.s.toFixed(1)}–${p.e.toFixed(1)} s (${esc(p.what)})`).join(', ')}. Have a look there, and tell Claude.</div>`
    : `<div class="quality ok"><b>✓ Face check</b> The speaker's face is free everywhere: in the free half under every half-screen graphic, and in the picture the rest of the time.</div>`;
  const hookOpts = () => P.hook?.options?.length ? P.hook.options : P.hook?.text ? [{ text: P.hook.text, key: P.hook.key || '' }, ...(P.hook.alts || []).map(t => ({ text: t, key: '' }))] : [];
  if (P.engine) {
    const m = P.engine;
    const starterOnly = moments.every(x => x.starter || x.id === 'hooktitle' || x.id === 'nametag');
    engcard.hidden = false; capBtn.hidden = false;
    engcard.innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">From the engine</h2>${m.term ? `<span class="pill work">Trending: „${esc(m.term)}“</span>` : '<span class="pill">From the archive</span>'}</div>
      <p class="sub" style="margin:8px 0 10px">${esc(m.episode_title)} · <a href="#" class="catc" data-open="https://www.youtube.com/watch?v=${esc(m.video_id)}&t=${Math.floor(m.start_seconds)}s">▶ ${hms(m.start_seconds)} on YouTube</a></p>
      ${P.wordcheck?.lost ? (P.wordcheck.lost.length
        ? `<div class="quality warn"><b>⚠️ Word check</b> The pause cut may have taken out: ${P.wordcheck.lost.map(x => `„${esc(x.text)}“ at ${x.at.toFixed(1)} s`).join(', ')}. Listen there, and tell Claude if a word is missing.</div>`
        : `<div class="quality ok"><b>✓ Word check</b> All ${P.wordcheck.cuts} pause cuts are silence or “äh”${P.wordcheck.removed?.length ? ' or a stumble taken out on purpose' : ''}: no spoken word was lost.</div>`) : ''}
      <div class="cutpick" style="margin:0 0 12px"><div class="sub" style="font-size:12px;margin:0 0 6px">Cut out besides pauses · click to cut again (the graphics move along)</div>
        <div class="row" style="flex-wrap:wrap;gap:6px">${[['filler', '“äh” only'], ['repeats', 'Repeats'], ['all', 'All stumbles']].map(([k, t]) => `<button class="btn small cutopt${(P.cutMode || 'filler') === k ? ' primary' : ''}" data-cut="${k}" title="${esc({ filler: 'Only “äh”, “ähm” and pauses (how every clip was cut until 23 Oct)', repeats: 'Also words said twice by mistake: “ich ich ich wollte” → “ich wollte”', all: 'Also broken-off sentence starts and meaningless “also”, “ne?”, “so”, “ja” (Claude marks them; never numbers, names or statements)' }[k])}">${t}</button>`).join('')}</div>
        ${P.wordcheck?.removed?.length ? `<p class="sub" style="font-size:12px;margin:6px 0 0">Taken out: ${P.wordcheck.removed.map(w => `<s>${esc(w)}</s>`).join(' ')}</p>` : ''}</div>
      <label class="row voicetoggle" style="gap:8px;align-items:center;margin:0 0 12px;font-size:14px;cursor:pointer" title="For a guest on a headphone or laptop microphone: the guest's voice gets clearer and less robotic (a voice model on this Mac). Mark's microphone stays as it is. Switching cuts the clip again (about two minutes); the graphics stay where they are."><input type="checkbox" id="voiceon" ${P.voiceEnhance ? 'checked' : ''}> 🎙 Voice enhancer <span style="font-size:12px;color:var(--muted)">(guest's voice only · cuts again)</span></label>
      <div id="facecheck">${faceCheckHTML(P.facecheck)}</div>
      ${hookOpts().length > 1 ? `<div class="hookpick" style="margin:0 0 12px"><div class="sub" style="font-size:12px;margin:0 0 6px">Hook (tested on ${P.hook?.audience?.startsWith('fans') ? esc(P.hook.audience.replace('fans:', 'fans of')) : 'viewers without sports knowledge'}) · click to use</div><div class="row" style="flex-wrap:wrap;gap:6px">${hookOpts().map((o, i) => `<button class="btn small hookopt" data-h="${i}">${esc(o.text)}</button>`).join('')}</div></div>` : ''}
      <label class="row sfxtoggle" style="gap:8px;align-items:center;margin:0 0 12px;font-size:14px;cursor:pointer"><input type="checkbox" id="sfxon" ${P.sfx?.on ? 'checked' : ''}> 🔊 Sound effects on the graphics <span style="font-size:12px;color:var(--muted)">(preview and rendered video)</span></label>
      <div class="row sfxlevel" style="flex-wrap:wrap;gap:6px;align-items:center;margin:-4px 0 12px 26px"${P.sfx?.on ? '' : ' hidden'}><span class="sub" style="font-size:12px;margin:0 4px 0 0">How many</span>${[['few', 'Few'], ['normal', 'Normal'], ['many', 'Many']].map(([k, t]) => `<button class="btn small sfxlvl${(P.sfx?.level || 'few') === k ? ' primary' : ''}" data-lvl="${k}" title="${esc({ few: 'Every graphic comes in with a sound, plus at most one more on its biggest moment', normal: 'Up to two sounds inside each graphic', many: 'Every sound the graphics ask for' }[k])}">${t}</button>`).join('')}<span class="sub" id="sfxmood" style="font-size:12px;margin:0 0 0 8px"></span></div>
      ${starterOnly ? `<div class="row"><button class="btn small accent" data-e="graphics" title="Claude plans motion graphics for this clip (uses more Claude). The hook title and name tag stay.">✦ Add motion graphics</button></div>` : ''}`;
    // the hook: the three tested options (tools/clipalert/hooktext.py); one click puts another on the clip
    const markHook = () => { const cur = moments.find(x => x.id === 'hooktitle')?.content?.text; engcard.querySelectorAll('.hookopt').forEach(b => b.classList.toggle('primary', hookOpts()[+b.dataset.h]?.text === cur)); };
    engcard.querySelectorAll('.hookopt').forEach(b => b.onclick = () => {
      const o = hookOpts()[+b.dataset.h], m = moments.find(x => x.id === 'hooktitle');
      if (!o || !m) return toast('This clip has no hook title');
      m.content = { ...m.content, text: o.text, key: o.key || '' };
      save(); drawMoments(); markHook(); toast('Hook changed');
    });
    markHook();
    // the cut switch: what goes besides pauses; cutting again takes a minute or two ("All stumbles" asks Claude)
    engcard.querySelectorAll('.cutopt').forEach(b => b.onclick = async () => {
      if ((P.cutMode || 'filler') === b.dataset.cut) return;
      engcard.querySelectorAll('.cutopt').forEach(x => x.disabled = true);
      b.innerHTML = '<span class="spin"></span> Cutting…';
      try { await api(`/projects/${id}/cut`, { method: 'PUT', body: { mode: b.dataset.cut } }); toast('Cutting again: the clip reloads when it’s done'); route(); }
      catch (err) { toast(err.message); route(); }
    });
    // the voice enhancer (Ben 2026-11-05: a guest on AirPods sounded robotic): cutting again with or without it
    engcard.querySelector('#voiceon').onchange = async e => {
      e.target.disabled = true;
      try { await api(`/projects/${id}/voice`, { method: 'PUT', body: { on: e.target.checked } }); toast(e.target.checked ? 'Voice enhancer on: cutting again, the clip reloads when it’s done' : 'Voice enhancer off: cutting again with the original sound'); route(); }
      catch (err) { toast(err.message); route(); }
    };
    engcard.querySelector('#sfxon').onchange = e => api(`/projects/${id}/sfx`, { method: 'PUT', body: { on: e.target.checked } })
      .then(() => { toast(e.target.checked ? 'Sound effects on: you hear them in the preview, and they’re mixed in at the next render' : 'Sound effects off'); engcard.querySelector('.sfxlevel').hidden = !e.target.checked; loadSfx(); }).catch(x => toast(x.message));
    // how many sounds (Ben 2026-10-24): few is the default, the graphic's biggest moment only
    engcard.querySelectorAll('.sfxlvl').forEach(b => b.onclick = async () => {
      engcard.querySelectorAll('.sfxlvl').forEach(x => x.classList.toggle('primary', x === b));
      const moodEl = document.getElementById('sfxmood'); if (moodEl) moodEl.innerHTML = '<span class="spin"></span> picking the sounds…';
      try { await api(`/projects/${id}/sfx`, { method: 'PUT', body: { level: b.dataset.lvl } }); await loadSfx(); } catch (err) { toast(err.message); }
    });
    engcard.addEventListener('click', async e => {
      const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); return openLink(o.dataset.open); }
      const b = e.target.closest('[data-e]'); if (!b) return;
      if (b.dataset.e === 'graphics') {
        b.disabled = true; b.innerHTML = '<span class="spin"></span> Starting…';
        try { await api(`/projects/${id}/replan`, { method: 'POST', body: { note: '' } }); route(); } catch (err) { toast(err.message); b.disabled = false; b.textContent = '✦ Add motion graphics'; }
      }
    });
  }
  let capArmed = false;
  async function openCapcut(justRendered = false) {
    capBtn.disabled = true; const label = capBtn.textContent; capBtn.innerHTML = '<span class="spin"></span> Writing the CapCut project…';
    clearTimeout(saveT);
    try {
      await api(`/projects/${id}/plan`, { method: 'PUT', body: { moments, style } });
      const r = await fetch(`/api/projects/${id}/capcut`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quit: capArmed }) });
      const j = await r.json().catch(() => ({}));
      capArmed = false;
      if (j.needRender && justRendered === true) throw new Error('The render finished, but the graphics still don’t match the plan. Please tell Claude.');
      if (j.needRender) { toast('Rendering the graphics first, then CapCut opens'); afterRender = () => openCapcut(true); capBtn.textContent = 'Open in CapCut'; capBtn.disabled = false; return rbtn.click(); }
      if (j.capcutOpen) { capArmed = true; capBtn.disabled = false; capBtn.textContent = 'CapCut is open: quit it and continue'; return toast('CapCut has to close for a moment. Click again (it keeps your other projects).'); }
      if (!r.ok) throw new Error(j.error || r.statusText);
      toast(`In CapCut now: “${j.name}”`); capBtn.textContent = 'Open in CapCut';
    } catch (e) { toast(e.message); capBtn.textContent = label; }
    capBtn.disabled = false;
  }
  capBtn.onclick = () => openCapcut();
  // the render's own proof that the export kept Ben's quality (see composite in lib/render.mjs)
  function qualityLine(Q) {
    if (!Q) return '';
    const okAt = Q.okAt ?? 45;
    const ok = Q.size && Q.fps && Q.colour && Q.length && Q.psnr >= okAt;
    const pic = Q.psnr == null ? 'every frame has a graphic, nothing to compare' : Q.psnr >= 50 ? `visually identical to your original (${Q.psnr} dB)` : Q.psnr >= okAt ? `no visible difference (${Q.psnr} dB)` : `⚠️ lower than your original (${Q.psnr} dB)`;
    const snd = Q.audio === 'copied' ? 'sound copied 1:1' : Q.audio === 'encoded' ? 'sound re-encoded at 320 kbps' : 'no sound';
    const fmt = [Q.size ? '' : 'size', Q.fps ? '' : 'frame rate', Q.colour ? '' : 'colours', Q.length ? '' : 'length'].filter(Boolean);
    return `<div class="quality ${ok ? 'ok' : 'warn'}"><b>${ok ? '✓ Quality check passed' : '⚠️ Quality check'}</b> Parts without graphics: ${pic} · ${snd} · ${esc(Q.spec)}${fmt.length ? ` · ⚠️ differs from the original: ${fmt.join(', ')}` : ', same as the original'}</div>`;
  }
  function showResults(q) {
    const box = page.querySelector('#results');
    if (!q.final) { box.innerHTML = ''; return; }
    box.innerHTML = '';
    const r = h(`<div class="card panel results"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h2 style="margin:0">Rendered</h2><button class="btn small primary" data-p="final.mp4">Show final video in Finder</button></div>
      ${qualityLine(q.quality)}
      <div class="resgrid"><video controls playsinline src="/projects/${id}/final.mp4?v=${q.final}"></video>
      <div><b>Clips for CapCut</b><p class="sub" style="margin:2px 0 0;font-size:13px">.mov is transparent (ProRes 4444) · Watch shows the moment over the clip</p>
      <div class="clips">${q.clips.filter(c => c.endsWith('.mov')).map(c => `<div><b>${esc(c.replace('.mov', ''))}</b><button class="btn small" data-w="/projects/${id}/clips/${c.replace('.mov', '.mp4')}">Watch</button><button class="btn small" data-p="clips/${c}">Show</button></div>`).join('')}</div></div></div></div>`);
    r.querySelectorAll('[data-p]').forEach(b => b.onclick = () => api(`/projects/${id}/reveal`, { method: 'POST', body: { path: b.dataset.p } }));
    const rv = r.querySelector('video');
    r.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { rv.src = b.dataset.w; rv.play(); });
    box.appendChild(r);
  }
  // ---- posting kit: Creator Search Insights in, caption + hashtags + comment + cover out (lib/posting.mjs)
  let post = P.post, shots = P.insights || [], kitBusy = !!P.postBusy, kitTimer = null;
  // written on its own after planning: wait for it
  const waitPost = async () => {
    clearTimeout(kitTimer);
    if (!alive()) return;
    const q = await api(`/projects/${id}`).catch(() => null);
    if (q && !q.postBusy) { kitBusy = false; post = q.post; drawPost(); return; }
    kitTimer = setTimeout(waitPost, 4000);
  };
  // copies through the Mac (pbcopy on the local server); the browser clipboard only as a fallback.
  // Says so when it didn't work instead of claiming success.
  const copyText = async (text, btn) => {
    let ok = await api('/clipboard', { method: 'POST', body: { text } }).then(() => true, () => false);
    if (!ok) ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
    const was = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.textContent = ok ? '✓ Copied' : 'Couldn’t copy: select the text and press ⌘C';
    setTimeout(() => { btn.textContent = was; }, ok ? 1400 : 4000);
  };
  const tagsText = () => (post?.hashtags || []).map(t => '#' + t).join(' ');
  function drawPost() {
    const box = page.querySelector('#postkit');
    box.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:6px"><h2 style="margin:0">Posting kit</h2><span class="sub" style="margin:0">So TikTok search finds this clip</span></div>
      <p class="sub" style="margin:0 0 12px">Written for you once the clip is ready: Claude checks what people type into TikTok’s search (German suggestions, the Clip Alert terms) and aims the caption and cover at it.</p>
      ${kitBusy ? `<div class="kitwait">Claude is writing the caption and cover… (about 30–60 s)</div>` : ''}
      <details class="kitmore" ${shots.length ? 'open' : ''}><summary>Optional: add Creator Search Insights</summary>
        <p class="sub" style="margin:8px 0 10px">In TikTok, search “Creator Search Insights”, look up the guest or topic and screenshot the list (<b>Content gap</b> terms are gold). Then click Write again.</p>
        <label class="kitdrop"><input type="file" accept="image/*" multiple hidden><span>Drop screenshots here or click to choose</span></label>
        <div class="kitshots">${shots.map(f => `<div style="background-image:url(/projects/${id}/insights/${encodeURIComponent(f)})"><button data-del="${esc(f)}" title="Remove">×</button></div>`).join('')}</div>
        <textarea class="field" id="kterms" rows="2" placeholder="…or paste search terms">${esc(post?.terms || '')}</textarea>
      </details>
      ${kitBusy ? '' : `<div class="row" style="margin-top:10px"><button class="btn ${post ? '' : 'accent'}" id="kwrite">${post ? '✦ Write again' : '✦ Write caption & cover'}</button></div>`}
      ${post ? `<div class="kitgrid">
        <div>
          <div class="kphrase">Aiming for <b>${esc(post.phrase)}</b></div>
          <p class="sub" style="margin:2px 0 0">${esc(post.why)}${post.alternates?.length ? ` · Also covers: ${post.alternates.map(esc).join(' · ')}` : ''}</p>
          ${post.suggestions?.length ? `<p class="sub" style="margin:6px 0 0;font-size:13px">TikTok search suggests: ${post.suggestions.slice(0, 8).map(esc).join(' · ')}</p>` : ''}
          <label class="klabel">Caption<textarea class="field" id="kcap" rows="9">${esc(post.caption)}</textarea></label>
          <label class="klabel">Hashtags<input class="field" id="ktags" value="${esc(tagsText())}"></label>
          <div class="row" style="margin-top:8px"><button class="btn small primary" id="kcopy">Copy caption + hashtags</button></div>
          <label class="klabel">Comment to pin<textarea class="field" id="kcom" rows="3">${esc(post.comment)}</textarea></label>
          <div class="row" style="margin-top:8px"><button class="btn small" id="kcopyc">Copy comment</button></div>
        </div>
        <div class="kcover">
          <img src="/projects/${id}/cover.png?v=${post.coverAt || post.made}" alt="Cover">
          <label class="klabel">Cover title<input class="field" id="ktitle" value="${esc(post.cover?.title || '')}"></label>
          <label class="klabel">Small line<input class="field" id="ksub" value="${esc(post.cover?.sub || '')}"></label>
          <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px"><button class="btn small" id="kframe" title="Pause the player on the frame you want first">Use player frame</button><button class="btn small" id="kupd">Update cover</button><button class="btn small primary" id="ksave">Show in Finder</button></div>
        </div></div>` : ''}`;
    const $k = s => box.querySelector(s);
    const upload = async files => {
      for (const f of files) { try { shots = (await api(`/projects/${id}/insights?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f, headers: {} })).insights; } catch (e) { toast(e.message); } }
      drawPost();
    };
    $k('.kitdrop input').onchange = e => upload([...e.target.files]);
    const drop = $k('.kitdrop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))); };
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async e => { e.preventDefault(); shots = (await api(`/projects/${id}/insights/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' })).insights; drawPost(); });
    if (kitBusy) { kitTimer = setTimeout(waitPost, 4000); }
    $k('#kwrite') && ($k('#kwrite').onclick = async () => {
      kitBusy = true; const terms = $k('#kterms').value; drawPost();
      try { post = await api(`/projects/${id}/post`, { method: 'POST', body: { terms } }); } catch (e) { toast(e.message); }
      kitBusy = false; if (alive()) drawPost();
    });
    if (!post) return;
    const save = async (extra = {}) => {
      const body = { caption: $k('#kcap').value, comment: $k('#kcom').value, hashtags: $k('#ktags').value.split(/[\s,]+/).map(t => t.replace(/^#/, '')).filter(Boolean), ...extra };
      try { post = await api(`/projects/${id}/post`, { method: 'PUT', body }); } catch (e) { toast(e.message); }
      return post;
    };
    ['#kcap', '#kcom', '#ktags'].forEach(sel => $k(sel).onchange = () => save());
    // copy what is in the fields right now (saving runs alongside)
    $k('#kcopy').onclick = e => { const tags = $k('#ktags').value.split(/[\s,]+/).map(t => t.replace(/^#/, '')).filter(Boolean).map(t => '#' + t).join(' '); copyText(`${$k('#kcap').value}\n\n${tags}`, e.target); save(); };
    $k('#kcopyc').onclick = e => copyText($k('#kcom').value, e.target);
    const cover = async t => {
      const b = $k('#kupd'); b.disabled = true; b.textContent = 'Making cover…';
      await save({ cover: { title: $k('#ktitle').value, sub: $k('#ksub').value, t: t ?? post.cover?.t } });
      if (alive()) drawPost();
    };
    $k('#kupd').onclick = () => cover();
    $k('#kframe').onclick = () => cover(+video.currentTime.toFixed(2));
    $k('#ksave').onclick = () => api(`/projects/${id}/reveal`, { method: 'POST', body: { path: 'cover.png' } });
  }
  drawPost();
  drawMoments();
  showResults(P);
  if (P.status === 'rendering') poll();
  pollPreviews(); pollProgress();
  if (moments.length && moments.every(m => !m.alternatives?.length)) askAlts(null);
  const prevStop = stopView;
  stopView = () => { prevStop(); cancelAnimationFrame(raf); removeEventListener('keydown', onKey); removeEventListener('keydown', onEsc); clearTimeout(pvTimer); bar.remove(); video.pause(); };
}

// ---------------- Clip Alert: TikTok search terms -> the best BTA moments to cut as clips ----------------
const clock = t => { t = Math.floor(t); const hh = Math.floor(t / 3600), mm = Math.floor(t % 3600 / 60), ss = String(t % 60).padStart(2, '0'); return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`; };
// a hook sentence as a title: cut at a word, with …
const short = (t, n = 60) => { t = String(t || ''); if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, c.lastIndexOf(' ') > 30 ? c.lastIndexOf(' ') : n).replace(/[,;:–-]$/, '') + ' …'; };
const hms = t => clock(t); // for views that have their own `clock` (the project page's player clock)
const ytLink = m => `https://www.youtube.com/watch?v=${m.video_id}&t=${Math.floor(m.start_seconds)}s`;
const runLabel = r => { const d = new Date(r.started); return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${r.alerts} of ${r.terms} with a clip`; };

async function alertsView(host) {
  const page = h(`<div class="capage">
    <div class="cagrid">
      <div class="card panel caterms">
        <h2>Search terms</h2>
        <textarea class="field" id="caTerms" rows="7" spellcheck="false" placeholder="One search term per line"></textarea>
        <p class="cahint">One per line, up to 20. For now these are placeholders; later they come from TikTok Creator Search Insights.</p>
        <div class="row"><button class="btn accent" id="caRun">Run</button><span class="cacost" id="caCost"></span></div>
        <div id="caProg"></div>
      </div>
      <div class="caresults">
        <div class="row cabar"><select class="field" id="caRuns"></select><button class="btn small" id="caSave" title="All moments of this run as one file in Downloads">Save to Downloads</button></div>
        <div id="caOut"></div>
      </div>
    </div></div>`);
  host.appendChild(page);
  const $ = sel => page.querySelector(sel);
  const ta = $('#caTerms'), runBtn = $('#caRun'), runsSel = $('#caRuns'), out = $('#caOut'), prog = $('#caProg');
  let alive = true, timer = null, armed = false, costPerTerm = 0.1, shownRun = null;
  const stop = () => { alive = false; clearTimeout(timer); };
  const terms = () => ta.value.split('\n').map(t => t.trim()).filter(Boolean);
  const cost = () => terms().length * costPerTerm;
  const showCost = () => { armed = false; runBtn.textContent = 'Run'; $('#caCost').textContent = terms().length ? `${terms().length} term${terms().length > 1 ? 's' : ''} · about ${Math.ceil(terms().length / 4) * 75 + 20} s · ≈ $${cost().toFixed(2)} at API prices, runs on your Claude plan` : ''; };
  const saveTerms = () => api('/clipalert/terms', { method: 'PUT', body: { terms: terms() } }).catch(e => toast(e.message));
  ta.oninput = showCost; ta.onblur = saveTerms;

  // links open in the browser (the app window can't open new ones)
  page.addEventListener('click', async e => {
    const a = e.target.closest('[data-open]');
    if (a) { e.preventDefault(); openLink(a.dataset.open); }
    const mk = e.target.closest('[data-make]');
    if (mk) makeClipFrom(mk.dataset.make, mk, shownRun);
  });

  const draw = r => {
    shownRun = r?.id || null;
    if (!r) { out.innerHTML = `<div class="card panel empty">No runs yet. Add search terms and press Run.</div>`; return; }
    out.innerHTML = '';
    for (const t of r.terms) {
      if (!t.moments?.length) {
        out.appendChild(h(`<div class="card panel caterm canone"><div class="row"><h2>„${esc(t.term)}“</h2><span class="pill ${t.error ? 'error' : ''}">${t.error ? 'Didn’t work' : 'No clip'}</span></div>
          <p class="sub" style="margin:0">${t.error ? esc(t.error) : `No moment that clearly answers this search (score 7 or higher) in ${r.episodes} episodes. ${t.chunks_found || 0} passages matched the keywords.`}</p></div>`));
        continue;
      }
      const picks = t.moments.map((m, i) => `<li class="capick">
          <div class="row" style="justify-content:space-between"><span class="tag" style="--c:${i ? 'var(--muted)' : 'var(--accent)'}">${i ? 'Alternative' : 'Best pick'}</span><span class="cascore">${m.score}<small>/10</small></span></div>
          <b>${esc(m.episode_title)}</b>
          <div><a href="#" class="catc" data-open="${esc(ytLink(m))}">▶ ${clock(m.start_seconds)}–${clock(m.end_seconds)}</a><span class="sub" style="margin:0"> · ${Math.round(m.end_seconds - m.start_seconds)} s</span></div>
          <blockquote>„${esc(m.hook_line)}“</blockquote>
          <p class="sub" style="margin:0">${esc(m.why)}</p>
          <div class="cacap"><span class="tag" style="--c:var(--muted)">Caption draft</span><p>${esc(m.caption)}</p><p class="cahash">${m.hashtags.map(esc).join(' ')}</p></div>
          <button class="btn small accent" data-make="${esc(m.video_id + '@' + Math.round(m.start_seconds))}">Make clip</button></li>`).join('');
      out.appendChild(h(`<div class="card panel caterm">
        <div class="row"><h2>„${esc(t.term)}“</h2><span class="pill ready">${t.moments.length} moment${t.moments.length > 1 ? 's' : ''}</span></div>
        <ol class="capicks">${picks}</ol>
        <details><summary>Keywords Claude searched for</summary><p class="sub" style="margin:8px 0 0">${t.keywords.map(esc).join(' · ')}</p></details></div>`));
    }
  };
  const loadRun = async id => draw(id ? await api(`/clipalert/runs/${id}`).catch(e => (toast(e.message), null)) : null);

  const poll = async (first = false) => {
    if (!alive) return;
    const s = await api('/clipalert').catch(() => null);
    if (!s || !alive) return;
    if (first) { ta.value = s.terms.join('\n'); costPerTerm = s.costPerTerm; showCost(); }
    runsSel.innerHTML = s.runs.length ? s.runs.map(r => `<option value="${r.id}">${esc(runLabel(r))}</option>`).join('') : '<option value="">No runs yet</option>';
    $('#caSave').disabled = !s.runs.length;
    runBtn.disabled = s.running; ta.disabled = s.running;
    prog.innerHTML = s.running && s.progress ? `<div class="caprog">${progressHTML(s.progress)}${s.log?.length ? `<p class="calog">${esc(s.log[s.log.length - 1])}</p>` : ''}</div>`
      : s.error ? `<div class="caprog caerr"><b>The run stopped.</b> ${esc(s.error)}</div>` : '';
    const latest = s.runs[0]?.id || null;
    if (first || (!s.running && latest && latest !== shownRun && s.run === latest)) { runsSel.value = latest || ''; await loadRun(latest); }
    else if (shownRun) runsSel.value = shownRun;
    if (s.running) timer = setTimeout(poll, 1500);
  };
  runsSel.onchange = () => loadRun(runsSel.value);
  $('#caSave').onclick = async () => { if (!shownRun) return; const r = await api(`/clipalert/runs/${shownRun}/save`, { method: 'POST' }).catch(e => (toast(e.message), null)); if (r) toast('Saved to Downloads'); };
  runBtn.onclick = async () => {
    if (!terms().length) return toast('Add at least one search term');
    // no confirm() in the Mac app's window: a second click confirms a big run
    if (cost() > 2 && !armed) { armed = true; runBtn.textContent = `Run anyway (≈ $${cost().toFixed(2)})`; return; }
    await saveTerms();
    try { await api('/clipalert/run', { method: 'POST' }); } catch (e) { return toast(e.message); }
    showCost(); clearTimeout(timer); poll();
  };
  poll(true);
  return stop;
}

// ---------------- Today: the engine says which clip to make (lib/engine.mjs) ----------------
async function makeClipFrom(key, btn, run = null) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Starting…'; }
  try { const r = await api('/engine/make', { method: 'POST', body: { key, run } }); location.hash = `#/p/${r.id}`; }
  catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = 'Make clip'; } }
}
const PHASE_LABEL = { episodes: 'Checking for new episodes', whisper: 'Transcribing episodes without captions', index: 'Building the search index', mine: 'Claude reads new episodes for clip moments', shorts: 'Checking BTA’s published Shorts' };
const sourceChip = m => m.source === 'search' ? `<span class="pill work">Trending: „${esc(m.term)}“</span>` : '<span class="pill">From the archive</span>';
const projChip = p => !p ? '' : p.status === 'done' ? '<span class="pill ready">Rendered</span>' : p.status === 'ready' ? '<span class="pill ready">Ready to edit</span>' : p.status === 'error' ? '<span class="pill error">Didn’t work</span>' : `<span class="pill work"><i class="dot"></i>${esc(p.step || 'Preparing')}</span>`;

async function todayView() {
  crumbs.innerHTML = '<b>Today</b>';
  app.innerHTML = '';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const page = h(`<div class="tdpage">
    <div class="libhead"><div><h1>Today</h1><p class="sub" style="margin:0">${today}. One clip a day: the engine picks the strongest moments from every BTA episode; trending search terms come first.</p></div><div id="tdArch" class="tdarch"></div></div>
    <section class="card panel tdweek" id="tdWeek"></section>
    <section class="card panel tdnow" id="tdNow"></section>
    <section class="card panel" id="tdEp"></section>
    <section><h2>Today’s clips</h2><div id="tdPicks" class="tdpicks"></div></section>
    <section id="tdMadeBox" hidden><h2>Made recently</h2><div id="tdMade" class="tdmade"></div></section>
    <section><h2>Search terms</h2><p class="sub" style="margin:-6px 0 14px">What people search on TikTok right now. Moments found here rank first in today’s clips.</p><div id="tdSearch"></div></section>
    <section><div class="row" style="justify-content:space-between"><h2 style="margin:0">More moments</h2><span class="sub" style="margin:0" id="tdMoreN"></span></div><div id="tdMore" class="tdmore"></div></section>
  </div>`);
  app.appendChild(page);
  const $ = s => page.querySelector(s);
  let alive = true, timer = null, showAll = false;
  const stopSearch = await alertsView($('#tdSearch'));
  stopView = () => { alive = false; clearTimeout(timer); stopSearch(); };

  // guest of the week (Ben, 2026-11-01: "Ich entscheide pro Woche"): for 7 days the morning's first clip is this guest
  const drawWeek = d => {
    const el = $('#tdWeek'), c = d.current;
    el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:start"><div><h2 style="margin:0 0 4px">Guest of the week</h2>
      <p class="sub" style="margin:0">One guest for 7 days: every morning the first clip is that guest’s next strongest moment (Hotel Matze’s pattern; Beate Wagner’s week gave 4 clips of 7–23K views).</p></div>
      ${c ? '<button class="btn small ghost" id="wkEnd">End the week</button>' : ''}</div>
      ${c ? `<div class="tdwkcur"><b>${esc(c.guest)}</b><span class="sub" style="margin:0">since ${esc(whenLabel(c.set))}${c.next ? ` · next (part ${c.part}): ${esc(c.next)}` : ' · no strong moment left'}</span></div>` : ''}
      ${d.suggestions.length ? `<p class="sub" style="margin:12px 0 8px">${c ? 'Next week, the engine suggests:' : 'The engine suggests (most strong moments still open):'}</p>
      <div class="tdwks">${d.suggestions.map(g => `<div class="tdwk"><b>${esc(g.guest)}</b><span class="sub" style="margin:0">${esc(g.role)}</span>
        <span class="sub" style="margin:0">${g.open} open moments · ⌀ ${g.strength}/10</span><ul>${g.best.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
        <button class="btn small ${c ? '' : 'accent'}" data-week="${esc(g.guest)}" data-vid="${esc(g.video_id)}">${c ? 'Make this the week' : 'Pick for this week'}</button></div>`).join('')}</div>` : ''}`;
    el.querySelectorAll('[data-week]').forEach(b => { b.onclick = async () => drawWeek(await api('/engine/week', { method: 'POST', body: { guest: b.dataset.week, video_id: b.dataset.vid } }).catch(e => (toast(e.message), d))); });
    el.querySelector('#wkEnd')?.addEventListener('click', async () => drawWeek(await api('/engine/week', { method: 'POST', body: { guest: null } }).catch(e => (toast(e.message), d))));
  };
  api('/engine/week').then(drawWeek).catch(() => {});

  const pickCard = m => `<div class="card panel tdpick">
      <div class="row" style="justify-content:space-between">${sourceChip(m)}<span class="cascore">${m.score}<small>/10</small></span></div>
      <h3>${esc(m.hook_title || short(m.hook_line, 60))}</h3>
      <p class="tdep">${esc(m.episode_title)}</p>
      <div><a href="#" class="catc" data-open="https://www.youtube.com/watch?v=${esc(m.video_id)}&t=${Math.floor(m.start_seconds)}s">▶ ${clock(m.start_seconds)}–${clock(m.end_seconds)}</a><span class="sub" style="margin:0"> · ${Math.round(m.end_seconds - m.start_seconds)} s</span></div>
      <blockquote>„${esc(m.hook_line)}“</blockquote>
      <p class="sub" style="margin:0">${esc(m.why)}</p>
      <div class="row tdbtns">${m.used ? `${projChip(m.project)}<a class="btn small primary" href="#/p/${esc(m.used.project)}">Open</a>`
        : `<button class="btn small accent" data-make="${esc(m.key)}">Make clip</button><button class="btn small ghost" data-skip="${esc(m.key)}">Skip</button>`}</div></div>`;

  // "+ New episode": a YouTube link into the archive right away (tools/clipalert/addepisode.py), then its 3 best moments
  // become today's clips, prepared like the morning's
  const EP_PHASES = { details: 'Checking the video', captions: 'Getting the captions', whisper: 'No captions on YouTube: Whisper transcribes the episode on this Mac (a few minutes)',
    index: 'Adding it to the search', mine: 'Claude is finding the best moments', names: 'Checking the names', clips: 'Preparing the clips' };
  const epCard = st => {
    if (st?.running) return `<div class="row"><span class="spin"></span><b>${esc(EP_PHASES[st.phase] || 'Working…')}</b></div>${st.log?.length ? `<p class="sub" style="margin:6px 0 0">${st.log.map(esc).join(' · ')}</p>` : ''}`;
    const last = st?.error ? `<div class="tdcheck warn">⚠️ ${esc(st.error)}</div>`
      : st?.done ? `<div class="tdcheck ok">✓ „${esc(st.done.title)}“ is in the archive: ${st.done.moments} moments${st.clips?.length ? `; today’s new clips: ${st.clips.map(c => `„${esc(c)}“`).join(', ')}` : ''}.</div>` : '';
    return `<div class="row" style="justify-content:space-between;align-items:flex-start;gap:16px"><div><h2 style="margin:0">New episode</h2><p class="sub" style="margin:4px 0 0">A brand-new BTA episode, right now instead of tomorrow morning: paste its YouTube link. The engine reads it and three clips from it join today’s clips.</p></div></div>
      <div class="row" style="margin-top:12px;gap:8px"><input class="field" id="epLink" placeholder="https://youtu.be/…" style="flex:1"><button class="btn accent" id="epAdd">+ Add episode</button></div>${last}`;
  };
  let epWasRunning = false;
  const epPoll = async () => {
    if (!alive) return;
    const st = await api('/engine/episode').catch(() => null);
    $('#tdEp').innerHTML = epCard(st);
    if (st?.running) { epWasRunning = true; return setTimeout(epPoll, 3000); }
    if (epWasRunning) { epWasRunning = false; load(); }
  };
  $('#tdEp').addEventListener('click', async e => {
    if (e.target.id !== 'epAdd') return;
    const link = $('#epLink').value.trim();
    if (!link) return toast('Paste the YouTube link of the episode');
    const r = await api('/engine/episode', { method: 'POST', body: { link } }).catch(x => (toast(x.message), null));
    if (r) epPoll();
  });
  epPoll();

  // "New clip now": one suggestion; Approve builds it (graphics plan from the library), Reject never shows it again
  let nowBusy = false;
  const nowCard = (sg, busy) => {
    if (busy) return `<div class="row"><span class="spin"></span><b>Claude is choosing the moment most likely to go viral…</b></div><p class="sub" style="margin:6px 0 0">Moments Lucas already posted as a YouTube Short are left out. About half a minute.</p>`;
    if (!sg) return `<div class="row" style="justify-content:space-between"><div><h2 style="margin:0">New clip now</h2><p class="sub" style="margin:4px 0 0">Want to post within the next hours? Claude picks the one moment most likely to go viral, and the app checks BTA’s YouTube Shorts.</p></div><button class="btn accent" data-now="suggest">✦ Find a clip now</button></div>`;
    const sh = sg.shorts || { hits: [], checked: 0, total: 0 };
    const check = sh.hits?.length
      ? `<div class="tdcheck warn">⚠️ ${sh.hits.some(x => x.verdict === 'used') ? 'Lucas already posted this as a Short' : 'Partly overlaps a Short Lucas posted (another cut of the same story?)'}: ${sh.hits.map(x => `<a href="#" data-open="${esc(x.url)}">${esc(x.title)}</a> (${Math.round(x.share * 100)} % of its words)`).join(', ')}</div>`
      : `<div class="tdcheck ok">✓ Not among BTA’s YouTube Shorts <span>(${sh.checked} of ${sh.total} checked so far)</span></div>`;
    return `<div class="row" style="justify-content:space-between"><span class="tag" style="--c:var(--accent)">New clip now</span><span class="cascore">${sg.score}<small>/10</small></span></div>
      <h3>${esc(sg.hook_title || short(sg.hook_line, 60))}</h3>
      <p class="tdep">${esc(sg.speaker || '')} · ${esc(sg.episode_title)}</p>
      <div><a href="#" class="catc" data-open="https://www.youtube.com/watch?v=${esc(sg.video_id)}&t=${Math.floor(sg.start_seconds)}s">▶ ${clock(sg.start_seconds)}–${clock(sg.end_seconds)} on YouTube</a></div>
      <blockquote>„${esc(sg.hook_line)}“</blockquote>
      <p style="margin:0"><b>Why it can go viral:</b> ${esc(sg.why_viral || sg.why)}</p>
      ${check}
      <p class="sub" style="margin:0">Check Instagram and TikTok yourself before you approve.</p>
      <div class="row tdbtns"><button class="btn accent" data-now="approve" data-key="${esc(sg.key)}">Approve: build this clip</button><button class="btn" data-now="reject" data-key="${esc(sg.key)}">Reject, show another</button></div>`;
  };
  const drawNow = (sg, busy) => { $('#tdNow').innerHTML = nowCard(sg, busy); };

  const draw = d => {
    if (!nowBusy) drawNow(d.suggestion, d.suggesting);
    const a = d.archive, r = d.refresh;
    $('#tdArch').innerHTML = `<span>${a.episodes} episodes · ${a.transcribed} transcribed · ${a.mined} read for moments</span>
      ${r.running ? `<span class="pill work"><i class="dot"></i>${esc(PHASE_LABEL[r.phase] || 'Updating')}${r.phase === 'mine' && r.mine.total ? ` ${r.mine.done}/${r.mine.total}` : ''}${r.phase === 'whisper' && r.whisper.total ? ` ${r.whisper.done}/${r.whisper.total}` : ''}</span>`
        : `<button class="btn small" id="tdRefresh" title="New episodes, missing transcripts, and up to 6 episodes Claude hasn’t read yet">Update archive</button>`}
      ${r.error ? `<span class="pill error" title="${esc(r.error)}">Last update didn’t finish</span>` : ''}`;
    const rb = $('#tdRefresh');
    if (rb) rb.onclick = async () => { await api('/engine/refresh', { method: 'POST', body: {} }).catch(e => toast(e.message)); load(); };
    $('#tdPicks').innerHTML = d.picks.length ? d.picks.map(pickCard).join('') : `<div class="card panel empty">No open moments. Click “Update archive” or add search terms.</div>`;
    $('#tdMadeBox').hidden = !d.made.length;
    $('#tdMade').innerHTML = d.made.map(m => `<a class="card tdrow" href="#/p/${esc(m.used.project)}"><b>${esc(m.hook_title || short(m.hook_line, 50))}</b><span class="sub" style="margin:0">${esc(m.episode_title.slice(0, 60))}</span>${projChip(m.project)}</a>`).join('');
    const pickKeys = new Set(d.picks.map(m => m.key));
    const more = d.moments.filter(m => !pickKeys.has(m.key));
    $('#tdMoreN').textContent = `${more.length} open${d.skipped ? ` · ${d.skipped} skipped` : ''}`;
    $('#tdMore').innerHTML = more.slice(0, showAll ? 80 : 12).map(m => `<div class="card tdrow">
        <span class="cascore">${m.score}</span>
        <div class="tdrowtxt"><b>${esc(m.hook_title || short(m.hook_line, 50))}</b><span class="sub" style="margin:0">${esc(m.speaker || '')} · ${esc(m.episode_title.slice(0, 70))}</span></div>
        <a href="#" class="catc" data-open="https://www.youtube.com/watch?v=${esc(m.video_id)}&t=${Math.floor(m.start_seconds)}s">▶ ${clock(m.start_seconds)}</a>
        ${m.source === 'search' ? `<span class="pill work">„${esc(m.term)}“</span>` : ''}
        <button class="btn small" data-make="${esc(m.key)}">Make clip</button><button class="btn small ghost" data-skip="${esc(m.key)}" title="Don’t suggest this again">Skip</button></div>`).join('')
      + (!showAll && more.length > 12 ? `<button class="btn small ghost" id="tdAll">Show ${Math.min(80, more.length) - 12} more</button>` : '');
    const all = $('#tdAll'); if (all) all.onclick = () => { showAll = true; draw(d); };
    return r.running || d.picks.some(m => m.project && !['ready', 'done', 'error'].includes(m.project.status)) || d.made.some(m => m.project && !['ready', 'done', 'error'].includes(m.project.status));
  };
  const load = async () => {
    clearTimeout(timer);
    const d = await api('/engine').catch(e => (toast(e.message), null));
    if (!alive || !d) return;
    if (draw(d)) timer = setTimeout(load, 2500);
  };
  page.addEventListener('click', async e => {
    if (e.target.closest('#tdSearch')) return; // the search section handles its own clicks
    const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); return openLink(o.dataset.open); }
    const mk = e.target.closest('[data-make]'); if (mk) return makeClipFrom(mk.dataset.make, mk);
    const nw = e.target.closest('[data-now]');
    if (nw && !nowBusy) {
      const act = nw.dataset.now, key = nw.dataset.key;
      if (act === 'approve') {
        nw.disabled = true; nw.innerHTML = '<span class="spin"></span> Starting…';
        try { const r = await api('/engine/approve', { method: 'POST', body: { key } }); location.hash = `#/p/${r.id}`; }
        catch (err) { toast(err.message); load(); }
        return;
      }
      nowBusy = true; drawNow(null, true);
      try { const r = await api(`/engine/${act === 'reject' ? 'reject' : 'suggest'}`, { method: 'POST', body: { key } }); nowBusy = false; drawNow(r.suggestion, false); if (act === 'reject' && !r.suggestion) toast('No more open moments right now'); }
      catch (err) { nowBusy = false; toast(err.message); load(); }
      return;
    }
    const sk = e.target.closest('[data-skip]'); if (sk) { await api('/engine/skip', { method: 'POST', body: { key: sk.dataset.skip } }).catch(err => toast(err.message)); toast('Skipped. It won’t come back'); load(); }
  });
  load();
}

await refreshLib();
route();
