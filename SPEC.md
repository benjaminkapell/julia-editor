# BTA Studio: build spec (agreed with Ben 2026-10-13)

A local Mac tool for the **Behind The Athletes** TikTok: drop a finished podcast clip → it transcribes and studies it → Claude proposes sports and business motion-graphics B-roll → Ben reviews → it renders. Forked from B-roll Studio (`~/broll-studio`, Ben's own TikTok), which stays untouched.

## Context
- BTA = German-language sports business podcast, host Mark A. Hartmann; guests are elite athletes, coaches and sports executives. Iceberg idea: "Wir zeigen die 95% hinter den 5% Erfolg". New episode every Thursday.
- Clips are cut from long episodes, mostly a **stacked split** (guest top, Mark bottom), word-by-word captions on the seam (~46–54 % height), a hook box in the first seconds, the stacked white "Behind The Athletes" wordmark top right, a "@THEBTAPOD subscribe" pill mid-clip. BTA's editors already put photo B-roll into the listener's half.
- Brand: black, white, BTA green #51A051 (the B, T, A initials), court green #12301A (cover). Amber covers and the purple website are inconsistencies, not brand colours. Wordmark ≈ Inter ExtraBold; cover cards ≈ Bebas Neue / Anton.

## Ben's decisions
- **Input: the finished clip with captions.** The studio only adds B-roll.
- **User: just Ben, as a Mac app** (local, his Claude subscription, no API costs).
- **Facts: Claude may add facts that weren't said, but each is flagged ⚠️** with its source, and rendering is blocked until Ben ticks "I checked these facts".
- **Images: auto-fetched from the web** (athletes, crests, logos, photos). Note: Google/Bing/DuckDuckGo block automated image search, so the auto-search uses Wikipedia + Wikimedia Commons + Openverse; any other web image goes in by pasting its link (page links resolve to their og:image) or uploading.
- **Full-screen graphics may cover the captions** for 1–3 s. (Added on top: a **half-screen** placement that keeps speaker and captions visible, which BTA's format invites and the planner prefers.)
- **Library: all four families**: sports data, sports visuals, business & money, mindset & BTA signature.
- **Density: medium**, 4–6 moments per 30–60 s clip.

## Defaults (from Ben's standing preferences)
- Private repo `benjaminkapell/bta-studio`, commits as `Benjamin Kapell <benjaminkapell@gmail.com>`, commit + push.
- Mac app in /Applications, server on localhost (4858; library build server 4959), light-mode UI.
- Plain-language report.
