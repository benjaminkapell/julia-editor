// One list of templates shared by the planner prompt, the review UI and the renderer.
// field types: text, lines (string[]), times (source seconds[]), select, image ({ q, kind, file, cut, credit... })
export const TYPES = {
  half: 'Half screen: a full-screen graphic is placed into the top or bottom half only (place "top" or "bottom"), so the speaker and the burned-in captions stay visible. Most BTA clips are a stacked split (guest on top, host Mark below), and the editors already put photo B-roll into the listener\'s half. This is the default for BTA.',
  cutaway: 'Full-screen cutaway (place "full"): the graphic covers everything, including the captions and the wordmark, and the voice keeps playing. Only for the 1-2 biggest beats.',
  overlay: 'Transparent overlay on top of the footage. Never covers a face, the captions or the wordmark.',
  split: 'The footage shrinks into a card, the graphic fills the rest of the frame.',
};
// where a cutaway-type graphic goes: the whole frame or one half (moment.type then becomes "half")
export const PLACES = ['bottom', 'top', 'full'];
// image fields: what the search looks for
export const IMAGE_KINDS = { person: 'Person (cut out)', logo: 'Logo / crest', photo: 'Photo' };

export const TEMPLATES = {
  statement: {
    type: 'cutaway', label: 'Kinetic statement', min: 1.2, max: 3.5,
    use: 'A key sentence, said as 1-4 short phrases that morph into each other letter by letter. Best for punchlines and rules.',
    fields: { lines: { type: 'lines', label: 'Phrases (each ≤ 20 characters)', max: 4 }, accent: { type: 'text', label: 'Word to underline in the last phrase (optional)' } },
  },
  number: {
    type: 'cutaway', label: 'Big number', min: 1.2, max: 3,
    use: 'A number that was SAID in the video (price, %, count, age, year). Digits roll up like an odometer.',
    fields: { value: { type: 'text', label: 'Number as shown, e.g. 10x, €4.50, 73%' }, label: { type: 'text', label: 'Short label under it' } },
  },
  list: {
    type: 'cutaway', label: 'Punch list', min: 1.2, max: 3,
    use: 'Two to four parallel items said back to back ("no keys, no coins, no queues"). Each item replaces the last; optional painted cross or check.',
    fields: { lead: { type: 'text', label: 'Repeated lead word (optional)' }, items: { type: 'lines', label: 'Items', max: 4 }, mark: { type: 'select', label: 'Mark', options: ['none', 'cross', 'check'] } },
  },
  cards: {
    type: 'cutaway', label: 'Photo cards', min: 1.4, max: 3,
    use: 'Stills grabbed from the video itself fly in as cards, several at once, one grows big, with a caption. Good for montages, "a day in my life", showing places or products.',
    fields: { stills: { type: 'times', label: 'Source times to grab (2-4 seconds values)', max: 4 }, caption: { type: 'text', label: 'Caption' } },
  },
  compare: {
    type: 'cutaway', label: 'Before / after', min: 1.6, max: 3.5,
    use: 'A contrast the speaker makes (old way vs new way, myth vs truth). Top half gets a painted cross, bottom half a check.',
    fields: { leftTitle: { type: 'text', label: 'Top title' }, leftText: { type: 'text', label: 'Top text' }, rightTitle: { type: 'text', label: 'Bottom title' }, rightText: { type: 'text', label: 'Bottom text' } },
  },
  endcard: {
    type: 'cutaway', label: 'End card', min: 1.6, max: 3,
    use: 'Closing card with the stacked BTA wordmark, a title and subtitle ("Ganze Folge auf YouTube & Spotify"). Only at the very end.',
    fields: { title: { type: 'text', label: 'Title' }, subtitle: { type: 'text', label: 'Subtitle' } },
  },
  keyword: {
    type: 'overlay', label: 'Painted keyword', min: 0.8, max: 2.5,
    use: 'One to three words from the sentence, on a painted marker band, placed away from the face. The default overlay for emphasis.',
    fields: { text: { type: 'text', label: 'Words (1-3)' } },
  },
  highlight: {
    type: 'overlay', label: 'Circle the face', min: 1, max: 2.5,
    use: 'A painted loop around the speaker\'s face that follows it, with a short label and arrow. For reactions, "me", self-references, jokes.',
    fields: { label: { type: 'text', label: 'Label (1-3 words)' } },
  },
  counter: {
    type: 'overlay', label: 'Number sticker', min: 1, max: 2.5,
    use: 'A small rotated sticker with a rolling number and a label, in a free corner. For numbers when the speaker should stay visible.',
    fields: { value: { type: 'text', label: 'Number as shown' }, label: { type: 'text', label: 'Label' } },
  },
  photo: {
    type: 'cutaway', label: 'Photo', min: 1.4, max: 3, onlyWith: 'broll',
    use: 'A real photo, full screen, like a TV edit (Lucas\' BTA clips): the person, club, place, event or thing the speaker names right now. Captions and the logo stay on top of it, it fades in and out and pushes in slowly. Use it wherever a motion graphic would only illustrate or be too much. Image query: specific, e.g. "Mathias Gidsel Füchse Berlin Meisterschale"; kind "person" when it shows one person, else "photo".',
    fields: { image: { type: 'image', label: 'Photo (web search)', kind: 'photo', web: true } },
  },
  title: {
    type: 'overlay', label: 'Top title', min: 1.2, max: 3.5,
    use: 'A headline at the top of the frame with a painted swoosh. For the hook in the first seconds or a chapter heading.',
    fields: { text: { type: 'text', label: 'Title (3–8 words)' }, key: { type: 'text', label: 'Key word (gets the box)' }, look: { type: 'select', label: 'Look', options: ['classic', 'boxes', 'green', 'headline'] }, pos: { type: 'select', label: 'Position', options: ['chest', 'low', 'lowest', 'top'] }, names: { type: 'lines', label: 'Names kept on one line', max: 4 } },
  },
  footage: {
    type: 'cutaway', label: 'Real footage (video)', min: 1, max: 6, starterOnly: true,
    use: 'A short muted cut of real footage from elsewhere (a match, training, a press scene), full screen under the captions, with its source small bottom left. Added by hand (lib/footage.mjs), not planned by Claude.',
    fields: { credit: { type: 'text', label: 'Source shown bottom left' }, folder: { type: 'text', label: 'Frames folder (made by the editor)' }, count: { type: 'text', label: 'Frames' }, fps: { type: 'text', label: 'Frames per second' }, source: { type: 'text', label: 'Where it is from (link + times)' } },
  },
  cta: {
    type: 'overlay', label: 'Call to action', min: 2, max: 6, starterOnly: true,
    use: 'A white sticker card under the face: a question for the comments with two answers and an arrow to the comment button ("ask"), or the DM keyword for the full episode ("dm"). Added by the engine, not planned by Claude.',
    fields: { kind: { type: 'select', label: 'Kind', options: ['ask', 'dm'] }, label: { type: 'text', label: 'Label (green pill)' }, text: { type: 'text', label: 'Text' }, key: { type: 'text', label: 'Key word (gets the box)' }, answers: { type: 'lines', label: 'Two answers', max: 2 }, foot: { type: 'text', label: 'Small line under it' }, pos: { type: 'select', label: 'Position', options: ['chest', 'low', 'lowest'] } },
  },
  nametag: {
    type: 'overlay', label: 'Name tag', min: 1.8, max: 4, starterOnly: true,
    use: 'Who is speaking: a white card under the face with a round portrait from the clip, the name and the role. Added by the editor, not planned by Claude.',
    fields: { image: { type: 'image', label: 'Portrait (from the clip)', kind: 'person' }, name: { type: 'text', label: 'Name' }, label: { type: 'text', label: 'Role (≤ 40)' }, pos: { type: 'select', label: 'Position', options: ['chest', 'low', 'lowest'] } },
  },
  xmark: {
    type: 'overlay', label: 'Red X', min: 0.8, max: 2.5, starterOnly: true,
    use: 'Ben\'s red X slams onto the picture under the face: a "no", a myth, a wrong number. Optional word in a box under it.',
    fields: { label: { type: 'text', label: 'Word under the X (optional)' } },
  },
  pip: {
    type: 'split', label: 'Split screen', min: 1.6, max: 4,
    use: 'The speaker shrinks into a card and 1-3 phrases appear beside it. For explanations, steps, summaries.',
    fields: { lines: { type: 'lines', label: 'Phrases', max: 3 }, layout: { type: 'select', label: 'Card position', options: ['top', 'bottom'] } },
  },
};

