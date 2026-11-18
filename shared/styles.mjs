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
};

// display = headlines (the wordmark's heavy, tight grotesk), body = labels,
// cond = condensed all-caps for scoreboards, numbers and cover-card type.
// paint = marker colour; band = marker band behind overlay words; onBand = readable colour on band/accent.
export const STYLES = {
  black: {
    name: 'BTA Black', blurb: 'The TikTok look: black, white type, BTA green as the one accent.',
    bg: '#000000', ink: '#FFFFFF', muted: '#8C8C8C', accent: '#51A051', accent2: '#FFFFFF', paint: '#51A051', band: '#51A051', onBand: '#FFFFFF',
    display: { font: 'Inter', weight: 800, ls: -0.045 }, body: { font: 'Inter', weight: 600, ls: -0.01 }, cond: { font: 'Bebas Neue', weight: 400, ls: 0.01 },
    overlayInk: '#FFFFFF', logo: '/assets/brand/bta-wordmark-light.png',
  },
  court: {
    name: 'Court Green', blurb: 'The podcast cover: deep tennis-court green, white type and lines.',
    bg: '#12301A', ink: '#FFFFFF', muted: '#9DB8A3', accent: '#5DB85D', accent2: '#FFFFFF', paint: '#5DB85D', band: '#FFFFFF', onBand: '#12301A',
    display: { font: 'Inter', weight: 800, ls: -0.045 }, body: { font: 'Inter', weight: 600, ls: -0.01 }, cond: { font: 'Bebas Neue', weight: 400, ls: 0.01 },
    overlayInk: '#FFFFFF', logo: '/assets/brand/bta-wordmark-light.png',
  },
  white: {
    name: 'BTA White', blurb: 'Bright: white, black type, BTA green. Stands out after dark footage.',
    bg: '#FFFFFF', ink: '#000000', muted: '#6B6B6B', accent: '#51A051', accent2: '#12301A', paint: '#51A051', band: '#000000', onBand: '#FFFFFF',
    display: { font: 'Inter', weight: 800, ls: -0.045 }, body: { font: 'Inter', weight: 600, ls: -0.01 }, cond: { font: 'Bebas Neue', weight: 400, ls: 0.01 },
    overlayInk: '#FFFFFF', logo: '/assets/brand/bta-wordmark-dark.png',
  },
  // Julia Derndinger's clips (lib/brands.mjs; Ben, 2026-11-17): no brand colours yet, so a neutral look with one red
  // accent (the red of Ben's X, #EB0000) and no BTA logo
  julia: {
    name: 'Julia', blurb: 'Neutral: white, black type, one red accent. No BTA logo.',
    bg: '#FFFFFF', ink: '#0B0B0B', muted: '#6B6B6B', accent: '#EB0000', accent2: '#0B0B0B', paint: '#EB0000', band: '#0B0B0B', onBand: '#FFFFFF', hot: '#EB0000', hotInk: '#FFFFFF', // hot: the CTA card's pill and key word
    display: { font: 'Inter', weight: 800, ls: -0.045 }, body: { font: 'Inter', weight: 600, ls: -0.01 }, cond: { font: 'Bebas Neue', weight: 400, ls: 0.01 },
    overlayInk: '#FFFFFF', logo: null,
  },
};
export const DEFAULT_STYLE = 'julia';
