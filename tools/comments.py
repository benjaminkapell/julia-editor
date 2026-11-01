"""comments.py posts|fetch — the public comments under BTA's TikTok posts (lib/comments.mjs), no login.

posts <handle> [n]: the account's latest n posts (yt-dlp's profile listing, as the TikTok benchmark does):
    [{id, url, desc, created, views, likes, comments, shares, saves, photo}]
fetch <post id> <handle>: every top-level comment of one post with its whole thread, and whether the account
    already answered it: {comments: [{cid, text, user, nickname, likes, created, replies, mine, answered, answer,
    thread: [{cid, text, user, likes, created, to (the reply it answers, "0" = the comment), mine}]}]}
    TikTok's web endpoint /api/comment/list/ (and /reply/ for the answers), unofficial: it answers without a login
    through a browser-like client (curl_cffi). Ben, 2026-11-01: comments fetched automatically.
"""
import json
import random
import sys
import time

from curl_cffi import requests
from yt_dlp import YoutubeDL
from yt_dlp.extractor import tiktok

API = "https://www.tiktok.com/api/comment/list/"


def posts(handle, n=20):
    rec = {}
    orig = tiktok.TikTokBaseIE._parse_aweme_video_web

    def patched(self, aweme, url, vid, extract_flat=False):
        s = aweme.get("stats") or aweme.get("statsV2") or {}
        rec[vid] = {"id": vid, "url": f"https://www.tiktok.com/@{handle}/video/{vid}", "desc": aweme.get("desc") or "",
                    "created": aweme.get("createTime"), "views": int(s.get("playCount") or 0), "likes": int(s.get("diggCount") or 0),
                    "comments": int(s.get("commentCount") or 0), "shares": int(s.get("shareCount") or 0),
                    "saves": int(s.get("collectCount") or 0), "photo": bool(aweme.get("imagePost"))}
        return orig(self, aweme, url, vid, extract_flat)

    tiktok.TikTokBaseIE._parse_aweme_video_web = patched
    with YoutubeDL({"extract_flat": "in_playlist", "playlistend": n, "quiet": True, "no_warnings": True, "skip_download": True}) as y:
        info = y.extract_info(f"https://www.tiktok.com/@{handle}", download=False)
    ids = [e["id"] for e in info.get("entries") or [] if e]
    return [rec[i] for i in ids if i in rec]


def get(url, params, referer):
    for attempt in range(3):
        r = requests.get(url, params={**params, "aid": 1988}, impersonate="chrome", timeout=30, headers={"referer": referer})
        if r.status_code == 200 and r.text.strip():
            return r.json()
        time.sleep(2 + attempt * 3)
    raise RuntimeError(f"TikTok answered {r.status_code} for {url}")


def fetch(pid, handle):
    ref = f"https://www.tiktok.com/@{handle}/video/{pid}"
    out, cursor = [], 0
    for _ in range(20):  # at most ~1000 comments
        d = get(API, {"aweme_id": pid, "count": 50, "cursor": cursor}, ref)
        for c in d.get("comments") or []:
            u = c.get("user") or {}
            out.append({"cid": c["cid"], "text": c.get("text") or "", "user": u.get("unique_id") or "", "nickname": u.get("nickname") or "",
                        "likes": c.get("digg_count") or 0, "created": c.get("create_time"), "replies": c.get("reply_comment_total") or 0,
                        "mine": (u.get("unique_id") or "") == handle, "answered": False, "answer": "", "thread": []})
        if not d.get("has_more"):
            break
        cursor = d.get("cursor") or cursor + 50
        time.sleep(random.uniform(0.8, 1.6))
    # every thread with replies, in full: did the account answer the comment, and did someone answer the account
    # (Ben, 2026-11-01: "wenn die Person mir ein Reply zurückschreibt, wird das nicht aufgefangen")
    for c in out:
        if not c["replies"]:
            continue
        rc = 0
        for _ in range(10):
            d = get(API + "reply/", {"item_id": pid, "comment_id": c["cid"], "count": 50, "cursor": rc}, ref)
            for r in d.get("comments") or []:
                u = r.get("user") or {}
                c["thread"].append({"cid": r["cid"], "text": r.get("text") or "", "user": u.get("unique_id") or "", "likes": r.get("digg_count") or 0,
                                    "created": r.get("create_time"), "to": str(r.get("reply_to_reply_id") or "0"), "mine": (u.get("unique_id") or "") == handle})
            if not d.get("has_more"):
                break
            rc = d.get("cursor") or rc + 50
            time.sleep(random.uniform(0.5, 1.0))
        c["thread"].sort(key=lambda r: r["created"] or 0)
        mine = [r for r in c["thread"] if r["mine"]]
        if mine and not c["mine"]:
            c["answered"], c["answer"] = True, mine[0]["text"]
        time.sleep(random.uniform(0.5, 1.0))
    return {"comments": out}


if __name__ == "__main__":
    if sys.argv[1] == "posts":
        print(json.dumps(posts(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 20), ensure_ascii=False))
    else:
        print(json.dumps(fetch(sys.argv[2], sys.argv[3]), ensure_ascii=False))
