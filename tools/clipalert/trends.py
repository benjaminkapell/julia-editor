"""trends.py — what is trending in sport right now, and which BTA moments ride it (Ben, 2026-10-26: "just posting
random podcast clips on TikTok doesn't work well anymore; measure trends and make clips from them").

    trends.py      progress as JSON lines (config.emit); the result goes to trends/<stamp>.json

Step 1 of the trend feature, public sources only:
  1. signals: Google's daily search trends for Germany (with their search volume and news) and the sports news
     of the last 48 h (kicker, Sportschau, SZ, Spiegel);
  2. Claude reads them next to the list of BTA episodes and names the sports trends: why now, how hot (from the
     search volume and how many outlets carry it), and whether a BTA episode can ride it;
  3. every trend with a BTA link goes through the Clip Alert search (match.find_moments): the best moments,
     with a hook that picks the trend up; if nothing there is strong enough and the trend is about an episode's
     guest, that episode's best mined moments (via "episode").
A trend keeps its first_seen day across measurements (Claude reuses the earlier name for the same story).
"""
import json
import re
import sqlite3
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import llm
from config import DATA, DB_PATH, emit, log
from llm import ask_json
from match import BTA_CONTEXT, MAX_CLIP, MIN_CLIP, MIN_SCORE, SELECT_SCHEMA, context, expand, search, snap_to_hook, validate, with_retry

TRENDS = DATA / "trends"
MINED = DATA / "mined"
GOOGLE = "https://trends.google.com/trending/rss?geo=DE"
NEWS = {
    "kicker": "https://newsfeed.kicker.de/news/aktuell",
    "Sportschau": "https://www.sportschau.de/index~rss2.xml",
    "SZ Sport": "https://rss.sueddeutsche.de/rss/Sport",
    "Spiegel Sport": "https://www.spiegel.de/sport/index.rss",
}
HT = "{https://trends.google.com/trending/rss}"
MAX_SEARCHED = 12         # trends that go through the archive search (each is ~1 min of Claude, 4 at once)

SYSTEM = """You are the trend scout of Behind The Athletes (BTA), a German sports-business podcast (host Mark Hartmann) that posts clips on TikTok.
You get today's signals: Google's daily search trends for Germany (with search volume and news headlines) and the sports news of the last 48 hours from several outlets, each with an id.
You also get the list of BTA episodes (guest and title).

Name the SPORTS trends in these signals (athletes, clubs, coaches, leagues, events, sports business and money, life after sport). Ignore everything that isn't sport.
Merge signals about the same story into one trend. At most 15 trends, the hottest first.

For each trend:
- name: short German name of the story, max 6 words ("Bayern-Krise unter Kompany", "Franz Wagner verletzt"). If a trend from the earlier measurement (listed) is the same story, reuse its name exactly.
- sport: one word in German (Fußball, Basketball, Handball, Tennis, …).
- why_now: one German sentence: what happened and why people look it up now.
- heat 1 to 5, from the evidence: Google search volume (10000+ is big, 1000+ medium), how many outlets carry it, how fresh it is. 5 = everyone talks about it today.
- evidence: the ids of the signals behind it.
- bta_link: if a BTA episode can ride this trend, one German sentence how (the same person, club or sport, or the same theme: money, contracts, pressure, injuries, career end). A real connection a viewer gets, not a stretch. Empty string if there is none.
- video_ids: the BTA episodes that fit (from the list), best first; empty if none.
- search_term: 1 to 4 German words to search the BTA transcripts for the matching moment (a name or the theme as people search it on TikTok: "Franz Wagner", "Gehalt NBA", "Trainer entlassen"). Empty if there is no BTA link."""

SCHEMA = {
    "type": "object",
    "properties": {"trends": {"type": "array", "items": {"type": "object", "properties": {
        "name": {"type": "string"}, "sport": {"type": "string"}, "why_now": {"type": "string"},
        "heat": {"type": "integer"}, "evidence": {"type": "array", "items": {"type": "integer"}},
        "bta_link": {"type": "string"}, "video_ids": {"type": "array", "items": {"type": "string"}},
        "search_term": {"type": "string"}},
        "required": ["name", "sport", "why_now", "heat", "evidence", "bta_link", "video_ids", "search_term"],
        "additionalProperties": False}}},
    "required": ["trends"],
    "additionalProperties": False,
}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Macintosh) BTA-Editor"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def text(el, tag: str) -> str:
    x = el.find(tag)
    return re.sub(r"<[^>]+>", "", (x.text or "")).strip() if x is not None and x.text else ""


