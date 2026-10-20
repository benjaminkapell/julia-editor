"""fixnames.py — correct misspelled names in mined moments (once per episode).

The transcripts are speech recognition, so names come out wrong ("Matthias Gitzel" for Mathias Gidsel,
"Gelland" for Hermann Gerland) and the miner copied them into hook titles, captions and hashtags.
Claude reads each episode's moments and fixes ONLY the spelling of names (people, clubs, places, brands),
using the episode title and what it knows about athletes and clubs; everything else stays word for word.
hook_line stays as spoken: the clip start is found by matching it against the transcript.

    fixnames.py [--again]     every mined episode not checked yet (or all with --again)
Each change is logged in the episode file under "name_fixes".
"""
import json
import sys

from config import DATA, emit, log
from llm import ask_json
from match import clean_tag

MINED = DATA / "mined"
FIELDS = ("hook_title", "caption", "speaker", "speaker_role", "why")

SYSTEM = """You proofread TikTok texts for the German sports podcast Behind The Athletes (host: Mark Hartmann).
They were written from automatic speech recognition, so NAMES are often misspelled: athletes, coaches, managers, clubs, leagues, places, brands
(e.g. "Matthias Gitzel" is Mathias Gidsel, "Hermann Gelland" is Hermann Gerland, "Füchse Berlin" is right).
Fix ONLY the spelling of such names, using the episode title and your knowledge of sport. Keep every other word, the punctuation and the length exactly as they are.
If you're not sure a name is wrong, leave it. Hashtags: same rule (#MatthiasGitzel -> #MathiasGidsel), keep their style.
Return every moment with all its fields (changed or not) and list each change you made."""

SCHEMA = {
    "type": "object",
    "properties": {
        "moments": {"type": "array", "items": {"type": "object", "properties": {
            "index": {"type": "integer"}, **{f: {"type": "string"} for f in FIELDS},
            "hashtags": {"type": "array", "items": {"type": "string"}}},
            "required": ["index", *FIELDS, "hashtags"], "additionalProperties": False}},
        "changes": {"type": "array", "items": {"type": "object", "properties": {"from": {"type": "string"}, "to": {"type": "string"}},
                                               "required": ["from", "to"], "additionalProperties": False}},
    },
    "required": ["moments", "changes"],
    "additionalProperties": False,
}


def fix(r: dict) -> list:
    payload = [{"index": i, **{f: m.get(f, "") for f in FIELDS}, "hashtags": m.get("hashtags", [])} for i, m in enumerate(r["moments"])]
    data = ask_json(SYSTEM, f"Episode title: {r['title']}\n\nMoments:\n{json.dumps(payload, ensure_ascii=False, indent=1)}", SCHEMA, effort="low")
    for x in data["moments"]:
        i = x.get("index", -1)
        if not 0 <= i < len(r["moments"]):
            continue
        m = r["moments"][i]
        for f in FIELDS:
            # a name fix keeps the text about as long; anything else (a rewrite) is ignored
            if x.get(f) and abs(len(x[f]) - len(m.get(f, ""))) <= 12:
                m[f] = x[f]
        if len(x.get("hashtags", [])) == len(m.get("hashtags", [])):
            m["hashtags"] = [clean_tag(h) for h in x["hashtags"]]
    return [c for c in data["changes"] if c["from"] != c["to"]]


def main(again: bool) -> None:
    files = sorted(MINED.glob("*.json"))
    todo = [f for f in files if again or not json.loads(f.read_text(encoding="utf-8")).get("names_checked")]
    emit("names", total=len(todo))
    for f in todo:
        r = json.loads(f.read_text(encoding="utf-8"))
        try:
            changes = fix(r) if r["moments"] else []
            r["names_checked"] = True
            r["name_fixes"] = changes
            f.write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
            if changes:
                log(f"{r['title'][:60]}: " + ", ".join(f"{c['from']} → {c['to']}" for c in changes))
        except Exception as exc:
            log(f"Couldn't check names in {r['title'][:60]}: {str(exc)[:160]}")
        emit("names_done")


if __name__ == "__main__":
    main("--again" in sys.argv)
