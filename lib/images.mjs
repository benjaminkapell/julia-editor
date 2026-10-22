// Image fields: athletes, club crests, logos, photos. The planner writes a search ("Diego Demme",
// "RB Leipzig logo"); this finds candidates, downloads the best one into the project and, for people,
// cuts the person out with Apple Vision so graphics can stand them on the BTA background.
// Sources: Wikipedia (de + en) page images and Wikimedia Commons, then Openverse. General image search
// engines (Google/Bing/DDG) block automated requests, so any other web image goes in by link or upload.
import { mkdir, writeFile, stat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, extname } from 'node:path';
import { run, PY, ROOT } from './util.mjs';

const UA = 'BTA-Studio/1.0 (local tool; benjaminkapell@gmail.com)';
const KINDS = ['person', 'logo', 'photo'];
const getJSON = async url => { const r = await fetch(url, { headers: { 'user-agent': UA } }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); };
const strip = s => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// the article with exactly this title first (so "New England Patriots" is the club, not a season), then search hits
async function wikipedia(q, lang) {
  const base = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages|description&piprop=thumbnail|name&pithumbsize=1400&origin=*`;
  const [exact, found] = await Promise.all([
    getJSON(`${base}&redirects=1&titles=${encodeURIComponent(q)}`).catch(() => null),
    getJSON(`${base}&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=4`).catch(() => null),
  ]);
  const pages = [...Object.values(exact?.query?.pages || {}).map(p => ({ ...p, index: -1 })), ...Object.values(found?.query?.pages || {})];
  return pages.sort((a, b) => a.index - b.index).filter(p => p.thumbnail?.source)
    .map(p => ({ url: p.thumbnail.source, w: p.thumbnail.width, h: p.thumbnail.height, title: p.title, page: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`, credit: `Wikipedia: ${p.title}`, license: 'see source', desc: p.description || '' }));
}

// club crests and company logos are non-free on Wikipedia, so they never show up as page images:
// read the article's own file list and take the files named like a logo
async function wikiLogos(q, lang) {
  const d = await getJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&titles=${encodeURIComponent(q)}&generator=images&gimlimit=50&prop=imageinfo&iiprop=url|size&iiurlwidth=1200&origin=*`).catch(() => null);
  const name = q.toLowerCase().split(/\s+/)[0];
  return Object.values(d?.query?.pages || {}).filter(p => /logo|crest|wappen|emblem|badge/i.test(p.title) && !/commons-logo|wiki|disambig|icon|flag/i.test(p.title))
    .sort((a, b) => b.title.toLowerCase().includes(name) - a.title.toLowerCase().includes(name))
    .map(p => { const ii = p.imageinfo?.[0] || {}; return { url: ii.thumburl || ii.url, w: ii.thumbwidth || ii.width, h: ii.thumbheight || ii.height, title: p.title.replace(/^(File|Datei):/, ''), page: ii.descriptionurl, credit: `Wikipedia (${lang}): ${p.title.replace(/^(File|Datei):/, '')}`, license: 'logo, rights with owner' }; })
    .filter(c => c.url);
}

async function commons(q, kind) {
  const filter = kind === 'logo' ? ' filetype:drawing|bitmap logo' : ' filetype:bitmap';
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q + filter)}&gsrlimit=8&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1400&origin=*`;
  const d = await getJSON(u).catch(() => null);
  return Object.values(d?.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => {
    const ii = p.imageinfo?.[0] || {}, m = ii.extmetadata || {};
    return { url: ii.thumburl || ii.url, w: ii.thumbwidth || ii.width, h: ii.thumbheight || ii.height, title: p.title.replace(/^File:/, ''), page: ii.descriptionurl,
      credit: `${strip(m.Artist?.value) || 'Wikimedia Commons'}, ${strip(m.LicenseShortName?.value) || 'see source'}`, license: strip(m.LicenseShortName?.value) };
  }).filter(c => c.url && c.w >= 300);
}

