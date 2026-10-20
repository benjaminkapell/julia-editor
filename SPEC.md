# Ben's BTA Editor: decisions

From the TikTok kickoff with Lucas (2026-10-20) and Ben's answers the same day.

- Ben owns the TikTok channel from Thursday 2026-10-22: **one clip a day**; a hot topic gets an extra clip or replaces the day's clip. Instagram stays with Lucas. TikTok may look different from Instagram (fonts included).
- **A separate app, only on Ben's Mac** ("Ben's BTA Editor", ~/bens-bta-editor, private repo). The team's BTA Studio keeps its Clip Alert tab as it is; all further automation lives here.
- **Editing happens in CapCut**, if the CapCut import works: "Open in CapCut" writes an editable project. If it doesn't work, the app gets more editing of its own.
- **Morning prep, graphics on click:** at 07:00 the engine prepares the top 3 clips without Claude-heavy motion graphics; "✦ Add motion graphics" plans them per clip.
- Footage comes from YouTube (raw files are ~130 GB per camera; Lucas pulls old episodes from YouTube too).
- Search terms: conservative. Big topics (e.g. "NFL comes to Berlin") yes; gossip about private lives never.
- Claude runs on Ben's plan through `claude -p` (no API key).
