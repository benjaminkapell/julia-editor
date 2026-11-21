"""testimonial.py <transcript.json> <speaker> <role> <out.json> — the best-of of one testimonial (Ben, 2026-11-21).

Testimonials are a format of their own (Ben: "zwei komplett unterschiedliche Formate"): a participant of Julia's programme
(e.g. the Digital Founders Camp) talks to the camera, Julia asks from behind it. Ben's choice: one best-of per person,
30-60 s, the strongest statement first. Claude reads the whole transcript (sentence by sentence, numbered), marks which
sentences are Julia's questions and returns the best-of as an ordered list of answer spans (sentence numbers), each with
the question that led to it (for the version that keeps Julia's questions audible). lib/imports.mjs cuts the spans out
and joins them; the clip maker does the rest (pauses, camera, captions, hook title, name card, DFC card).

out.json: {spans: [{answer: [s0, e0, s1, e1] seconds, question: [s, e] | null, text}], hook_title, caption, hashtags,
           answer_seconds, question_seconds}
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "clipalert"))
from llm import ask_json  # noqa: E402

MIN_S, MAX_S = 30, 60

SYSTEM = f"""You cut testimonial clips for Julia Derndinger, a German serial founder who runs programmes for founders
(e.g. the "Digital Founders Camp", DFC). In a testimonial ONE participant talks to the camera; Julia asks questions from
behind the camera (she is not in the picture). The clip is social proof for Julia's programme on TikTok and Instagram Reels.

You get the transcript sentence by sentence: [number] (start-end seconds) text. Automatic speech recognition: names and
words may be misspelled, and a question and the start of an answer can sit in one sentence.

1. questions: the numbers of every sentence Julia speaks (her questions, "Aufnahme startet", small talk). Everything else
   is the participant.
2. best_of: ONE best-of clip of {MIN_S} to {MAX_S} seconds of the participant's own words (only the participant's
   sentences), as an ordered list of spans of consecutive sentence numbers:
   - the FIRST span is the hook: the strongest, most concrete statement about what the programme gave them (a result, a
     feeling, a clear recommendation). It must make sense without the question before it.
   - then 1 to 4 more spans that together tell why it was worth it: what happened there, what they take home, what
     changed. Each span starts at a sentence start and ends at a sentence end, and works without the question.
   - leave out: introductions that only say name and company (the name card shows that), thanks to the cook, filler,
     anything that only makes sense with the question.
   - starts_with: the first 3 to 6 words of the span exactly as in the transcript. A span may start inside a sentence
     where a new thought begins (e.g. after a comma: "das ist das Allerwichtigste"), never in the middle of a clause.
   - question: for every span except the first, the numbers of the sentences of Julia's question that led to it (only the
     core question sentence(s), as short as possible), or [] if it needs none.
3. hook_title: German on-screen title for the first seconds, AT MOST 28 characters including spaces (count them), from the participant's view
   (e.g. "Hier war ich nicht allein").
4. caption: German caption, 1 to 2 short sentences, names the programme; hashtags: 3 to 5, each starting with #."""

SCHEMA = {"type": "object", "properties": {
    "questions": {"type": "array", "items": {"type": "integer"}},
    "best_of": {"type": "array", "items": {"type": "object", "properties": {
        "first": {"type": "integer"}, "last": {"type": "integer"}, "starts_with": {"type": "string"}, "question": {"type": "array", "items": {"type": "integer"}},
        "why": {"type": "string"}}, "required": ["first", "last", "starts_with", "question", "why"], "additionalProperties": False}},
    "hook_title": {"type": "string"}, "caption": {"type": "string"}, "hashtags": {"type": "array", "items": {"type": "string"}}},
    "required": ["questions", "best_of", "hook_title", "caption", "hashtags"], "additionalProperties": False}


def sentences(words):
    out, cur = [], []
    for w in words:
        cur.append(w)
        if re.search(r"[.!?…]$", w["w"]) or len(cur) >= 40:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


