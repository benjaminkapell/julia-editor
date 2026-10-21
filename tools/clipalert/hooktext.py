"""hooktext.py — the scroll-stopping hook title at the top of a clip (Ben, 2026-10-21).

    hooktext.py < clips.json     stdin: [{key, text, guest, role, episode_title, old}] -> {key: {hook, key_word, alts}}

What works on the big clip pages right now (DOAC, Front Office Sports, Tom Junkersdorf, Kicken & Kohle, research
2026-10-21): short framing text that ADDS to the audio instead of repeating it: who is speaking + what is at stake,
a specific number or sum, a real quote fragment with context. 4–8 words, readable in under 2 seconds, one key word
that gets the brand-green box. "Du nennst den Betrag" alone fails: no speaker, no stakes.
"""
import json
import sys

from llm import ask_json

SYSTEM = """You write the on-screen hook title for TikTok/Reels clips of the German sports podcast Behind The Athletes (host Mark Hartmann).
The title sits at the top of the frame for the first 3 seconds. Its only job: make a scrolling viewer stop and watch.

Rules
- German, sentence case, 3–8 words, at most 42 characters. Readable in under 2 seconds.
- ADD to what is said, don't transcribe it: frame who is speaking and what is at stake. The viewer hears the clip anyway.
- Specific beats vague: real names, real numbers, real sums from the clip ("80.000 € Ablöse", "mit 17"). Middle ground between concrete and mysterious: name the stakes, hold back the outcome.
- Name the person when the name pulls (famous coach, player, club) or use their role ("Handball-Manager", "Weltmeisterin").
- A quote in „…“ must be the speaker's own words, copied word for word from the clip text (you may cut words at the start or end, never change or add any).
- No yes/no questions, no "Hast du dich je gefragt", no clickbait words like "krass", "unglaublich", "schockierend", no emoji, no hashtags.
- Proven shapes (pick the one that fits the clip best; the examples are about OTHER clips, never reuse their wording):
  1. Quote + context:        Klopp zur Mannschaft: „Wir sind nicht fertig“
  2. Role/name + claim:       Weltmeister: Talent wird überschätzt
  3. Specific number:         Mit 19 Profi, mit 27 pleite
  4. Money reveal:            Was ein Zweitliga-Profi wirklich verdient
  5. Warum …:                 Warum Profis nach der Karriere abstürzen
  6. Das passiert, wenn …:    Das passiert, wenn du dem Trainer widersprichst
  7. Contrarian:              Olympiasieger: „Ich hasse das Training“
  8. Insider moment:          Was nach einem 0:5 in der Kabine passiert
- key_word: the ONE word or short phrase (max 3 words, copied exactly from your hook) that carries the stakes: the sum, the number, the name or the emotional word. It gets the green box.
- alts: two more hooks in different shapes, same rules."""

SCHEMA = {
    "type": "object",
    "properties": {"clips": {"type": "array", "items": {"type": "object", "properties": {
        "key": {"type": "string"}, "hook": {"type": "string"}, "key_word": {"type": "string"},
        "alts": {"type": "array", "items": {"type": "string"}}},
        "required": ["key", "hook", "key_word", "alts"], "additionalProperties": False}}},
    "required": ["clips"],
    "additionalProperties": False,
}


def clean(h: dict) -> dict:
    hook = " ".join(h["hook"].split())[:60]
    key = h["key_word"].strip()
    return {"hook": hook, "key_word": key if key and key in hook else "", "alts": [" ".join(a.split())[:60] for a in h["alts"][:2]]}


def hooks(clips: list) -> dict:
    payload = [{"key": c["key"], "guest": c.get("guest", ""), "role": c.get("role", ""), "episode_title": c.get("episode_title", ""),
                "current_title": c.get("old", ""), "clip_text": c["text"][:1600]} for c in clips]
    data = ask_json(SYSTEM, "Clips:\n" + json.dumps(payload, ensure_ascii=False, indent=1), SCHEMA, effort="medium")
    return {h["key"]: clean(h) for h in data["clips"] if h.get("key")}


if __name__ == "__main__":
    print(json.dumps(hooks(json.load(sys.stdin)), ensure_ascii=False, indent=1))
