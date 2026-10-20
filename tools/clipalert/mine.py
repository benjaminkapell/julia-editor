"""mine.py — the best standalone TikTok moments of each episode, found once and kept.

Search terms find moments for what people search today; mining gives the engine a backlog for every
other day. Claude reads one whole episode and returns its 4-6 strongest clip moments in the same shape
as match.find_moments (hook-checked the same way). Results: mined/<video_id>.json.
    mine.py [max_episodes]     newest unmined episodes first
"""
import json
import sqlite3
import sys

from config import DATA, DB_PATH, emit, log
from llm import ask_json
from match import BTA_CONTEXT, MAX_CLIP, MIN_CLIP, MIN_SCORE, SELECT_SCHEMA, snap_to_hook, timed_lines, validate, with_retry

MINED = DATA / "mined"

MINE_SYSTEM = f"""{BTA_CONTEXT}

You read one whole BTA episode (transcript lines with [mm:ss] or [h:mm:ss] timestamps) and pick its 4 to 6 strongest TikTok clips:
moments that work on their own, without the rest of the episode, for someone scrolling past.

What makes a strong BTA clip:
- a known name (athlete, club, coach) and a concrete detail: a number, a salary, a contract, a decision
- a curiosity gap in the first sentence; ideally the clip starts mid-story
- insider business content (money, contracts, careers, life after sport) beats generic motivation
- a clear ending: the clip lands its point within {MIN_CLIP} to {MAX_CLIP} seconds

Rules:
- start_seconds and end_seconds come from the timestamps shown; the clip starts on the first sentence of the hook.
- hook_line: the clip's opening sentence quoted as spoken (fix obvious caption misspellings of names only).
- why: one sentence on why this works as a TikTok clip.
- caption: German TikTok caption, 1 to 2 short sentences with the known names, a curiosity gap; no hashtags inside.
- hashtags: 3 to 5, each starting with #.
- speaker: full name of the person speaking (Mark Hartmann is the host). speaker_role: who they are, ≤ 36 characters, German.
- hook_title: on-screen title for the first seconds, German, ≤ 28 characters.
- score 1 to 10: 9-10 = would stop the scroll with a name or number; 7-8 = clearly clip-worthy; lower = skip it.
- No gossip about private life (breakups, family drama): BTA isn't a tabloid.
- Names: the transcript is automatic speech recognition, so names are often misspelled ("Matthias Gitzel" is Mathias Gidsel, "Gelland" is Hermann Gerland). In hook_title, caption, hashtags, speaker and speaker_role always spell people, clubs and places correctly (episode title + your knowledge of sport). hook_line stays as spoken.
- video_id must be the id shown."""


def mine(db: sqlite3.Connection, ep: sqlite3.Row) -> dict:
    vid = ep["video_id"]
    text = f"## Episode: {ep['title']} (video_id: {vid})\n{timed_lines(db, vid)}"
    spans = {vid: [[0.0, 1e9]]}

    def call():
        data = ask_json(MINE_SYSTEM, text, SELECT_SCHEMA, effort="medium")
        return validate(data["moments"], spans)
    moments = with_retry(call, f"mine {ep['title'][:40]}")
    for m in moments:
        m["episode_title"] = ep["title"]
        snap_to_hook(db, m)
    moments = sorted((m for m in moments if m["hook_found"] and m["score"] >= MIN_SCORE), key=lambda m: -m["score"])
    return {"video_id": vid, "title": ep["title"], "moments": moments}


def main(limit: int) -> None:
    MINED.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    todo = [ep for ep in db.execute("SELECT * FROM episodes ORDER BY rank") if not (MINED / f"{ep['video_id']}.json").exists()][:limit]
    emit("mine", total=len(todo))
    for ep in todo:
        try:
            r = mine(db, ep)
            (MINED / f"{ep['video_id']}.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
            log(f"{len(r['moments'])} moments in {ep['title'][:70]}")
        except Exception as exc:
            log(f"Couldn't mine {ep['title'][:70]}: {str(exc)[:200]}")
        emit("mine_done")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 6)
