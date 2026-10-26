"""peers.py — what goes viral right now for comparable TikTok accounts (Trends tab, step 2, Ben 2026-10-26).

Public data only, no login (yt-dlp, like ~/bta-tiktok-benchmark): each account in peers.json, its last 35 videos.
A breakout is a video of the last 14 days with at least twice the account's median views (and 1,000+). Its spoken
opening (the first 10 s, Whisper on this Mac) is the hook. Claude reads the breakouts and names what works now:
topics, hooks and formats, each with an idea how BTA uses it. BTA's own videos are kept for its numbers (step 3).
Cache: clip-alerts/peers/ (videos.json with every video seen and its views over time, audio/ for the hooks).
"""
import json
import statistics
import time
from pathlib import Path

from config import DATA, log
from llm import ask_json

HERE = Path(__file__).parent
PEERS = DATA / "peers"
AUDIO = PEERS / "audio"
VIDEOS = PEERS / "videos.json"
DAYS, RATIO, MIN_VIEWS = 14, 2.0, 1000
WHISPER = "mlx-community/whisper-large-v3-turbo"

PATTERN_SYSTEM = """You analyse what goes viral right now on TikTok for accounts comparable to Behind The Athletes (BTA), a German
sports-business podcast (host Mark Hartmann, long interviews with athletes, coaches, managers and founders; its archive is clipped for TikTok).
You get the breakout videos of the last 14 days: videos with at least twice their account's usual views. Each has the account (and its group:
direct_peer = German football/sports podcasts, format_model = big interview podcasts, sport_creator = sports creators, aspirational = big
US sports media), views, how many times the account's median, age in days, length, caption and the spoken opening (speech recognition).

Name 3 to 6 patterns that explain these breakouts and that BTA can use. A pattern is one of:
- topic: a subject several breakouts share right now (a person, club, league, event, a money question);
- hook: an opening that works (how the first sentence or the caption pulls people in), with the real examples;
- format: a kind of video (a ranking, a "what does X earn", a reaction, a guest telling a confession, a myth vs truth, …).
Only patterns backed by at least 2 breakouts (or 1 very big one, 5x and more), not generic advice.

For each: name (German, max 6 words), kind, what (one German sentence: what exactly works, concrete), evidence (the video ids),
bta_idea (one German sentence: how BTA does exactly this with its archive), and search_term: 1 to 4 German words to find the matching
moment in BTA's transcripts (a name, or the theme as people would say it: "Gehalt", "Vertrag abgelehnt", "Trainer entlassen"),
empty if the pattern is only a hook style that works with any moment."""

PATTERN_SCHEMA = {
    "type": "object",
    "properties": {"patterns": {"type": "array", "items": {"type": "object", "properties": {
        "name": {"type": "string"}, "kind": {"type": "string", "enum": ["topic", "hook", "format"]}, "what": {"type": "string"},
        "evidence": {"type": "array", "items": {"type": "string"}}, "bta_idea": {"type": "string"}, "search_term": {"type": "string"}},
        "required": ["name", "kind", "what", "evidence", "bta_idea", "search_term"], "additionalProperties": False}}},
    "required": ["patterns"],
    "additionalProperties": False,
}


def accounts() -> list[dict]:
    return json.loads((HERE / "peers.json").read_text(encoding="utf-8"))["accounts"]


def listing(handle: str, n: int = 35) -> list[dict]:
    from yt_dlp import YoutubeDL
    opts = {"extract_flat": "in_playlist", "playlistend": n, "quiet": True, "no_warnings": True, "skip_download": True}
    with YoutubeDL(opts) as y:
        info = y.extract_info(f"https://www.tiktok.com/@{handle}", download=False)
    out = []
    for e in info.get("entries") or []:
        if e and e.get("id"):
            thumbs = e.get("thumbnails") or []
            out.append({"id": str(e["id"]), "handle": handle, "url": e.get("url") or f"https://www.tiktok.com/@{handle}/video/{e['id']}",
                        "posted": e.get("timestamp"), "views": e.get("view_count") or 0, "likes": e.get("like_count") or 0,
                        "comments": e.get("comment_count") or 0, "shares": e.get("repost_count") or 0, "saves": e.get("save_count") or 0,
                        "duration": e.get("duration"), "caption": (e.get("description") or e.get("title") or "").strip(),
                        "thumb": thumbs[0].get("url", "") if thumbs else ""})
    return out


