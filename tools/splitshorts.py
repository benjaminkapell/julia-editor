"""splitshorts.py — one long 9:16 video of clips the team already cut, with black pauses between them (Ben, 2026-10-27:
"188_Shorts - (9x16).mp4", five clips, 6-14 s of black between them) -> one file per clip, each with its episode.

  split <video> <outdir>   -> JSON list on stdout: [{i, start, end, duration, file, video_id, episode_title, guest, role, ep_start}]
  offset <old> <new>       -> seconds the new file's sound is late against the old one (the same clip exported again)

The episode: Whisper hears the first 40 s of each clip, the archive's full-text search (clip-alerts/clips.db) finds the
episode with the most of those words; its guest and role come from the episode's mined moments.
"""
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "clip-alerts"
WHISPER = "mlx-community/whisper-large-v3-turbo"
MIN_BLACK, MIN_CLIP = 1.0, 3.0  # s: a black pause between clips, the shortest clip kept


def log(text):
    print(text, file=sys.stderr, flush=True)


def duration(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                                capture_output=True, text=True, check=True).stdout.strip())


def blacks(path):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-an", "-vf", f"blackdetect=d={MIN_BLACK}:pix_th=0.10", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return [(float(a), float(b)) for a, b in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", err)]


def norm(w):
    return re.sub(r"[^\wäöüß]", "", w.lower())


def hear(path, a, b):
    import mlx_whisper
    with tempfile.TemporaryDirectory() as tmp:
        wav = f"{tmp}/a.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(a), "-to", str(b), "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
        return mlx_whisper.transcribe(wav, path_or_hf_repo=WHISPER, language="de", condition_on_previous_text=False, verbose=None).get("text", "")


def episode(text):
    """The archived episode this text is from: full-text search for its rarer words, then the episode whose
    transcript has the longest stretch of the same words in a row."""
    import sqlite3
    db = sqlite3.connect(ARCHIVE / "clips.db")
    words = [norm(w) for w in text.split()]
    rare = list(dict.fromkeys(w for w in words if len(w) >= 6))[:14]
    if not rare:
        return None
    rows = db.execute("SELECT c.video_id, c.start, c.text FROM chunks_fts f JOIN chunks c ON c.id = f.rowid WHERE chunks_fts MATCH ? "
                      "ORDER BY bm25(chunks_fts) LIMIT 40", (" OR ".join(f'"{w}"' for w in rare),)).fetchall()
    best = None
    for vid, start, chunk in rows:
        sm = SequenceMatcher(None, words, [norm(w) for w in chunk.split()], autojunk=False)
        run = max((m.size for m in sm.get_matching_blocks()), default=0)
        if not best or run > best[0]:
            best = (run, vid, start)
    if not best or best[0] < 5:  # 5 words in a row: the same sentence, not a common phrase
        return None
    title = (db.execute("SELECT title FROM episodes WHERE video_id = ?", (best[1],)).fetchone() or [""])[0]
    return {"video_id": best[1], "episode_title": title, "ep_start": round(best[2], 1), "match": best[0]}


def guest(video_id):
    """Whoever speaks in most of the episode's mined moments (Mark aside), with the role the miner wrote down."""
    f = ARCHIVE / "mined" / f"{video_id}.json"
    if not f.exists():
        return "", ""
    moments = [m for m in json.loads(f.read_text(encoding="utf-8")).get("moments", []) if m.get("speaker") and "hartmann" not in m["speaker"].lower()]
    if not moments:
        return "", ""
    name = Counter(m["speaker"] for m in moments).most_common(1)[0][0]
    role = next((m.get("speaker_role") for m in moments if m["speaker"] == name and m.get("speaker_role")), "")
    return name, role


def split(path, outdir):
    out = Path(outdir)
    out.mkdir(parents=True, exist_ok=True)
    total, bl = duration(path), blacks(path)
    # the clips are what's between the black pauses (and before the first, after the last)
    edges = [0.0] + [x for a, b in bl for x in (a, b)] + [total]
    spans = [(a, b) for a, b in zip(edges[::2], edges[1::2]) if b - a >= MIN_CLIP]
    log(f"{len(spans)} clips, {len(bl)} black pauses")
    clips = []
    for i, (a, b) in enumerate(spans, 1):
        f = out / f"clip-{i}.mp4"
        # frame-exact cut (re-encoded, high quality: the editor crops and zooms into it)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", path, "-c:v", "libx264", "-crf", "16", "-preset", "fast",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(f)], check=True)
        ep = episode(hear(str(f), 0, min(40, b - a))) or {}
        name, role = guest(ep["video_id"]) if ep else ("", "")
        log(f"clip {i}: {b - a:.1f} s, " + (f"{ep['episode_title']} ({name}) at {ep['ep_start']:.0f} s" if ep else "episode not found"))
        clips.append({"i": i, "start": round(a, 3), "end": round(b, 3), "duration": round(duration(str(f)), 3), "file": str(f),
                      "video_id": ep.get("video_id", ""), "episode_title": ep.get("episode_title", ""), "ep_start": ep.get("ep_start"),
                      "guest": name, "role": role})
    print(json.dumps(clips, ensure_ascii=False))


def envelope(path, secs=30, rate=200):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-t", str(secs), "-i", path, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    x = np.abs(np.frombuffer(raw, dtype=np.int16).astype(np.float32))
    n = len(x) // (8000 // rate)
    return x[:n * (8000 // rate)].reshape(n, -1).mean(axis=1), rate


def offset(old, new):
    """How many seconds later the new file's sound starts (negative: earlier), from the loudness curves (5 ms steps)."""
    import numpy as np
    a, rate = envelope(old)
    b, _ = envelope(new)
    a, b = a - a.mean(), b - b.mean()
    c = np.correlate(b, a, mode="full")
    lag = int(np.argmax(c)) - (len(a) - 1)
    print(json.dumps({"offset": round(lag / rate, 3), "score": round(float(c.max() / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9)), 3)}))


if __name__ == "__main__":
    {"split": split, "offset": offset}[sys.argv[1]](*sys.argv[2:])
