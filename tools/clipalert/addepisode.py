"""addepisode.py <youtube link> — one episode into the archive right now (Ben, 2026-10-22: the "+ New episode" button).

The same steps the morning job runs for new episodes on the BTA channel, for exactly this video:
the video's details (a full episode: 20 min or more), German captions from YouTube or else Whisper on its audio,
the search index, the moments (mine.py) and the spelling of names (fixnames.py).
Episodes that aren't in the channel listing (an older one, another channel) are kept in transcripts/extra.json, so the
morning job's fresh listing doesn't drop them. Progress as JSON lines (config.emit); the last line is
{"event": "done", "id", "title", "moments"}.
"""
import json
import re
import sqlite3
import sys

import yt_dlp
from youtube_transcript_api import YouTubeTranscriptApi

import fixnames
import mine
from config import DATA, DB_PATH, TRANSCRIPTS, emit, log
from fetch import MIN_SECONDS, write_vtt
from ingest import ingest
from whisper_fill import transcribe

EXTRA = TRANSCRIPTS / "extra.json"


def video_id(link: str) -> str:
    m = re.search(r"(?:v=|youtu\.be/|shorts/|live/|embed/)([\w-]{11})", link) or re.fullmatch(r"\s*([\w-]{11})\s*", link)
    if not m:
        raise SystemExit("That isn't a YouTube link.")
    return m.group(1)


def main(link: str) -> None:
    vid = video_id(link)
    emit("phase", phase="details")
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "extractor_args": {"youtube": {"lang": ["de"]}}}) as y:
        info = y.extract_info(f"https://www.youtube.com/watch?v={vid}", download=False)
    title, duration = info.get("title") or vid, int(info.get("duration") or 0)
    if duration < MIN_SECONDS:
        raise SystemExit(f"This video is {max(1, duration // 60)} min long ({title.strip('„“\"')}): only full episodes (20 min or more) go into the archive.")
    if "thebtapod" not in (info.get("uploader_id") or "") and "Behind The Athletes" not in (info.get("channel") or ""):
        log(f"Note: this video is from {info.get('channel')}, not the BTA channel")
    ep = {"id": vid, "title": title, "url": f"https://www.youtube.com/watch?v={vid}", "duration": duration}
    log(f"Episode: {title} ({duration // 60} min)")

    # the episode list: in front, ranked first (the newest); kept in extra.json so the morning listing doesn't drop it
    TRANSCRIPTS.mkdir(parents=True, exist_ok=True)
    listed = TRANSCRIPTS / "episodes.json"
    eps = [e for e in (json.loads(listed.read_text(encoding="utf-8")) if listed.exists() else []) if e["id"] != vid]
    eps = [{**ep, "rank": 1}] + [{**e, "rank": i + 2} for i, e in enumerate(eps)]
    extra = [e for e in (json.loads(EXTRA.read_text(encoding="utf-8")) if EXTRA.exists() else []) if e["id"] != vid] + [ep]
    EXTRA.write_text(json.dumps(extra, ensure_ascii=False, indent=2), encoding="utf-8")

    emit("phase", phase="captions")
    vtt = TRANSCRIPTS / f"{vid}.de.vtt"
    if vtt.exists():
        eps[0]["captions"] = "cached"
    else:
        try:
            t = YouTubeTranscriptApi().list(vid).find_transcript(["de"])
            write_vtt(vtt, t.fetch().snippets)
            eps[0]["captions"] = "auto" if t.is_generated else "manual"
            log("German captions from YouTube")
        except Exception as exc:
            log(f"No captions from YouTube ({type(exc).__name__}): Whisper transcribes the episode on this Mac (a few minutes)")
            emit("phase", phase="whisper")
            transcribe(ep)
            eps[0]["captions"] = "whisper"
    listed.write_text(json.dumps(eps, ensure_ascii=False, indent=2), encoding="utf-8")

    emit("phase", phase="index")
    ingest()
    emit("phase", phase="mine")
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    row = db.execute("SELECT * FROM episodes WHERE video_id = ?", (vid,)).fetchone()
    if row is None:
        raise SystemExit("The episode didn't make it into the search index.")
    r = mine.mine(db, row)
    emit("phase", phase="names")
    try:
        r["name_fixes"] = fixnames.fix(r) if r["moments"] else []
        r["names_checked"] = True
    except Exception as exc:
        log(f"Couldn't check the names ({str(exc)[:120]})")
    (DATA / "mined").mkdir(parents=True, exist_ok=True)
    (DATA / "mined" / f"{vid}.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"{len(r['moments'])} moments found")
    emit("done", id=vid, title=title, moments=len(r["moments"]))


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except SystemExit as e:
        emit("error", text=str(e))
        sys.exit(1)
    except Exception as e:
        emit("error", text=f"{type(e).__name__}: {str(e)[:400]}")
        sys.exit(1)
