"""daily.py — keep the episode archive current: new episodes, their transcripts, their mined moments.

    daily.py [mine_limit]
Lists the channel (new episodes), downloads missing YouTube captions, falls back to Whisper for up to
3 episodes YouTube won't give captions for, rebuilds the search index, mines up to <mine_limit>
episodes that have no moments yet and corrects misspelled names in them (fixnames.py).
Progress as JSON lines (config.emit); started by lib/engine.mjs.
"""
import sys

import fixnames
import mine
import shorts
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
    fixnames.main(False)  # safety net: names the speech recognition got wrong, in newly mined episodes
    emit("phase", phase="shorts")
    shorts.update(20)  # BTA's published Shorts, for the "already used?" check (20 a day: YouTube blocks bulk downloads)
    emit("done")


if __name__ == "__main__":
    try:
        main(int(sys.argv[1]) if len(sys.argv) > 1 else 6)
    except Exception as exc:
        emit("error", text=str(exc)[:600])
        sys.exit(1)
