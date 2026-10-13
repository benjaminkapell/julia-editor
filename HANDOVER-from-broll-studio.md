# Handover: fixes and features from B-roll Studio to check in BTA Studio

**For:** the Claude Code session working on BTA Studio (`~/bta-studio`, port 4858)
**From:** the session that built B-roll Studio (`~/broll-studio`, port 4848), 2026-10-13
**Ben's ask:** "Double-check whether these fixes are also in the Behind The Athletes B-roll studio. If they aren't, build them."

BTA Studio was forked from B-roll Studio on 2026-10-13 at 16:07 (BTA commit `54bb596`). B-roll Studio changed after that, and a few earlier fixes are worth confirming too. For each item below:

1. **Check** whether BTA Studio already has it. Use the "How to check" hints, but read the code: BTA may have solved it differently, which is fine.
2. **If it's missing, build it.** Adapt it to BTA's specifics; don't copy files over blindly. BTA has things B-roll Studio doesn't: half-screen `place` (top/bottom/full), `facts` with sources plus the "I checked these facts" render lock, `image` fields with image search, the TikTok safe zone, and caption/hook-box/wordmark avoidance.
3. **Report back to Ben** in plain language (he's not a developer): what was already there, what you built, and what you tested.

The reference implementation for every item is in `~/broll-studio`. Read a change with `git -C ~/broll-studio show <commit>`.

---

## Quick status (from a first look, so please verify)

| # | Item | B-roll Studio commit | BTA Studio, first look |
|---|---|---|---|
| 1 | Moment edits snapping back / getting lost after the first save | `1969c4f` | ✅ looks fixed (save merges in place); check the dropdown part |
| 2 | Preview stutter on pause and timeline scrubbing | `3a7ca6a` | ❌ missing |
| 3 | Suggested alternatives per moment (pre-rendered, click through, swap) | `baa9545` | ❌ missing |
| 4 | Picking a graphic by hand → Claude writes fitting text, flags poor fits | `baa9545` | ❌ missing |
| 5 | Hover-playing video in a tile swallowing clicks | `baa9545` | n/a until #3 exists |
| 6 | App icon | `1751090` | ⚠️ check: probably B-roll Studio's icon or a placeholder |
| 7 | Older fixes from before the fork (smooth split-screen preview, motion blur, atomic writes, ports) | `78eaf5f`, `21e1cc9` | probably present; quick check |

---

## 1. Edits snapping back after the first save

**Symptom Ben saw:** changing a moment's graphic in the dropdown jumped straight back to the old one. Worse, text typed after the first auto-save was silently lost.

**Cause:** `save()` in `public/app.js` replaced the `moments` array with fresh objects from the server response. The cards' event handlers still held the old objects, so every later edit went to a copy nobody looked at, and redrawing showed the original again.

**Fix:** merge the server's cleaned-up values into the same objects in place, and skip the merge if Ben changed something while the request was in flight (a newer save is already queued anyway).

**How to check in BTA:** BTA's `save()` (around `public/app.js:280`) already does `Object.assign(m, { start, end, type, place })` on the existing objects, so this looks fixed. Still check two things:
- The dropdown `onchange` (around line 387): switching graphics should start from the new graphic's `sample` content, then carry over only real text. Values of `select` fields (e.g. `winner: "right"`) must not be carried over as text. B-roll Studio's version is in `1969c4f`. Note that #4 later replaces this with Claude writing the text, so the carry-over only fills the gap while Claude answers.
- Test it: change a moment's graphic three times in a row, then edit a text field. Every change must stick, and `GET /api/projects/<id>` must show the final state.

---

## 2. Preview stutter on pause and while scrubbing the timeline

**Symptom Ben saw:** "when I pause or want to scroll further on the video in the timeline, it still bugs a lot."

**Causes**, measured in the Safari engine (the Mac app is a WKWebView):
- **The video clock is unreliable in WebKit.** During playback `video.currentTime` stutters, repeats values and even jumps **backwards**: we measured −0.06 s and −0.27 s. The graphics are driven by that number, so they jittered and jumped back. On pause it snaps to the real frame, so the graphic jumped there too.
- **Seek storms.** Every `pointermove` on the timeline set `video.currentTime` again before the previous seek had finished.
- **Redrawing while paused.** `tick()` posted a `time` message every animation frame even when nothing changed. A paused 3D (three.js) graphic was re-rendered 60 times a second.
- **Race when scrubbing across moments.** `build()` in `engine/src/scene.js` is async (fonts, stills, module import). Overlapping builds could finish out of order, leaving an older moment's graphic on stage. In the meantime, `time` messages for the new moment were drawn with the old graphic.

**The fix** (`git -C ~/broll-studio show 3a7ca6a`, files `public/app.js` and `engine/src/scene.js`):
- **Smooth clock** in the review page. While playing, the graphics run on the wall clock, anchored to the frames the video actually presents (`video.requestVideoFrameCallback` → `metadata.mediaTime`). Drift is corrected gently (about 8 % per frame) and the clock never goes backwards. It hard-resyncs only on a real jump (more than 0.5 s, e.g. buffering). It re-anchors on play, playing, pause and seeked. Paused or seeking: the exact `video.currentTime`.
- **`seekTo(t)`** replaces every direct `video.currentTime = …` (timeline drag, transcript word click, the card's ▶ Preview). Only one seek runs at a time; the latest target is applied on `seeked`. While dragging, the graphics follow the finger (`seekTarget`) immediately.
- **Post only on change.** `tick()` sends `{type:'time', id, t}` only when the moment id or time changes. After play/pause/seeked it forces one re-post, so the split-screen (pip) footage canvas refreshes.
- **Atomic swap in the scene iframe.** `build()` does all async loading first, then checks a `buildToken`. Only the newest request may dispose the old graphic and swap in. `time` messages carry the moment `id`; if it doesn't match the graphic on stage, the stage hides instead of drawing the wrong one. The old visibility-hidden-while-building toggle is gone.
- **Small extras:** set the play button's icon and the transcript's highlighted word only when they change (not every frame).

**How to check in BTA:** search `public/app.js` for `requestVideoFrameCallback`, `seekTarget` or `seekTo`, and `engine/src/scene.js` for a build token. At the first look none existed: the `tick()` around line 460 posts `time` every frame, and lines 248, 405 and 448 set `video.currentTime` directly.

**BTA-specific care:** BTA places graphics in halves (`place`), so make sure `show()`/`frame(t)` still respects the placement wrapper. The library page's looping hover previews (`pvT0`) are separate; leave them alone.

**How to test.** Playwright's Chromium can't play H.264, so the player is black there. Use WebKit: it's installed (`npx playwright install webkit` already ran on this Mac).
- **Clock test:** wrap `frame.contentWindow.postMessage`, play about 4 s across moments, and record every `time` message. Within one moment, `t` must never decrease. Before the fix the raw `video.currentTime` went backwards during playback.
- **Scrub test:** mouse-down on `.scrub`, move in 40 steps across the whole bar, screenshot `.screen` every 5 steps. Each screenshot must show the right graphic for its position, with no page errors.
- **Seek check:** every graphic should show the same picture at time t however you got there. Load one, jump to t, play forward, jump back, and compare against a fresh load at t (SSIM ≥ 0.985). All 44 B-roll Studio graphics passed. Run it for BTA's own library too, since the new sports graphics may hold state between frames. A graphic that fails must be made deterministic: compute everything from `t`, not from the previous frame.

---

## 3. Suggested alternatives per moment

**Ben's request, in his words:** "I have this long list of these motion graphics, but I really don't know which one to choose … think about what the alternative motion graphics could be … render them as well, but just keep them stored in the backend … a little 'Suggested Alternatives' … I can click through those. I can see the render immediately." He also saw a hand-picked "versus" come out as nonsense ("versus" with "underrated"), and that needs fixing too (see #4).

**What B-roll Studio does now** (`git -C ~/broll-studio show baa9545`):
- **Planner** (`lib/plan.mjs`): every moment in the plan JSON gets `"alternatives": [3 × {template, content, reason}]`. Each one uses a different template, ideally a different kind (3D/object, kinetic type or number, explainer/UI, or an overlay instead of a cutaway). Its content is written for **that** graphic's fields from what is said. `redoMoment` returns alternatives too. A new rule applies to main picks and alternatives alike: *only pick a graphic whose fields can be filled meaningfully from what is said* (a comparison needs two things compared, a number graphic needs a number that was said, and so on).
- **`suggestAlternatives(dir, moments)`** fills in alternatives for plans made before the feature. The review page calls `POST /api/projects/:id/alternatives` automatically the first time it opens a plan without any. It skips the contact sheets unless "cards" are suggested, and takes about 30 s.
- **`shared/templates.mjs`:** `sanitizeMoment` keeps a cleaned-up `alternatives` array (no duplicate templates, at most 4) and exports `altMoment(m, a, duration)`, which turns an alternative into a full moment with its own duration limits.
- **Server** (`server.mjs`): `PUT /plan` keeps the stored alternatives when the incoming moment has none, so a page that loaded earlier can't wipe them. New routes: `GET /previews` (status; it also restarts the worker if clips are missing), `POST /alternatives` and `POST /fill` (see #4).
- **Preview clips** (`lib/previews.mjs`, new): a background worker per project renders a small clip of every main pick and every alternative. Each clip is 540 px wide with no motion blur, composited over the footage with sound, in `projects/<id>/previews/<hash>.mp4` plus a `.jpg` poster. The file name is a hash of template + content + start/end + look, so edits and swaps never show a stale clip, and clips nothing points at are deleted. Alternatives render first. Split screen (pip) extracts its footage frames the same way the full render does. It's kicked after analyze, after a re-plan, after every plan save and after alternatives arrive. A 16 s video took about 1–3 minutes for 24 clips.
- **Review page** (`public/app.js` + CSS):
  - **Strip:** a "Suggested alternatives" strip on each moment card (9:16 tiles with poster, name and kind; hover plays the clip).
  - **Viewer:** clicking a tile opens a viewer over the player. **‹ ›** steps through the *current pick* plus each suggestion, and **Use this** swaps it in.
  - **Swap back:** the previous pick takes the alternative's slot, so Ben can always switch back.
  - **Dropdown:** gets a "Suggested for this moment" group (✦) at the top.
  - **Polling:** `/previews` is polled every 2.5 s while clips are pending, every 10 s otherwise. The strip repaints only when its state changes.

**BTA-specific decisions to make** (ask Ben up front, not halfway through, if they aren't obvious):
- **Placement:** an alternative needs a `place` (half top/bottom or full), chosen with the same rules as main picks (the listener's half, safe zone, captions).
- **Facts:** if an alternative adds facts that weren't said, it needs sources like any other moment. Swapping it in must put that moment under the "I checked these facts" lock. A simpler option: tell the planner that alternatives only use what was said.
- **Images:** alternatives with `image` fields need the same image lookup and cut-out before their preview renders. Otherwise the preview shows empty image slots.
- **Cost:** BTA clips are 30–60 s with 4–6 moments, so expect about 20–30 preview clips per clip. That's fine in the background; check the render time.

---

## 4. Hand-picked graphic → Claude writes the text and says when it doesn't fit

**Symptom Ben saw:** picking "versus" from the full list put the old text into it ("underrated" on one side), which made no sense.

**Fix:** `POST /api/projects/:id/fill {moment, template}` → `fillContent()` in `lib/plan.mjs`. It runs `claude -p --model sonnet --allowedTools ''` with no tools and takes about 5 s:
- **Input:** what is said **during** the moment (wider context only for understanding), the graphic's `use`, `fields` and `sample` as a format example.
- **Output:** `{content, fit: "good"|"poor", why}`. Poor fits put `⚠ Not a great fit: …` into the moment's `reason`, which shows on the card. It never invents numbers.
- **In the UI:** the card shows "Claude is writing the text for this graphic…", with its fields disabled until the answer arrives. If the picked template is one of the suggestions, it swaps instantly instead. The previous pick goes into the alternatives.

**BTA-specific:** BTA's fill must follow BTA's fact rules. Text not said in the clip goes into `facts` with a source, or isn't added at all. Image fields get search strings, not URLs.

---

## 5. Hover-playing video swallowing clicks

Once tiles autoplay a `<video>` on hover, clicks on the moving picture never reached the tile button: no events fired at all, in Chromium. Fix: `.alt .pic > * { pointer-events: none; }`. Check any other place in BTA where a tile swaps in a playing video on hover.

---

## 6. App icon

B-roll Studio now has a real icon (`1751090`): `mac/icon/icon.svg` → `node mac/icon/render.mjs` → `mac/icon/icon.png` → `cd mac && npx tauri icon icon/icon.png -o src-tauri/icons`. Delete the android/ios/Square*/StoreLogo outputs, rebuild and `ditto` into /Applications. Ben's earlier complaint was "all I see is a transparent square".

**How to check in BTA:** compare `~/bta-studio/mac/src-tauri/icons/icon.png` with B-roll Studio's and with what /Applications shows. If BTA Studio shows a blank square, or the same icon as B-roll Studio (both apps sit in the Dock side by side), make a distinct BTA icon in the BTA look. Ask Ben only if the BTA brand colours aren't already in the repo.

---

## 7. Older fixes (before the fork), for a quick check only

- **Smooth split-screen preview:** the split screen in the preview draws frames from the review page's own `<video>` into a canvas in the iframe (`footageVid`), instead of seeking a second video. BTA has `footageVid` ✅.
- **Motion blur:** `lib/render.mjs` uses `SUB = 3` subframes with a centred 180° shutter: `t = (f + ((s + 0.5)/SUB − 0.5) * 0.5) / fps`. BTA has `SUB = 3` ✅; check the shutter formula.
- **Atomic JSON writes:** `writeJSON` in `lib/util.mjs` writes to a temp file and renames, which fixed a race where the page read half-written files. Check it's there.
- **Startup cleanup:** it only runs for the main port, so a second server (library build) doesn't clean up the app's state. BTA has `if (PORT === 4858)` ✅.
- **Library checks over a photo:** `scripts/libshot.mjs` renders overlays over a photo (`/library/_assets/still2.jpg`), not a white page, so legibility over real footage can be judged.

---

## House rules (from Ben's memory, apply to this work)

- **Commit and push** when done. The commit author **must** be `Benjamin Kapell <benjaminkapell@gmail.com>` (`git -c user.name='Benjamin Kapell' -c user.email='benjaminkapell@gmail.com' commit …`). Never use `pt@spirityoga.de`. End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Stop servers by port only:** `kill $(lsof -ti tcp:4858)`. Never use a broad `pkill -f "node server.mjs"`, because B-roll Studio (4848) and the library builders (4949/4959) run alongside.
- **Ask questions before starting**, not mid-task. Reply to Ben in plain language, with copy-paste-ready steps.
- After changing the app, tell Ben to quit (⌘Q) and reopen it. Rebuild the Mac app only if `mac/` changed.