FILLER = {"und", "also", "aber", "ja", "na", "ähm", "äh", "so"}


def norm(w):
    return re.sub(r"\W", "", w.lower())


def title(t, n=28):
    t = t.strip()
    if len(t) <= n:
        return t
    cut = t[:n + 1]
    return (cut[:cut.rfind(" ")] if " " in cut else t[:n]).rstrip(" ,.-–:")


def main(src, speaker, role, dst):
    words = json.load(open(src)).get("words", [])
    sents = sentences(words)
    text = f"## Testimonial of {speaker} ({role.replace(chr(10), ', ')})\n" + "\n".join(
        f"[{i}] ({s[0]['s']:.1f}-{s[-1]['e']:.1f}) " + " ".join(w["w"] for w in s) for i, s in enumerate(sents))
    data = None
    for _ in range(2):
        try:
            data = ask_json(SYSTEM, text, SCHEMA, effort="medium")
            break
        except ValueError as exc:
            print(f"testimonial: {exc}; retrying", file=sys.stderr)
    if data is None:
        raise SystemExit("Claude didn't return a best-of")
    julia = set(data["questions"])
    ok = lambda i: 0 <= i < len(sents)
    spans, total = [], 0.0
    for k, b in enumerate(data["best_of"]):
        a, z = max(0, b["first"]), min(len(sents) - 1, b["last"])
        ids = [i for i in range(a, z + 1) if i not in julia]  # never Julia's voice inside an answer
        if not ids:
            continue
        first = list(sents[ids[0]])
        # where in its first sentence the span starts (Claude's starts_with; Whisper sometimes makes one long sentence of
        # several thoughts: Michael Sack's hook started on "sehr fokussiert an sich arbeitet" instead of its own words)
        want = [norm(x) for x in b["starts_with"].split()][:4]
        got = [norm(w["w"]) for w in first]
        at = next((j for j in range(len(got)) if want and got[j:j + len(want)] == want), None)
        if at is None and b["first"] + 1 < len(sents):  # Claude numbered the sentence one off
            nxt = [norm(w["w"]) for w in sents[b["first"] + 1]]
            if want and nxt[:len(want)] == want and b["first"] + 1 not in julia:
                first, at = list(sents[b["first"] + 1]), 0
                ids = [i for i in ids if i > b["first"]] or [b["first"] + 1]
        if at:
            first = first[at:]
        # a span never starts on "Und", "Also"... (the join to the span before would sound glued)
        while len(first) > 3 and re.sub(r"\W", "", first[0]["w"].lower()) in FILLER:
            first.pop(0)
        s, e = first[0]["s"], sents[ids[-1]][-1]["e"]
        if total + (e - s) > MAX_S + 8 and spans:
            break
        q = sorted(i for i in b["question"] if ok(i) and i in julia) if k else []
        spans.append({"answer": [round(s, 2), round(e, 2)],
                      "question": [round(sents[q[0]][0]["s"], 2), round(sents[q[-1]][-1]["e"], 2)] if q else None,
                      "text": " ".join(w["w"] for w in first + [w for i in ids[1:] for w in sents[i]]), "why": b["why"]})
        total += e - s
    if not spans:
        raise SystemExit("no answer spans in the best-of")
    out = {"spans": spans, "hook_title": title(data["hook_title"]), "caption": data["caption"],
           "hashtags": [("#" + h.lstrip("#").replace(" ", "")) for h in data["hashtags"]][:5],
           "answer_seconds": round(total, 1),
           "question_seconds": round(sum(sp["question"][1] - sp["question"][0] for sp in spans if sp["question"]), 1),
           "julia_sentences": sorted(julia)}
    json.dump(out, open(dst, "w"), ensure_ascii=False, indent=1)
    print(json.dumps({"spans": len(spans), "answer_seconds": out["answer_seconds"], "question_seconds": out["question_seconds"]}))


if __name__ == "__main__":
    main(*sys.argv[1:5])