def opening(v: dict) -> str:
    """The first 10 seconds as spoken (speech recognition): the video's hook."""
    import subprocess
    from yt_dlp import YoutubeDL
    AUDIO.mkdir(parents=True, exist_ok=True)
    src = next(iter(AUDIO.glob(f"{v['id']}.*")), None)
    if src is None:
        with YoutubeDL({"quiet": True, "no_warnings": True, "outtmpl": str(AUDIO / "%(id)s.%(ext)s"), "format": "bestaudio/best", "retries": 3, "noprogress": True}) as y:
            y.download([v["url"]])
        src = next(iter(AUDIO.glob(f"{v['id']}.*")))
    clip = AUDIO / f"{v['id']}.head.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-t", "10", "-i", str(src), "-ac", "1", "-ar", "16000", str(clip)], check=True)
    import mlx_whisper
    r = mlx_whisper.transcribe(str(clip), path_or_hf_repo=WHISPER, condition_on_previous_text=False, verbose=None)
    clip.unlink(missing_ok=True)
    return spoken(r.get("text", ""))


def spoken(text: str) -> str:
    """Music under the video makes Whisper repeat one phrase ("I have a I have a …", "the the the"): no spoken hook."""
    words = text.split()
    if len(words) >= 8 and len(set(w.lower() for w in words)) / len(words) < 0.35:
        return ""
    return " ".join(words)


def measure() -> dict:
    """Every account's latest videos (views kept over time), the breakouts with their hooks, BTA's own videos."""
    PEERS.mkdir(parents=True, exist_ok=True)
    seen = json.loads(VIDEOS.read_text(encoding="utf-8")) if VIDEOS.exists() else {}
    for v in seen.values():
        if v.get("opening"):
            v["opening"] = spoken(v["opening"])
    now = time.time()
    stats, breakouts, own = [], [], []
    for a in accounts():
        try:
            vids = listing(a["handle"])
        except Exception as exc:
            log(f"@{a['handle']} unavailable ({str(exc)[:100]})")
            continue
        med = statistics.median([v["views"] for v in vids]) if vids else 0
        stats.append({**a, "videos": len(vids), "median": med,
                      "recent": sum(1 for v in vids if v["posted"] and now - v["posted"] < DAYS * 86400)})
        for v in vids:
            old = seen.get(v["id"], {})
            hist = (old.get("history") or [])[-30:] + [[int(now), v["views"]]]
            seen[v["id"]] = {**old, **v, "group": a["group"], "account": a["name"], "history": hist}
            v = seen[v["id"]]
            v["ratio"] = round(v["views"] / med, 1) if med else 0
            v["age_days"] = round((now - v["posted"]) / 86400, 1) if v["posted"] else None
            if a.get("group") == "self":
                own.append(v)
            elif v["age_days"] is not None and v["age_days"] <= DAYS and v["views"] >= MIN_VIEWS and v["ratio"] >= RATIO:
                breakouts.append(v)
    log(f"{len(stats)} accounts read, {len(breakouts)} breakouts in the last {DAYS} days")
    todo = [v for v in breakouts if v.get("opening") is None]
    for i, v in enumerate(todo):
        try:
            v["opening"] = seen[v["id"]]["opening"] = opening(v)
        except Exception as exc:
            v["opening"] = seen[v["id"]]["opening"] = ""
            log(f"No audio for {v['url']} ({str(exc)[:100]})")
        if (i + 1) % 10 == 0:
            log(f"{i + 1} of {len(todo)} openings heard")
    VIDEOS.write_text(json.dumps(seen, ensure_ascii=False), encoding="utf-8")
    breakouts.sort(key=lambda v: -v["ratio"])
    return {"accounts": stats, "breakouts": breakouts, "own": sorted(own, key=lambda v: -(v["posted"] or 0))}


def patterns(breakouts: list[dict]) -> list[dict]:
    if len(breakouts) < 2:
        return []
    lines = [f"[{v['id']}] @{v['handle']} ({v['group']}) · {v['views']:,} views = {v['ratio']}x usual · {v['age_days']} days old · {v['duration'] or '?'} s\n"
             f"  caption: {v['caption'][:240]}\n  opening: {(v.get('opening') or '')[:300]}" for v in breakouts[:60]]
    out = ask_json(PATTERN_SYSTEM, "Breakouts of the last 14 days:\n\n" + "\n\n".join(lines), PATTERN_SCHEMA, effort="high")["patterns"]
    ids = {v["id"] for v in breakouts}
    for p in out:
        p["evidence"] = [i for i in p["evidence"] if i in ids]
    return [p for p in out if p["evidence"]]
