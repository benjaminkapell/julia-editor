"""whisper_fill.py — transcripts for episodes YouTube won't give captions for (none, or IP-blocked).

Downloads only the audio of each episode, transcribes it on this Mac (MLX Whisper, same model as
tools/transcribe.py) and writes transcripts/<id>.de.vtt like fetch.py does, so ingest treats both
the same. The audio is deleted right after. One episode at a time, newest first; safe to stop and rerun.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import mlx_whisper

from config import TRANSCRIPTS, emit, log
from fetch import vtt_time

MODEL = "mlx-community/whisper-large-v3-turbo"


def missing() -> list[dict]:
    episodes = json.loads((TRANSCRIPTS / "episodes.json").read_text(encoding="utf-8"))
    return [ep for ep in episodes if not (TRANSCRIPTS / f"{ep['id']}.de.vtt").exists()]


def transcribe(ep: dict) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        # any audio format: YouTube sometimes refuses the m4a stream (403) but serves webm/opus
        subprocess.run([sys.executable, "-m", "yt_dlp", "--js-runtimes", "node", "-q", "--no-warnings", "-f", "bestaudio",
                        "-o", str(Path(tmp) / "audio.%(ext)s"), ep["url"]], check=True)
        audio = next(Path(tmp).glob("audio.*"))
        hint = f"Behind The Athletes Podcast mit Mark Hartmann. {ep['title']}"
        r = mlx_whisper.transcribe(str(audio), path_or_hf_repo=MODEL, language="de", condition_on_previous_text=False,
                                   initial_prompt=hint, verbose=None)
    lines = ["WEBVTT", ""]
    for s in r.get("segments", []):
        text = " ".join(s["text"].split())
        if text:
            lines += [f"{vtt_time(s['start'])} --> {vtt_time(s['end'])}", text, ""]
    (TRANSCRIPTS / f"{ep['id']}.de.vtt").write_text("\n".join(lines), encoding="utf-8")
    (TRANSCRIPTS / f"{ep['id']}.none").unlink(missing_ok=True)


def main(limit: int) -> None:
    todo = missing()[:limit]
    emit("whisper", total=len(todo))
    for i, ep in enumerate(todo, 1):
        try:
            transcribe(ep)
            log(f"Whisper {i}/{len(todo)}: {ep['title'][:80]}")
        except Exception as exc:  # keep going; the next run tries it again
            log(f"Whisper failed for {ep['title'][:80]}: {type(exc).__name__} {str(exc)[:200]}")
        emit("whisper_done")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 999)
