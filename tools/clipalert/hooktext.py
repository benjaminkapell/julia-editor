"""hooktext.py — the scroll-stopping hook title of a clip (Ben, 2026-10-21; made graspable 2026-10-22).

    hooktext.py < clips.json     stdin: [{key, text, guest, role, episode_title, old, trend?, trend_hook?}] -> {key: {hook, key_word, alts, hooks}}

Ben, 2026-10-22: hooks often made no sense to him as a non-athlete ("Ferrari ruft an: Schumacher-Zeit, seine Geräte",
"Trapp über 0:3 zur Pause in Barcelona"). Now, per clip:
1. the writer decides who the moment is for (everyone, or fans of one sport: it depends on what is said) and writes
   5 hooks in whatever shape fits the content, only world-famous names, never telegram fragments;
2. a second Claude plays exactly that viewer (a TikTok user without sports knowledge, or a fan) and scores each hook:
   do I get in 2 seconds what this is about and why I should stay? It names what confused it;
3. while the best one scores below 4 of 5, the writer gets that critique and writes again (twice at most).
The three best hooks go to the editor (one click to switch); hooks[0] is used.
Ben, 2026-11-05 (research: TikTok's ad data, Netflix's German subtitle rules, headline studies, OMR's #OMRCuts): every
hook has a concrete anchor (a number with its unit, a rank, a famous name, a series), a statement with a gap beats a
question, an unknown guest is introduced by title or stake, the green box goes on the anchor, the text adds what the
spoken cold open doesn't say, and every number in it must come up in the clip (checked here, not only asked for).
Research behind the look and the shapes (2026-10-21): peer outliers (DOAC, Front Office Sports, Tom Junkersdorf,
Kicken & Kohle): framing text that adds to the audio, real stakes, one key word in the green box.
"""
import json
import re
import sys

from llm import ask_json

WRITER = """You write the on-screen hook title for TikTok/Reels clips of the German sports podcast Behind The Athletes (host Mark Hartmann).
It sits on the clip for the first 3 seconds. Its only job: a scrolling viewer gets INSTANTLY what this is about and wants to stay.

First decide who this moment is for (audience):
- "everyone": the story works without any sports knowledge (money, fear, failure, success, family, pressure, a famous name, a business decision). Most clips.
- "fans": it only lands with fans of one sport (a famous match, tactics, a club's history). Then name that sport in "fans_of".
Write for that viewer. For "everyone", assume ZERO sports knowledge: no sports jargon, no match results, no "Remontada", no club or league insider terms, unless the hook itself explains them.

Rules
- German, sentence case, 4–9 words, at most 48 characters in all (it is read in under 3 seconds: German readers take ~17 characters a second).
- Every hook has an ANCHOR, something concrete the eye catches: a number with its unit ("50.000 €", "mit 26", "3 Monate"), a rank ("Nr. 1", "Top 100", "Olympiasiegerin"), a world-famous name (Messi, Bayern, Olympia, NFL), or the stake in one hard word ("vertragslos", "aussortiert", "pleite"). The anchor comes from the clip, never made up.
- Every hook says WHO. A world-famous name, or for anyone else their title or stake in plain words a stranger gets ("Deutsche Nr. 1 im Padel", "Ex-BVB-Profi", "ein Handball-Manager", "eine Olympiasiegerin"): a title sells an unknown guest better than their name (the guest's name is on screen anyway). Never "er", "ihm", "seine …", "uns" without saying who; never an unexplained thing ("seine Geräte": which?).
- Prefer a STATEMENT that opens a gap the clip closes ("…: so viel verdient sie", "Der Grund, warum …", "Das passiert, wenn …", "…, und dann kam der Anruf"): in tests these beat questions. At most one of the 5 hooks may be a question, and only a "Warum/Wie/Was …?" one, never yes/no.
- One complete, clear thought a stranger understands without the clip. No telegram fragments, no lists after a colon ("Ferrari ruft an: Schumacher-Zeit, seine Geräte" is bad: whose devices? what happened?).
- The clip opens with the speaker's strongest line (cold_open, given below when known). The hook adds what that line doesn't say: who this is, what's at stake, the number. Same topic, never the same words, never contradicting it.
- Promise only what the clip delivers: the number or the claim in the hook must come up in what is said. Hold back the outcome, not the topic.
- A quote only with context ("Der Manager zum Star: „…“") and only words really said in the clip (you may cut words at the start or end, never change any).
- Never invent facts. Everything must be supported by the clip text, the episode title or the guest's well-known role.
- No "Hast du dich je gefragt", no "krass", "unglaublich", "schockierend", no "POV", no emoji, no hashtags.
- key_word: the ANCHOR, copied exactly from the hook (max 3 words): the sum, the number, the rank, the famous name or the hard stake word. Never a filler like "so viel" or "der Grund" on its own.
- Trending today: if the clip info has "trending_today", the clip is posted because of that story in today's news. Then at least 3 of
  the 5 hooks name the story, so a viewer who saw the news gets at once why this clip comes now ("trend_hook" is a draft of such a hook).
  The story must really connect to what is said in the clip; never claim the clip is about the news itself if it isn't.
Write 5 different hooks (different shapes and angles)."""