async function openverse(q) {
  const d = await getJSON(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=6`).catch(() => null);
  return (d?.results || []).map(r => ({ url: r.url, w: r.width, h: r.height, title: r.title, page: r.foreign_landing_url, credit: `${r.creator || r.source}, ${r.license?.toUpperCase()} ${r.license_version || ''}`.trim(), license: r.license }));
}

// candidates, best first, de-duplicated
// web image search (Ben, 2026-10-22: full-screen photos like Lucas' edits, "any picture from the web"): DuckDuckGo's
// image results (Bing behind it), no key. Stock sites only show watermarked previews, so they are left out, and so are
// small pictures (a full-screen 1080x1920 needs size). The source page is kept, the editor marks web pictures.
const WATERMARKED = /alamy|gettyimages|shutterstock|istockphoto|dreamstime|depositphotos|123rf|stock\.adobe|imago-images|picture-alliance|agefotostock|bigstock/i;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Safari/537.36';
export async function webImages(q) {
  try {
    const page = await (await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`, { headers: { 'user-agent': BROWSER_UA } })).text();
    const vqd = (page.match(/vqd=["']?([\d-]+)/) || [])[1];
    if (!vqd) return [];
    const r = await fetch(`https://duckduckgo.com/i.js?l=de-de&o=json&q=${encodeURIComponent(q)}&vqd=${vqd}&f=,,,,,&p=1`, { headers: { 'user-agent': BROWSER_UA, referer: 'https://duckduckgo.com/' } });
    if (!r.ok) return [];
    return ((await r.json()).results || [])
      .filter(x => x.image && !WATERMARKED.test(`${x.image} ${x.url}`) && !/ytimg|youtube\.com/.test(`${x.image} ${x.url}`) && Math.min(x.width || 0, x.height || 0) >= 700)
      // full screen in 9:16 crops a landscape picture to its height: tall pictures first, then the biggest
      .sort((a, b) => (Math.min(b.height, b.width * 1.2) >= 1100) - (Math.min(a.height, a.width * 1.2) >= 1100))
      .slice(0, 20)
      .map(x => ({ url: x.image, page: x.url, credit: (() => { try { return new URL(x.url).hostname.replace(/^www\./, ''); } catch { return 'web'; } })(),
        title: x.title || '', w: x.width, h: x.height, web: true }));
  } catch { return []; }
}

export async function searchImages(q, kind = 'photo', { web = false } = {}) {
  if (web && kind !== 'logo') {
    const hits = await webImages(q);
    if (hits.length) return hits;
  }
  kind = KINDS.includes(kind) ? kind : 'photo';
  const lists = await Promise.all(kind === 'photo'
    ? [commons(q, kind), wikipedia(q, 'de'), openverse(q)]
    : kind === 'logo'
      ? (n => [wikiLogos(n, 'en'), wikiLogos(n, 'de'), commons(q, kind), wikipedia(n, 'en')])(q.replace(/\b(logo|wappen|crest|vereinswappen)\b/gi, '').trim())
      : [wikipedia(q, 'de'), wikipedia(q, 'en'), commons(q, kind), openverse(q)]);
  const seen = new Set(), out = [];
  for (const c of lists.flat()) {
    const key = decodeURIComponent(c.url.split('/').pop().replace(/^\d+px-/, '')).toLowerCase();
    if (seen.has(key)) continue; seen.add(key); out.push(c);
  }
  // logos: only files that are actually logos/crests; better no image (type fallback, paste a link) than a match photo
  if (kind === 'logo') {
    // ...and that carry the name itself ("RB Leipzig" must not become the New York Red Bulls crest)
    const words = q.toLowerCase().split(/[^a-zäöüß0-9]+/).filter(w => w.length >= 4 && !/^(logo|wappen|crest|club|verein)$/.test(w));
    const old = c => /\b(old|alt|historic|19\d\d|bis)\b/i.test(c.title) ? 1 : 0;
    return out.filter(c => /logo|crest|wappen|emblem|badge|\.svg/i.test(`${c.title} ${c.url}`) && (!words.length || words.some(w => c.title.toLowerCase().includes(w))))
      .sort((a, b) => old(a) - old(b)).slice(0, 12);
  }
  // people: only pictures of THAT person (the article or file is named after them), portrait-ish first
  if (kind === 'person') {
    const names = q.toLowerCase().split(/\s+/).filter(w => w.length >= 3);
    if (names.length) return out.filter(c => names.every(w => c.title.toLowerCase().includes(w))).sort((a, b) => (b.h / b.w >= 0.9) - (a.h / a.w >= 0.9)).slice(0, 12);
  }
  if (kind === 'person') out.sort((a, b) => (b.h / b.w >= 0.9) - (a.h / a.w >= 0.9));
  return out.slice(0, 12);
}

// og:image of a web page, or the URL itself if it already is an image
async function resolveLink(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/141 Safari/537.36' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`Could not open the link (${r.status})`);
  const type = r.headers.get('content-type') || '';
  if (type.startsWith('image/')) return { url, buf: Buffer.from(await r.arrayBuffer()), type };
  const html = await r.text();
  const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)/i);
  if (!m) throw new Error('No image found on that page. Right-click the image → Copy Image Address, and paste that.');
  return resolveLink(new URL(m[1].replace(/&amp;/g, '&'), url).href);
}

