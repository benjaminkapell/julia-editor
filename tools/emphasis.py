"""emphasis.py <transcript.json> <start> <end> <out.json> — the words a clip's zooms should land on.

Claude reads the clip's words with their times and picks 2-4 moments that carry it: the punchline, a
number, a name drop, the twist. tools/reframe.py pushes in on each, landing at the end of the word.
Falls back to reframe.fallback_emphasis (numbers and names) when Claude isn't reachable.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "clipalert"))
from llm import ask_json  # noqa: E402

SYSTEM = """You are a short-form video editor cutting a German podcast clip (Behind The Athletes) for TikTok.
You get the clip's words, each with its index. Pick the 2 to 4 moments where the camera should slowly push in on the speaker:
the punchline, a surprising number or amount, a famous name, the twist or the line people will quote.
- Each pick is ONE word: the word the push should land on (usually the last word of the key phrase).
- Picks at least 5 seconds apart; none in the first 2 seconds.
- strength 2 only for the single biggest moment of the clip, otherwise 1."""
SCHEMA = {"type": "object", "properties": {"picks": {"type": "array", "items": {"type": "object", "properties": {
    "index": {"type": "integer"}, "strength": {"type": "integer"}, "why": {"type": "string"}},
    "required": ["index", "strength", "why"], "additionalProperties": False}}}, "required": ["picks"], "additionalProperties": False}


def main(transcript, start, end, dest):
    words = [w for w in json.load(open(transcript)).get("words", []) if start <= w["s"] < end]
    text = " ".join(f"{i}:{w['w']}@{w['s'] - start:.1f}" for i, w in enumerate(words))
    picks = []
    try:
        data = ask_json(SYSTEM, f"Words (index:word@seconds):\n{text}", SCHEMA, effort="low")
        for p in data["picks"]:
            if 0 <= p["index"] < len(words):
                w = words[p["index"]]
                picks.append({"s": round(w["s"] - start, 3), "e": round(w["e"] - start, 3), "word": w["w"],
                              "strength": 2 if p["strength"] >= 2 else 1, "why": p["why"]})
    except Exception as exc:
        print(f"emphasis: Claude unavailable ({exc}); using numbers and names", file=sys.stderr)
    if picks:
        json.dump(sorted(picks, key=lambda p: p["s"]), open(dest, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4])
