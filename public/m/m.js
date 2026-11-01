// The editor on Ben's iPhone (Ben, 2026-11-01: "nicht immer jeden Kommentar auf WhatsApp pasten"). The Mac's editor
// serves it; the phone reaches it through Tailscale (HTTPS, so copying and the share sheet work). Three things:
// answer comments (copy the reply, jump into TikTok), save finished clips and slideshows to Photos (the share sheet).
const app = document.getElementById('mApp'), title = document.getElementById('mTitle');
const api = async (path, opts = {}) => {
  const r = await fetch('/api' + path, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
const h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = msg => { document.querySelector('.toast')?.remove(); const el = h(`<div class="toast">${esc(msg)}</div>`); document.body.appendChild(el); setTimeout(() => el.remove(), 2600); };
const copy = async text => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };
const ago = sec => { const m = Math.round((Date.now() / 1000 - sec) / 60); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const num = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n);
const histHTML = c => c.followup && c.history?.length ? `<div class="cmhist">${c.history.map(m => `<p><b>${m.mine ? 'We' : '@' + esc(m.user)}</b> ${esc(m.text)}</p>`).join('')}</div>` : '';
const KIND = { question: 'Question', opinion: 'Opinion', praise: 'Praise', joke: 'Joke', critic: 'Criticism', hate: 'Hate', spam: 'Spam', sticker: 'Sticker', other: 'Other' };
// TikTok's own link scheme opens the video in the app (a web link stays in a browser sheet inside a home-screen app)
const tiktokApp = id => `snssdk1233://aweme/detail/${id}`;
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

let view = null;
async function route() {
  const tab = (location.hash.slice(1) || 'comments');
  document.querySelectorAll('.mtabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  title.textContent = { comments: 'Comments', clips: 'Clips', slides: 'Slides' }[tab] || 'Comments';
  view = { comments, clips, slides }[tab] || comments;
  app.innerHTML = '<div class="msg">Loading …</div>';
  try { await view(); } catch (e) { app.innerHTML = `<div class="msg">The Mac didn’t answer: ${esc(e.message)}.<br>Is the MacBook on and the editor open?</div>`; }
}
window.addEventListener('hashchange', route);
document.getElementById('mRefresh').onclick = async () => {
  if (view === comments) { await api('/comments', { method: 'POST' }).catch(() => {}); toast('Fetching new comments (1–3 min)'); pollComments(); }
  route();
};

// ---------------- comments ----------------
let pollT = null;
const pollComments = async () => {
  clearTimeout(pollT);
  const d = await api('/comments').catch(() => null);
  if (d?.running) { pollT = setTimeout(pollComments, 3000); return; }
  if (view === comments) route();
};
async function comments() {
  const d = await api('/comments');
  const open = d.posts.reduce((n, p) => n + (p.open || 0), 0);
  document.getElementById('mOpen').textContent = open || '';
  const onlyOpen = pref('bta-m-open', '1') === '1';
  app.innerHTML = `<div class="seg"><button data-open="1" class="${onlyOpen ? 'on' : ''}">Open (${open})</button><button data-open="0" class="${onlyOpen ? '' : 'on'}">All</button></div>
    <p class="sub" style="margin:0 0 10px">${d.running ? 'Fetching new comments …' : d.at ? `Fetched ${new Date(d.at).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Nothing fetched yet: tap ↻'}. Every reply ends with the guest's DM keyword.</p>`;
  app.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => { setPref('bta-m-open', b.dataset.open); route(); }; });
  // keywords still to set up in TikTok (each guest has their own, with the link to their episode)
  const keys = (d.keywords || []).filter(k => !k.setup);
  if (keys.length) {
    const kc = h(`<div class="card"><div class="post"><b>Set up in TikTok: ${keys.length} keyword${keys.length > 1 ? 's' : ''}</b><span class="sub">Business suite → Message center → Keyword reply → Create new. Add the word in capitals and small letters.</span></div></div>`);
    for (const k of keys) {
      const el = h(`<div class="cm"><div class="cmh"><b style="font-size:18px">${esc(k.keyword)}</b><span class="sub">${esc(k.guest)}</span></div>
        <div class="row cmb"><button class="btn" data-w style="flex:1">Copy word</button><button class="btn primary" data-r style="flex:1">Copy reply</button></div>
        <div class="row cmb"><button class="btn accent" data-s style="flex:1">Set up ✓</button></div></div>`);
      el.querySelector('[data-w]').onclick = async () => toast(await copy(k.keyword) ? 'Keyword copied' : 'Copying didn’t work');
      el.querySelector('[data-r]').onclick = async () => toast(await copy(k.reply) ? 'Reply copied: paste it as the keyword reply' : 'Copying didn’t work');
      el.querySelector('[data-s]').onclick = async () => { await api(`/comments/keywords/${encodeURIComponent(k.keyword)}`, { method: 'PUT', body: { setup: true } }).catch(e => toast(e.message)); route(); };
      kc.appendChild(el);
    }
    app.appendChild(kc);
  }
  const posts = d.posts.filter(p => p.total && (!onlyOpen || p.open));
  if (!posts.length) { app.appendChild(h(`<div class="msg">${onlyOpen ? 'No open comments 🎉' : 'No comments yet.'}</div>`)); return; }
  for (const p of posts) {
    const full = await api(`/comments/${p.id}`);
    const cs = full.comments.filter(c => !onlyOpen || !c.done);
    const card = h(`<div class="card"><div class="post"><b>${esc(p.desc.slice(0, 90))}${p.desc.length > 90 ? ' …' : ''}</b><span class="sub">${num(p.views)} views · ${p.open} open${p.guest ? ` · ${esc(p.guest)}` : ''} · keyword <b>${esc(p.keyword || 'FOLGE')}</b></span></div></div>`);
    for (const c of cs) card.appendChild(comment(p, c));
    app.appendChild(card);
  }
}
function comment(p, c) {
  const el = h(`<div class="cm ${c.done ? 'done' : ''}">
    ${histHTML(c)}<div class="cmh"><b>@${esc(c.user)}</b><span class="sub">${c.likes ? `♥ ${c.likes} · ` : ''}${c.created ? ago(c.created) : ''}</span>${c.followup ? '<span class="pill ok">Answered our reply</span>' : ''}${c.kind ? `<span class="pill ${c.kind === 'hate' || c.kind === 'spam' ? 'err' : ''}">${KIND[c.kind] || esc(c.kind)}</span>` : ''}</div>
    <p class="cmt">${c.text ? esc(c.text) : '<i>Sticker or picture</i>'}</p>
    ${c.answered ? `<p class="sub"><span class="pill ok">Answered in TikTok</span> ${esc(c.answer)}</p>` : `
    ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}
    <textarea data-reply>${esc(c.reply || '')}</textarea>
    <div class="row" style="justify-content:space-between"><span class="count ${(c.reply || '').length > 150 ? 'over' : ''}">${(c.reply || '').length}/150</span><a class="sub" href="${esc(p.url)}" target="_blank" rel="noopener">Open in browser</a></div>
    <div class="row cmb"><button class="btn primary" data-go>Copy &amp; open TikTok</button><button class="btn" data-done>${c.done ? 'Not answered' : 'Answered ✓'}</button></div>
    <div class="row cmb"><input class="hint" data-hint placeholder="What should change?"><button class="btn" data-again>Rewrite</button></div>`}
  </div>`);
  if (c.answered) return el;
  const ta = el.querySelector('[data-reply]'), count = el.querySelector('.count');
  ta.oninput = () => { count.textContent = `${ta.value.length}/150`; count.classList.toggle('over', ta.value.length > 150); };
  ta.onchange = () => api(`/comments/${p.id}/${c.cid}`, { method: 'PUT', body: { reply: ta.value } }).catch(e => toast(e.message));
  el.querySelector('[data-go]').onclick = async () => {
    const ok = await copy(ta.value);
    if (!ok) return toast('Copying didn’t work: select the text and copy it by hand');
    toast('Copied. Paste it under the comment.');
    setTimeout(() => { location.href = tiktokApp(p.id); }, 350);
  };
  el.querySelector('[data-done]').onclick = async () => {
    const r = await api(`/comments/${p.id}/${c.cid}`, { method: 'PUT', body: { done: !c.done } }).catch(e => (toast(e.message), null));
    if (!r) return;
    c.done = r.done; el.classList.toggle('done', c.done);
    el.querySelector('[data-done]').textContent = c.done ? 'Not answered' : 'Answered ✓';
    const n = document.getElementById('mOpen'); n.textContent = Math.max(0, (+n.textContent || 0) + (c.done ? -1 : 1)) || '';
    if (c.done && pref('bta-m-open', '1') === '1') setTimeout(() => el.remove(), 500);
  };
  el.querySelector('[data-again]').onclick = async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Writing …';
    try {
      const r = await api(`/comments/${p.id}/${c.cid}`, { method: 'PUT', body: { again: true, note: el.querySelector('[data-hint]').value } });
      Object.assign(c, r); el.replaceWith(comment(p, c));
    } catch (x) { toast(x.message); b.disabled = false; b.textContent = 'Rewrite'; }
  };
  return el;
}

// ---------------- saving to Photos: the share sheet with the files ("Save Video" / "Save N Images") ----------------
// iOS only opens the share sheet right after a tap, so the files are loaded first (with a bar), then a second tap saves.
async function load(urls, bar) {
  const files = [];
  for (const [i, u] of urls.entries()) {
    const r = await fetch(u.url);
    if (!r.ok) throw new Error(`Couldn’t load ${u.name}`);
    const total = +r.headers.get('content-length') || 0, reader = r.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (bar) bar.style.width = `${((i + (total ? got / total : 0.5)) / urls.length * 100).toFixed(1)}%`;
    }
    files.push(new File(parts, u.name, { type: u.type }));
  }
  return files;
}
function saver(btn, bar, urls, label) {
  let files = null;
  btn.onclick = async () => {
    if (files) {
      if (!navigator.canShare?.({ files })) return toast('This phone can’t save from here: open the page in Safari');
      try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
      return;
    }
    btn.disabled = true; btn.textContent = 'Loading …'; bar.parentElement.hidden = false;
    try { files = await load(urls, bar); btn.textContent = label; btn.classList.add('accent'); }
    catch (e) { toast(e.message); btn.textContent = 'Try again'; }
    finally { btn.disabled = false; }
  };
}
const fileName = s => String(s || 'clip').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'clip';

// ---------------- clips ----------------
async function clips() {
  const list = await api('/mobile/clips');
  const showPosted = pref('bta-m-clipposted', '0') === '1';
  const open = list.filter(c => !c.posted).length;
  app.innerHTML = `<div class="seg"><button data-p="0" class="${showPosted ? '' : 'on'}">To post (${open})</button><button data-p="1" class="${showPosted ? 'on' : ''}">All</button></div>`;
  app.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { setPref('bta-m-clipposted', b.dataset.p); route(); }; });
  const shown = list.filter(c => showPosted || !c.posted);
  if (!shown.length) app.appendChild(h('<div class="msg">No rendered clip waiting. Render one on the Mac.</div>'));
  for (const c of shown) {
    const caption = [c.caption, (c.hashtags || []).map(t => '#' + String(t).replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n');
    const el = h(`<div class="card item">
      <video src="${esc(c.video)}" poster="${esc(c.poster)}" controls playsinline preload="none"></video>
      <h3>${esc(c.name)}</h3><span class="sub">${esc(c.guest || '')}${c.duration ? ` · ${Math.round(c.duration)} s` : ''}${c.posted ? ' · <b style="color:var(--ok)">Posted</b>' : ''}</span>
      ${caption ? `<div class="cap">${esc(caption)}</div>` : ''}
      ${c.comment ? `<p class="sub" style="margin:0">Pinned comment: ${esc(c.comment)}</p>` : ''}
      <div class="bar" hidden><i></i></div>
      <div class="acts"><button class="btn primary" data-save>Load to save in Photos</button>
        <div class="row"><button class="btn" data-cap style="flex:1" ${caption ? '' : 'disabled'}>Copy caption</button><button class="btn" data-posted style="flex:1">${c.posted ? 'Not posted' : 'Posted ✓'}</button></div></div></div>`);
    saver(el.querySelector('[data-save]'), el.querySelector('.bar i'), [{ url: c.video, name: fileName(c.name) + '.mp4', type: 'video/mp4' }], 'Save video');
    el.querySelector('[data-cap]').onclick = async () => toast(await copy(caption) ? 'Caption copied' : 'Copying didn’t work');
    el.querySelector('[data-posted]').onclick = async () => { await api(`/projects/${c.id}/posted`, { method: 'PUT', body: { posted: !c.posted } }).catch(e => toast(e.message)); route(); };
    app.appendChild(el);
  }
}

// ---------------- slideshows ----------------
async function slides() {
  const list = (await api('/slides')).filter(s => s.status === 'ready');
  const showPosted = pref('bta-m-slideposted', '0') === '1';
  const open = list.filter(s => !s.posted).length;
  app.innerHTML = `<div class="seg"><button data-p="0" class="${showPosted ? '' : 'on'}">To post (${open})</button><button data-p="1" class="${showPosted ? 'on' : ''}">All</button></div>`;
  app.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { setPref('bta-m-slideposted', b.dataset.p); route(); }; });
  const shown = list.filter(s => showPosted || !s.posted);
  if (!shown.length) app.appendChild(h('<div class="msg">No slideshow waiting. Make one on the Mac.</div>'));
  for (const s0 of shown) {
    const s = await api(`/slides/${s0.id}`);
    const v = encodeURIComponent(s.rendered || '');
    const imgs = s.slides.map((_, i) => ({ url: `/slides/${s.id}/out/${String(i + 1).padStart(2, '0')}.jpg?v=${v}`, name: `${fileName(s.title)} ${String(i + 1).padStart(2, '0')}.jpg`, type: 'image/jpeg' }));
    const caption = [s.caption, (s.hashtags || []).map(t => '#' + String(t).replace(/^#/, '')).join(' ')].filter(Boolean).join('\n\n');
    const el = h(`<div class="card item">
      <div class="thumbs">${imgs.map(x => `<img src="${esc(x.url)}" loading="lazy" alt="">`).join('')}</div>
      <h3>${esc(s.title)}</h3><span class="sub">${s.slides.length} slides · ${esc(s0.guests.join(', '))}${s.posted ? ' · <b style="color:var(--ok)">Posted</b>' : ''}</span>
      ${caption ? `<div class="cap">${esc(caption)}</div>` : ''}
      <div class="bar" hidden><i></i></div>
      <div class="acts"><button class="btn primary" data-save>Load ${imgs.length} slides to save in Photos</button>
        <div class="row"><button class="btn" data-cap style="flex:1" ${caption ? '' : 'disabled'}>Copy caption</button><button class="btn" data-posted style="flex:1">${s.posted ? 'Not posted' : 'Posted ✓'}</button></div></div></div>`);
    saver(el.querySelector('[data-save]'), el.querySelector('.bar i'), imgs, `Save ${imgs.length} slides`);
    el.querySelector('[data-cap]').onclick = async () => toast(await copy(caption) ? 'Caption copied' : 'Copying didn’t work');
    el.querySelector('[data-posted]').onclick = async () => { await api(`/slides/${s.id}`, { method: 'PUT', body: { posted: !s.posted } }).catch(e => toast(e.message)); route(); };
    app.appendChild(el);
  }
}

route();
