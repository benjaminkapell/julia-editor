"""slidewrite.py ideas|write — Claude for the slideshows (lib/slides.mjs, shared/slides.mjs).

ideas: stdin {"moments": [moment with key...], "done": [title...]} -> {"ideas": [...]}: slideshow ideas from the mined
       moments of every episode. talk = one moment told as a conversation; quotes = 4-6 moments from different
       episodes around one theme.
write: stdin {"format", "idea", "sources": [{"id", "speaker", "speaker_role", "episode_title", "words": [{w, s, e}]}]}
       -> the slides. Every line comes from what was said (fillers and repeats out, may be shortened, nothing added),
       with the time span it was said in, so the still under it shows that moment. check() compares each line with
       the words in its span and marks the ones that differ ("said" = the original, for Ben to compare).
"""
import json
import re
import sys
import os
from difflib import SequenceMatcher

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "clipalert"))
from llm import ask_json  # noqa: E402

LOOK = """The look (study of the slideshows that work on TikTok right now: Diary of a CEO, OneFootball, Bundesliga):
real stills from the episode, the person big, short white text at the bottom, one accent phrase in green at most.
Text in German, natural spoken German as the person said it, never written-sounding, never marketing language,
no emojis, no hashtags in slide text, no exclamation marks unless the person really shouted it."""

IDEAS_SYSTEM = f"""You are the TikTok editor of Behind The Athletes (BTA), a German sports podcast (host Mark Hartmann
interviews athletes, coaches, sports business people). You plan photo-mode slideshows (carousels) built ONLY from the
episodes: stills of the guest plus what they said.
{LOOK}

Two formats:
- "talk": ONE moment told as a conversation, Diary-of-a-CEO style: 3-5 slides, each with two stills and one line under
  each, read like subtitles. Best for a story with a turn, a confession, an insider fact with a known name, a strong
  opinion. The first slide (the cover) must make people swipe.
- "quotes": 4-6 moments from DIFFERENT episodes around one theme ("6 Sätze von Profis, die ...", "Was Athleten über
  Druck sagen"), one person per slide, a quote that works on its own. Themes that pull: discipline, comeback,
  pressure, money in sport, parents, doubters, what nobody sees.

What goes viral for BTA (own numbers 2026-10): a known name or a name tied to one (Beate Wagner, mother of the NBA
Wagner brothers: 7-22K views each), a low point and a turn (Tabakovic diary: 14K, most shares), a curiosity gap.
Money alone with an unknown name did not work.
Propose ideas Ben can make today. Mix both formats (about half each). Never repeat a title in "done".
title: the cover text in German (max 8 words, one *accent phrase* in asterisks). why: one sentence in English.
keys: the moment keys exactly as given (talk: exactly 1; quotes: 4-6, all from different episodes)."""

IDEAS_SCHEMA = {"type": "object", "properties": {"ideas": {"type": "array", "items": {"type": "object", "properties": {
    "format": {"type": "string", "enum": ["talk", "quotes"]}, "title": {"type": "string"}, "why": {"type": "string"},
    "keys": {"type": "array", "items": {"type": "string"}}}, "required": ["format", "title", "why", "keys"], "additionalProperties": False}}},
    "required": ["ideas"], "additionalProperties": False}

