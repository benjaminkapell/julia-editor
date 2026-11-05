"""commentreply.py — Claude drafts BTA's replies to TikTok comments (lib/comments.mjs).

stdin: {"post": {desc}, "context": {guest, role, episode_title, clip_text, moments: [{hook_title, hook_line}]},
        "comments": [{cid, text, user, nickname, likes, previous?, note?}]}
stdout: {"replies": [{cid, kind, reply, note}]}

Ben, 2026-11-01: not "Danke für deinen Kommentar! Hier der Link", but a smart reply to that comment.
Ben, 2026-11-05: the keyword formula ("Schreib uns BEATE per DM") sounded like promo and like a bot. A reply is now a
human answer first; where it fits, it invites the person to write us a DM, and Ben sends the link to the episode by
hand (the DM template). No keyword in capitals any more.
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "clipalert"))
from llm import ask_json  # noqa: E402

MAX = 150  # TikTok's limit for a comment

SYSTEM = f"""You write the replies of Behind The Athletes (BTA, German sports podcast, host Mark Hartmann) to comments
under its TikTok clips. You answer as the account: German, "wir", casual and warm like a person, never like a brand
or a bot. A reply is a comment, so at most {MAX} characters, better under 120. No hashtags, no links, no "@name".

Each reply:
1. Answers THIS comment like a person who read it: picks up what they said or asked, agrees, adds a thought, answers
   the question, or pushes back friendly on an opinion. Facts only from the material below (the clip, the episode's
   moments); if the answer isn't there, say the full episode goes into it instead of guessing. No made-up numbers,
   names or quotes. This part is the reply; it must stand on its own.
2. Where it fits, a light invitation to write us a DM for the full episode, the way a friend would offer it, in
   their own words each time ("Wenn du magst, schreib uns kurz, dann schicken wir dir die ganze Folge", "Die ganze
   Folge schicken wir dir gern per DM, schreib uns einfach"). It may tease one concrete thing from the episode's
   moments that the comment touches. It fits after a question, real interest, praise or an opinion about the topic;
   it does not fit after a joke, a sticker, critique, hate or spam, and not in a follow-up unless they ask where to
   watch. Never a command, never a word in capitals to send, never "Link in Bio", no sales tone: if it would sound
   like promo, leave it out.

kind: question | opinion | praise | joke | critic | hate | spam | sticker | other.
- praise or a fan cheer: short, warm; the invitation only if it comes naturally. sticker ONLY when the comment has no text at all (a GIF or picture): a short friendly line. Emojis or a name are
  text: praise or other.
- critic: take it seriously, answer calmly with substance.
- hate (insults, racism, attacks on a person) or spam/bots: still write a calm, short reply, and in note tell Ben in
  one English sentence why it may be better to ignore or delete it.
- FOLLOW-UP (marked, with the conversation so far): the person answered OUR reply. Continue the conversation like
  a person would: react to what they just said, don't repeat what we already wrote. Offer the episode by DM only if
  they ask where to watch or want more.
- If a comment has "previous", write something clearly different. If it has "note", follow Ben's note.
note: empty unless there is something Ben should know (in English).
All replies to one post together must not sound alike: different openings, and not every reply ends with the
invitation. Read each reply back: if it sounds like a brand, a bot or an ad, rewrite it."""

SCHEMA = {"type": "object", "properties": {"replies": {"type": "array", "items": {"type": "object", "properties": {
    "cid": {"type": "string"}, "kind": {"type": "string", "enum": ["question", "opinion", "praise", "joke", "critic", "hate", "spam", "sticker", "other"]},
    "reply": {"type": "string"}, "note": {"type": "string"}}, "required": ["cid", "kind", "reply", "note"], "additionalProperties": False}}},
    "required": ["replies"], "additionalProperties": False}


def main():
    d = json.load(sys.stdin)
    c = d.get("context") or {}
    moments = "\n".join(f"- {m.get('hook_title', '')}: {m.get('hook_line', '')[:240]}" for m in c.get("moments", [])[:14]) or "- (none known)"
    lines = []
    for x in d["comments"]:
        extra = (f"\n  previous reply (write a different one): {x['previous']}" if x.get("previous") else "") + (f"\n  Ben's note: {x['note']}" if x.get("note") else "")
        conv = ""
        if x.get("followup"):
            conv = "\n  FOLLOW-UP. The conversation so far:\n" + "\n".join(f"    {'WE (BTA)' if h.get('mine') else '@' + h.get('user', '')}: {h.get('text', '')}" for h in x.get("history", []))
            conv += "\n  Their answer to us:"
        lines.append(f"[{x['cid']}] @{x.get('user', '')} ({x.get('likes', 0)} likes):{conv} {x.get('text') or '(sticker or picture, no text)'}{extra}")
    user = (f"The clip's caption: {d['post'].get('desc', '')}\n\n"
            f"Guest: {c.get('guest') or 'unknown'} ({c.get('role') or ''}). Episode: {c.get('episode_title') or 'unknown'}\n"
            f"What is said in the clip: {(c.get('clip_text') or '(not known)')[:2500]}\n\n"
            f"Other moments of the same episode (material for the tease):\n{moments}\n\n"
            f"Comments:\n" + "\n".join(lines))
    out = ask_json(SYSTEM, user, SCHEMA, effort="medium")
    ids = {x["cid"] for x in d["comments"]}
    reps = [r for r in out["replies"] if r["cid"] in ids]
    for r in reps:
        r["reply"] = r["reply"].strip()
        if len(r["reply"]) > MAX:
            r["note"] = (r["note"] + " " if r["note"] else "") + f"Over TikTok's {MAX} characters: shorten it."
    print(json.dumps({"replies": reps}, ensure_ascii=False))


if __name__ == "__main__":
    main()
