#!/usr/bin/env python3
"""Hook guard for subagent file writes and shell use. FAIL CLOSED for the guarded agent types.

Registered in .claude/settings.json (settings-level, so it is not skipped like frontmatter hooks in untrusted folders):
  PreToolUse  matcher Write|Edit|MultiEdit|NotebookEdit|Bash   -> this script
  SubagentStart                                                -> this script --subagent-start (tells the agent its artifact dir)

Who is guarded (identified by the hook payload's agent_type; the main session and other agents are not touched):
  planner, architecture-reviewer, plan-verifier : Write ONLY to <run-dir>/artifacts/<agent_type>/<agent_id>/**
                                                  (current run from ~/.claude/agent-runs/CURRENT.json; .md/.json/.jsonl/.txt only);
                                                  Edit/MultiEdit/NotebookEdit/Bash are denied.
  researcher                                     : no file tools; Bash only for a read-only allowlist (single command, no pipes,
                                                  redirects, substitution; git subcommand + flag allowlist).
Exit 2 + stderr = deny. Every decision for a guarded agent is appended to ~/.claude/agent-runs/guard.log.

Limits (documented, not hidden): an allowlist parser is not a sandbox; reads are not restricted; a symlink created between
check and write by another process is not detected (guarded agents have no tool that can create one).
"""
from __future__ import annotations

import json
import os
import re
import shlex
import subprocess
import sys
import time
from pathlib import Path

WRITERS = {"planner", "architecture-reviewer", "plan-verifier"}
RESEARCHER = "researcher"
GUARDED = WRITERS | {RESEARCHER}
FILE_TOOLS_DENIED = {"Edit", "MultiEdit", "NotebookEdit"}
ALLOWED_EXT = {".md", ".json", ".jsonl", ".txt"}
ID_RX = re.compile(r"^[A-Za-z0-9_-]{6,64}$")

BASH_CMDS = {"git", "rg", "grep", "ls", "wc", "head", "tail", "cat"}
GIT_OK = {"log", "show", "blame", "diff", "ls-files", "ls-tree", "cat-file", "rev-parse", "rev-list", "shortlog", "describe",
          "grep", "show-ref", "merge-base", "name-rev", "count-objects", "branch", "tag"}
GIT_DENY_FLAG_PREFIX = ("--output", "--ext-diff", "--textconv", "--filters", "--exec-path", "--open-files-in-pager", "-O",
                        "--upload-pack", "--receive-pack", "--paginate")
RG_DENY = ("--pre", "--pre-glob", "-z", "--search-zip", "--hostname-bin")
# `git branch` / `git tag`: strict allowlist. Every dash-argument must be known (no clusters like -dr, no abbreviations like
# --del, no `--`), and a positional argument is only a list pattern when a real list flag is present (-v/--verbose alone is not
# one: `git branch -v name` creates a branch). No positional and no flags = plain listing.
BRANCH_LIST_FLAGS = {"--list", "-l", "--show-current", "-a", "-r", "--all", "--remotes", "--contains", "--no-contains", "--merged",
                     "--no-merged", "--points-at"}