CRITIC = """You are a viewer scrolling TikTok. You will be told who you are: either someone with NO sports knowledge at all, or a fan of one sport.
For each hook (shown for 2 seconds over a podcast clip) judge honestly as that viewer:
- clear: do I instantly understand what this is about? (1 = no idea, 5 = instantly)
- pull: do I want to stay and hear the answer? (1 = no, 5 = I have to know)
- confusing: the words or references that lose you, and what you'd need instead ("Who is Trapp?", "What is a Remontada?", "seine Geräte: whose?"). Empty if nothing.
Also flag a hook that is misleading compared to what is really said in the clip, or that promises something (a number, an answer) the clip never delivers (misleading: true/false).
score = the lower of clear and pull, 0 if misleading."""

W_SCHEMA = {
    "type": "object",
    "properties": {
        "audience": {"type": "string", "enum": ["everyone", "fans"]},
        "fans_of": {"type": "string"},
        "hooks": {"type": "array", "items": {"type": "object", "properties": {"hook": {"type": "string"}, "key_word": {"type": "string"}},
                                             "required": ["hook", "key_word"], "additionalProperties": False}},
    },
    "required": ["audience", "fans_of", "hooks"],
    "additionalProperties": False,
}
C_SCHEMA = {
    "type": "object",
    "properties": {"ratings": {"type": "array", "items": {"type": "object", "properties": {
        "index": {"type": "integer"}, "clear": {"type": "integer"}, "pull": {"type": "integer"}, "misleading": {"type": "boolean"},
        "confusing": {"type": "string"}, "score": {"type": "integer"}},
        "required": ["index", "clear", "pull", "misleading", "confusing", "score"], "additionalProperties": False}}},
    "required": ["ratings"],
    "additionalProperties": False,
}


def clean(h: dict) -> dict:
    hook = " ".join(h["hook"].split())[:70]
    key = h["key_word"].strip()
    return {"hook": hook, "key_word": key if key and key in hook else ""}


# Ben, 2026-12-20, on the seven Digital Founders Camp testimonials ("Alles super durchgeplant: was ist das denn für eine
# Hook?"): these clips go on Instagram and TikTok so that a founder who scrolls past thinks "this Founders Camp could
# be worth a closer look". A hook that only repeats a nice sentence about the organisation does not do that.
TESTIMONIAL = """This clip is a TESTIMONIAL: a founder who took part in the programme (e.g. the Digital Founders Camp) talks about it.
The viewer is another founder or business owner scrolling Instagram/TikTok who has never heard of the programme. The hook has ONE job:
make that founder think "this camp could be something for me, I want to know more". So for this clip:
- Name the programme in plain words in most hooks ("Founders Camp", "ein Camp nur für Gründer"), so the viewer knows at once what is being talked about.
- Lead with what a founder GETS there or what is different, taken from what the speaker really says: a concrete result ("eine Idee, die wir am Montag umsetzen"),
  knowledge you find nowhere else, honest exchange among founders with the same problems, who it is for and who it is not for, a clear recommendation.
- The anchor may be that benefit or contrast in a few hard words; a number only if it is said in the clip.
- Never a hook about the organisation, the food, the house or the schedule ("Alles super durchgeplant" is bad: no founder stops for that), never a bare
  compliment ("War richtig gut"), never a metaphor a stranger can't place without the clip.
- The speaker is unknown to the viewer: "ein Gründer", "eine Gründerin" or their role, not their name."""