export const defaultsFor = (template) => {
  const out = {};
  for (const [k, f] of Object.entries(TEMPLATES[template].fields)) out[k] = f.type === 'lines' || f.type === 'times' ? [] : f.type === 'select' ? (f.options || [''])[0] : f.type === 'image' ? { q: '', kind: f.kind || 'photo' } : '';
  return out;
};

// clean up whatever the planner or the UI sends
export function sanitizeMoment(m, duration) {
  const T = TEMPLATES[m.template];
  if (!T) return null;
  let start = Math.max(0, Number(m.start) || 0), end = Math.min(duration, Number(m.end) || start + T.min);
  if (end - start < T.min) end = Math.min(duration, start + T.min);
  if (end - start > T.max + 1.5) end = start + T.max;
  if (end - start < 0.5) return null;
  const content = defaultsFor(m.template);
  for (const [k, f] of Object.entries(T.fields)) {
    const v = m.content?.[k];
    if (v === undefined || v === null) continue;
    if (f.type === 'lines') content[k] = (Array.isArray(v) ? v : String(v).split('\n')).map(s => String(s).trim()).filter(Boolean).slice(0, f.max || 6);
    else if (f.type === 'times') content[k] = (Array.isArray(v) ? v : String(v).split(/[ ,]+/)).map(Number).filter(x => Number.isFinite(x) && x >= 0 && x <= duration).slice(0, f.max || 4);
    else if (f.type === 'select') content[k] = (f.options || []).includes(v) ? v : (f.options || [''])[0];
    else if (f.type === 'image') content[k] = cleanImage(v, f);
    else content[k] = String(v).trim();
  }
  const place = T.type !== 'cutaway' ? 'full' : PLACES.includes(m.place) ? m.place : m.type === 'half' ? 'bottom' : 'full';
  // facts that were NOT said in the clip (added by Claude from what it knows/found). Ben confirms them before rendering.
  const facts = (Array.isArray(m.facts) ? m.facts : []).map(f => typeof f === 'string' ? { text: f } : f)
    .filter(f => f && String(f.text || '').trim()).slice(0, 5).map(f => ({ text: String(f.text).trim().slice(0, 200), source: f.source ? String(f.source).slice(0, 400) : '' }));
  const out = {
    id: m.id || Math.random().toString(36).slice(2, 9),
    start: +start.toFixed(2), end: +end.toFixed(2), type: T.type === 'cutaway' && place !== 'full' ? 'half' : T.type, place, template: m.template, content,
    reason: m.reason ? String(m.reason) : '', approved: m.approved !== false,
    facts, factsOk: facts.length ? m.factsOk === true : true,
    ...(m.bespokeSeen ? { bespokeSeen: String(m.bespokeSeen).slice(0, 80) } : {}),
    ...(m.template === 'footage' && m.broll ? { broll: m.broll } : {}), // the YouTube search behind it (lib/broll.mjs: "Other scene")
  };
  // suggested alternatives: other graphics for the same moment, each with its own placement, content and facts
  if (Array.isArray(m.alternatives)) {
    const seen = new Set([m.template]);
    out.alternatives = m.alternatives.map(a => {
      if (!a || seen.has(a.template)) return null;
      const s = sanitizeMoment({ start: m.start, end: m.end, template: a.template, type: a.type, place: a.place, content: a.content, facts: a.facts, factsOk: a.factsOk }, duration);
      if (!s) return null;
      seen.add(a.template);
      return { template: s.template, type: s.type, place: s.place, content: s.content, facts: s.facts, factsOk: s.factsOk, reason: a.reason ? String(a.reason) : '' };
    }).filter(Boolean).slice(0, 4);
  }
  return out;
}