// download one candidate into projects/<id>/images and (for people) cut it out
export async function fetchImage(dir, cand, { kind = 'photo', cut } = {}) {
  const imgDir = join(dir, 'images');
  await mkdir(imgDir, { recursive: true });
  let buf, type = '';
  if (cand.buf) { buf = cand.buf; type = cand.type || ''; }
  else {
    const r = await fetch(cand.url, { headers: { 'user-agent': UA } });
    if (!r.ok) throw new Error(`Image download failed (${r.status})`);
    buf = Buffer.from(await r.arrayBuffer()); type = r.headers.get('content-type') || '';
  }
  const ext = type.includes('png') ? '.png' : type.includes('webp') ? '.webp' : type.includes('svg') ? '.svg' : type.includes('gif') ? '.gif' : (extname(new URL(cand.url || 'http://x/a.jpg').pathname).toLowerCase() || '.jpg');
  const id = createHash('sha1').update(buf).digest('hex').slice(0, 12);
  let file = `${id}${ext}`;
  await writeFile(join(imgDir, file), buf);
  // webp/svg/gif -> png so every renderer path (Chromium, Vision) is happy
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) {
    const png = `${id}.png`;
    await run('sips', ['-s', 'format', 'png', join(imgDir, file), '--out', join(imgDir, png)]).catch(() => {});
    if (await stat(join(imgDir, png)).catch(() => null)) file = png;
  }
  const out = { file, src: cand.url || 'upload', page: cand.page || cand.url || '', credit: cand.credit || '', title: cand.title || '' };
  if (cut ?? kind === 'person') {
    const cutFile = `${id}-cut.png`;
    const ok = await run(PY, [join(ROOT, 'tools', 'cutout.py'), join(imgDir, file), join(imgDir, cutFile)]).then(() => true).catch(() => false);
    if (ok && await stat(join(imgDir, cutFile)).catch(() => null)) out.cut = cutFile;
  }
  if (kind === 'person') { const fb = await faceBox(join(imgDir, file)); if (fb) out.face = fb; }
  return out;
}

const faceCount = async file => Number((await run(PY, [join(ROOT, 'tools', 'hasface.py'), file]).catch(() => '1')).trim()) || 0;
// the biggest face in a photo ({x, y, w, h}, 0..1): round portraits (quote card) are framed on it
export const faceBox = async file => { try { return JSON.parse(await run(PY, [join(ROOT, 'tools', 'hasface.py'), file, '--box'])).box; } catch { return null; } };

export async function imageFromLink(dir, link, kind) {
  const c = await resolveLink(link);
  return fetchImage(dir, { url: c.url, buf: c.buf, type: c.type, page: link, credit: new URL(link).hostname.replace(/^www\./, '') }, { kind });
}

export async function imageFromUpload(dir, tmpFile, name, kind) {
  const buf = await readFile(tmpFile);
  const type = /\.png$/i.test(name) ? 'image/png' : /\.webp$/i.test(name) ? 'image/webp' : 'image/jpeg';
  return fetchImage(dir, { buf, type, credit: 'your upload', title: name }, { kind });
}

// fill every image field of a plan that has a query but no file yet
export async function resolvePlanImages(dir, moments, fieldsOf, onLog = () => {}) {
  for (const m of moments) {
    for (const [k, f] of Object.entries(fieldsOf(m.template) || {})) {
      if (f.type !== 'image') continue;
      const v = m.content[k];
      // photos fetched before faces were stored get theirs now
      if (v?.file && !v.face && (v.kind || f.kind) === 'person') { const fb = await faceBox(join(dir, 'images', v.file)); if (fb) v.face = fb; }
      if (!v?.q || v.file) continue;
      try {
        const kind = KINDS.includes(v.kind) ? v.kind : KINDS.includes(f.kind) ? f.kind : 'photo';
        const cands = await searchImages(v.q, kind, { web: !!f.web });
        if (!cands.length) { v.error = 'No image found. Paste a link or upload one.'; continue; }
        for (const c of cands.slice(0, 5)) {
          try {
            const got = await fetchImage(dir, c, { kind });
            // a person field needs a person: skip pictures without a face (stadiums, landscapes, logos)
            if (kind === 'person' && !(await faceCount(join(dir, 'images', got.file)))) continue;
            for (const k of ['error', 'file', 'cut', 'src', 'page', 'credit', 'title', 'face']) delete v[k];
            Object.assign(v, got, { kind, pick: cands.indexOf(c) }, c.web ? { web: true } : {}); break;
          } catch {}
        }
        if (!v.file) v.error = 'No fitting image found. Search again, paste a link or upload one.';
      } catch (e) { v.error = e.message; onLog(e.message); }
    }
  }
  return moments;
}

export { KINDS as IMAGE_KINDS };