WRITE_SYSTEM = f"""You write a TikTok photo-mode slideshow for Behind The Athletes from transcripts of the episode.
{LOOK}

Hard rules:
- Every line comes from the transcript: the person's own words, in their order. You may drop fillers (äh, also, ne,
  halt), repeats and false starts, shorten, and fix punctuation. You may NOT add words that change or add meaning, add
  facts, names or numbers that were not said, or put words in someone's mouth.
- Each line has the time span [s, e] (seconds, from the word times) in which it was said, and its source id.
- who: "host" for Mark (the interviewer, he asks), "guest" for the guest. Tell them apart from the content.
- Accent: wrap the ONE phrase that matters most in *asterisks*, only on the cover (first slide) and at most once per
  quote. Never more than 4 words.
- Sie/du, dialect and grammar: keep how they talk, but no broken sentences on a slide.
- A source marked "language: en" (the guest spoke English): translate their lines faithfully into German, as close
  to the words as German allows; nothing added. Mark's German questions stay as they are.

Format "talk" (one source): 3-5 slides. Each slide: exactly 2 panels, each panel one line (max 70 characters), read
top to bottom: line 1 of slide 1, line 2 of slide 1, line 1 of slide 2, ... The story must make sense when read
alone. Slide 1 is the cover and must make people swipe: if Mark asks the question that starts the story, panel 1 is
that question (shortened, still a question, who=host) and panel 2 the guest's sharpest answer line; else open with the
strongest line. The cover decides whether anyone swipes: a surprising line, the question, a gap ("Viele haben gesagt,
die hat sie nicht mehr alle."), never a line that only sets the scene. The story may start later in time than the
cover (the cover is a flash-forward). The last slide lands the point. Then "end": text (e.g. "Die ganze Folge mit *Name*") and sub (who
they are, from their role as given; nothing you know from elsewhere).

Format "quotes" (several sources, one per quote): every quote must make sense to someone who never heard the episode:
no "er", "sie", "das" or "da" that points at something not in the quote, no match or situation the viewer can't know. "cover": text = the hook for the theme (max 8 words, one *accent*),
sub = one short line under it (max 9 words, may name a fact that was said in the quotes, nothing else), and the
source id + span whose speaker fits the cover best. Then one slide per source, in the strongest order: a quote of
1-2 sentences (max 140 characters) that works without context, and who = the speaker's name (the role is added from
the episode's data).
"end": a call to action that is about the content, not begging ("Schick das jemandem, der heute nicht trainieren
will." / "Welcher Satz trifft dich am meisten?"), sub e.g. "Alle Folgen: Behind The Athletes".

caption: the TikTok caption in German, 1-2 sentences in the BTA voice ("wir"), with the guest names and the search
phrases people would type (e.g. "Moritz Wagner Mutter", "Profi werden"); hashtags: 4-6 without '#';
keywords: 3-6 TikTok search keywords (for TikTok Studio's Manage keywords)."""

PANEL = {"type": "object", "properties": {"src": {"type": "string"}, "s": {"type": "number"}, "e": {"type": "number"},
         "who": {"type": "string", "enum": ["host", "guest"]}, "text": {"type": "string"}},
         "required": ["src", "s", "e", "who", "text"], "additionalProperties": False}
QUOTE = {"type": "object", "properties": {"src": {"type": "string"}, "s": {"type": "number"}, "e": {"type": "number"},
         "text": {"type": "string"}, "who": {"type": "string"}}, "required": ["src", "s", "e", "text", "who"], "additionalProperties": False}
END = {"type": "object", "properties": {"text": {"type": "string"}, "sub": {"type": "string"}}, "required": ["text", "sub"], "additionalProperties": False}
COMMON = {"title": {"type": "string"}, "caption": {"type": "string"}, "hashtags": {"type": "array", "items": {"type": "string"}},
          "keywords": {"type": "array", "items": {"type": "string"}}, "end": END}
TALK_SCHEMA = {"type": "object", "properties": {**COMMON, "slides": {"type": "array", "items": {"type": "object", "properties": {
    "panels": {"type": "array", "items": PANEL}}, "required": ["panels"], "additionalProperties": False}}},
    "required": ["title", "caption", "hashtags", "keywords", "slides", "end"], "additionalProperties": False}
QUOTES_SCHEMA = {"type": "object", "properties": {**COMMON, "cover": {"type": "object", "properties": {
    "text": {"type": "string"}, "sub": {"type": "string"}, "src": {"type": "string"}, "s": {"type": "number"}, "e": {"type": "number"}},
    "required": ["text", "sub", "src", "s", "e"], "additionalProperties": False},
    "slides": {"type": "array", "items": QUOTE}},
    "required": ["title", "caption", "hashtags", "keywords", "cover", "slides", "end"], "additionalProperties": False}


def norm(t):
    return re.findall(r"[\wäöüß]+", t.lower().replace("*", ""))


def check(line, words, s, e):
    """the words said in [s-1.5, e+1.5] vs the line: share of the line's words found in order there"""
    span = [w for w in words if w["s"] >= s - 1.5 and w["e"] <= e + 1.5]
    said = " ".join(w["w"] for w in span)
    a, b = norm(line), norm(said)
    if not a:
        return 0.0, said
    m = SequenceMatcher(None, a, b, autojunk=False)
    return round(sum(x.size for x in m.get_matching_blocks()) / len(a), 3), said