// an alternative as a full moment (same id and start, its own template's duration limits, placement and facts)
export const altMoment = (m, a, duration) => sanitizeMoment({ ...m, template: a.template, type: a.type, place: a.place, content: a.content, facts: a.facts, factsOk: a.factsOk, alternatives: undefined }, duration);
// the part of a moment that an alternative slot holds (for swapping back and forth)
export const pickOf = m => ({ template: m.template, type: m.type, place: m.place, content: m.content, facts: m.facts || [], factsOk: m.factsOk, reason: m.reason });

function cleanImage(v, f) {
  if (typeof v === 'string') return { q: v.trim(), kind: f.kind || 'photo' };
  if (!v || typeof v !== 'object') return { q: '', kind: f.kind || 'photo' };
  const o = { q: String(v.q || '').trim(), kind: IMAGE_KINDS[v.kind] ? v.kind : f.kind || 'photo' };
  for (const k of ['file', 'cut', 'src', 'page', 'credit', 'title', 'error']) if (v[k]) o[k] = String(v[k]).slice(0, 600);
  if (Number.isFinite(v.pick)) o.pick = v.pick;
  if (v.noCut) o.noCut = true;
  if (v.web) o.web = true; // from the web search: rights unknown, the editor says so
  if (v.face && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(v.face[k]))) o.face = { x: +v.face.x, y: +v.face.y, w: +v.face.w, h: +v.face.h };
  return o;
}
// image to show for a field value: the cut-out when there is one (unless switched off)
export const imageFile = v => v && (v.cut && !v.noCut ? v.cut : v.file) || null;

// Library graphics (library/<slug>/meta.json) join the built-ins under their slug.
export const BUILTIN = new Set(Object.keys(TEMPLATES));
export const KINDS = { sport: 'Sports data', field: 'Sports visuals', business: 'Business & money', mindset: 'Mindset', text: 'Kinetic type', '3d': '3D & objects', explainer: 'Charts & explainers', transition: 'Transitions', custom: 'Custom' };
export function registerLibrary(list) {
  for (const k of Object.keys(TEMPLATES)) if (!BUILTIN.has(k)) delete TEMPLATES[k];
  for (const m of list) {
    TEMPLATES[m.slug] = { type: m.type === 'overlay' ? 'overlay' : 'cutaway', label: m.name, min: m.min || 1.2, max: m.max || 3.6, use: m.use || '', fields: m.fields || {},
      library: true, kind: m.kind, status: m.status, thumb: m.thumb, tags: m.tags || [], sample: m.sample || {}, ...(m.project ? { project: m.project, from: m.from, kept: m.kept } : {}) };
  }
}
