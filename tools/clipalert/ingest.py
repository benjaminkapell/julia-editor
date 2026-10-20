"""Step 2: parse the VTT files into segments and overlapping ~75 s chunks in SQLite + FTS5."""
import json
import re
import sqlite3
from pathlib import Path

from config import DB_PATH, TRANSCRIPTS

CHUNK_SECONDS = 75
OVERLAP_SECONDS = 15
TIME_RE = re.compile(r"(\d+):(\d{2}):(\d{2}\.\d{3}) --> (\d+):(\d{2}):(\d{2}\.\d{3})")
TAG_RE = re.compile(r"<[^>]+>")


def to_seconds(h: str, m: str, s: str) -> float:
    return int(h) * 3600 + int(m) * 60 + float(s)


def parse_vtt(path: Path) -> list[dict]:
    """Returns [{s, e, text}]. YouTube's auto-caption VTT repeats each line in the next cue
    ("rolling" captions), so a line identical to the previously kept one is dropped."""
    segments, last_line = [], None
    for block in path.read_text(encoding="utf-8").split("\n\n"):
        lines = block.strip().splitlines()
        for i, line in enumerate(lines):
            m = TIME_RE.search(line)
            if not m:
                continue
            start, end = to_seconds(*m.groups()[:3]), to_seconds(*m.groups()[3:])
            kept = []
            for raw in lines[i + 1:]:
                text = " ".join(TAG_RE.sub("", raw).split())
                if text and text != last_line:
                    kept.append(text)
                    last_line = text
            if kept:
                segments.append({"s": start, "e": end, "text": " ".join(kept)})
            break
    return segments


def chunk(segments: list[dict]) -> list[dict]:
    chunks, i = [], 0
    while i < len(segments):
        j = i
        while j + 1 < len(segments) and segments[j]["e"] - segments[i]["s"] < CHUNK_SECONDS:
            j += 1
        start, end = segments[i]["s"], segments[j]["e"]
        chunks.append({"start": start, "end": end, "text": " ".join(s["text"] for s in segments[i:j + 1])})
        if j + 1 >= len(segments):
            break
        # next window starts ~15 s before this one ends
        nxt = next((k for k in range(i + 1, j + 1) if segments[k]["s"] >= end - OVERLAP_SECONDS), j + 1)
        i = nxt
    return chunks


def ingest() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    DB_PATH.unlink(missing_ok=True)  # rebuilt from the transcripts on every run; takes ~1 s
    db = sqlite3.connect(DB_PATH)
    db.executescript("""
        CREATE TABLE episodes (video_id TEXT PRIMARY KEY, title TEXT, url TEXT, rank INTEGER);
        CREATE TABLE segments (video_id TEXT, start REAL, end REAL, text TEXT);
        CREATE INDEX segments_video ON segments (video_id, start);
        CREATE TABLE chunks (id INTEGER PRIMARY KEY, video_id TEXT, seq INTEGER, title TEXT, url TEXT,
                             start REAL, end REAL, text TEXT);
        CREATE VIRTUAL TABLE chunks_fts USING fts5(text, content='chunks', content_rowid='id',
                                                   tokenize='unicode61 remove_diacritics 2');
    """)
    episodes = json.loads((TRANSCRIPTS / "episodes.json").read_text(encoding="utf-8"))
    for ep in episodes:
        path = TRANSCRIPTS / f"{ep['id']}.de.vtt"
        if not path.exists():
            continue
        segments = parse_vtt(path)
        db.execute("INSERT INTO episodes VALUES (?, ?, ?, ?)", (ep["id"], ep["title"], ep["url"], ep["rank"]))
        db.executemany("INSERT INTO segments VALUES (?, ?, ?, ?)",
                       [(ep["id"], s["s"], s["e"], s["text"]) for s in segments])
        db.executemany(
            "INSERT INTO chunks (video_id, seq, title, url, start, end, text) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(ep["id"], n, ep["title"], ep["url"], c["start"], c["end"], c["text"]) for n, c in enumerate(chunk(segments))])
    db.execute("INSERT INTO chunks_fts (rowid, text) SELECT id, text FROM chunks")
    db.commit()
    return db