def clip_info(c: dict) -> str:
    info = {"guest": c.get("guest", ""), "role": c.get("role", ""), "episode_title": c.get("episode_title", ""),
            "current_title": c.get("old", ""), "cold_open": c.get("cold_open", ""), "clip_text": c["text"][:1800]}
    if c.get("trend"):  # made for a trending story (Trends tab, 2026-10-26)
        info.update(trending_today=c["trend"], trend_hook=c.get("trend_hook", ""))
    return json.dumps(info, ensure_ascii=False, indent=1) + ("\n\n" + TESTIMONIAL if c.get("testimonial") else "")


NUM = re.compile(r"\d[\d.,]*")


def digits(t: str) -> set:
    return {re.sub(r"[.,]", "", m) for m in NUM.findall(t)}


def checked(c: dict, h: dict) -> dict:
    """The rules a model can slip on, checked in code: length, every number of the hook said in the clip, a question
    ranks below an equally good statement."""
    said, problems, s = digits(c["text"]), [], h["score"]
    # small numbers are often said as words ("Nummer eins", "drei Monate"): only bigger ones are checked
    missing = [n for n in digits(h["hook"]) if n not in said and int(n or 0) > 12]
    if missing:
        s, problems = 0, problems + [f"the number {', '.join(missing)} isn't said in the clip"]
    if len(h["hook"]) > 50:
        s, problems = min(s, 2), problems + [f"too long to read in 3 s ({len(h['hook'])} characters, max 48)"]
    if not h["key_word"]:
        problems.append("no anchor in the green box")
    rank = s - (0.5 if h["hook"].rstrip().endswith("?") else 0)
    return {**h, "score": s, "rank": rank, "confusing": "; ".join(filter(None, [h.get("confusing", "")] + problems))}


def critique(c: dict, w: dict, hooks: list) -> list:
    who = "someone with NO sports knowledge at all" if w["audience"] == "everyone" else f"a fan of {w['fans_of'] or 'this sport'}"
    if c.get("testimonial"):  # the viewer the testimonial is for; pull = would I look up this programme?
        who = ("a founder or business owner who has never heard of this programme. For 'pull' ask yourself: does this make me curious about the "
               "programme itself, would I look it up? A hook about the organisation or a bare compliment gets pull 1")
    news = f"\n\nIn the news today (you may have seen it): {c['trend']}" if c.get("trend") else ""
    data = ask_json(CRITIC, f"You are {who}.{news}\n\nWhat is really said in the clip (to judge 'misleading'):\n{c['text'][:1800]}\n\nHooks:\n"
                    + "\n".join(f"{i}. {h['hook']}" for i, h in enumerate(hooks)), C_SCHEMA, effort="low")
    by = {r["index"]: r for r in data["ratings"]}
    return [checked(c, {**h, "score": by.get(i, {}).get("score", 0), "confusing": by.get(i, {}).get("confusing", "")}) for i, h in enumerate(hooks)]


def hook_for(c: dict) -> dict:
    w = ask_json(WRITER, "The clip:\n" + clip_info(c), W_SCHEMA, effort="medium")
    rated = critique(c, w, [clean(h) for h in w["hooks"] if h.get("hook")][:6])
    for _ in range(2):  # up to two rewrites with the viewer's critique
        if max((h["score"] for h in rated), default=0) >= 4:
            break
        notes = "\n".join(f"- {h['hook']} (score {h['score']}): {h['confusing'] or 'not gripping enough'}" for h in rated)
        w2 = ask_json(WRITER, "The clip:\n" + clip_info(c) + f"\n\nThese hooks were tested on {w['audience']} viewers and did not work well enough:\n{notes}\n"
                      "Write 5 new hooks that fix exactly these problems: say who and what, plainly, with a concrete anchor from the clip.", W_SCHEMA, effort="medium")
        rated += critique(c, w2, [clean(h) for h in w2["hooks"] if h.get("hook")][:6])
    seen, top = set(), []
    for h in sorted(rated, key=lambda h: -h["rank"]):
        if h["hook"].lower() not in seen:
            seen.add(h["hook"].lower())
            top.append({"text": h["hook"], "key": h["key_word"], "score": h["score"]})
    top = top[:3]
    return {"hook": top[0]["text"], "key_word": top[0]["key"], "alts": [t["text"] for t in top[1:]], "hooks": top,
            "audience": w["audience"] if w["audience"] == "everyone" else f"fans: {w['fans_of']}"}


def hooks(clips: list) -> dict:
    return {c["key"]: hook_for(c) for c in clips if c.get("text")}


if __name__ == "__main__":
    print(json.dumps(hooks(json.load(sys.stdin)), ensure_ascii=False, indent=1))
