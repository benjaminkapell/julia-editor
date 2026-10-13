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
};
export const DEFAULT_STYLE = 'black';
