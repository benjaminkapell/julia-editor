# Library graphic contract (BTA Studio)

These graphics go into **Behind The Athletes** podcast clips on TikTok: German-language sports business talk, mostly a stacked split (guest on top, host Mark Hartmann below) with burned-in captions on the seam and a small stacked "Behind The Athletes" wordmark top right. The brand is black, white and BTA green, premium and calm, like a sports-broadcast package or a Nike/Apple Fitness spot, never cheesy.

Every graphic lives in `library/<slug>/` with two files:

- `meta.json`: what the planner and the editor know about it
- `scene.js`: the animation, an ES module

## meta.json

```json
{
  "slug": "split-flap",
  "name": "Split-flap board",
  "type": "cutaway",            // "cutaway" (covers the frame OR one half of it, see "Full and half") or "overlay" (transparent, on top of the footage)
  "kind": "sport",              // "sport" (sports data) | "field" (sports visuals) | "business" | "mindset" | "text" | "3d" | "explainer" | "transition"
  "tags": ["travel", "reveal", "word"],
  "use": "One sentence for the planner: WHEN to pick this graphic (what the speaker is saying).",
  "min": 1.4, "max": 3.2,       // seconds it works at
  "fields": {                   // what Ben (and the planner) can fill in. types: text | lines | select | times
    "text": { "type": "text", "label": "Word or number (≤ 12 chars)" },
    "label": { "type": "text", "label": "Small label under it" }
  },
  "sample": { "text": "BERLIN", "label": "Gate 4B" },   // realistic sample content (German, BTA-like), used for checks and thumbnails
  "credit": { "inspiration": ["slug-from-prompt-library"], "notes": "what was borrowed" },
  "status": "ready"             // "building" | "draft" | "ready" | "failed"
}
```

Field types: `text` = string, `lines` = string[] (give `"max"`), `select` = one of `"options"`, `times` = seconds in the source video whose frames you want as images (`ctx.assets.still(t)` returns a loaded `<img>`), `image` = a real picture found on the web (give `"kind"`: `"person"`, `"logo"` or `"photo"`). An image field's `sample` is a search like `{ "q": "Diego Demme", "kind": "person" }`; in your scene, `ctx.assets.image('<field>')` returns the loaded `<img>` or null.

## scene.js

```js
import { el, Card, stage, rand } from '/engine/src/util.js';
import { KineticText, fitSize } from '/engine/src/text.js';
import { Stroke, loop, wave, check, star4, sparkle } from '/engine/src/paint.js';
import { Odometer, band, cutaway, faceTools, textWidth, ease, seg, lerp, clamp, spring, shadow } from '/engine/src/kit.js';
import { wrap, bigLines } from '/engine/templates/cutaways.js';
import * as THREE from 'three';   // only if you need 3D
import { gsap } from 'gsap';        // optional: GSAP timelines (see "GSAP" below)

export default function create(ctx) {
  // build every element ONCE here
  return {
    frame(t) { /* pose everything for time t (seconds from 0 to ctx.d) */ },
    dispose() { /* release WebGL renderers etc. (required if you create one) */ },
  };
}
```

### ctx

| key | what |
|---|---|
| `ctx.root` | a 1080 × `stage.H` div. Put everything inside it. |
| `stage.W`, `stage.H` | design size. Width is always 1080; height follows the video (1920 for 9:16, 608 for 16:9). Lay out relative to `stage.H`. |
| `ctx.d` | duration in seconds. The graphic must finish its exit by `ctx.d`. |
| `ctx.content` | the fields from meta.json, filled in. Always fall back to sensible defaults when a field is empty. |
| `ctx.style` | the look Ben picked (see below). Use ONLY these colours and fonts. |
| `ctx.assets.still(t)` | `<img>` of the source video at second `t` (for `times` fields), or null. |
| `ctx.assets.image(field)` | `<img>` for an `image` field, or **null** (no picture found, or Ben removed it). `person` images are cut out: a transparent PNG of the person, cropped to them (head at the top). `logo` = a crest or brand logo (any shape, may be transparent). `photo` = a normal photo (cover-crop it). **Always design a strong fallback for null** (type only). |
| `ctx.assets.logo` | `<img>` of the stacked BTA wordmark ("Behind / The / Athletes", B, T, A in green), white or black to suit the look. Use it rarely, for sign-offs and BTA-signature moments only. |
| `ctx.place`, `ctx.region` | `'full'`, `'top'` or `'bottom'`, and `{ top, h, fullH }` in px. For half placements `stage.H` is already the half's height: just lay out relative to `stage.W`/`stage.H`. |
| `ctx.safe` | `{ x0, x1, y0, y1 }` in this stage's px: the part TikTok's buttons leave free. Keep text and the focal point inside (see "TikTok safe zone"). |
| `faceTools(ctx)` | `{ at(t), avg, zone() }`: where the speaker's face is, and a free y-position away from it. **Overlays must not cover the face.** |

