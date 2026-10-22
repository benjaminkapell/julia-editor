// Where TikTok's For You feed draws its own buttons over a 1080x1920 clip (Ben, 2026-10-22: the hook ran under the
// profile picture). Measured on Ben's screenshot plus the 2026 overlay templates (revid.ai, socialtoolshed.com,
// storycut.com, reformat.video): top 220 px (status bar, LIVE / Following / For You, search), bottom 480 px (name,
// caption growing upward, sound), right column from about mid-height (profile + follow, like, comment, save, share,
// sound disc). Tall phones zoom the 9:16 video to full height and crop its sides (~4.5 % each), which moves the
// right column inward to ~83 % of the width: hence 900 px, not 940. Text and graphics' content stay inside SAFE.
export const SAFE = { left: 75 / 1080, right: 900 / 1080, top: 250 / 1920, bottom: 1440 / 1920 };
export const safeCenterX = (SAFE.left + SAFE.right) / 2; // 0.45: centred text sits a little left of the frame's middle
export const safeWidth = SAFE.right - SAFE.left;
