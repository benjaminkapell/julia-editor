// Slideshows for TikTok photo mode (Ben, 2026-10-31: "Slideshow-Baukasten, aber guck dir vorher gute Beispiele an,
// sodass es nicht wie AI slop aussieht"). The look comes from the slideshows that work best right now
// (scratchpad study of Diary of a CEO, OneFootball, Bundesliga, Front Office Sports, Hotel Matze, Sportschau):
// - real pictures only, full bleed, the person big; here: stills from the episode itself, nothing generated
// - text only in the lower part over a dark fade, centred, bold and tight, 1-3 lines, at most one accent phrase
// - a small logo top left on every slide; a cover that makes you swipe; a last slide that asks for one thing
// Two formats:
// - talk: DOAC's conversation story. Two stills per slide, one line under each, read top to bottom like subtitles;
//   the first panel is Mark's question when there is one.
// - quotes: one person per slide, a quote with one accent phrase and the name under it (DOAC's quote lists).
// 3:4 (1080x1440) like DOAC: full on TikTok and Instagram's new grid.
// The same HTML is the editor's preview and the rendered JPG (lib/slides.mjs screenshots it).

export const W = 1080, H = 1440;
export const ACCENT = '#02E576'; // BTA green (YouTube banner)

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// *word* in a line = the accent phrase
const rich = s => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>');

// where a still sits in a box: the face at (fx, fy) of the box, the face fp of the box's height (smaller if the
// picture runs out). still: {w, h, face:{x,y,w,h}} in 0..1 of the picture. Returns the img's css box in px.
export function place(still, bw, bh, { fy = 0.36, fp = 0.34, fx = 0.5, zoom = 1 } = {}) {
  const iw = still.w || 3840, ih = still.h || 2160, f = still.face || { x: 0.4, y: 0.25, w: 0.15, h: 0.27 };
  // crop size in picture px: the face fp of the crop's height
  let ch = (f.h * ih) / (fp * zoom), cw = ch * bw / bh;
  if (cw > iw) { cw = iw; ch = cw * bh / bw; }
  if (ch > ih) { ch = ih; cw = ch * bw / bh; }
  const cx = (f.x + f.w / 2) * iw, cy = (f.y + f.h / 2) * ih;
  let x0 = cx - fx * cw, y0 = cy - fy * ch;
  // a remote interview (two webcams side by side): the crop stays inside the guest's half, zoomed in if needed
  const t = still.tile;
  if (t) {
    const tw = (t.x1 - t.x0) * iw;
    if (cw > tw) { cw = tw; ch = cw * bh / bw; x0 = cx - fx * cw; y0 = cy - fy * ch; }
    x0 = Math.max(t.x0 * iw, Math.min(t.x1 * iw - cw, x0));
  }
  x0 = Math.max(0, Math.min(iw - cw, x0));
  y0 = Math.max(0, Math.min(ih - ch, y0));
  // the episode's own logo (top right of every studio shot, about x 0.83-0.93, y 0.09-0.21): never half of it in the
  // picture. Move the crop left, else down, as long as the face stays in; else zoom in until it is out.
  const logoX = 0.82 * iw, logoY = 0.22 * ih, fr = (f.x + f.w) * iw, ft = f.y * ih;
  for (let k = 0; !t && k < 12 && x0 + cw > logoX && y0 < logoY; k++) { // (studio shots; a webcam split has its own layout)
    if (logoX - cw >= 0 && logoX - cw <= f.x * iw - f.w * iw * 0.15) { x0 = logoX - cw; break; }
    if (logoY + ch <= ih && logoY <= ft - f.h * ih * 0.25) { y0 = logoY; break; }
    cw *= 0.92; ch *= 0.92; // zoom in around the face
    x0 = Math.max(0, Math.min(iw - cw, cx - fx * cw)); y0 = Math.max(0, Math.min(ih - ch, cy - fy * ch));
    if (fr > logoX) break; // the face itself is under the logo: nothing to do
  }
  const s = bw / cw;
  return { w: iw * s, h: ih * s, left: -x0 * s, top: -y0 * s };
}

const img = (still, bw, bh, opt) => {
  if (!still?.src) return `<div class="ph"></div>`;
  const p = place(still, bw, bh, { ...opt, ...(still.crop || {}) });
  return `<img src="${esc(still.src)}" style="width:${p.w.toFixed(1)}px;height:${p.h.toFixed(1)}px;left:${p.left.toFixed(1)}px;top:${p.top.toFixed(1)}px">`;
};