EN = set("the and i was to you that it of he not in like is but my me so just what we they have had this be".split())
DE = set("und ich das die der nicht ist war es mit zu ein eine auch habe hat wir sie dann aber mal noch".split())


def english(text):
    """the guest said this in English (Whisper's language guess covers the whole moment, Mark's German included)"""
    ws = norm(text)
    return sum(w in EN for w in ws) > 1.5 * max(1, sum(w in DE for w in ws))


def ideas(data):
    lines = [f"[{m['key']}] {m.get('hook_title', '')} | {m.get('speaker', '')} ({m.get('speaker_role', '')}) | "
             f"{m['episode_title'][:70]} | score {m.get('score')}\n  {m.get('hook_line', '')[:260]}" for m in data["moments"]]
    done = "\n".join(f"- {t}" for t in data.get("done", [])) or "- none yet"
    out = ask_json(IDEAS_SYSTEM, f"Already made:\n{done}\n\nMoments:\n" + "\n".join(lines) + "\n\nPropose 8 ideas.", IDEAS_SCHEMA, effort="medium")
    keys = {m["key"] for m in data["moments"]}
    vid = {m["key"]: m["video_id"] for m in data["moments"]}
    good = []
    for i in out["ideas"]:
        i["keys"] = [k for k in i["keys"] if k in keys]
        if i["format"] == "quotes":  # one per episode
            seen, ks = set(), []
            for k in i["keys"]:
                if vid[k] not in seen:
                    seen.add(vid[k]); ks.append(k)
            i["keys"] = ks[:6]
            if len(i["keys"]) < 3:
                continue
        elif not i["keys"]:
            continue
        else:
            i["keys"] = i["keys"][:1]
        good.append(i)
    return {"ideas": good}


def write(data):
    fmt, srcs = data["format"], data["sources"]
    parts = []
    for s in srcs:
        ws = " ".join(f"{w['w']}<{w['s']:.1f}>" for w in s["words"])
        parts.append(f"SOURCE {s['id']}: {s['speaker']} ({s.get('speaker_role', '')}), episode \"{s['episode_title']}\", language: {s.get('language') or 'de'}\n"
                     f"Transcript, each word with its start time <s>:\n{ws}")
    idea = data.get("idea") or {}
    user = (f"Format: {fmt}\nIdea: {idea.get('title', '')} ({idea.get('why', '')})\n\n" + "\n\n".join(parts))
    out = ask_json(WRITE_SYSTEM, user, TALK_SCHEMA if fmt == "talk" else QUOTES_SCHEMA, effort="high")
    by = {s["id"]: s for s in srcs}
    lines = [p for sl in out.get("slides", []) for p in (sl.get("panels") if fmt == "talk" else [sl])]
    for p in lines:
        src = by.get(p["src"]) or srcs[0]
        p["src"] = src["id"]
        p["match"], p["said"] = check(p["text"], src["words"], p["s"], p["e"])
        if p["match"] < 0.6 and english(p["said"]):
            p["translated"] = "en"
    # names and roles never come from Claude's own knowledge (it added teams and rankings): the episode's data
    role = lambda src: re.split(r"[,;(]", src.get("speaker_role") or "")[0].strip()[:40]
    if fmt == "talk":
        src = srcs[0]
        out["end"]["sub"] = " · ".join(x for x in (role(src), "auf YouTube und Spotify") if x)
        out["slides"] = [sl for sl in out["slides"] if len(sl["panels"]) >= 1][:6]
        for sl in out["slides"]:
            sl["panels"] = sl["panels"][:2]
    else:
        for q in out["slides"]:
            src = by.get(q["src"]) or srcs[0]
            q["who"] = " · ".join(x for x in (src["speaker"], role(src)) if x)
        c = out["cover"]
        if c["src"] not in by:
            c["src"] = srcs[0]["id"]
        # the cover's person again on the very next slide looks like the same picture twice: that quote moves back
        if len(out["slides"]) > 2 and out["slides"][0]["src"] == c["src"]:
            out["slides"].insert(2, out["slides"].pop(0))
    return out


if __name__ == "__main__":
    mode = sys.argv[1]
    d = json.load(sys.stdin)
    print(json.dumps(ideas(d) if mode == "ideas" else write(d), ensure_ascii=False))
