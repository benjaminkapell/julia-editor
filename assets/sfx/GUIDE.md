# Sound cues for graphics (Ben's BTA Editor)

Ben, 2026-10-21: subtle sound effects give the clips more spice. They are mixed 7–14 dB under the voice in the final
render (lib/sfx.mjs). Every half-screen or full-screen graphic already gets an **entrance sound** automatically
(a sweep or whoosh when its panel comes in, at t ≈ 0.12 s), and the hook title pops. A graphic adds its own cues
only for the moments **inside** its animation that deserve one.

## How a graphic declares cues

`create(ctx)` returns `sounds` next to `frame`:

```js
return {
  sounds: [{ t: tStamp, s: 'thud' }],   // t = seconds into the moment (0 … ctx.d), s = a sound below
  frame(t) { … },
};
```

Compute `t` from the scene's own timing variables (the same ones `frame()` uses), so the sound lands on the
frame where the thing happens: the stamp touches the paper, the medal snaps in, the number stops rolling.

## Rules

- **0–3 cues per graphic.** Lists/steps may click once per item, up to 5. Many graphics need none: the entrance is enough.
- **Never before t = 0.3 s** (the entrance sound is there), never in the exit (the last ~0.4 s), never two within 0.25 s.
- Only for real events: an impact, a reveal, a number landing, an item appearing. Not for slow drifts or pushes.
- Pick by meaning, keep it calm: BTA is premium sports broadcast, never cartoon. When unsure, a softer sound or none.
- Only the sounds below (exact names).

## The sounds

| name | group | use it for |
|---|---|---|
| `pop` | pop | something small appears (badge, sticker, label) — the hook title uses it |
| `pop-soft` | pop | a gentle appear: a portrait, a crest, a card settling |
| `pop-dry` | pop | a crisp appear: a tag, a chip, a pin dropping into place |
| `sweep`, `sweep-fast`, `sweep-tech` | move | a panel/card sliding in (used for entrances automatically) |
| `whoosh`, `whoosh-cine`, `swipe-zoom` | move | a big full-screen move, a zoom through, a fast transition inside the graphic |
| `paper` | move | a sheet, a contract, a poster sliding |
| `page` | move | a page/card flipping, a calendar page |
| `thud` | hit | a stamp, a heavy object landing, a verdict slamming down |
| `impact` | hit | a clash, two things colliding, a hard hit |
| `money-drop` | hit | a bag of money / a price landing |
| `click` | tick | list items, check marks, small UI steps |
| `click-soft` | tick | typewriter-like letters, a soft step |
| `tick` | tick | a clock tick, a digit flipping, a counter step |
| `shutter` | tick | a photo, a freeze frame, a camera flash |
| `ding` | payoff | a correct answer, a target hit, a positive result |
| `chime` | payoff | a medal, a trophy, an achievement unlocking |
| `coins` | payoff | money adding up, a payout, a transfer fee revealed |
| `riser` | payoff | tension building up to a reveal (put `t` on the reveal: the riser ends there) |
| `whistle` | theme | a referee moment: kick-off, final whistle, a foul |
| `heartbeat` | theme | pressure, nerves, heart rate |
| `glitch` | theme | breaking news, a ticker, a digital glitch |
