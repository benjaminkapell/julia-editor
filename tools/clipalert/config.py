"""Paths and progress events for the Clip Alert pipeline (BTA Studio's Clip Alert tab).
The server sets CLIPALERT_DATA; progress goes to stdout as one JSON object per line."""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = Path(os.environ.get("CLIPALERT_DATA") or ROOT / "clip-alerts")
TRANSCRIPTS = DATA / "transcripts"
DB_PATH = DATA / "clips.db"
ALERTS = DATA / "alerts"
RUNS = DATA / "runs"


def emit(event: str, **fields) -> None:
    print(json.dumps({"event": event, **fields}, ensure_ascii=False), flush=True)


def log(text: str) -> None:
    emit("log", text=text)


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)