def signals() -> list[dict]:
    """Google's search trends and the last 48 h of sports news, each with an id."""
    out = []
    try:
        for it in ET.fromstring(get(GOOGLE)).iter("item"):
            news = [{"title": text(n, f"{HT}news_item_title"), "source": text(n, f"{HT}news_item_source"), "url": text(n, f"{HT}news_item_url")}
                    for n in it.findall(f"{HT}news_item")]
            out.append({"kind": "google", "title": text(it, "title"), "traffic": text(it, f"{HT}approx_traffic"),
                        "url": news[0]["url"] if news else "", "news": news[:3], "source": "Google Trends"})
    except Exception as exc:
        log(f"Google Trends unavailable ({type(exc).__name__})")
    since = datetime.now(timezone.utc) - timedelta(hours=48)
    for source, url in NEWS.items():
        try:
            for it in ET.fromstring(get(url)).iter("item"):
                try:
                    when = parsedate_to_datetime(text(it, "pubDate"))
                except (TypeError, ValueError):
                    when = None
                if when and when < since:
                    continue
                out.append({"kind": "news", "title": text(it, "title"), "summary": text(it, "description")[:220],
                            "url": text(it, "link"), "source": source, "at": when.isoformat() if when else ""})
        except Exception as exc:
            log(f"{source} unavailable ({type(exc).__name__})")
    for i, s in enumerate(out):
        s["id"] = i
    return out


MATCH_SYSTEM = f"""{BTA_CONTEXT}

A sports story is trending in Germany today (you get its name and what happened). BTA wants to post a clip from its archive TODAY
that rides this story: someone who just read the news sees the clip and instantly gets why it is relevant now.
You get BTA transcript excerpts with [mm:ss] timestamps, grouped by episode. Pick up to 4 such moments (a second check keeps the best).

fit, 1 to 5, honest:
- 5: about the same person, club or event as the story (Franz Wagner is trending -> a moment about Franz Wagner).
- 4: the same situation from the inside, which the viewer connects in 3 seconds (a coach about to be fired -> another coach telling how
  it felt to be fired; a club in crisis -> an insider on how that club works in a crisis).
- 3 or lower: only shares a word, a club or a sport, but tells a different story (Real beats Barça -> a keeper on a Champions League
  draw against Barcelona; a coach collapses -> an old anecdote about the same club's shirt deal). These are NOT a match.
Only return moments with fit 4 or 5. If none, return an empty list. Never force a match: no clip is better than a random clip.

Rules for each moment:
- start_seconds and end_seconds come from the timestamps shown; the clip is {MIN_CLIP} to {MAX_CLIP} seconds long and starts on the first sentence of the hook, ideally mid-story.
- hook_line: the opening sentence of the clip, quoted as spoken (fix obvious auto-caption misspellings of names only).
- why: one German sentence: how this clip connects to today's story (the bridge a viewer makes).
- trend_hook: the on-screen hook for today, German, at most 48 characters, that names the trending story and the clip's promise so the
  connection is obvious ("Bayern in der Krise: So tickt der Klub intern"). Only facts from the clip and the story; no yes/no question.
- caption: German TikTok caption, 1 to 2 short sentences that tie the clip to today's story, with the known names; no hashtags inside.
- hashtags: 3 to 5, each starting with #, the trend's names first.
- speaker: full name of the person speaking (Mark Hartmann is the host). speaker_role: who they are, at most 36 characters, German.
- hook_title: a short title, German, at most 28 characters.
- score 1 to 10: how strong the moment is as a clip on its own (9-10 stops the scroll, 7-8 clearly clip-worthy).
- Names: the transcript is speech recognition, names are often misspelled; in every field except hook_line spell them correctly.
- video_id must be one of the ids shown."""

MATCH_SCHEMA = json.loads(json.dumps(SELECT_SCHEMA))
_item = MATCH_SCHEMA["properties"]["moments"]["items"]
_item["properties"].update(fit={"type": "integer"}, trend_hook={"type": "string"})
_item["required"] += ["fit", "trend_hook"]


CHECK_SYSTEM = """You are a German TikTok user who follows sport and has just read today's news (given). Now a clip from the podcast
Behind The Athletes appears in your feed: you get what is really said in it. Is it obvious to you why this clip is posted TODAY?
fit 1 to 5: 5 = it is about the very person, club or event in the news; 4 = I instantly see the connection to today's news;
3 = loose link, I'd wonder "why now?"; 2 = it only shares a name or word; 1 = unrelated.
Judge the clip as it is, not what it could be. why: one short German sentence."""
CHECK_SCHEMA = {"type": "object", "properties": {"fit": {"type": "integer"}, "why": {"type": "string"}},
                "required": ["fit", "why"], "additionalProperties": False}


