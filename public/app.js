import { TEMPLATES, defaultsFor, registerLibrary, KINDS, BUILTIN, IMAGE_KINDS, imageFile } from '/shared/templates.mjs';
import { STYLES, DEFAULT_STYLE } from '/shared/styles.mjs';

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

// ---------------- routing ----------------
async function route() {
  stopView(); stopView = () => {};
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', location.hash.startsWith(a.getAttribute('href'))));
  if (location.hash.startsWith('#/library')) return libraryView();
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  if (m) return projectView(m[1]);
  return homeView();
}
const refreshLib = async () => registerLibrary(await api('/library').catch(() => []));
// <option>s grouped: basic templates, then the library by kind
function templateOptions(selected) {
  const groups = { Basic: [] };
  for (const [k, t] of Object.entries(TEMPLATES)) {
    const g = BUILTIN.has(k) ? 'Basic' : (KINDS[t.kind] || 'Library') + (t.status === 'draft' ? ' (draft)' : '');
    (groups[g] = groups[g] || []).push(`<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(t.label)} · ${t.type === 'cutaway' ? 'half / full' : t.type}</option>`);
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
    <p class="sub">Drop a finished podcast clip. It's transcribed and studied on this Mac, Claude plans sports and business graphics (and checks the facts), you review, then it renders.</p>
    <div class="home">
      <label class="drop" id="drop">
        <input type="file" accept="video/*" hidden>
        <div>
          <svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="10" width="44" height="36" rx="10"/><path d="M28 36V20M21 27l7-7 7 7"/></svg>
          <div class="big">Drop a BTA clip here</div>
          <div class="sub" style="margin:0 0 18px">The finished 9:16 clip with captions, MP4 or MOV</div>
          <span class="btn primary">Choose a file</span>
        </div>
      </label>
      <div><h2>Who and what</h2><div class="fields2" style="margin:0 0 22px"><label>Guest<input class="field" id="guest" placeholder="e.g. Sebastian Vollmer"></label><label>Topic (optional)<input class="field" id="topic" placeholder="e.g. Pünktlichkeit in der NFL"></label></div>
        <h2>Pick a look</h2><div class="styles" id="styles"></div></div>
    </div>
    <div class="recent"><h2>Recent</h2><div class="grid" id="recent"><div class="empty">Nothing yet.</div></div></div>
  </div>`);
  app.appendChild(page);
  const sl = page.querySelector('#styles');
  for (const [k, s] of Object.entries(STYLES)) {
    const b = h(`<button class="style ${k === chosenStyle ? 'sel' : ''}"><div class="sw" style="background:${s.bg};color:${s.ink}">Aa<i style="background:${s.accent}"></i></div><div><b>${esc(s.name)}</b><span>${esc(s.blurb)}</span></div></button>`);
    b.onclick = () => { chosenStyle = k; localStorage.setItem('bta-style', k); sl.querySelectorAll('.style').forEach(x => x.classList.toggle('sel', x === b)); };
    sl.appendChild(b);
  }
  const drop = page.querySelector('#drop'), input = drop.querySelector('input');
  const go = async file => {
    if (!file) return;
    drop.innerHTML = `<div><div class="spin" style="margin:0 auto 14px;width:28px;height:28px"></div><div class="big">Uploading…</div><div class="sub">${esc(file.name)}</div></div>`;
    const guest = page.querySelector('#guest').value.trim(), topic = page.querySelector('#topic').value.trim();
    const { id } = await api(`/upload?name=${encodeURIComponent(file.name)}&style=${chosenStyle}&guest=${encodeURIComponent(guest)}&topic=${encodeURIComponent(topic)}`, { method: 'POST', body: file, headers: {} });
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
    drawKinds(list);
    const grid = page.querySelector('#grid'); grid.innerHTML = '';
    for (const g of list.filter(g => libKind === 'all' || g.kind === libKind)) {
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
    const pr = h(`<div class="progress card panel"><h2 id="step">${esc(P.step || 'Working')}</h2><div class="bar"><i style="width:${(P.progress || 0) * 100}%"></i></div><p class="sub" style="margin:0">Transcription, face tracking and frame analysis run on this Mac. Claude's planning usually takes 1–3 minutes.</p></div>`);
    app.appendChild(pr);
    while (alive) {
      await new Promise(r => setTimeout(r, 1200));
      P = await api(`/projects/${id}`).catch(() => P);
      pr.querySelector('#step').textContent = P.step || 'Working';
      pr.querySelector('.bar i').style.width = (P.progress || 0) * 100 + '%';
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
  let moments = P.plan.moments.map(m => ({ ...m }));
  let style = P.style;
  const words = P.transcript?.words || [];
  app.innerHTML = '';
  const page = h(`<div class="review">
    <div class="player">
      <div class="screen"><video playsinline preload="auto" src="/projects/${id}/source.mp4"></video><iframe src="/engine/scene.html?project=${id}"></iframe></div>
      <div class="controls"><button class="play" title="Play / pause (space)"></button><span class="time"></span><div class="scrub"><div class="track"></div></div></div>
      <div class="legend"><span class="half">Half screen</span><span class="cutaway">Full screen</span><span class="overlay">Overlay</span><span class="split">Split</span></div>
    </div>
    <div class="right">
      <div id="results"></div>
      <div class="card panel">
        <div class="row" style="justify-content:space-between;margin-bottom:12px"><h2 style="margin:0">Look</h2><div class="row" id="stylepick"></div></div>
        <div class="fields2" style="margin:0 0 12px"><label>Guest<input class="field" id="pguest" value="${esc(P.guest || '')}"></label><label>Topic<input class="field" id="ptopic" value="${esc(P.topic || '')}"></label></div>
        <div class="row"><input class="field grow" id="note" placeholder="Note for Claude, e.g. “more stats, show his clubs”"><button class="btn" id="replan">Re-plan everything</button></div>
      </div>
      <div class="card panel"><h2>Transcript</h2><div class="transcript"></div></div>
      <div class="row" style="justify-content:space-between"><h2 style="margin:0" id="mcount"></h2>
        <div class="row"><select class="field" id="addtpl" style="width:auto"></select><button class="btn" id="add">Add at playhead</button></div></div>
      <div class="moments"></div>
    </div>
  </div>`);
  app.appendChild(page);
  const bar = h(`<div class="renderbar"><span id="rtext"></span><div class="bar" hidden><i></i></div><button class="btn accent" id="render">Render</button></div>`);
  app.appendChild(bar);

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

  // transcript
  words.forEach((w, i) => { const s = h(`<span>${esc(w.w)}</span>`); s.onclick = () => { video.currentTime = w.s + 0.01; }; s.dataset.i = i; tr.appendChild(s); tr.append(' '); });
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

  // saving (debounced)
  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      const r = await api(`/projects/${id}/plan`, { method: 'PUT', body: { moments, style } }).catch(e => (toast(e.message), null));
      // keep the same objects (the cards hold them); only take over what the server clamps or derives
      if (r) { const byId = new Map(r.moments.map(m => [m.id, m])); for (const m of moments) { const sv = byId.get(m.id); if (sv) Object.assign(m, { start: sv.start, end: sv.end, type: sv.type, place: sv.place }); } }
      paintTranscript(); drawScrub(); updateBar();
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
        ${file ? `<div class="credit">${v.page ? `<a data-r="src">${esc(v.credit || v.page)}</a>` : esc(v.credit || '')}</div>` : ''}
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
        const list = await api(`/projects/${id}/images/search?q=${encodeURIComponent($('q').value)}&kind=${$('kind').value}`);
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
          <select class="field" style="width:auto;height:32px;max-width:260px">${templateOptions(m.template)}</select>
          ${T.type === 'cutaway' ? `<span class="place">${[['bottom', 'Bottom half'], ['top', 'Top half'], ['full', 'Full']].map(([k, l]) => `<button data-place="${k}" class="${(m.place || 'full') === k ? 'on' : ''}">${l}</button>`).join('')}</span>` : ''}
          <span class="times"><input class="field" type="number" step="0.05" min="0" value="${m.start}"> → <input class="field" type="number" step="0.05" min="0" value="${m.end}"></span>
          <span style="flex:1"></span>
          <button class="btn small" data-a="play">▶ Preview</button>
          <button class="btn small ghost" data-a="del" title="Remove">✕</button>
        </div>
        <div class="body"></div>
        ${m.reason ? `<p class="reason">${esc(m.reason)}</p>` : ''}
        <div class="redo"><input class="field grow" placeholder="Tell Claude what to change, or describe a custom graphic"><button class="btn small" data-a="redo">Redo with Claude</button><button class="btn small" data-a="custom" title="Claude designs a brand-new motion graphic for this moment (a few minutes)">✦ Custom graphic</button></div>
        ${T.status === 'draft' ? `<div class="row" style="margin-top:10px"><span class="pill work">Custom draft</span><span class="sub" style="margin:0;font-size:13px">Like it? Keep it so Claude can use it in other videos.</span><button class="btn small" data-a="keep">Keep in library</button></div>` : ''}
      </div>`);
      const body = card.querySelector('.body');
      for (const [k, f] of Object.entries(T.fields)) body.appendChild(fieldEditor(m, k, f));
      const fb = factsBox(m); if (fb) card.querySelector('.body').after(fb);
      card.querySelectorAll('[data-place]').forEach(b => b.onclick = () => { m.place = b.dataset.place; m.type = m.place === 'full' ? 'cutaway' : 'half'; loaded = null; drawMoments(); save(); });
      card.querySelector('.check').onchange = e => { m.approved = e.target.checked; card.classList.toggle('off', !m.approved); save(); };
      card.querySelector('select').onchange = e => {
        const k = e.target.value, old = m.content;
        m.template = k; m.type = TEMPLATES[k].type === 'cutaway' ? ((m.place && m.place !== 'full') || m.type === 'half' ? 'half' : 'cutaway') : TEMPLATES[k].type;
        m.place = TEMPLATES[k].type !== 'cutaway' ? 'full' : m.type === 'half' ? (m.place === 'top' ? 'top' : 'bottom') : 'full';
        m.content = { ...defaultsFor(k) };
        // carry text over where it makes sense
        const firstText = old.text || old.title || old.caption || old.label || (old.lines || old.items || [])[0] || old.value || '';
        for (const [fk, f] of Object.entries(TEMPLATES[k].fields)) {
          if (old[fk] !== undefined && typeof old[fk] === typeof m.content[fk]) m.content[fk] = old[fk];
          else if (f.type === 'image') { const img = Object.values(old).find(x => x && typeof x === 'object' && !Array.isArray(x) && x.file && (x.kind || 'photo') === (f.kind || 'photo')); if (img) m.content[fk] = img; }
          else if (f.type === 'text' && !m.content[fk] && firstText && ['text', 'title', 'caption', 'label', 'value'].includes(fk)) m.content[fk] = firstText;
          else if (f.type === 'lines' && !m.content[fk].length && firstText) m.content[fk] = [firstText];
        }
        loaded = null; drawMoments(); save();
      };
      const [ts, te] = card.querySelectorAll('.times input');
      ts.onchange = () => { m.start = Math.max(0, +ts.value); loaded = null; save(); };
      te.onchange = () => { m.end = Math.min(P.duration, +te.value); loaded = null; save(); };
      card.querySelector('[data-a=play]').onclick = () => { video.currentTime = Math.max(0, m.start - 0.6); video.play(); };
      card.querySelector('[data-a=del]').onclick = () => { moments = moments.filter(x => x !== m); drawMoments(); save(); };
      card.querySelector('[data-a=redo]').onclick = async e => {
        const b = e.currentTarget, note = card.querySelector('.redo input').value;
        b.innerHTML = '<span class="spin"></span> Claude is on it'; b.disabled = true;
        try {
          const nm = await api(`/projects/${id}/redo`, { method: 'POST', body: { moment: m, note } });
          Object.assign(m, nm); loaded = null; drawMoments(); save(); toast('Updated');
        } catch (err) { toast(err.message); b.textContent = 'Redo with Claude'; b.disabled = false; }
      };
      card.querySelector('[data-a=custom]').onclick = e => customGraphic(m, card.querySelector('.redo input').value, e.currentTarget);
      card.querySelector('[data-a=keep]')?.addEventListener('click', async () => { await api(`/library/${m.template}/keep`, { method: 'POST' }); await refreshLib(); drawMoments(); toast('Saved to the library'); });
      if (building.has(m.id)) { const b = card.querySelector('[data-a=custom]'); b.innerHTML = '<span class="spin"></span> Designing…'; b.disabled = true; }
      list.appendChild(card);
    });
    paintTranscript(); drawScrub(); updateBar();
  }

  // custom graphic: Claude designs + checks a new one (minutes), then the moment switches to it
  const building = new Set();
  async function customGraphic(m, note, btn) {
    building.add(m.id); btn.innerHTML = '<span class="spin"></span> Designing…'; btn.disabled = true;
    toast('Claude is designing a custom graphic. It takes a few minutes, keep working meanwhile.');
    try {
      const job = await api(`/projects/${id}/custom`, { method: 'POST', body: { moment: m, note } });
      let j = job;
      while (j.status === 'queued' || j.status === 'building') { await new Promise(r => setTimeout(r, 4000)); j = (await api('/library/jobs')).find(x => x.id === job.id) || j; if (!alive()) return; }
      if (j.status !== 'done') throw new Error('The custom graphic failed: ' + (j.error || 'unknown error'));
      await refreshLib();
      const T = TEMPLATES[job.slug];
      Object.assign(m, { template: job.slug, type: T.type === 'cutaway' ? (m.place && m.place !== 'full' ? 'half' : 'cutaway') : T.type, content: { ...defaultsFor(job.slug), ...T.sample } });
      loaded = null; frame.contentWindow.postMessage({ type: 'reload-library' }, '*');
      toast('Custom graphic ready. Press play to preview');
    } catch (err) { toast(err.message); }
    building.delete(m.id); drawMoments(); save();
  }

  // scrub bar with coloured moments
  function drawScrub() {
    scrub.querySelectorAll('.seg').forEach(s => s.remove());
    for (const m of moments) if (m.approved) scrub.appendChild(h(`<div class="seg ${m.type}" style="left:${m.start / P.duration * 100}%;width:${(m.end - m.start) / P.duration * 100}%;background:var(--c)"></div>`));
  }
  const head = h('<div class="head"></div>'); scrub.appendChild(head);
  const seek = e => { const r = scrub.getBoundingClientRect(); video.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * P.duration; };
  scrub.onpointerdown = e => { seek(e); scrub.setPointerCapture(e.pointerId); scrub.onpointermove = seek; };
  scrub.onpointerup = () => { scrub.onpointermove = null; };
  playBtn.onclick = () => (video.paused ? video.play() : video.pause());
  video.onclick = playBtn.onclick;
  const onKey = e => { if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); playBtn.onclick(); } };
  addEventListener('keydown', onKey);

  // live preview: the scene iframe follows the video clock
  let loaded = null, sceneReady = false, lastActive = null;
  addEventListener('message', e => { if (e.data?.type === 'scene-ready') sceneReady = true; });
  let raf;
  const tick = () => {
    const t = video.currentTime;
    playBtn.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE;
    timeEl.textContent = `${fmt(t)} / ${fmt(P.duration)}`;
    head.style.left = (t / P.duration * 100) + '%';
    const m = moments.find(m => m.approved && t >= m.start - 0.4 && t <= m.end + 0.05);
    if (sceneReady && m) {
      const key = m.id + JSON.stringify(m) + style;
      if (loaded !== key) { loaded = key; frame.contentWindow.postMessage({ type: 'moment', moment: m, style }, '*'); }
      frame.contentWindow.postMessage({ type: 'time', t: t - m.start, playing: !video.paused }, '*');
    } else if (sceneReady) frame.contentWindow.postMessage({ type: 'time', t: -1 }, '*');
    const active = m && t >= m.start ? m.id : null;
    if (active !== lastActive) {
      lastActive = active;
      list.querySelectorAll('.moment').forEach(c => c.classList.toggle('active', c.dataset.id === active));
    }
    const wi = words.findIndex(w => t >= w.s && t < w.e);
    tr.querySelectorAll('span.now').forEach(s => s.classList.remove('now'));
    if (wi >= 0) tr.querySelector(`span[data-i="${wi}"]`)?.classList.add('now');
    raf = requestAnimationFrame(tick);
  };
  tick();

  // render bar + results
  const rtext = bar.querySelector('#rtext'), rbtn = bar.querySelector('#render'), rbar = bar.querySelector('.bar');
  function updateBar() {
    const n = moments.filter(m => m.approved).length, open = moments.filter(m => m.approved && m.facts?.length && !m.factsOk).length;
    if (P.status !== 'rendering') rtext.textContent = open ? `⚠️ Check the facts in ${open} moment${open === 1 ? '' : 's'} first` : `${n} moment${n === 1 ? '' : 's'} approved`;
    rbtn.disabled = !n || !!open || P.status === 'rendering';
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
        if (q.status !== 'rendering') { rbar.hidden = true; showResults(q); updateBar(); if (q.status === 'error') toast(q.error || 'Render failed'); else toast('Rendered'); return; }
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }
  const alive = () => document.body.contains(page);
  function showResults(q) {
    const box = page.querySelector('#results');
    if (!q.final) { box.innerHTML = ''; return; }
    box.innerHTML = '';
    const r = h(`<div class="card panel results"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h2 style="margin:0">Rendered</h2><button class="btn small primary" data-p="final.mp4">Show final video in Finder</button></div>
      <div class="resgrid"><video controls playsinline src="/projects/${id}/final.mp4?v=${q.final}"></video>
      <div><b>Clips for CapCut</b><p class="sub" style="margin:2px 0 0;font-size:13px">.mov is transparent (ProRes 4444) · Watch shows the moment over the clip</p>
      <div class="clips">${q.clips.filter(c => c.endsWith('.mov')).map(c => `<div><b>${esc(c.replace('.mov', ''))}</b><button class="btn small" data-w="/projects/${id}/clips/${c.replace('.mov', '.mp4')}">Watch</button><button class="btn small" data-p="clips/${c}">Show</button></div>`).join('')}</div></div></div></div>`);
    r.querySelectorAll('[data-p]').forEach(b => b.onclick = () => api(`/projects/${id}/reveal`, { method: 'POST', body: { path: b.dataset.p } }));
    const rv = r.querySelector('video');
    r.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { rv.src = b.dataset.w; rv.play(); });
    box.appendChild(r);
  }
  drawMoments();
  showResults(P);
  if (P.status === 'rendering') poll();
  const prevStop = stopView;
  stopView = () => { prevStop(); cancelAnimationFrame(raf); removeEventListener('keydown', onKey); bar.remove(); video.pause(); };
}

await refreshLib();
route();
