"""viral.py — "New clip now": the ONE open moment most likely to go viral today.

stdin: {"candidates": [moment...] (with key), "recent": [{"hook_title", "episode_title", "speaker"}...]}
stdout: {"key", "why_viral"}. Claude compares the strongest open moments side by side (the miner scored each one
on its own) and keeps the feed varied: not the same guest or topic as the last clips.
"""
import json
import sys

from llm import ask_json

SYSTEM = """You are the TikTok editor of Behind The Athletes, a German sports-business podcast. Ben wants to post one clip within the next two hours.
From the candidate moments, pick the ONE most likely to go viral on TikTok right now.
What goes viral for BTA: a known name, a curiosity gap in the very first sentence, money and insider business (salaries, contracts, deals),
strong emotion or a confession, a story that starts mid-action, and it works without any context.
Keep the feed varied: avoid the same guest or the same topic as the recent clips listed.
why_viral: 1-2 short sentences in English for Ben: why this one, what the hook is."""

SCHEMA = {"type": "object", "properties": {"key": {"type": "string"}, "why_viral": {"type": "string"}},
          "required": ["key", "why_viral"], "additionalProperties": False}


def main() -> None:
    data = json.load(sys.stdin)
    cands = data["candidates"]
    lines = [f"[{m['key']}] {m.get('hook_title', '')} | {m.get('speaker', '')} | {m['episode_title'][:80]} | score {m['score']}"
             f"{' | trending search: ' + m['term'] if m.get('term') else ''}\n  Hook: {m['hook_line'][:220]}\n  Why: {m.get('why', '')[:200]}" for m in cands]
    recent = "\n".join(f"- {r.get('hook_title', '')} ({r.get('speaker', '')}, {r.get('episode_title', '')[:60]})" for r in data.get("recent", [])) or "- none yet"
    out = ask_json(SYSTEM, f"Recent clips:\n{recent}\n\nCandidates:\n" + "\n\n".join(lines), SCHEMA, effort="medium")
    if out["key"] not in {m["key"] for m in cands}:
        out["key"] = cands[0]["key"]  # an unknown key: fall back to the best-ranked one
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
