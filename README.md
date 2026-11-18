# Julia Editor

Ben's local editor for **Julia Derndinger's** videos (serial founder, sparring partner for founders): her phone videos in, finished 9:16 clips for **TikTok and Instagram Reels** out. Runs only on Ben's Mac, on port **4988** (library builds 4989).

Copied on 2026-11-18 from Ben's BTA Editor (`benjaminkapell/bens-bta-editor`, with its history) and kept completely separate from it (Ben: "keep Julia and Ben's BTA editor completely separate"): own code, own projects, own graphics drafts, own outputs (`~/Movies/Julia Editor`). The BTA-only parts are out: YouTube archive, 07:00 morning job, Clip Alert, Trends, Comments, Analytics, guest of the week, the phone app, the shorts import, the BTA logo, outro and DM card.

## Use it

Open **Julia Editor** from Applications (it starts the server on port 4988 and stops it on quit), or `node server.mjs` → http://localhost:4988. Rebuild the app: `cd mac && npx tauri build --bundles app`, then copy `src-tauri/target/release/bundle/macos/Julia Editor.app` to /Applications. On **Import**, drop one or many videos straight from the phone:

- **Decide by length** (default): up to 90 s the whole video is one clip, in Julia's own order; longer videos are searched for moments.
- **One clip each**: every video is one clip.
- **Find all moments**: Whisper transcribes the whole video, Claude (`tools/minelocal.py`) finds every strong 25–45 s moment, and each one is cut into a clip automatically, with a cold open.

Videos are imported one after another (`lib/imports.mjs`, state in `sources/<id>/source.json`). On the way in, the sound is brought to TikTok loudness (-16 LUFS: her lapel mic records at about -37). The converted video is deleted once its clips have their sections; the originals stay where they are.

