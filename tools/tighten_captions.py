"""tighten_captions.py <project dir> — tighten an already prepared clip's caption words at real silences.

Clips prepared before 2026-10-21 have Whisper's stretched word times ("15" for a second, a "–" for 0.6 s), so captions
hang on while the speaker is silent. This measures the silences in the clip's own audio (upload.mp4, the clip's
timeline) and applies reframe.tighten() to captions.json and transcript.json. The cut itself doesn't change.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reframe import probe, silences, tighten  # noqa: E402


def main(d: Path) -> None:
    quiet = silences(str(d / "upload.mp4"), 0, probe(str(d / "upload.mp4"))["duration"])
    for name in ("captions.json", "transcript.json"):
        f = d / name
        data = json.loads(f.read_text(encoding="utf-8"))
        before = data.get("words", [])
        data["words"] = tighten(before, quiet)
        f.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        longest = max((w["e"] - w["s"] for w in before), default=0)
        print(f"{d.name} {name}: {len(before)} -> {len(data['words'])} words, longest word {longest:.2f} s -> "
              f"{max((w['e'] - w['s'] for w in data['words']), default=0):.2f} s")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
