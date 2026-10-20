"""daily.py — keep the episode archive current: new episodes, their transcripts, their mined moments.

    daily.py [mine_limit]
Lists the channel (new episodes), downloads missing YouTube captions, falls back to Whisper for up to
3 episodes YouTube won't give captions for, rebuilds the search index and mines up to <mine_limit>
episodes that have no moments yet. Progress as JSON lines (config.emit); started by lib/engine.mjs.
"""
import sys

import mine
import whisper_fill
from config import emit, log
from fetch import fetch
from ingest import ingest


def main(mine_limit: int) -> None:
    emit("phase", phase="episodes")
    fetch(300)
    emit("phase", phase="whisper")
    whisper_fill.main(3)
    emit("phase", phase="index")
    db = ingest()
    log(f"{db.execute('SELECT COUNT(*) FROM episodes').fetchone()[0]} episodes searchable")
    emit("phase", phase="mine")
    mine.main(mine_limit)
    emit("done")


if __name__ == "__main__":
    try:
        main(int(sys.argv[1]) if len(sys.argv) > 1 else 6)
    except Exception as exc:
        emit("error", text=str(exc)[:600])
        sys.exit(1)
