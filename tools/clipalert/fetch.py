"""Step 1: list the newest full BTA episodes and save their German captions as WebVTT."""
import json
import random
import time
from pathlib import Path

import yt_dlp
from youtube_transcript_api import YouTubeTranscriptApi

from config import TRANSCRIPTS, emit, log

CHANNEL_VIDEOS = "https://www.youtube.com/@thebtapod/videos"
MIN_SECONDS = 20 * 60  # full episodes only; skips clips and Shorts-length uploads


def list_episodes(n: int) -> list[dict]:
    opts = {
        "extract_flat": True,
        "playlistend": n * 2,
        "quiet": True,
        "no_warnings": True,
        # German titles instead of the auto-translated English ones
        "extractor_args": {"youtube": {"lang": ["de"]}},
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(CHANNEL_VIDEOS, download=False)
    episodes = []
    for e in info.get("entries") or []:
        if (e.get("duration") or 0) < MIN_SECONDS:
            continue
        episodes.append({
            "rank": len(episodes) + 1,  # 1 = newest
            "id": e["id"],
            "title": e.get("title") or e["id"],
            "url": f"https://www.youtube.com/watch?v={e['id']}",
            "duration": int(e["duration"]),
        })
        if len(episodes) == n:
            break
    return episodes


def vtt_time(t: float) -> str:
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"


def write_vtt(path: Path, snippets) -> None:
    lines = ["WEBVTT", ""]
    for s in snippets:
        text = " ".join(s.text.split())
        if text:
            lines += [f"{vtt_time(s.start)} --> {vtt_time(s.start + s.duration)}", text, ""]
    path.write_text("\n".join(lines), encoding="utf-8")


def fetch(n: int = 20) -> list[dict]:
    """Captions via youtube-transcript-api: yt-dlp's subtitle download gets HTTP 429 from
    YouTube's timedtext endpoint on this network. Manual German subtitles win over auto ones."""
    TRANSCRIPTS.mkdir(parents=True, exist_ok=True)
    cached = TRANSCRIPTS / "episodes.json"
    try:
        episodes = list_episodes(n)
    except Exception as exc:
        if not cached.exists():
            raise RuntimeError(f"Couldn't load the episode list from YouTube ({type(exc).__name__}). Check the internet connection.")
        log(f"YouTube episode list unavailable ({type(exc).__name__}); using the last saved list")
        return json.loads(cached.read_text(encoding="utf-8"))
    api = YouTubeTranscriptApi()
    def known_missing(ep):  # no German captions last time we asked; ask again after 3 days
        marker = TRANSCRIPTS / f"{ep['id']}.none"
        return marker.exists() and time.time() - marker.stat().st_mtime < 3 * 86400
    missing = [ep for ep in episodes if not (TRANSCRIPTS / f"{ep['id']}.de.vtt").exists() and not known_missing(ep)]
    emit("captions", total=len(missing))
    for ep in episodes:
        path = TRANSCRIPTS / f"{ep['id']}.de.vtt"
        if path.exists():
            ep["captions"] = "cached"
            continue
        if known_missing(ep):
            ep["captions"] = None
            continue
        try:
            transcript = api.list(ep["id"]).find_transcript(["de"])
            write_vtt(path, transcript.fetch().snippets)
            ep["captions"] = "auto" if transcript.is_generated else "manual"
            log(f"New captions: {ep['title'][:80]}")
        except Exception as exc:  # one missing transcript shouldn't stop the run
            ep["captions"] = None
            if type(exc).__name__ in ("NoTranscriptFound", "TranscriptsDisabled"):  # not for network errors
                (TRANSCRIPTS / f"{ep['id']}.none").touch()
            log(f"No German captions: {ep['title'][:80]} ({type(exc).__name__})")
        emit("caption_done")
        time.sleep(random.uniform(1.0, 2.5))
    # episodes added by hand (addepisode.py, the "+ New episode" button) stay, even if the listing doesn't show them
    extra = TRANSCRIPTS / "extra.json"
    if extra.exists():
        ids = {e["id"] for e in episodes}
        for e in json.loads(extra.read_text(encoding="utf-8")):
            if e["id"] not in ids:
                episodes.append({**e, "rank": len(episodes) + 1, "captions": "cached" if (TRANSCRIPTS / f"{e['id']}.de.vtt").exists() else None})
    cached.write_text(json.dumps(episodes, ensure_ascii=False, indent=2), encoding="utf-8")
    return episodes

