"""emphasis.py <transcript.json> <start> <end> <out.json> — what the clip's camera should do.

Claude reads the clip's words with their times and picks
  picks      4-6 words the zooms land on: the punchline (a snap zoom), numbers, names, the twist
  cold_open  the strongest 1.5-3.5 s line, which opens the clip before the story starts (TikTok hook)
Times in out.json are clip-relative. Without Claude, tools/reframe.py falls back to numbers and names.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "clipalert"))
from llm import ask_json  # noqa: E402

SYSTEM = """You are a short-form video editor cutting a German podcast clip (Behind The Athletes) for TikTok, where pace is everything.
You get the clip's words, each with its index and time.
1. picks: 4 to 6 moments where the camera pushes in on the speaker: the punchline, a surprising number or amount, a famous name, the twist, the line people will quote.
   - Each pick is ONE word: the word the zoom lands on (usually the last word of the key phrase).
   - Picks at least 4 seconds apart; none in the first 2 seconds.
   - strength 2 only for the single biggest moment (it gets a fast snap zoom), otherwise 1 (a slow push).
2. cold_open: the clip will OPEN with its most gripping line before the story starts (a teaser). Pick a self-contained phrase of 1.5 to 4.5 seconds (Julia speaks calmly: a whole short sentence is fine),
   from after the first 5 seconds, that makes people want to know the rest: the punchline, a number, a name with a twist. start_index and end_index
   are the first and last word of that phrase (inclusive).
   It must make sense to someone who hears nothing else: it starts where a sentence or clause starts (never mid-phrase like "ersten Baumarkt
   gegründet"), never with a pronoun that points back ("er hat …", "das war …", "sie …"), and ends where the thought ends."""
SCHEMA = {"type": "object", "properties": {"picks": {"type": "array", "items": {"type": "object", "properties": {
    "index": {"type": "integer"}, "strength": {"type": "integer"}, "why": {"type": "string"}},
    "required": ["index", "strength", "why"], "additionalProperties": False}},
    "cold_open": {"type": "object", "properties": {"start_index": {"type": "integer"}, "end_index": {"type": "integer"}, "why": {"type": "string"}},
                  "required": ["start_index", "end_index", "why"], "additionalProperties": False}},
    "required": ["picks", "cold_open"], "additionalProperties": False}


def main(transcript, start, end, dest):
    words = [w for w in json.load(open(transcript)).get("words", []) if start <= w["s"] < end
             and re.sub(r"[^\wäöüß]", "", w["w"].lower()) not in {"äh", "ähm", "öh", "öhm", "ehm", "hm", "hmm", "mhm", "ähh", "ähmm"}]  # fillers: never a pick
    text = " ".join(f"{i}:{w['w']}@{w['s'] - start:.1f}" for i, w in enumerate(words))
    picks, cold = [], None
    try:
        data = ask_json(SYSTEM, f"Words (index:word@seconds):\n{text}", SCHEMA, effort="low")
        for p in data["picks"]:
            if 0 <= p["index"] < len(words):
                w = words[p["index"]]
                picks.append({"s": round(w["s"] - start, 3), "e": round(w["e"] - start, 3), "word": w["w"],
                              "strength": 2 if p["strength"] >= 2 else 1, "why": p["why"]})
        c = data.get("cold_open") or {}
        a, b = c.get("start_index", -1), c.get("end_index", -1)
        # too short to land ("eine große Diskrepanz", 1.1 s): grow it back to the start of its clause ("Es gibt eine
        # große Diskrepanz"), then, if still short, on to the end of the clause; never past 4.5 s
        clause_end = lambda i: re.search(r"[,.!?…]$", words[i]["w"])
        # how long a stretch lasts once the pause cut has run (pauses over 0.28 s go): Julia pauses inside sentences, so
        # her whole-sentence teasers measured 5.8 s raw and were dropped, though they play in about 4.5 (2026-11-18)
        def L(i, j):
            return sum(words[k]["e"] - words[k]["s"] for k in range(i, j + 1)) + sum(min(0.28, max(0.0, words[k + 1]["s"] - words[k]["e"])) for k in range(i, j))
        if 0 <= a <= b < len(words):
            # it starts where its sentence or clause starts (Julia Editor, 2026-11-18: "ersten Baumarkt gegründet, …" began
            # mid-phrase), within 5.5 s; a leading "Und" / "Aber" / "Also" goes
            s0 = a
            while s0 > 0 and not clause_end(s0 - 1) and L(s0 - 1, b) <= 5.5:
                s0 -= 1
            if s0 == 0 or clause_end(s0 - 1):
                a = s0
            while a < b and re.sub(r"[^\wäöüß]", "", words[a]["w"].lower()) in {"und", "aber", "also", "ja", "na"}:
                a += 1
            while L(a, b) < 1.5 and a > 0 and not clause_end(a - 1) and L(a - 1, b) <= 5.5:
                a -= 1
            while L(a, b) < 1.1 and b + 1 < len(words) and not clause_end(b) and L(a, b + 1) <= 5.5:
                b += 1
        if 0 <= a <= b < len(words) and 1.1 <= L(a, b) <= 5.5 and words[a]["s"] - start >= 4:
            # a little air after the last word, but never into the next one ("…zwischen dem, was")
            end = words[b]["e"] + 0.12 if b + 1 >= len(words) else min(words[b]["e"] + 0.12, words[b + 1]["s"] - 0.03)
            cold = {"s": round(words[a]["s"] - start - 0.05, 3), "e": round(end - start, 3),
                    "text": " ".join(w["w"] for w in words[a:b + 1]), "why": c.get("why", "")}
    except Exception as exc:
        print(f"emphasis: Claude unavailable ({exc}); using numbers and names", file=sys.stderr)
    if picks or cold:
        json.dump({"picks": sorted(picks, key=lambda p: p["s"]), "cold_open": cold}, open(dest, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4])
