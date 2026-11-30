#!/usr/bin/env python3
"""Lint .claude/agents/*.md frontmatter (deterministic). Unknown frontmatter keys are silently ignored by Claude Code,
so a typo such as `disallowedTool:` would fail OPEN; this check makes that loud. Also enforces the write-guard invariants.

  lint_agents.py            exit 0 ok, 1 problems
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

AGENTS = Path(__file__).resolve().parents[2] / ".claude" / "agents"
KNOWN = {"name", "description", "tools", "disallowedTools", "model", "permissionMode", "maxTurns", "autoCompactWindow", "skills",
         "mcpServers", "hooks", "memory", "background", "omitClaudeMd", "effort", "isolation", "color", "initialPrompt", "experimental"}
WRITERS = {"planner", "architecture-reviewer", "plan-verifier"}  # scoped Write only (guard hook); never Bash/Edit
RESEARCHER = "researcher"
NEVER_WRITERS = {"Bash", "Edit", "MultiEdit", "NotebookEdit"}
NEVER_RESEARCHER = {"Write", "Edit", "MultiEdit", "NotebookEdit"}


def frontmatter(path: Path) -> dict[str, str]:
    m = re.match(r"^---\n(.*?)\n---\n", path.read_text(encoding="utf-8"), re.S)
    out: dict[str, str] = {}
    if not m:
        return out
    for line in m.group(1).splitlines():
        k = re.match(r"^([A-Za-z][A-Za-z0-9_]*):\s*(.*)$", line)
        if k:
            out[k.group(1)] = k.group(2).strip()
    return out


def tools(v: str | None) -> set[str]:
    return {t.strip() for t in (v or "").split(",") if t.strip()}


def lint() -> list[str]:
    problems = []
    for f in sorted(AGENTS.glob("*.md")):
        if f.name in ("README.md", "CONTEXT.md"):
            continue
        fm = frontmatter(f)
        name = fm.get("name")
        if not name:
            problems.append(f"{f.name}: no frontmatter name")
            continue
        for k in fm:
            if k not in KNOWN:
                problems.append(f"{f.name}: unknown frontmatter key '{k}' (silently ignored => fails open)")
        allow, deny = tools(fm.get("tools")), tools(fm.get("disallowedTools"))
        if name in WRITERS:
            bad = allow & NEVER_WRITERS
            if bad:
                problems.append(f"{f.name}: guarded writer must not have tools {sorted(bad)}")
            missing = NEVER_WRITERS - deny
            if missing:
                problems.append(f"{f.name}: disallowedTools must list {sorted(missing)}")
            if "memory" in fm:
                problems.append(f"{f.name}: 'memory' auto-enables Write/Edit; remove it")
        if name == RESEARCHER:
            bad = allow & NEVER_RESEARCHER
            if bad:
                problems.append(f"{f.name}: researcher must not have tools {sorted(bad)}")
            missing = NEVER_RESEARCHER - deny
            if missing:
                problems.append(f"{f.name}: disallowedTools must list {sorted(missing)}")
        if allow & deny:
            problems.append(f"{f.name}: tools and disallowedTools overlap: {sorted(allow & deny)}")
    return problems


if __name__ == "__main__":
    pr = lint()
    for p in pr:
        print("PROBLEM:", p)
    print("agents lint:", "OK" if not pr else f"{len(pr)} problem(s)")
    sys.exit(1 if pr else 0)
