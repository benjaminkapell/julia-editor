"""Step 3: search term -> German keywords (Claude) -> FTS5 top 30 -> best moments (Claude)."""
import re
import sqlite3
from difflib import SequenceMatcher

from config import log
from llm import ask_json

TOP_CHUNKS = 30
MIN_SCORE = 7
MIN_CLIP, MAX_CLIP = 25, 45  # TikTok length (Ben, 2026-10-20); the editor also cuts pauses out

BTA_CONTEXT = """Behind The Athletes (BTA) is a German-language sports-business podcast: long interviews with athletes, coaches, managers and founders.
A benchmark of comparable TikTok accounts showed that BTA's breakout clips use known names, curiosity gaps and anecdotes that start mid-story.
Business insider content (salaries, contracts, money, career chances, life after the career) is what sets BTA apart."""

EXPAND_SYSTEM = f"""{BTA_CONTEXT}

You turn a TikTok search term into keywords for a full-text search over German podcast transcripts (YouTube auto-captions, so spelling of names may be off).
Return 8 to 15 keywords: German words and synonyms, colloquial variants, related names (players, coaches, clubs) and short phrases of 2 to 3 words.
Prefer word stems that German compounds start with (e.g. "Gehalt" also finds "Gehaltsobergrenze"). No hashtags, no English unless people say it in German."""

EXPAND_SCHEMA = {
    "type": "object",
    "properties": {"keywords": {"type": "array", "items": {"type": "string"}}},
    "required": ["keywords"],
    "additionalProperties": False,
}

SELECT_SYSTEM = f"""{BTA_CONTEXT}

You find the best TikTok clip moments in BTA transcripts for a search term people are typing into TikTok right now.
You get transcript excerpts with [mm:ss] timestamps, grouped by episode. Pick up to 3 moments that someone searching that term would actually want to watch.

Rules:
- Only moments that genuinely answer or match the search. If nothing fits, return an empty list. Never force a match.
- start_seconds and end_seconds come from the timestamps shown; the clip is {MIN_CLIP} to {MAX_CLIP} seconds long and starts on the first sentence of the hook, ideally mid-story.
- hook_line: the opening sentence of the clip, quoted as spoken (you may fix obvious auto-caption misspellings of names).
- why: one sentence on why this answers the search.
- caption: German TikTok caption, 1 to 2 short sentences with the known names, building a curiosity gap; no hashtags inside.
- hashtags: 3 to 5, each starting with #.
- speaker: full name of the person speaking in the clip (usually the guest; Mark Hartmann is the host). speaker_role: who they are in ≤ 36 characters, German (e.g. "Ex-Nationalspieler, Hertha BSC").
- hook_title: the on-screen title for the first seconds, German, ≤ 28 characters, a curiosity gap with a name or number (e.g. "Gehalt verdoppelt mit 9 Spielen?").
- score 1 to 10: 9-10 = direct, specific answer with a known name or concrete number; 7-8 = clearly relevant and clip-worthy; below 7 = loose or generic.
- Names: the transcript is automatic speech recognition, so names are often misspelled ("Matthias Gitzel" is Mathias Gidsel, "Gelland" is Hermann Gerland). In hook_title, caption, hashtags, speaker and speaker_role always spell people, clubs and places correctly (episode title + your knowledge of sport). hook_line stays as spoken.
- video_id must be one of the ids shown."""

SELECT_SCHEMA = {
    "type": "object",
    "properties": {
        "moments": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "video_id": {"type": "string"},
                    "episode_title": {"type": "string"},
                    "start_seconds": {"type": "number"},
                    "end_seconds": {"type": "number"},
                    "hook_line": {"type": "string"},
                    "why": {"type": "string"},
                    "caption": {"type": "string"},
                    "hashtags": {"type": "array", "items": {"type": "string"}},
                    "speaker": {"type": "string"},
                    "speaker_role": {"type": "string"},
                    "hook_title": {"type": "string"},
                    "score": {"type": "integer"},
                },
                "required": ["video_id", "episode_title", "start_seconds", "end_seconds", "hook_line",
                             "why", "caption", "hashtags", "speaker", "speaker_role", "hook_title", "score"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["moments"],
    "additionalProperties": False,
}


def mmss(t: float) -> str:
    t = int(t)
    return f"{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60}:{t % 60:02d}"


def with_retry(fn, label: str):
    """Runs fn once more on a parse or validation failure."""
    try:
        return fn()
    except ValueError as exc:
        log(f"{label}: {exc}; retrying once")
        return fn()


def expand(term: str) -> list[str]:
    def call():
        data = ask_json(EXPAND_SYSTEM, f"TikTok search term: {term}", EXPAND_SCHEMA, effort="low")
        words = [k.strip() for k in data["keywords"] if k.strip()]
        if not words:
            raise ValueError("no keywords")
        return words
    return with_retry(call, f"expand '{term}'")


def fts_query(words: list[str]) -> str:
    parts = []
    for w in words:
        tokens = re.findall(r"\w+", w)
        if len(tokens) == 1:
            parts.append(f'"{tokens[0]}"*')
        elif tokens:
            parts.append('"' + " ".join(tokens) + '"')
    return " OR ".join(parts)


def search(db: sqlite3.Connection, words: list[str]) -> list[sqlite3.Row]:
    db.row_factory = sqlite3.Row
    return db.execute(
        "SELECT chunks.* FROM chunks_fts JOIN chunks ON chunks.id = chunks_fts.rowid "
        "WHERE chunks_fts MATCH ? ORDER BY bm25(chunks_fts) LIMIT ?",
        (fts_query(words), TOP_CHUNKS)).fetchall()


def timed_lines(db: sqlite3.Connection, vid: str, s: float = 0, e: float = 1e9) -> str:
    """The transcript between s and e as ~10 s lines with [mm:ss] timestamps."""
    rows = db.execute("SELECT start, text FROM segments WHERE video_id = ? AND start >= ? AND start < ? ORDER BY start",
                      (vid, s, e)).fetchall()
    lines, buf, buf_start = [], [], None
    for start, text in rows:
        if buf_start is None:
            buf_start = start
        buf.append(text)
        if start - buf_start >= 10:
            lines.append(f"[{mmss(buf_start)}] {' '.join(buf)}")
            buf, buf_start = [], None
    if buf:
        lines.append(f"[{mmss(buf_start)}] {' '.join(buf)}")
    return "\n".join(lines)


def context(db: sqlite3.Connection, hits: list[sqlite3.Row]) -> tuple[str, dict]:
    """Each hit plus its neighbouring chunks, merged into time spans per episode, rendered as
    ~10 s transcript lines with timestamps. Returns the text and {video_id: [(start, end)]}."""
    spans: dict[str, list[list[float]]] = {}
    titles = {}
    for h in hits:
        lo = db.execute("SELECT MIN(start), MAX(end) FROM chunks WHERE video_id = ? AND seq BETWEEN ? AND ?",
                        (h["video_id"], h["seq"] - 1, h["seq"] + 1)).fetchone()
        spans.setdefault(h["video_id"], []).append(list(lo))
        titles[h["video_id"]] = h["title"]
    blocks = []
    for vid, ranges in spans.items():
        ranges.sort()
        merged = [ranges[0]]
        for s, e in ranges[1:]:
            if s <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], e)
            else:
                merged.append([s, e])
        spans[vid] = merged
        parts = [f"## Episode: {titles[vid]} (video_id: {vid})"]
        for s, e in merged:
            parts.append("…\n" + timed_lines(db, vid, s, e))
        blocks.append("\n".join(parts))
    return "\n\n".join(blocks), spans