Every clip then goes the BTA engine way (below): pauses and fillers cut (never a spoken word: `tools/wordcheck.py` also checks Whisper's full transcript and puts back what the cut took), camera with zooms, captions in Julia's look, hook title, a **name tag with Julia cut out of a still of the same clip** (there is no photo of her online and her outfit changes per day), a comment question, the red X graphic (`xmark`). Julia's profile lives in `lib/brands.mjs` (Whisper hint, Claude context, look `julia`, captions `julia`).

Next steps (one at a time, Ben reviews each): motion graphics + B-roll prompts for founder topics, posting kit for TikTok + Reels, slides, Mac app, Julia's real brand (fonts, colours, logo) once Ben has her assets.

⚠️ Disk: one clip project is about 0.5 GB.

---

What follows is inherited from Ben's BTA Editor and still describes the engine underneath; BTA-specific parts no longer apply.

## The engine

- **Archive:** every full episode on YouTube (@thebtapod, 43 so far; older episodes are audio-only and can't become video clips). Captions come from YouTube (youtube-transcript-api); where YouTube has none or blocks the IP, Whisper transcribes the episode audio on this Mac (`whisper_fill.py`, audio deleted afterwards).
- **Mining:** Claude (`claude-sonnet-5-5` via `claude -p` on Ben's plan) reads each episode once and keeps its 4–6 strongest standalone 25–45 s clips with hook, why, caption, hashtags, speaker, role, an on-screen hook title (≤ 28 chars) and a score. No gossip about private lives. About 20 s per episode.
- **Search terms:** the Clip Alert run (FTS5 search + Claude) adds moments for what people search on TikTok today; those rank first (+1.5). Later the terms come from TikTok Creator Search Insights (Apify is being tested).
- **Ranking:** score, trending bonus, a small bonus for the 5 newest episodes; one pick per episode; moments made or skipped never come back (`clip-alerts/engine.json`).

## Making a clip (`lib/clipmaker.mjs`, `tools/reframe.py`, `tools/emphasis.py`)

TikTok lives off pace (Ben, 2026-10-20): 25–45 s clips, something changes every 2–3 s, never cheap.

- Only the moment's section is downloaded from YouTube (±6 s, x264 CRF 17); preparing again reuses it. Network errors are retried after 30 s and 90 s; a YouTube block isn't.
- Whisper gives word timestamps; the hook sentence fixes the start (moved back to its sentence start, ≤ 6 s); the clip ends on a sentence end, preferring the shorter one (26–50 s of source).
- **Claude picks** (`emphasis.py`) 4–6 words the camera lands on (the single biggest gets a snap zoom) and a **cold open**: the strongest 1.5–3.5 s line, which opens the clip before the story starts.
- **Pauses and fillers are cut** ("äh", "ähm", pauses over 0.28 s): jump cuts with 8 ms audio fades. Everything after this (captions, shots, graphics) runs on the new timeline; `edit.json` "timeline" maps every output frame to its source frame.
- **Framing per shot:** close-ups get a virtual camera on the face (smoothed path with a dead zone, never jitters); the wide shot becomes the stacked split, guest on top, Mark below (told apart by shirt colour). Cuts are found on the same decode the renderer counts, so a new framing starts on the shot's first frame. The burned-in logo is blanked.
- **Camera rhythm:** every piece creeps in slowly (+3 %), jump cuts inside a shot alternate the zoom level (1.0 ↔ 1.07, hides the jump), the cold open runs tight (1.1), and the picked words get a slow push (1.12) or a snap zoom (1.2, 0.28 s) that lands on the word.
- Rendering is frame by frame with sub-pixel crops (Pillow): `upload.mp4` with all zooms (for the app) and `base.mp4` without (CapCut gets the zoom curves as keyframes), ~40 s per clip.
- Then the normal analysis with captions on, on the BTA stacked layout: half-screen graphics get a true half (0–45 % / 55–100 %), captions sit on the seam in the split and under the face in close-ups.
- **Before each render** the footage follows the plan: while a half-screen graphic runs, close-ups move into the free half (a medium shot), so the graphic never covers the speaker.
- **Starter plan:** hook title (0.15–3.3 s, over the cold open, always at the top under the logo) and the guest's name card ("Athlete intro" with photo, bottom half) in the guest's first close-up run.
- **Graphics plan** (morning clips automatically, others with ✦ Add motion graphics): TikTok density, about one graphic every 4–5 s. Only the hook title sits on the picture; every other graphic is the bottom half or full screen (Ben, 2026-10-21): overlays and splits Claude plans anyway are dropped, a top half becomes the bottom half. The morning's top clip also gets graphics made just for it.
- **The episode's own logo** is found per clip with text recognition ("Behind The Athletes" top right; its position differs a little per episode) and blanked before cropping.

## Brand: logo and outro (from Lucas's "TikTok" Drive folder, 2026-10-21)

- **Logo:** the white "Behind The Athletes" wordmark, top right like on BTA's own Shorts (`assets/brand/logo-overlay.png`, a 1080×1920 layer with a soft shadow for bright backgrounds). It replaces the logo blanked out of the episode footage, and it's hidden during full-screen graphics and the outro.
- **Outro:** `assets/outro.mov` (Lucas's ProRes 4444 with alpha, 4.5 s, not in git: 228 MB). It slides in over the last 0.5 s of the clip and runs on, so every clip is 4 s longer.
- Both are in the final render and on their own tracks in CapCut. Also in `assets/brand/`: the wordmark in white, black and dark green, the 2026 cover and the YouTube logo (not used yet).
- The quality check of engine clips compares the band between the logo and the captions, expects the longer length, and counts 42 dB as invisible (the footage is encoded twice on purpose).

## Open in CapCut (`lib/capcut.mjs`, `tools/capcut/draft.py`)

An editable CapCut 9.4 project: the main track cut at every zoom change (each piece has its zoom as scale), the captions as CapCut text, every rendered graphic (ProRes 4444 with alpha) on its own track, plus the BTA logo and Lucas's outro on their own tracks. Media goes to `~/Movies/BTA Editor/<clip>/` (CapCut is sandboxed). CapCut must be closed while a project is added: the button asks, then quits and reopens CapCut. `CAPCUT_DRY=1` builds without installing. ⚠️ Whether CapCut 9.4 opens these projects is not confirmed yet.

## Posting kit (`lib/posting.mjs`, from the B-roll Studio)

So TikTok search finds the clip (TikTok drops the file's metadata; it ranks by what is said, text on screen, caption + hashtags and the cover). Written on its own after a clip is prepared, planned or cut again, in the background:
- Claude (haiku) names 6 German search seeds, the guest's name first; TikTok's own search suggestions for them (`/api/search/general/sug/` with `app_language=de-DE&region=DE`, no login, unofficial) come back; Claude (sonnet) picks the phrase and writes the caption (phrase in line 1, guest's full name, a question), 4–6 specific hashtags (no #fyp), a comment to pin (BTA as „wir“, points to the full episode) and the cover title. Extra input: the Clip Alert terms (`clip-alerts/terms.json`), the clip's trending term, optional Creator Search Insights screenshots or pasted terms.
- Cover: `cover.png`, 1080 × 1920: a frame from the first 8 s with the guest's face big (never while a half or full-screen graphic is planned: those frames are empty for the graphic), the title on the look's band inside the 3:4 middle of the profile grid, away from the face. „Use player frame“ takes the paused frame.
- `post.json` holds it. Once the caption or comment is edited by hand, later runs leave it alone; only „Write again“ writes it new. Without TikTok's suggestions (endpoint down) Claude estimates the phrase and says so.

## Calls to action, guest of the week, captions (2026-11-01, from the growth research)

BTA had 0 comments per 1,000 views and 0.7 follows per 1,000 views (Hotel Matze 3.2). Every engine clip now gets two more starter cards in the hook title's look and place (under the face; the captions pause while one shows, `titleGaps`): a **comment question** at a sentence break near the middle (`tools/clipalert/ctaquestion.py`, ≤38 characters, "Würdest du …?", "Hilfe oder Quatsch?") and, in the last 5 s before the outro, the **DM card** „Ganze Folge? Schreib uns BEATE per DM“ with the guest's keyword (`lib/keywords.mjs`, the same as the comment replies). Claude's graphics never sit over them. `POST /api/projects/:id/cta` adds both to a clip made before. **Guest of the week** (Today): the engine suggests the guests with the most strong open moments, Ben picks; for 7 days the morning's first clip is that guest's next moment (`P.week.part`). **Captions** (posting kit): „Rolle Name über Thema“, Mark by name when he asks, the week part, the clip's own question, last line „Ganze Folge mit X: schreib uns X per DM“; the pinned comment is a second, sharper question.

## Slides: photo-mode slideshows (`lib/slides.mjs`, `shared/slides.mjs`, `tools/slidewrite.py`, `tools/slidestills.py`)

Ben, 2026-10-31: a slideshow builder that doesn't look like AI slop. The look comes from a study of the slideshows that work on TikTok right now (Diary of a CEO up to 760K, OneFootball up to 2 M, Bundesliga 1.2 M): real pictures only, the person big, short bold white text at the bottom over a dark fade, at most one green accent phrase, a small logo top left, a cover that makes you swipe and a last slide that asks for one thing. Everything comes from the episodes: stills of the guest and what they said. 1080 × 1440 (3:4).
- **Talk**: one moment as a conversation (DOAC's format): two stills per slide, one line under each, read like subtitles; Mark's question opens it when there is one.
- **Quotes**: one theme, 4–6 people from different episodes, one quote per slide with the name under it.
- **Suggest ideas**: Claude reads the strongest mined moments of every episode and plans 8 slideshows.
- **Building** (~3–10 min): the moment in 4K from YouTube (plain https formats first; HLS gives 403s), Whisper, Claude writes the lines with the time span each was said in (fillers out, may shorten, nothing added; English guests translated and marked „übersetzt“), then the best stills of each span: Apple Vision's face capture quality (sharp, eyes open, facing the camera), close-up vs medium shot alternating, Mark vs guest told apart by the faces' feature prints. The episode's burned-in logo is kept out of every crop.
- **Editing**: text (stars make words green), another still, closer/wider, move or delete a slide; each change renders that slide again. Every line shows what was really said; shortened and translated lines are marked.
- **Out**: `slides/<id>/out/NN.jpg`, copied with `caption.txt` (caption, hashtags, TikTok Studio keywords) to `~/Movies/Ben's BTA Editor/Slides/<title>/`.

## Comments: replies to TikTok comments (`lib/comments.mjs`, `tools/comments.py`, `tools/commentreply.py`)

Ben, 2026-11-01: a smart reply to each comment that still gets the person to the full episode, not "Danke! Hier der Link". Every post of the last 30 days on @behindtheathletes, every top-level comment, a reply drafted for each (Ben chose all comments). Fetched without login through TikTok's web comment endpoint (`/api/comment/list/`, unofficial, curl_cffi), on "Fetch new comments" and after the 07:00 morning job. Each post is matched to its clip, slideshow or (by the guest's name) episode, so Claude knows what was said and the episode's other moments; replies answer the comment and tease one concrete thing from the episode. Facts only from that material. Links in TikTok comments can't be tapped, so the way to the episode is the DM keyword **FOLGE** (TikTok's keyword reply, set up by Ben in the app, sends the links). Max 150 characters (TikTok's limit). Comments the account already answered in TikTok are found and marked; "Answered" ticks the rest; "Write again" takes an optional note. Nothing is posted from the editor. State in `clip-alerts/comments/`. Later (Ben): video replies from the archive.

## On the iPhone (`public/m/`, Tailscale)

Ben, 2026-11-01: the logins are on his phone, so comments were copied over WhatsApp. `/m` is a phone web app on the home screen (iPhone, Safari): **Comments** (edit the reply, "Copy & open TikTok" jumps into the TikTok app with TikTok's `snssdk1233://aweme/detail/<id>` link, Answered, Rewrite with a note), **Clips** (rendered clips: play, load, then "Save video" through the share sheet; copy caption; posted) and **Slides** (all slides into Photos the same way). iOS only opens the share sheet right after a tap, so files load first and a second tap saves. The phone reaches the Mac through Tailscale (`tailscale serve --bg 4898`: HTTPS inside Ben's tailnet only, never Funnel), so the server keeps listening on 127.0.0.1. While the editor runs, `caffeinate -s` keeps the Mac awake on power (a closed lid still sleeps).

## Inherited from BTA Studio

## Built for the BTA format

Most BTA clips are a **stacked split**: the guest on top, Mark below, word-by-word captions on the seam, a hook box in the first seconds, and the "Behind The Athletes" wordmark top right. On upload the studio finds all of that (Apple Vision text and face detection), then:

| Placement | What it does |
|---|---|
| **Half screen** (default) | A graphic fills the top or bottom half, usually the listener's. The speaker and the captions stay visible. Every full-screen graphic can also run in a half. |
| **Full screen** | Covers everything for 1–3 s (captions included). For the 1–2 biggest beats. |
| **Overlay** | Transparent, kept clear of faces, captions, the hook box and the wordmark. |

The planner aims for **4–6 moments in a 30–60 s clip**, and its graphics *add* to the captions (numbers, who and what, comparisons, lessons) instead of repeating them.

## Facts and images

- **Facts:** Claude may add context that wasn't said (a title, a salary, a record). It must check each fact with a web search and list it with its source. Those moments show ⚠️, and **Render stays locked until you tick "I checked these facts"**.
- **Images:** an image field takes a search ("Diego Demme", "SSC Neapel"). The studio pulls candidates from Wikipedia, Wikimedia Commons and Openverse, and cuts people out with Apple Vision. On each moment you can search again and pick, paste **any** image or page link (a page link uses its preview image), upload a file, or switch between the cut-out and the full photo. Google, Bing and DuckDuckGo block automated image searches, which is why other web images go in by link. Image rights stay with their owners: the credit and source sit next to every picture.

## Made for this clip

After planning, **every moment gets a brand-new graphic of its own** (`lib/bespoke.mjs`). The planner's pick and its alternatives are only the references. Claude reads their code and frames of the footage, then designs a new graphic for exactly this moment: the beats land on the spoken words (it gets every word with its time), sized for the half it plays in. It takes about 5–8 minutes per graphic, 3 at a time. Until then the library pick plays. When one is ready, the review page swaps it in, and the library pick moves into the suggestions, so you can switch back.

- State per clip: `projects/<id>/bespoke.json`. The graphics are drafts in `library/made-*` (not in git) that only show in their own clip.
- **✦ New graphic for this moment** makes another one, with your note. **✦ Make graphics for this clip** starts it for clips planned before this existed.
- **Keep in library** copies a really good one into the library under a proper name (status ready), so Claude can pick it for other clips.
- If the app was closed mid-build, the builds start again when it opens.

## Choosing graphics

- **Suggested alternatives:** every moment comes with 3 other graphics that would also work, each with its own placement, text, pictures and (sourced) facts. Short preview clips of all of them render in the background (`lib/previews.mjs`, 540 px, in `projects/<id>/previews/`). Hover a tile to play it, click to open the viewer over the player, step through with ‹ ›, and **Use this** swaps it in. The previous pick takes its slot, so you can always switch back. An alternative that adds facts comes in under the "I checked these facts" lock. Plans made before this feature get their alternatives the first time you open them.
- **Picking a graphic by hand:** choose any graphic in a moment's dropdown and Claude writes its text for that moment in a few seconds (`/fill`, with search terms for pictures and sourced facts). If the graphic doesn't really fit what's said, the card says so ("⚠ Not a great fit: …").
- **Smooth preview:** while playing, the graphics run on a steady clock, because WebKit's video time stutters and jumps back. Dragging the timeline does one seek at a time, and only the graphic for the playhead's moment can appear. `node scripts/seekcheck.mjs` proves every library graphic shows the same picture at a given time however you get there.

## Motion-graphics library

`library/<slug>/` holds the graphics Claude picks from, following `library/CONTRACT.md`. Each one works in the three looks, both full screen and in a half.

| Family | Examples |
|---|---|
| Sports data | Scoreboard, race clock, podium, career path, athlete stat card, league table, title count, heart rate, distance route, stat tag |
| Sports visuals | Tactics board, tennis rally, finish line, ball shot, stadium lights, jersey back, athlete intro (cut-out), crest reveal, race lanes, head to head |
| Business & money | Transfer fee, contract (signed / ABGELEHNT), market chart, sponsor wall, in the red, funding round, athlete to founder, fine ticket, multiplier |
| Mindset & BTA | Iceberg 95/5, BTA quote card, pressure gauge, habit grid, summit path, comeback curve, crossroads, balance scale, lesson card, name tag |
| General (from B-roll Studio) | Split-flap, versus, bar compare, growth line, stat ring, medal, year timeline, top ranking, coin stack and more |

- `node scripts/build-library.mjs` builds every brief in `library/briefs.json` that isn't ready yet (headless Claude writes it, renders checks, looks at them and fixes them). It runs on its own server (port 4959) and logs to `library/build.log`.
- `node scripts/adapt-half.mjs` makes the graphics carried over from B-roll Studio work in the half size. It logs to `library/adapt.log`.
- The **Custom graphic** button on each moment has Claude design a new graphic for that moment. It stays a *draft* until you click **Keep in library**.

### Looks

**BTA Black** (default: black, white, BTA green), **Court Green** (the cover's tennis-court green), **BTA White**. Type: Inter ExtraBold (like the wordmark), Bebas Neue for scoreboards and numbers. Fonts are SIL Open Font License.

## Use it

Open **Ben's BTA Editor** from Applications (it starts the server and stops it on quit), or `node server.mjs` → http://localhost:4898. The morning job starts the server itself when it isn't running.

## Setup

```sh
npm ci && npx playwright install chromium
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
scripts/install-morning.sh
```

Needs ffmpeg, Node (also as the JS runtime for yt-dlp) and the `claude` CLI logged in with Ben's account. Mac app: `cd mac && npx tauri build --bundles app`, then copy `src-tauri/target/release/bundle/macos/Ben's BTA Editor.app` to /Applications.

## Files

| Path | What |
|---|---|
| `server.mjs` | local server + job runner, engine routes, morning job |
| `lib/engine.mjs` | candidates, ranking, today's picks, made/skipped state, archive refresh |
| `lib/clipmaker.mjs` | moment → section download → Whisper → hook-exact cut → 9:16 → starter plan |
| `lib/capcut.mjs` | Open in CapCut: spec for `tools/capcut/draft.py`, quit/relaunch CapCut |
| `lib/analyze.mjs` | upload → source.mp4, transcript (Whisper primed with host and guest names), faces, on-screen text, layout, contact sheets, then planning |
| `lib/plan.mjs` | the Claude prompts (whole plan, redo one moment), with web search for facts |
| `lib/images.mjs` | image search, download, person cut-out |
| `lib/previews.mjs` | background preview clips of every pick and alternative |
| `lib/bespoke.mjs` | made-for-this-clip graphics per moment |
| `lib/reviewclips.mjs` | review clips of new library graphics over their real BTA Short |
| `lib/render.mjs` | frame capture, ProRes/MP4 encode, final composite |
| `lib/clipalert.mjs` | Clip Alert tab: starts `tools/clipalert/run.py`, progress, past runs, Save to Downloads |
| `shared/layout.mjs` | stacked/single, caption band, wordmark, half-screen regions |
| `shared/templates.mjs` | template list, placements, image and facts fields |
| `shared/styles.mjs` | the BTA looks and fonts |
| `engine/` | scene engine and basic templates |
| `tools/` | `transcribe.py` (MLX Whisper), `faces.py`, `text.py`, `cutout.py` (Apple Vision) |
| `tools/clipalert/` | `fetch.py` (captions), `whisper_fill.py` (Whisper where YouTube gives none), `ingest.py` (FTS5), `match.py` (search terms), `mine.py` (best moments per episode), `daily.py` (archive refresh), `run.py` (search-term run) |
| `tools/reframe.py` | 16:9 episode section → 9:16: shots, faces, guest/host by shirt colour, close-up crop or stacked split, punch-in zooms, logo blanked |
| `tools/capcut/` | CapCut 9.4 project writer (`draft.py`), cloned from Ben's real projects (`extract_template.py` → `template.json`) |
| `scripts/morning.mjs`, `scripts/install-morning.sh` | the 07:00 launchd job |
| `scripts/` | library build, half adaptation, checks (`libshot.mjs`), wordmark and icon renders |
| `projects/`, `testclips/`, `clip-alerts/` | clips, renders, test clips, the episode archive and engine state (not in git) |
