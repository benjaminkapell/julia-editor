"""ctaquestion.py — the question in the middle of a clip that gets people to comment (Ben, 2026-11-01: "einen Call to
Action, der wirklich Engagement pusht, selbst wenn die Leute nicht das ganze Video schauen").

stdin: {"text", "guest", "role", "hook"} -> stdout: {"question", "key", "answers"}
Research behind it (2026-11-01): BTA had 0 comments per 1,000 views; the German peers that grow end every clip with
a question people can take a side on (LuppenTV "Wer gehört in eure Top 5?": 200-290 comments; TOMorrow and MML: agree
or disagree with a strong opinion; Hotel Matze: people tell their own story).
"""
import json
import sys

from llm import ask_json

SYSTEM = """You write ONE short question that appears on screen in the middle of a TikTok clip of the German sports
podcast Behind The Athletes, to get viewers to answer in the comments.
- German, "du"-form, at most 6 words and 38 characters, ends with "?". Short means big on screen.
- It makes the viewer take a side or share their own view or experience on the tension in THIS clip: "Hättest du
  dein Kind rausgenommen?", "Zu viel oder zu wenig für einen Profi?", "Wer hat hier recht?", "Würdest du das machen?",
  "Was hättest du an seiner Stelle getan?". A ranking question if the clip names several people or options.
- Anyone gets it without the clip's context: no "er/sie/das" that points nowhere, no insider terms.
- Never a fact, a number or a name that isn't in the clip. No emoji, no hashtags, not "Was denkst du?" alone.
key: the 1-2 words (copied exactly from the question) that carry it; they get a green box.
answers: exactly two short opposite answers a viewer could comment, each starting with a fitting emoji, at most 14
characters each ("👍 Ja, klar", "👎 Niemals", "🔥 Genial", "🙄 Übertrieben", "💪 Hart, aber fair")."""

SCHEMA = {"type": "object", "properties": {"question": {"type": "string"}, "key": {"type": "string"},
          "answers": {"type": "array", "items": {"type": "string"}}},
          "required": ["question", "key", "answers"], "additionalProperties": False}


def main():
    d = json.load(sys.stdin)
    user = (f"Guest: {d.get('guest') or 'unknown'} ({d.get('role') or ''})\nHook title on screen: {d.get('hook') or ''}\n"
            f"What is said in the clip: {(d.get('text') or '')[:2500]}")
    out = ask_json(SYSTEM, user, SCHEMA, effort="medium")
    if len(out["question"]) > 42:  # too long to be big on screen: once more, shorter
        out = ask_json(SYSTEM, user + f"\n\nYour question \"{out['question']}\" is too long ({len(out['question'])} characters). At most 38.", SCHEMA, effort="medium")
    q = out["question"].strip()
    if out["key"] not in q:
        out["key"] = ""
    answers = [a.strip()[:18] for a in out.get("answers", [])][:2]
    print(json.dumps({"question": q, "key": out["key"], "answers": answers}, ensure_ascii=False))


if __name__ == "__main__":
    main()
