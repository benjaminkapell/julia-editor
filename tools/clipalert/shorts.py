"""shorts.py — BTA's published YouTube Shorts, for the "did Lucas already use this moment?" check.

    shorts.py [limit]                      list @thebtapod/shorts; get the text of up to <limit> new ones, newest first
    shorts.py check <video_id> <s> <e>     JSON: which Shorts overlap this episode moment (seconds in the episode)
    shorts.py checkmany < moments.json     the same for many moments at once

Text: BTA Studio's research transcripts when they exist (69 Shorts, Whisper), else the YouTube captions (slow pace),
else (captions blocked or missing) Whisper on the Short's audio, which is only a minute long. Each run takes at most
<limit> new ones and stops at the first download block; the morning job continues the next day.
Instagram and TikTok Ben checks himself.
Matching: 4-word sequences. A Short cut from the same passage shares most of its 4-grams with the moment, even though
its captions and the episode transcript come from different speech recognition.
"""
import json
import random
import re
import sqlite3
import sys
import time
from pathlib import Path

import yt_dlp
from youtube_transcript_api import YouTubeTranscriptApi

from config import DATA, DB_PATH, emit, log

SHORTS = DATA / "shorts"
INDEX = SHORTS / "index.json"
RESEARCH = Path.home() / "bta-studio" / "research" / "transcripts"
LIKELY, PARTLY = 0.08, 0.04  # share of a Short's 4-grams in the moment; unrelated texts: median 0, 99th percentile 0.006


def grams(text: str, n: int = 4) -> set:
    w = re.findall(r"\w+", text.lower())
    return {" ".join(w[i:i + n]) for i in range(len(w) - n + 1)}


def load() -> list:
    return json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else []


def update(limit: int) -> None:
    SHORTS.mkdir(parents=True, exist_ok=True)
    with yt_dlp.YoutubeDL({"extract_flat": True, "quiet": True, "no_warnings": True, "extractor_args": {"youtube": {"lang": ["de"]}}}) as y:
        entries = y.extract_info("https://www.youtube.com/@thebtapod/shorts", download=False).get("entries") or []
    known = {s["id"]: s for s in load()}
    index = []
    for rank, e in enumerate(entries, 1):
        s = known.get(e["id"], {"id": e["id"], "text": None})
        s.update(title=e.get("title") or s.get("title") or "", url=f"https://www.youtube.com/shorts/{e['id']}", rank=rank)
        if s["text"] is None and (RESEARCH / f"{e['id']}.json").exists():
            s["text"] = json.loads((RESEARCH / f"{e['id']}.json").read_text(encoding="utf-8")).get("text", "")
        index.append(s)
    api, fetched, captions_ok = YouTubeTranscriptApi(), 0, True
    todo = [s for s in index if s["text"] is None][:limit]
    emit("shorts", total=len(todo))
    for s in todo:
        try:
            if captions_ok:
                try:
                    s["text"] = " ".join(x.text for x in api.list(s["id"]).find_transcript(["de", "en"]).fetch().snippets)
                except Exception as exc:
                    if type(exc).__name__ not in ("NoTranscriptFound", "TranscriptsDisabled"):
                        captions_ok = False  # blocked for today: Whisper for the rest of this run
                        log(f"YouTube captions blocked ({type(exc).__name__}); transcribing the Shorts' audio instead")
                    s["text"] = whisper_text(s["url"])
            else:
                s["text"] = whisper_text(s["url"])
            fetched += 1
        except Exception as exc:
            err = (getattr(exc, "stderr", b"") or b"").decode("utf-8", "ignore") if isinstance(getattr(exc, "stderr", None), bytes) else str(getattr(exc, "stderr", "") or exc)
            if re.search(r"not a bot|Sign in to confirm|HTTP Error 429", err):
                log("YouTube is blocking downloads for now; the next run continues")
                break
            log(f"Skipped Short {s['id']} for now ({err.strip().splitlines()[-1][:120] if err.strip() else type(exc).__name__})")
        emit("short_done")
        time.sleep(random.uniform(2.0, 4.0))
    INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"Shorts: {len(index)} on YouTube, {sum(1 for s in index if s['text'] is not None)} with text ({fetched} new)")


def whisper_text(url: str) -> str:
    import subprocess
    import tempfile
    import mlx_whisper  # only loaded when needed (it takes a few seconds)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([sys.executable, "-m", "yt_dlp", "--js-runtimes", "node", "-q", "--no-warnings", "-f", "bestaudio",
                        "-o", str(Path(tmp) / "a.%(ext)s"), url], check=True, capture_output=True)
        audio = next(Path(tmp).glob("a.*"))
        return mlx_whisper.transcribe(str(audio), path_or_hf_repo="mlx-community/whisper-large-v3-turbo",
                                      condition_on_previous_text=False, verbose=None).get("text", "").strip()


def check(video_id: str, start: float, end: float) -> dict:
    """The moment (plus 15 s either side, so a Short that starts a bit earlier or later still counts) against every Short."""
    db = sqlite3.connect(DB_PATH)
    rows = db.execute("SELECT text FROM segments WHERE video_id = ? AND start >= ? AND start < ? ORDER BY start",
                      (video_id, start - 15, end + 15)).fetchall()
    moment = grams(" ".join(r[0] for r in rows))
    index = load()
    hits = []
    for s in index:
        g = grams(s.get("text") or "")
        if len(g) < 8 or not moment:
            continue
        share = len(g & moment) / len(g)
        if share >= PARTLY:
            hits.append({"id": s["id"], "title": s["title"], "url": s["url"], "share": round(share, 2),
                         "verdict": "used" if share >= LIKELY else "partly"})
    hits.sort(key=lambda h: -h["share"])
    return {"checked": sum(1 for s in index if s.get("text") is not None), "total": len(index), "hits": hits[:3]}


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "checkmany":  # stdin: [{key, video_id, start, end}] -> {key: result}
        print(json.dumps({m["key"]: check(m["video_id"], m["start"], m["end"]) for m in json.load(sys.stdin)}, ensure_ascii=False))
    elif len(sys.argv) > 1 and sys.argv[1] == "check":
        print(json.dumps(check(sys.argv[2], float(sys.argv[3]), float(sys.argv[4])), ensure_ascii=False))
    else:
        update(int(sys.argv[1]) if len(sys.argv) > 1 else 20)
