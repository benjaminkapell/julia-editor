// Behind The Athletes looks. Fonts live in /assets/fonts (all SIL Open Font License).
// Brand core: black, white, BTA green #51A051 (the green B, T, A initials), court green #12301A from the cover.
export const FONTS = {
  'Inter': { file: 'Inter.ttf', weight: '100 900' },
  'Inter Tight': { file: 'InterTight.ttf', weight: '100 900' },
  'Bebas Neue': { file: 'BebasNeue.ttf', weight: '400' },
  'Anton': { file: 'Anton.ttf', weight: '400' },
  'Oswald': { file: 'Oswald.ttf', weight: '200 700' },
  'Archivo Black': { file: 'ArchivoBlack.ttf', weight: '400' },
  'JetBrains Mono': { file: 'JetBrainsMono.ttf', weight: '100 800' },
  // Julia Editor (2026-11-18): her clips leave BTA's Inter; Figtree until her own fonts arrive, Fraunces for the app
  'Figtree': { file: 'Figtree.ttf', weight: '300 900' },
  'Fraunces': { file: 'Fraunces.ttf', weight: '100 900' },
};

// display = headlines (the wordmark's heavy, tight grotesk), body = labels,
// cond = condensed all-caps for scoreboards, numbers and cover-card type.
// paint = marker colour; band = marker band behind overlay words; onBand = readable colour on band/accent.
// Julia Editor: one look, Julia's (Ben, 2026-11-18: no BTA looks in her app). Her own fonts and colours replace these
// values once Ben has her assets; until then neutral warm paper, near-black type and the red of Ben's X (#EB0000).
// paint = marker colour; band = marker band behind overlay words; onBand = readable colour on band/accent;
// hot = the comment card's pill and key word.
export const STYLES = {
  julia: {
    name: 'Julia', blurb: 'Warm paper, near-black type, one red accent. Figtree.',
    bg: '#FAF7F2', ink: '#151515', muted: '#6B6B6B', accent: '#EB0000', accent2: '#151515', paint: '#EB0000', band: '#151515', onBand: '#FFFFFF', hot: '#EB0000', hotInk: '#FFFFFF',
    display: { font: 'Figtree', weight: 800, ls: -0.03 }, body: { font: 'Figtree', weight: 600, ls: -0.005 }, cond: { font: 'Oswald', weight: 600, ls: 0.005 },
    overlayInk: '#FFFFFF', logo: null,
  },
  // Testimonials (Ben, 2026-11-21: "nichts pinkes von teamjulia"): the Digital Founders Camp's colours and vibe
  // (start.digitalfounders.camp: forest green, sun yellow, warm off-white), with today's type and motion, not the
  // site's Roboto Slab ("ziemlich old school ... einfach nur von den Farben her und vom Vibe")
  dfc: {
    name: 'Digital Founders Camp', blurb: 'Forest green, sun yellow, warm off-white. Figtree.',
    bg: '#F4F3EE', ink: '#1C1C1C', muted: '#707070', accent: '#305B2F', accent2: '#1E3B1E', paint: '#E6D04D', band: '#1E3B1E', onBand: '#FFFFFF', hot: '#E6D04D', hotInk: '#1C1C1C',
    display: { font: 'Figtree', weight: 800, ls: -0.03 }, body: { font: 'Figtree', weight: 600, ls: -0.005 }, cond: { font: 'Oswald', weight: 600, ls: 0.005 },
    overlayInk: '#FFFFFF', logo: null,
  },
};
export const DEFAULT_STYLE = 'julia';
