"""Step 4: the message to Lucas. send() only prints; Slack, WhatsApp or email plug in there."""
import re
import textwrap
from datetime import date
from pathlib import Path

from config import ALERTS, log
from match import mmss


def link(m: dict) -> str:
    return f"https://www.youtube.com/watch?v={m['video_id']}&t={int(m['start_seconds'])}s"


def compose(term: str, moments: list[dict]) -> str:
    best, rest = moments[0], moments[1:]
    length = int(best["end_seconds"] - best["start_seconds"])
    lines = [
        "Hey Lucas,",
        "",
        f"auf TikTok suchen gerade viele nach „{term}“ – und wir haben dazu einen richtig starken Moment im Archiv:",
        "",
        f"**Folge:** {best['episode_title']}",
        f"**Clip:** {mmss(best['start_seconds'])}–{mmss(best['end_seconds'])} ({length} s)",
        f"**Link:** {link(best)}",
        "",
        f"**Hook:** „{best['hook_line']}“",
        "",
        "**Caption-Entwurf:**",
        best["caption"],
        " ".join(best["hashtags"]),
    ]
    if rest:
        lines += ["", "Falls du Alternativen willst:"]
        lines += [f"• {textwrap.shorten(m['episode_title'], 60, placeholder=' …')}, {mmss(m['start_seconds'])}–{mmss(m['end_seconds'])}: {link(m)}" for m in rest]
    lines += ["", "Magst du den schneiden? Danke dir!"]
    return "\n".join(lines)


def save(term: str, message: str) -> Path:
    ALERTS.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9äöüß]+", "-", term.lower()).strip("-")
    path = ALERTS / f"{date.today().isoformat()}_{slug}.md"
    path.write_text(message + "\n", encoding="utf-8")
    return path


def send(term: str, message: str) -> None:
    """Delivery goes here later (WhatsApp, Slack, email). For now the message shows in the app."""
    log(f"Message for Lucas ready: „{term}“")
