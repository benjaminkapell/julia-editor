"""disfluency.py <raw-transcript.json> <start> <end> <mode> <out.json> — the stumbles the cut may take out.

Ben, 2026-10-23 (the Beate Wagner clips: lots of "der der das", "ich ich ich wollte", broken-off starts): a switch in
the editor, to compare
  repeats  only obvious repetitions: the same word or the same two or three words said again right away
           ("ich ich ich wollte" -> "ich wollte", "ich habe, ich habe" -> "ich habe"). Rules, no Claude.
  all      the repetitions, plus what Claude marks: sentence starts the speaker broke off and began again, and
           "also", "ne?", "so", "ja" that carry no meaning ("Also, ich …", "…, ne?", "… so.").
Everything else (the "äh"s and pauses) the cut already takes out. Guard rails for "all": never a number, a name or a
negation, at most 6 words in a row, at most a fifth of the clip's words; when in doubt a word stays.
out.json: {"mode", "drop": [{"s", "e", "w", "why"}]} in seconds of raw.mp4 (the times of raw-transcript.json).
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "clipalert"))

FILLERS = {"äh", "ähm", "öh", "öhm", "ehm", "hm", "hmm", "mhm", "ähh", "ähmm"}
# "die die Kinder" after a comma is a relative pronoun and an article, not a stumble
RELATIVE = {"die", "das", "der", "den", "dem", "des", "sie", "es"}
NEGATION = {"nicht", "kein", "keine", "keinen", "keiner", "nie", "niemals", "nichts", "niemand"}
MEANINGLESS = {"also", "ne", "so", "ja"}
MAX_GAP = 0.8  # s between a word and its repetition


def norm(w):
    return re.sub(r"[^\wäöüß]", "", w.lower())


def repeats(words):
    """Indices (into words) of the first copies of a word, or two or three words, said again right away."""
    drop = set()
    toks = [norm(w["w"]) for w in words]
    i = 0
    while i < len(words):
        hit = False
        for n in (3, 2, 1):
            a, b = toks[i:i + n], toks[i + n:i + 2 * n]
            if len(b) < n or a != b or not all(a):
                continue
            if any(re.search(r"\d", words[k]["w"]) for k in range(i, i + n)):
                continue  # "20, 20 Jahre": numbers are said twice on purpose
            if words[i + n]["s"] - words[i + n - 1]["e"] > MAX_GAP:
                continue
            if n == 1 and toks[i] in RELATIVE and i > 0 and words[i - 1]["w"].rstrip().endswith(","):
                continue
            if n == 1 and toks[i] in RELATIVE and words[i]["w"].rstrip().endswith(","):
                continue  # "die, die …": the relative clause starts on the second one
            drop.update(range(i, i + n))
            i += n
            hit = True
            break
        if not hit:
            i += 1
    return drop


SYSTEM = """You clean up a German podcast clip for TikTok. The speaker is not media-trained: she stumbles, breaks off sentences and fills
with "also", "ne?", "so", "ja". You get the clip's words with their index. Mark ONLY the words a professional editor would cut so the
clip sounds fluent and confident, while every statement stays exactly as meant:
- false_start: a sentence or phrase the speaker began, abandoned and started again differently ("er musste dann auch immer, also ich
  weiß noch eine Situation" -> the abandoned "er musste dann auch immer, also" goes). Only when the new start clearly replaces it.
- repetition: a word or phrase said twice in a row by mistake.
- filler_word: "also", "ne", "so", "ja" that carry no meaning ("Also, ich …" at a sentence start, a tag "…, ne?", a trailing "so.").
  Keep them when they mean something ("Ja." as an answer, "so groß", "also" meaning "therefore").
Never mark a number, a name, a negation, or anything that changes or weakens what is said. At most 6 words in a row.
When in doubt, keep the word. Return the spans as index ranges (inclusive)."""
SCHEMA = {"type": "object", "properties": {"spans": {"type": "array", "items": {"type": "object", "properties": {
    "first": {"type": "integer"}, "last": {"type": "integer"},
    "kind": {"type": "string", "enum": ["false_start", "repetition", "filler_word"]}, "why": {"type": "string"}},
    "required": ["first", "last", "kind", "why"], "additionalProperties": False}}},
    "required": ["spans"], "additionalProperties": False}


def claude_marks(words):
    from llm import ask_json
    listing = "\n".join(f"{i}: {w['w']}" for i, w in enumerate(words))
    spans = ask_json(SYSTEM, "The clip's words:\n" + listing, SCHEMA, effort="medium").get("spans", [])
    out = {}
    for s in spans:
        a, b = int(s["first"]), int(s["last"])
        if not (0 <= a <= b < len(words)) or b - a + 1 > 6:
            continue
        ws = [norm(words[k]["w"]) for k in range(a, b + 1)]
        if any(re.search(r"\d", words[k]["w"]) for k in range(a, b + 1)) or any(w in NEGATION for w in ws):
            continue
        # a name: a capital letter that isn't the sentence start (German nouns are capitalised too, so only in
        # filler_word spans, which must be the meaningless little words and nothing else)
        if s["kind"] == "filler_word" and not all(w in MEANINGLESS for w in ws):
            continue
        for k in range(a, b + 1):
            out[k] = s["kind"]
    return out


def main(transcript, start, end, mode, dest):
    words = [w for w in json.load(open(transcript)).get("words", []) if start <= w["s"] < end and norm(w["w"]) not in FILLERS and norm(w["w"])]
    marks = {k: "repetition" for k in repeats(words)}
    if mode == "all" and words:
        try:
            extra = claude_marks(words)
        except Exception as exc:  # no Claude: the obvious repetitions still go
            print(f"disfluency: Claude didn't answer ({str(exc)[:120]}), only repetitions", file=sys.stderr)
            extra = {}
        # at most a fifth of the clip: past that it is no longer cleaning up, it is rewriting
        budget = max(0, len(words) // 5 - len(marks))
        for k in sorted(extra):
            if k not in marks and budget > 0:
                marks[k] = extra[k]
                budget -= 1
    drop = [{"s": words[k]["s"], "e": words[k]["e"], "w": words[k]["w"], "why": marks[k]} for k in sorted(marks)]
    json.dump({"mode": mode, "drop": drop}, open(dest, "w"), ensure_ascii=False, indent=1)
    print(json.dumps({"mode": mode, "dropped": len(drop), "words": len(words)}))


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4], sys.argv[5])