const CSS = (fontBase) => `
@font-face{font-family:Inter;src:url('${fontBase}Inter.ttf');font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;background:#0b0b0c;overflow:hidden}
body{font-family:Inter,'Helvetica Neue',Arial,sans-serif;color:#fff;-webkit-font-smoothing:antialiased;position:relative}
.box{position:absolute;left:0;width:${W}px;overflow:hidden;background:#151517}
.box img{position:absolute;max-width:none;filter:contrast(1.07) saturate(1.04) brightness(.97)}
.box .ph{position:absolute;inset:0;background:#202024}
.fade{position:absolute;left:0;right:0;bottom:0;pointer-events:none}
.line{position:absolute;left:70px;right:70px;text-align:center;font-weight:650;letter-spacing:-.022em;text-wrap:balance;
  text-shadow:0 2px 14px rgba(0,0,0,.55),0 1px 2px rgba(0,0,0,.5)}
em{font-style:normal;color:${ACCENT}}
.logo{position:absolute;left:46px;top:42px;width:120px;height:96px;background:url('${fontBase}../brand/bta-wordmark-white.png') left top/contain no-repeat;
  filter:drop-shadow(0 1px 6px rgba(0,0,0,.35))}
.who{position:absolute;left:0;right:0;text-align:center;font-weight:500;font-size:30px;letter-spacing:-.01em;opacity:.92;text-shadow:0 1px 8px rgba(0,0,0,.6)}
.stack{position:absolute;left:80px;right:80px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:22px}
.cta{font-weight:700;letter-spacing:-.03em;text-wrap:balance;line-height:1.08;text-shadow:0 2px 16px rgba(0,0,0,.45)}
.sub{font-weight:500;font-size:34px;line-height:1.3;opacity:.92;text-wrap:balance;max-width:860px;text-shadow:0 1px 8px rgba(0,0,0,.5)}
.swipe{font-size:54px;font-weight:300;opacity:.9;line-height:1;margin-top:8px}
.mark{width:150px;height:104px;margin-top:26px;background:url('${fontBase}../brand/bta-wordmark-white.png') center/contain no-repeat}
`;

// one text line at the bottom of a box: font size steps down with the length, so a long line stays at 3 lines
const lineSize = (t, big) => { const n = String(t || '').replace(/\*/g, '').length; return big ? (n < 40 ? 70 : n < 70 ? 60 : 52) : (n < 34 ? 50 : n < 60 ? 45 : n < 90 ? 41 : 37); };

function talkSlide(sl, last) {
  if (last) return endSlide(sl);
  const ph = H / 2, out = [];
  (sl.panels || []).slice(0, 2).forEach((p, i) => {
    const fs = lineSize(p.text);
    out.push(`<div class="box" style="top:${i * ph}px;height:${ph}px">${img(p.still, W, ph, { fy: 0.42, fp: 0.36 })}
      <div class="fade" style="height:${ph * 0.62}px;background:linear-gradient(to top,rgba(8,8,10,.86),rgba(8,8,10,.55) 38%,rgba(8,8,10,0))"></div>
      <div class="line" style="bottom:${p.text && p.text.length > 60 ? 46 : 58}px;font-size:${fs}px;line-height:1.16">${rich(p.text)}</div></div>`);
  });
  // a thin seam between the two pictures, like DOAC's
  out.push(`<div style="position:absolute;left:0;right:0;top:${ph - 1}px;height:2px;background:#0b0b0c"></div><div class="logo"></div>`);
  return out.join('');
}

function quoteSlide(sl, i, last, show) {
  if (last) return endSlide(sl);
  const t = sl.text || '';
  if (sl.kind === 'cover') {
    return `<div class="box" style="top:0;height:${H}px">${img(sl.still, W, H, { fy: 0.3, fp: 0.27 })}</div>
      <div class="fade" style="height:${H * 0.62}px;background:linear-gradient(to top,rgba(8,8,10,.92),rgba(8,8,10,.62) 40%,rgba(8,8,10,0))"></div>
      <div class="logo"></div>
      <div class="stack" style="bottom:70px"><div class="cta" style="font-size:${t.length < 40 ? 88 : 74}px">${rich(t)}</div>
      ${sl.sub ? `<div class="sub">${rich(sl.sub)}</div>` : ''}<div class="swipe">→</div></div>`;
  }
  const fs = t.length < 50 ? 64 : t.length < 90 ? 56 : t.length < 130 ? 49 : 43;
  return `<div class="box" style="top:0;height:${H}px">${img(sl.still, W, H, { fy: 0.3, fp: 0.27 })}</div>
    <div class="fade" style="height:${H * 0.6}px;background:linear-gradient(to top,rgba(8,8,10,.92),rgba(8,8,10,.6) 42%,rgba(8,8,10,0))"></div>
    <div class="logo"></div>
    <div class="line" style="bottom:150px;font-size:${fs}px;line-height:1.14">„${rich(t)}“</div>
    <div class="who" style="bottom:88px">${esc(sl.who || '')}${sl.translated ? ' · übersetzt' : ''}</div>`;
}

function endSlide(sl) {
  const t = sl.text || '';
  return `<div class="box" style="top:0;height:${H}px">${img(sl.still, W, H, { fy: 0.3, fp: 0.26 })}</div>
    <div class="fade" style="height:${H * 0.66}px;background:linear-gradient(to top,rgba(8,8,10,.95),rgba(8,8,10,.7) 45%,rgba(8,8,10,0))"></div>
    <div class="stack" style="bottom:56px"><div class="cta" style="font-size:${t.length < 44 ? 76 : 64}px">${rich(t)}</div>
    ${sl.sub ? `<div class="sub">${rich(sl.sub)}</div>` : ''}<div class="mark"></div></div>`;
}

// show: {format: 'talk'|'quotes', slides: [...]}; still.src must be loadable from the page
export function slideHTML(show, i, { fontBase = '/assets/fonts/' } = {}) {
  const sl = show.slides[i], last = i === show.slides.length - 1 && sl.kind === 'end';
  const body = show.format === 'talk' ? talkSlide(sl, last) : quoteSlide(sl, i, last, show);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS(fontBase)}</style></head><body>${body}</body></html>`;
}
