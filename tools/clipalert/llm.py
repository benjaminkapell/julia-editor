"""Claude calls through the local Claude Code CLI (`claude -p`), logged in with the claude.ai
account, so usage counts against Benjamin's Claude plan and no API key is needed.
Same setup as the planner's `claude -p` calls in lib/plan.mjs."""
import json
import os
import shutil
import subprocess
import sys

from config import DATA

MODEL = "claude-sonnet-5-5"
# Sonnet 5.5 API list price per million tokens, for the "what would this cost on the API" line
PRICE_IN, PRICE_OUT = 2.00, 10.00
CWD = DATA / "claude-cwd"


def _env() -> dict:
    # An API key in the environment would take precedence over the plan login.
    return {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")}


def check_login() -> None:
    if not shutil.which("claude"):
        sys.exit("Claude Code CLI not found. Install it, then run `claude auth login`.")
    r = subprocess.run(["claude", "auth", "status"], capture_output=True, text=True, env=_env())
    try:
        info = json.loads(r.stdout)
    except json.JSONDecodeError:
        info = {}
    if not info.get("loggedIn") or info.get("authMethod") != "claude.ai":
        sys.exit("Claude Code is not logged in with a claude.ai account. Run `claude auth login`.")


def ask_json(system: str, user: str, schema: dict, effort: str = "medium") -> dict:
    """One structured-output call. Raises ValueError on an unparseable result."""
    CWD.mkdir(parents=True, exist_ok=True)  # empty dir, so no project CLAUDE.md leaks in
    # a clip of another brand (lib/brands.mjs, e.g. Julia Derndinger): its context comes first and overrides the BTA one
    if os.environ.get("EDITOR_SHOW"):
        system = f"IMPORTANT CONTEXT, overrides everything below: {os.environ['EDITOR_SHOW']}\n\n{system}"
    cmd = ["claude", "-p", "--model", MODEL, "--system-prompt", system, "--tools", "",
           "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence",
           "--effort", effort, "--output-format", "json", "--json-schema", json.dumps(schema)]
    r = subprocess.run(cmd, input=user, capture_output=True, text=True, cwd=CWD, env=_env(), timeout=600)
    try:
        out = json.loads(r.stdout)
    except json.JSONDecodeError:
        raise ValueError(f"claude -p failed (exit {r.returncode}): {(r.stderr or r.stdout).strip()[:300]}")
    if out.get("is_error") or out.get("subtype") != "success":
        raise ValueError(f"claude -p error: {out.get('subtype')} {str(out.get('result'))[:300]}")
    data = out.get("structured_output")
    return data if data is not None else json.loads(out.get("result") or "")