### ctx.style (the look)

```
bg, ink, muted, accent, accent2, paint, band, onBand, overlayInk
display: { font, weight, ls (letter-spacing em), scale? }   // headlines (Inter ExtraBold, tight): fontFamily `"${font}"`, fontWeight weight
body:    { font, weight, ls }                               // labels
cond:    { font, weight, ls }                               // condensed all-caps (Bebas Neue): scoreboards, big numbers, cover-card type
```

The three looks are **BTA Black** (black / white / BTA green #51A051, the TikTok look and the default), **Court Green** (deep tennis-court green #12301A / white / lighter green, the podcast cover) and **BTA White** (white / black / green). **Your graphic must look intentional in all three**: never hard-code a colour (white/black only via `ink`/`bg`), and check contrast (`onBand` is the readable colour on `band`). Green is an accent: one focal element, not everything.

### Full and half

Every `cutaway` graphic is placed either full screen (1080 × 1920) or into **one half** of a stacked clip (1080 × about 850, the other half and the captions stay visible). Most BTA moments use a half. So **design for both**: lay out from `stage.W` and `stage.H`, size type with `Math.min(stage.W, stage.H)` in mind, keep the focal point centred, and don't depend on a tall canvas. The check renders a fourth row in the half size: it must look just as good there.

**TikTok safe zone.** On the For You page TikTok draws its own buttons over the clip: the "Following / For You" bar and search on top (~250 px), the like/comment/share column on the right (~180 px), name, description, music line and nav bar at the bottom (~480 px). So on the full 1080 × 1920 screen, all text and the focal point stay inside **x 75–900, y 250–1440** (`/shared/safe.mjs`). `ctx.safe` is that box in your stage's own pixels `{ x0, x1, y0, y1 }` (for a half it is the part of the half that is free); centre your type on `(ctx.safe.x0 + ctx.safe.x1) / 2`, not on `stage.W / 2`, and fit it to `ctx.safe.x1 - ctx.safe.x0` (825 px). (`ctx.region.safeH` is the older, looser rule the existing graphics were built with: use `ctx.safe`.) Backgrounds still fill the whole stage. The engine checks every graphic (engine/src/safefit.js) and shrinks and shifts text that leaves the box, but a graphic designed for it looks better than a corrected one.

### GSAP (optional, for smoother motion)

GSAP 3 and all its plugins are available: `import { gsap } from 'gsap'`, plugins from `'gsap/SplitText.js'`, `'gsap/DrawSVGPlugin.js'`, `'gsap/MorphSVGPlugin.js'`, `'gsap/MotionPathPlugin.js'`, `'gsap/CustomEase.js'` (register them with `gsap.registerPlugin(...)`). Use it only as a **paused, seeked timeline**, so the graphic stays deterministic:

```js
const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
tl.from(words, { yPercent: 110, stagger: 0.06, duration: 0.5 }, 0.3)
  .to(bar, { scaleX: 1, duration: 0.7, ease: 'expo.out' }, 0.5);
return { frame(t) { tl.totalTime(Math.min(t, tl.duration())); shell.frame(t, ctx.d); }, dispose() { tl.kill(); split?.revert(); } };
```

- Build the timeline once in `create`, then **only** `tl.totalTime(t)` in `frame(t)`. Never `play()`, `gsap.to()` outside a paused timeline, `repeat: -1`, `yoyo` with random, `onUpdate` side effects that accumulate, or `gsap.utils.random` (use `rand(seed)`).
- An element is animated either by GSAP or by your own code in `frame`, never both (GSAP caches transforms).
- `SplitText` runs after the fonts are loaded (they are, before `create`). Kill the timeline and `revert()` splits in `dispose()`.
- Plain closed-form motion (`ease`, `seg`, `spring`) is still fine. Use GSAP where it really helps: per-letter/per-word text, line drawing (DrawSVG), shape morphs, staggered lists, motion along paths.

### Maps (optional)

For countries, continents and routes: `import { geoNaturalEarth1, geoMercator, geoPath, geoInterpolate } from 'd3-geo'` and `import { feature } from 'topojson-client'`. The world (Natural Earth via world-atlas, countries with ISO numeric ids and `properties.name`) is a local file. Load it with top-level await at the top of scene.js, so it's ready before `create`:

```js
const world = await (await fetch('/library/_assets/world-50m.json')).json();   // or world-110m.json (lighter, coarser)
const countries = feature(world, world.objects.countries).features;
```

Draw it as SVG paths (`geoPath(projection)(f)`), in the style's colours. Fit the projection to the region you need (`projection.fitExtent`), not the whole globe, and keep it deterministic like everything else.

### Rules

1. **Deterministic.** `frame(t)` must produce the same image for the same `t`, in any order. Don't use `Math.random()` (use `rand(seed)`), `Date`, `requestAnimationFrame`, timers, CSS transitions or animations, or physics that accumulates. Use closed-form motion: `ease.*`, `spring(dt, hz, damping)`, `seg(t, a, b)`.
2. **Cutaways** cover the whole frame from about 0.25 s until shortly before `ctx.d`, then get out of the way: the footage returns at `ctx.d`. `cutaway(ctx, { bg })` gives you a panel that circle-reveals in and slides out, plus `.paint` (an SVG for strokes); call `shell.frame(t, ctx.d)` every frame. You can also do your own entrance and exit, but the first and last frames should show the footage (transparent) or be clearly mid-transition.
3. **Overlays** are transparent, sit in free space (`faceTools(ctx).zone(heightPx)` keeps clear of faces, the burned-in captions, the hook box and the wordmark), stay legible over any footage (use bands, cards or shadows), and wipe out in the last 0.2 s. Never repeat the spoken words: the captions already show them.
4. **Type.** Big, confident, few words, in German as the sample shows ("2,5 Mio. €", "36.000 $", "3× Weltmeister"). Use `KineticText` for type that morphs or rolls; `fitSize` / `bigLines` to fit the safe width (825 px, centred in `ctx.safe`). Min 44 px for anything that must be read.
5. **Motion.** Every move eases. Stagger, overshoot with taste, hold long enough to read (≥ 0.6 s for the key moment). One clear focal point at a time. No jitter, no linear slides, no fades-only.
6. **3D (three.js).** One `WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })` on a canvas inside `ctx.root`, `setPixelRatio(window.devicePixelRatio)`, size `stage.W × stage.H`, `outputColorSpace = SRGBColorSpace`, `toneMapping = NeutralToneMapping`. Render inside `frame(t)`. In `dispose()`, call `renderer.dispose()` and `renderer.forceContextLoss()`. Clean studio lighting (RoomEnvironment from `three/addons/environments/RoomEnvironment.js` + one key light) and colours from the style. Text on 3D surfaces goes through CanvasTexture using the style fonts.
7. **Fonts** are already loaded: style.display.font and style.body.font. Canvas text: `ctx2d.font = \`${weight} ${size}px "${font}"\``.
8. **No external assets** or network requests (except `ctx.assets`). Everything else is drawn in code: no clip-art, no emoji. Sports objects (balls, pitches, courts, trophies, jerseys) are drawn with SVG/canvas/three.js, simplified and premium.
9. **Taste.** Avoid generic AI-motion tells: no corner labels or "eyebrow" kickers, no random floating blobs, no rainbow gradients, no glassmorphism, no lens flares, no fake "sports" clichés (flames, lightning, metallic chrome). Design like a senior motion designer making a premium sports-broadcast package: strong grids, real typography, crisp lines, one green accent.

## Check your work

`node /Users/ben/bta-studio/scripts/libshot.mjs <slug>` renders 8 moments of the graphic using `meta.json`'s `sample` into `library/<slug>/check.png`: rows 1-3 are the three looks full screen, row 4 (cutaways) is the BTA Black look in the bottom half of a real stacked BTA clip. It prints any page errors. Image fields get sample pictures (a cut-out footballer, a logo, a stadium photo). The magenta dashed box is TikTok's safe zone: keep text inside it. Open check.png with Read, look hard, fix, repeat. It also writes `thumb.jpg`.

## Sound cues (Ben's BTA Editor)

Subtle sound effects are mixed under the voice. The entrance of the graphic gets a sound automatically; if something
inside the animation deserves one (a stamp hits, a medal snaps in, list items appear), return `sounds` from `create`:
`return { sounds: [{ t: tHit, s: 'thud' }], frame(t) { … } }` with `t` computed from your own timing variables.
0–3 cues, never before 0.3 s or in the exit, only role names from `/assets/sfx/GUIDE.md` (read it for which to use; the editor picks one of several sounds per role).