def checked(db: sqlite3.Connection, t: dict, m: dict) -> dict:
    """A second, independent look at what is really said in the clip (the picker rates its own picks too kindly: 5 of 11
    of its picks were a loose "why now?" link for a viewer, 2026-10-26)."""
    said = " ".join(r[0] for r in db.execute("SELECT text FROM segments WHERE video_id = ? AND start >= ? AND start < ? ORDER BY start",
                                             (m["video_id"], m["start_seconds"] - 1, m["end_seconds"])))[:2500]
    j = ask_json(CHECK_SYSTEM, f"Today's news: {t['name']}. {t['why_now']}\n\nClip by {m.get('speaker', '')}:\n{said}", CHECK_SCHEMA, effort="medium")
    return {**m, "fit": min(m["fit"], j["fit"]), "fit_why": j["why"]}


def match_trend(db: sqlite3.Connection, t: dict) -> dict:
    """The BTA moments that ride one trend: keywords from the story (not just the search term), the full-text search over
    every episode plus the episodes Claude linked, then Claude picks what a viewer of today's news connects at once."""
    db.row_factory = sqlite3.Row
    words = list(dict.fromkeys([t["search_term"], *expand(f"{t['name']}. {t['why_now']}")]))
    hits = search(db, words)
    if t["video_ids"]:  # the linked episodes always get a look, even if other episodes rank higher in the search
        from match import fts_query
        q = ",".join("?" * len(t["video_ids"]))
        seen = {h["id"] for h in hits}
        hits += [h for h in db.execute(
            f"SELECT chunks.* FROM chunks_fts JOIN chunks ON chunks.id = chunks_fts.rowid WHERE chunks_fts MATCH ? AND chunks.video_id IN ({q}) "
            "ORDER BY bm25(chunks_fts) LIMIT 8", (fts_query(words), *t["video_ids"])).fetchall() if h["id"] not in seen]
    if not hits:
        return {"keywords": words, "moments": []}
    excerpts, spans = context(db, hits)
    titles = {h["video_id"]: h["title"] for h in hits}
    story = f"Trending story: {t['name']}\nWhat happened: {t['why_now']}"

    def call():
        data = ask_json(MATCH_SYSTEM, f"{story}\n\n{excerpts}", MATCH_SCHEMA, effort="high")
        return validate(data["moments"], spans)
    moments = with_retry(call, f"trend '{t['name'][:30]}'")
    for m in moments:
        m["episode_title"] = titles.get(m["video_id"], m.get("episode_title", ""))
        snap_to_hook(db, m)
    keep = [m for m in moments if m["hook_found"] and m["fit"] >= 4 and m["score"] >= MIN_SCORE]
    keep = [m for m in (checked(db, t, m) for m in keep) if m["fit"] >= 4]
    return {"keywords": words, "moments": sorted(keep, key=lambda m: (-m["fit"], -m["score"]))[:3]}


def episodes(db: sqlite3.Connection) -> list[dict]:
    """The BTA episodes with their guest (whoever speaks in most mined moments, Mark aside)."""
    out = []
    for vid, title in db.execute("SELECT video_id, title FROM episodes ORDER BY rank"):
        guest = ""
        try:
            n = {}
            for m in json.loads((MINED / f"{vid}.json").read_text(encoding="utf-8"))["moments"]:
                if m.get("speaker") and "hartmann" not in m["speaker"].lower():
                    n[m["speaker"]] = n.get(m["speaker"], 0) + 1
            guest = max(n, key=n.get) if n else ""
        except (OSError, ValueError, KeyError):
            pass
        out.append({"video_id": vid, "title": title, "guest": guest})
    return out


def previous() -> dict:
    files = sorted(TRENDS.glob("*.json"))
    return json.loads(files[-1].read_text(encoding="utf-8")) if files else {}