BRANCH_OK_FLAGS = BRANCH_LIST_FLAGS | {"-v", "-vv", "--verbose", "--no-color"}
TAG_LIST_FLAGS = {"-l", "--list", "-n", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"}
TAG_OK_FLAGS = TAG_LIST_FLAGS | {"--no-column"}
VALUE_FLAGS = {"--contains", "--no-contains", "--merged", "--no-merged", "--points-at"}  # also accepted as --flag=value
GIT_EXEC_CONFIG = re.compile(r"^(diff\.external|diff\..+\.(textconv|command)|filter\..+\.(clean|smudge|process)|core\.fsmonitor)=", re.I)

ALLOW = ("allow", "")


def deny(reason: str) -> tuple[str, str]:
    return ("deny", reason)


# ---------------------------------------------------------------- writes
def current_run_dir(home: Path) -> Path | None:
    try:
        d = json.loads((home / ".claude" / "agent-runs" / "CURRENT.json").read_text(encoding="utf-8"))
        real = Path(d["run_dir"]).resolve(strict=True)
        plans = (home / ".claude" / "plans").resolve(strict=True)
        parts = real.relative_to(plans).parts
        return real if len(parts) == 3 and parts[1] == "runs" else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def write_decision(agent_type: str, agent_id: str | None, file_path, home: Path) -> tuple[str, str]:
    if not isinstance(file_path, str) or not file_path or "\x00" in file_path:
        return deny("invalid file_path")
    if not os.path.isabs(file_path):
        return deny("absolute path required")
    if not isinstance(agent_id, str) or not ID_RX.match(agent_id):
        return deny("no valid agent_id: cannot determine your artifact directory")
    run = current_run_dir(home)
    if run is None:
        return deny("no valid current run (fail closed): the main session must create one (scripts/agent/run.py new)")
    allowed = run / "artifacts" / agent_type / agent_id
    lexical = Path(os.path.normpath(file_path))
    real = Path(os.path.realpath(file_path))
    if allowed.exists() and Path(os.path.realpath(allowed)) != allowed:
        return deny("artifact directory is redirected by a symlink")
    for label, cand in (("lexical", lexical), ("real", real)):
        try:
            cand.relative_to(allowed)
        except ValueError:
            return deny(f"path is outside your artifact directory {allowed} ({label} check)")
        if cand == allowed:
            return deny("path is the directory itself")
    if lexical.suffix.lower() not in ALLOWED_EXT:
        return deny(f"only {sorted(ALLOWED_EXT)} files may be written")
    if os.path.islink(file_path):
        return deny("target is a symlink")
    return ALLOW


# ---------------------------------------------------------------- researcher bash
def git_exec_surface() -> list[str]:
    r = subprocess.run(["git", "config", "--list"], capture_output=True, text=True, timeout=10)
    if r.returncode != 0:
        raise RuntimeError("git config --list failed")
    return [l.split("=", 1)[0] for l in r.stdout.splitlines() if GIT_EXEC_CONFIG.match(l)]


def listing_only(rest: list[str], ok_flags: set[str], list_flags: set[str]) -> bool:
    flags = []
    for a in rest:
        if not a.startswith("-"):
            continue
        name = a.split("=", 1)[0] if "=" in a and a.split("=", 1)[0] in VALUE_FLAGS else a
        if name not in ok_flags:
            return False
        flags.append(name)
    positional = len(flags) != len(rest)
    return not positional or any(f in list_flags for f in flags)


def bash_decision(cmd, exec_surface=git_exec_surface) -> tuple[str, str]:
    if not isinstance(cmd, str) or not cmd.strip():
        return deny("empty command")
    if re.search(r"[\n\r\x00$`\\]", cmd):
        return deny("newline, '$', backtick or backslash is not allowed")
    lex = shlex.shlex(cmd, posix=True, punctuation_chars=True)
    lex.commenters = ""
    try:
        toks = list(lex)
    except ValueError as e:
        return deny(f"unparseable command: {e}")
    if not toks:
        return deny("empty command")
    if any(t and set(t) <= set("();<>|&") for t in toks):
        return deny("pipes, redirects, command chaining and subshells are not allowed (one simple command only)")
    prog, args = toks[0], toks[1:]
    if prog not in BASH_CMDS:
        return deny(f"command '{prog}' is not in the read-only allowlist {sorted(BASH_CMDS)}")
    if prog == "rg":
        bad = [a for a in args if any(a == d or a.startswith(d + "=") for d in RG_DENY)]
        if bad:
            return deny(f"rg flag not allowed: {bad[0]}")
    if prog == "git":
        if not args or args[0].startswith("-"):
            return deny("git options before the subcommand are not allowed")
        sub, rest = args[0], args[1:]
        if sub not in GIT_OK:
            return deny(f"git subcommand '{sub}' is not in the read-only allowlist")
        bad = [a for a in rest if a.startswith(GIT_DENY_FLAG_PREFIX)]
        if bad:
            return deny(f"git flag not allowed: {bad[0]}")
        if sub == "branch" and not listing_only(rest, BRANCH_OK_FLAGS, BRANCH_LIST_FLAGS):
            return deny("git branch only for listing")
        if sub == "tag" and not listing_only(rest, TAG_OK_FLAGS, TAG_LIST_FLAGS):
            return deny("git tag only for listing")
        try:
            surface = exec_surface()
        except Exception as e:  # fail closed
            return deny(f"cannot verify git config safety: {e}")
        if surface:
            return deny("git config defines program-executing drivers (" + ", ".join(surface[:3]) + "); read-only git is disabled")
    return ALLOW


# ---------------------------------------------------------------- dispatch
def decide(p: dict, home: Path, exec_surface=git_exec_surface) -> tuple[str, str]:
    agent_type, agent_id = p.get("agent_type"), p.get("agent_id")
    if not agent_type and not agent_id:
        return ALLOW  # main session
    if agent_type not in GUARDED:
        return ALLOW
    tool, ti = p.get("tool_name"), p.get("tool_input") or {}
    if tool in FILE_TOOLS_DENIED:
        return deny(f"{tool} is not allowed for {agent_type}")
    if tool == "Bash":
        if agent_type in WRITERS:
            return deny(f"{agent_type} has no shell: use the runner's stored results and diff")
        return bash_decision(ti.get("command"), exec_surface)
    if tool == "Write":
        if agent_type == RESEARCHER:
            return deny("researcher does not write files: return the structured report in the final message")
        return write_decision(agent_type, agent_id, ti.get("file_path"), home)
    return ALLOW


def subagent_start(p: dict, home: Path) -> dict | None:
    t = p.get("agent_type")
    if t in WRITERS:
        run, aid = current_run_dir(home), p.get("agent_id")
        if run is not None and isinstance(aid, str) and ID_RX.match(aid):
            d = run / "artifacts" / t / aid
            d.mkdir(parents=True, exist_ok=True)
            msg = (f"Artifact directory (the ONLY place you may write; .md/.json/.jsonl/.txt): {d}. "
                   f"Run brief: {run / 'brief.md'}. Return the compact RESULT from .claude/agents/CONTEXT.md §3.")
        else:
            msg = "No valid current run: you may NOT write files. Return your complete report in the final message with status PARTIAL if needed."
        return {"hookSpecificOutput": {"hookEventName": "SubagentStart", "additionalContext": msg}}
    if t == RESEARCHER:
        return {"hookSpecificOutput": {"hookEventName": "SubagentStart", "additionalContext":
                "You may not write files. Bash is limited to one read-only command (git log/show/blame/diff/ls-files/..., rg, grep, ls, wc, head, tail, cat) with no pipes, redirects or substitution. Return a structured report."}}
    return None


def _log(home: Path, p: dict, verdict: str, reason: str) -> None:
    try:
        d = home / ".claude" / "agent-runs"
        d.mkdir(parents=True, exist_ok=True)
        ti = p.get("tool_input") or {}
        subject = (ti.get("file_path") or ti.get("command") or "")[:200] if isinstance(ti, dict) else ""
        with open(d / "guard.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"ts": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "agent_type": p.get("agent_type"), "agent_id": p.get("agent_id"),
                                "tool": p.get("tool_name"), "verdict": verdict, "reason": reason[:200], "subject": subject}) + "\n")
    except OSError:
        pass


def main() -> int:
    home = Path.home()
    try:
        payload = json.load(sys.stdin)
        if not isinstance(payload, dict):
            raise ValueError("payload is not an object")
    except Exception:
        return 0  # cannot tell who is calling: never brick the main session on a malformed payload
    if "--subagent-start" in sys.argv:
        out = subagent_start(payload, home)
        if out:
            print(json.dumps(out))
        return 0
    try:
        verdict, reason = decide(payload, home)
    except Exception as e:  # unexpected error: fail closed for guarded agents only
        verdict, reason = (deny(f"guard error: {e}") if payload.get("agent_type") in GUARDED else ALLOW)
    if payload.get("agent_type") in GUARDED:
        _log(home, payload, verdict, reason)
    if verdict == "deny":
        print(f"BLOCKED by agent write guard: {reason}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
