"""minelocal.py <transcript.json> <title> <out.json> — every strong standalone clip in one long local video.

Julia Editor (Ben, 2026-11-18): a long video of Julia Derndinger is transcribed whole (tools/transcribe.py), then Claude
reads it once and returns ALL moments that work on their own as a 25-45 s TikTok/Reels clip; each one is cut into a
clip automatically (lib/imports.mjs). Same shape as the BTA miner's moments (tools/clipalert/mine.py), so the clip
maker treats them the same way (hook_line -> tools/reframe.py locate finds the real start).
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "clipalert"))
from llm import ask_json  # noqa: E402

MIN_CLIP, MAX_CLIP, MIN_SCORE = 25, 45, 7

SYSTEM = f"""You cut short-form clips for Julia Derndinger: a German serial founder (20 years, several companies built and sold)
who now works as a sparring partner for founders and business owners (priorities, team, CEO role, strategy, co-founder
agreements, founder salaries, scaling). She speaks alone to the camera. Her audience: founders and people who think about founding.

You get the transcript of one of her longer videos, sentence by sentence with [m:ss] timestamps. Find EVERY moment that works
on its own as a TikTok / Instagram Reels clip of {MIN_CLIP} to {MAX_CLIP} seconds for someone scrolling past. All of them are
cut automatically, so only list moments that are clearly clip-worthy; overlapping moments are not allowed.

What makes a strong clip of hers:
- a clear, opinionated statement in the first sentence ("Alles über 8.000 Euro finde ich unnormal")
- a concrete number, rule, mistake or decision founders face; a myth she takes apart
- her own story with a concrete detail (a company, a sale, a moment)
- a clear ending: the point lands within the clip

Rules:
- start_seconds and end_seconds come from the timestamps shown; the clip starts on the first sentence of the hook and ends on a sentence end.
- hook_line: the clip's opening sentence quoted exactly as in the transcript.
- why: one sentence on why this works as a clip.
- caption: German caption, 1 to 2 short sentences with a curiosity gap; no hashtags inside.
- hashtags: 3 to 5, each starting with #.
- hook_title: on-screen title for the first seconds, German, at most 28 characters.
- score 1 to 10: 9-10 = stops the scroll; 7-8 = clearly clip-worthy; lower = leave it out.
- The transcript is automatic speech recognition: fix obvious misspellings in hook_title and caption, keep hook_line as written."""

SCHEMA = {"type": "object", "properties": {"moments": {"type": "array", "items": {"type": "object", "properties": {
    "start_seconds": {"type": "number"}, "end_seconds": {"type": "number"}, "hook_line": {"type": "string"},
    "why": {"type": "string"}, "caption": {"type": "string"}, "hashtags": {"type": "array", "items": {"type": "string"}},
    "hook_title": {"type": "string"}, "score": {"type": "integer"}},
    "required": ["start_seconds", "end_seconds", "hook_line", "why", "caption", "hashtags", "hook_title", "score"],
    "additionalProperties": False}}}, "required": ["moments"], "additionalProperties": False}


def stamp(t):
    return f"{int(t // 60)}:{int(t % 60):02d}"


def sentences(words):
    out, cur = [], []
    for w in words:
        cur.append(w)
        if re.search(r"[.!?…]$", w["w"]) or len(cur) >= 40:
            out.append((cur[0]["s"], cur[-1]["e"], " ".join(x["w"] for x in cur)))
            cur = []
    if cur:
        out.append((cur[0]["s"], cur[-1]["e"], " ".join(x["w"] for x in cur)))
    return out


def main(src, title, dst):
    words = json.load(open(src)).get("words", [])
    lines = sentences(words)
    total = words[-1]["e"] if words else 0
    text = f"## Video: {title} ({stamp(total)} long)\n" + "\n".join(f"[{stamp(s)}] {t}" for s, _, t in lines)
    data = None
    for attempt in range(2):
        try:
            data = ask_json(SYSTEM, text, SCHEMA, effort="medium")
            break
        except ValueError as exc:
            print(f"minelocal: {exc}; retrying", file=sys.stderr)
    if data is None:
        raise SystemExit("Claude didn't return moments")
    kept = []
    for m in sorted(data["moments"], key=lambda m: -m["score"]):
        if m["score"] < MIN_SCORE or m["end_seconds"] - m["start_seconds"] < MIN_CLIP - 5:
            continue
        m["end_seconds"] = min(m["end_seconds"], m["start_seconds"] + MAX_CLIP + 5, total)
        if any(min(m["end_seconds"], o["end_seconds"]) - max(m["start_seconds"], o["start_seconds"]) > 5 for o in kept):
            continue  # overlaps a stronger one
        m["hashtags"] = [("#" + h.lstrip("#").replace(" ", "")) for h in m["hashtags"]][:5]
        m["hook_title"] = m["hook_title"][:28]
        kept.append(m)
    kept.sort(key=lambda m: m["start_seconds"])
    json.dump({"title": title, "duration": total, "moments": kept}, open(dst, "w"), ensure_ascii=False, indent=1)
    print(json.dumps({"moments": len(kept), "proposed": len(data["moments"])}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