def clean_tag(h: str) -> str:
    """#tag form; the show's own hashtag always spelled right (Claude wrote #behindertheathletes once)."""
    h = h if h.startswith("#") else f"#{h}"
    bare = h[1:]
    # almost "behindtheathletes" (a typo) gets fixed; a different tag like #behindtheathletespodcast stays
    if bare.lower() != "behindtheathletes" and SequenceMatcher(None, bare.lower(), "behindtheathletes").ratio() >= 0.88:
        return "#BehindTheAthletes" if any(c.isupper() for c in bare) else "#behindtheathletes"
    return h


def validate(moments: list[dict], spans: dict) -> list[dict]:
    """Drops moments that point at an episode we didn't show or are far too short."""
    kept = []
    for m in moments:
        if m["video_id"] not in spans or m["end_seconds"] - m["start_seconds"] < MIN_CLIP - 5:
            continue
        m["end_seconds"] = min(m["end_seconds"], m["start_seconds"] + MAX_CLIP)
        m["hashtags"] = [clean_tag(h) for h in m["hashtags"]][:5]
        kept.append(m)
    return kept


def norm(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.lower()))


def snap_to_hook(db: sqlite3.Connection, m: dict) -> None:
    """Claude's start times can be off by up to a minute. Find the hook line in the transcript
    within ±2 min of the proposed start and move the clip there, keeping its length."""
    hook = norm(m["hook_line"])[:80]
    rows = db.execute("SELECT start, text FROM segments WHERE video_id = ? AND start BETWEEN ? AND ? ORDER BY start",
                      (m["video_id"], m["start_seconds"] - 120, m["start_seconds"] + 120)).fetchall()
    best, best_ratio = None, 0.0
    for i, (start, _) in enumerate(rows):
        window = norm(" ".join(t for _, t in rows[i:i + 6]))[:len(hook)]
        ratio = SequenceMatcher(None, hook, window).ratio()
        if ratio > best_ratio:
            best, best_ratio = start, ratio
    m["hook_found"] = best_ratio >= 0.6
    if m["hook_found"]:
        length = min(MAX_CLIP, max(MIN_CLIP, m["end_seconds"] - m["start_seconds"]))
        m["start_seconds"] = max(0.0, best - 0.5)
        m["end_seconds"] = m["start_seconds"] + length


def find_moments(db: sqlite3.Connection, term: str) -> dict:
    words = expand(term)
    hits = search(db, words)
    result = {"term": term, "keywords": words, "chunks_found": len(hits), "moments": []}
    if not hits:
        return result
    excerpts, spans = context(db, hits)
    titles = {h["video_id"]: h["title"] for h in hits}

    def call():
        data = ask_json(SELECT_SYSTEM, f"TikTok search term: {term}\n\n{excerpts}", SELECT_SCHEMA, effort="medium")
        return validate(data["moments"], spans)
    moments = with_retry(call, f"select '{term}'")
    for m in moments:
        m["episode_title"] = titles[m["video_id"]]  # the real title, not Claude's copy
        snap_to_hook(db, m)
    # a hook we can't find in the transcript means the timestamps can't be trusted either
    moments = [m for m in moments if m["hook_found"]]
    result["candidates"] = len(moments)
    result["moments"] = sorted((m for m in moments if m["score"] >= MIN_SCORE), key=lambda m: -m["score"])
    result["prompt_chars"] = len(excerpts)
    return result