def main() -> None:
    started = datetime.now()
    emit("phase", phase="signals")
    sig = signals()
    n_google, n_news = sum(s["kind"] == "google" for s in sig), sum(s["kind"] == "news" for s in sig)
    log(f"{n_google} Google search trends, {n_news} sports headlines from the last 48 h")
    if not sig:
        raise SystemExit("No signals: check the internet connection.")

    db = sqlite3.connect(DB_PATH)
    eps = episodes(db)
    prev = previous()
    first_seen = {t["name"]: t.get("first_seen", prev.get("started", "")[:10]) for t in prev.get("trends", [])}

    emit("phase", phase="trends")
    llm.check_login()
    lines = []
    for s in sig:
        if s["kind"] == "google":
            heads = "; ".join(f"{n['title']} ({n['source']})" for n in s["news"])
            lines.append(f"[{s['id']}] GOOGLE „{s['title']}“, {s['traffic']} searches. News: {heads}")
        else:
            lines.append(f"[{s['id']}] {s['source']}: {s['title']}. {s['summary']}")
    ep_lines = "\n".join(f"- {e['video_id']}: {e['guest'] or '?'} | {e['title']}" for e in eps)
    earlier = "\n".join(f"- {n}" for n in first_seen) or "- none"
    user = f"Today: {started:%A, %d.%m.%Y}\n\n## Signals\n" + "\n".join(lines) + f"\n\n## BTA episodes\n{ep_lines}\n\n## Trends of the earlier measurement\n{earlier}"
    trends = ask_json(SYSTEM, user, SCHEMA, effort="medium")["trends"][:15]
    known = {e["video_id"] for e in eps}
    guests = {e["video_id"]: e["guest"] for e in eps}
    by_id = {s["id"]: s for s in sig}
    today = started.strftime("%Y-%m-%d")
    for t in trends:
        t["heat"] = max(1, min(5, t["heat"]))
        t["video_ids"] = [v for v in t["video_ids"] if v in known]
        t["sources"] = [{k: by_id[i][k] for k in ("kind", "title", "source", "url", "traffic") if k in by_id[i]} for i in t.pop("evidence") if i in by_id]
        t["first_seen"] = first_seen.get(t["name"], today)
        t["moments"] = []
    log(f"{len(trends)} sports trends, {sum(bool(t['bta_link']) for t in trends)} with a BTA link")

    # the archive search for the hottest trends with a BTA link
    todo = sorted((t for t in trends if t["bta_link"] and t["search_term"]), key=lambda t: -t["heat"])[:MAX_SEARCHED]
    emit("phase", phase="match", total=len(todo))

    def one(t: dict) -> None:
        try:
            r = match_trend(sqlite3.connect(DB_PATH), t)
            t["moments"], t["keywords"] = r["moments"], r["keywords"]
        except Exception as exc:
            t["error"] = str(exc)[:300]
        # the search found nothing strong, but the trend is about the guest of an episode (the guest's name is in it): that
        # episode's own best mined moments. Only for the person: a theme link ("Rassismus" -> a guest who once spoke
        # about pride) gave clips about something else. The full name counts ("Wagner" in a Franz Wagner story took his
        # mother's episode), and the moments pass the same check.
        story = f"{t['name']} {t['why_now']} {t['search_term']}".lower()
        own = [v for v in t["video_ids"] if guests.get(v) and guests[v].lower() in story]
        if not t["moments"] and own:
            try:
                mined = json.loads((MINED / f"{own[0]}.json").read_text(encoding="utf-8"))["moments"]
                db = sqlite3.connect(DB_PATH)
                tops = [dict(m, via="episode", fit=5) for m in sorted(mined, key=lambda m: -m["score"])[:3]]
                t["moments"] = [m for m in (checked(db, t, m) for m in tops) if m["fit"] >= 4][:2]
            except (OSError, ValueError, KeyError) as exc:
                log(f"„{t['name']}“: the episode's own moments failed ({str(exc)[:120]})")
        log(f"„{t['name']}“: {len(t['moments'])} BTA moment{'s' if len(t['moments']) != 1 else ''}")
        emit("term_done", term=t["name"], ok=bool(t["moments"]))

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(one, todo))

    TRENDS.mkdir(parents=True, exist_ok=True)
    path = TRENDS / f"{started:%Y-%m-%d_%H%M%S}.json"
    path.write_text(json.dumps({
        "id": path.stem, "started": started.isoformat(timespec="seconds"), "finished": datetime.now().isoformat(timespec="seconds"),
        "signals": {"google": n_google, "news": n_news}, "episodes": len(eps), "model": llm.MODEL, "trends": trends,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    emit("done", run=path.stem, trends=len(trends), with_clip=sum(bool(t["moments"]) for t in trends))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit("error", text=str(exc)[:600])
        raise SystemExit(1)
