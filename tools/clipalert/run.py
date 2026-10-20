"""Clip Alert: TikTok search terms -> best BTA podcast moments -> message to Lucas.

Started by lib/clipalert.mjs (Clip Alert tab):
    .venv/bin/python tools/clipalert/run.py --episodes 20 < terms.json
Search terms come in on stdin as a JSON list. Progress goes to stdout as JSON lines;
the last one is {"event": "done", "run": "<runs/....json>"}.
"""
import argparse
import json
import sqlite3
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import llm
from alert import compose, save, send
from config import DB_PATH, RUNS, emit, log
from fetch import fetch
from ingest import ingest
from match import find_moments


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--episodes", type=int, default=20, help="newest full episodes to search")
    args = ap.parse_args()
    terms = [t.strip() for t in json.load(sys.stdin) if t.strip()]
    if not terms:
        sys.exit("No search terms")
    started = datetime.now()

    emit("phase", phase="episodes")
    episodes = fetch(args.episodes)
    emit("phase", phase="index")
    db = ingest()
    n_eps = db.execute("SELECT COUNT(*) FROM episodes").fetchone()[0]
    n_chunks = db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
    log(f"{n_eps} episodes, {n_chunks} transcript passages indexed")

    llm.check_login()
    emit("phase", phase="match", total=len(terms))

    def one(term: str) -> dict:
        try:
            r = find_moments(sqlite3.connect(DB_PATH), term)
        except Exception as exc:
            r = {"term": term, "error": str(exc)[:400], "moments": []}
        if r["moments"]:
            r["message"] = compose(term, r["moments"])
            save(term, r["message"])
            send(term, r["message"])
        else:
            log(f"Nothing strong enough for „{term}“")
        emit("term_done", term=term, ok=bool(r["moments"]))
        return r

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(one, terms))

    RUNS.mkdir(parents=True, exist_ok=True)
    path = RUNS / f"{started:%Y-%m-%d_%H%M%S}.json"
    path.write_text(json.dumps({
        "id": path.stem,
        "started": started.isoformat(timespec="seconds"),
        "finished": datetime.now().isoformat(timespec="seconds"),
        "episodes": n_eps,
        "episodes_listed": len(episodes),
        "chunks": n_chunks,
        "model": llm.MODEL,
        "terms": results,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    emit("done", run=path.stem, alerts=sum(1 for r in results if r["moments"]), terms=len(results))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit("error", text=str(exc)[:600])
        sys.exit(1)
