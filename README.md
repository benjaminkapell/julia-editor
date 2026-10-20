# BTA Studio

> **Fürs Team:** Installation und Bedienung auf Deutsch, ohne Terminal-Wissen: **[ANLEITUNG.md](ANLEITUNG.md)**

Motion-graphics B-roll for **Behind The Athletes** TikTok clips. Drop a finished podcast clip (9:16, captions burned in). BTA Studio transcribes and studies it on your Mac. Claude plans sports and business graphics, looks up and sources any extra facts, and finds pictures of the athletes, clubs and brands. You review and edit the plan, then it renders:

- **the finished clip** with every graphic cut in, and
- **each moment as its own clip**: a transparent `.mov` (ProRes 4444) for CapCut, plus an `.mp4` of the moment over the clip.

Forked from B-roll Studio (`~/broll-studio`, Ben's own TikTok). Both run side by side: BTA Studio on port 4858, B-roll Studio on 4848.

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

## Clip Alert

The **Clip Alert** tab: enter what people search for on TikTok, press **Run**, and BTA Studio finds the strongest moment for each term in the 20 newest YouTube episodes. It then writes Lucas a ready-to-send German message with the episode, timestamps, a link that jumps to the start, the hook line and a caption draft. One run takes about 30–90 s for 4 terms.

- **Captions:** German YouTube captions via `youtube-transcript-api`, because yt-dlp's subtitle download gets HTTP 429. yt-dlp only lists the episodes and their German titles. Each run checks for new episodes and downloads only missing captions. Episodes without German captions are skipped for 3 days.
- **Search:** captions become ~75 s passages with 15 s overlap in SQLite FTS5, rebuilt every run. Claude (`claude-sonnet-5-5` via `claude -p` on the user's plan) turns the term into German keywords; BM25 returns the top 30 passages; Claude picks up to 3 moments as strict JSON (retried once).
- **Checks:** a moment is kept only if its hook line is found in the transcript. The clip start is moved to that line (Claude's own times were off by up to a minute), and the score must be 7 or higher. "Nothing relevant" is a valid result.
- **Output:** every run is saved in `clip-alerts/runs/`, each message in `clip-alerts/alerts/`. **Save to Downloads** writes one Markdown file. `send()` in `tools/clipalert/alert.py` is the place to plug in WhatsApp, Slack or email later.
- Started as the standalone demo `bta-clip-alert` (2026-10-20).

## Use it

Open **BTA Studio** from Applications. It starts the local server itself and stops it when you quit. In a browser: `node server.mjs` → http://localhost:4858

## Setup (already done on Ben's Mac)

```sh
npm install && npx playwright install chromium
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Needs ffmpeg (Homebrew) and the `claude` CLI, logged in. Apple Vision's cut-out needs macOS 14+.

Rebuild the Mac app (it finds `~/bta-studio` and Node by itself, so one build works on every Mac):

```sh
cd mac && npx tauri build --bundles app
ditto "src-tauri/target/release/bundle/macos/BTA Studio.app" "/Applications/BTA Studio.app"
```

## Sharing with the team

- Teammates follow **[ANLEITUNG.md](ANLEITUNG.md)**: download the repo as ZIP, right-click → Öffnen on **„BTA Studio installieren.command“**. It sets up everything (Homebrew, Node, ffmpeg, Python 3.12 + Whisper, Chromium, Claude Code with their own account) and installs the Mac app from the latest GitHub release.
- **Updates:** push to `main`. Teammates see **⬆ Update** in the app (`lib/system.mjs`: git pull with autostash, npm/pip when needed, then the server exits 75 and the Mac app starts it again).
- **A new Mac app** (only when `mac/` changes): build it as above, then
  `ditto -c -k --keepParent "BTA Studio.app" BTA-Studio-mac.zip && gh release create app-vX.Y BTA-Studio-mac.zip` (the installer always takes the latest release).
- New installs start with **“New graphics for every clip” off** (`settings.json` per Mac), so nobody burns Claude usage by accident.

## Files

| Path | What |
|---|---|
| `server.mjs` | local server + job runner |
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
| `tools/clipalert/` | Clip Alert pipeline: `fetch.py` (captions), `ingest.py` (FTS5), `match.py` (Claude + hook check), `alert.py` (message), `run.py` |
| `scripts/` | library build, half adaptation, checks (`libshot.mjs`), wordmark and icon renders |
| `projects/`, `testclips/`, `clip-alerts/` | uploads, renders, test clips and Clip Alert data (not in git) |
