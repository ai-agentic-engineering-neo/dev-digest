#!/usr/bin/env python3
"""Evaluate the typed MECHANICAL acceptance criteria of plan sections (deterministic, no LLM, no arbitrary commands).

  acceptance.py run --plan PLAN.md --section T3 [--section T4] --label L [--checks-label C] [--run-dir D]

Grammar (one line per criterion under a `### T<n> — ...` heading of the plan):
  - [T3.A1] cmd: typecheck server              runner catalog id + package: looks up checks/<C>.json, must be PASS (nothing is executed)
  - [T3.A2] grep: `<regex>` in `<glob>` expect 0 | >=N | =N      line count over working-tree files matching the glob
  - [T3.A3] file: `<path>` exists | absent
  - [T3.A4] test: `<test file>` :: "<name>"      runs vitest -t on that file; needs exit 0 AND >= 1 test passed (a missing/empty match is FAIL)
  - [T3.A5] semantic: <text> (risk: high|normal)  not evaluated here: SEMANTIC => judged by plan-verifier
Statuses: PASS, FAIL, SEMANTIC, BLOCKED_ENV, ERROR, SKIPPED. Anything that could not be evaluated is never PASS.
Output: <run>/acceptance/<label>.json
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / ".claude" / "skills" / "pr-self-review" / "scripts"))
import checks_core as core  # noqa: E402
import snapshot  # noqa: E402
from common import glob_match  # noqa: E402

LINE = re.compile(r"^\s*[-*]\s*(?:\[[ xX]\]\s*)?\[(?P<id>[A-Za-z0-9._-]+)\]\s*(?P<type>cmd|grep|file|test|semantic)\s*:\s*(?P<spec>.+?)\s*$")
MAX_FILE = 2 * 1024 * 1024


def section(plan_text: str, tid: str) -> list[str]:
    lines, out, on = plan_text.splitlines(), [], False
    for l in lines:
        if re.match(rf"^###\s+{re.escape(tid)}\b", l):
            on = True
            continue
        if on and re.match(r"^#{2,3}\s", l):
            break
        if on:
            out.append(l)
    return out


def tracked_files() -> list[str]:
    r = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True)
    return [p for p in r.stdout.splitlines() if p]


def ev_grep(spec: str) -> tuple[str, str]:
    m = re.match(r"^`(?P<rx>.+?)`\s+in\s+`(?P<glob>.+?)`\s+expect\s+(?P<op>>=|=)?\s*(?P<n>\d+)\s*$", spec)
    if not m:
        return "ERROR", "cannot parse: grep: `<regex>` in `<glob>` expect 0 | >=N | =N"
    try:
        rx = re.compile(m["rx"])
    except re.error as e:
        return "ERROR", f"bad regex: {e}"
    op, n = m["op"] or "=", int(m["n"])
    count = files = 0
    for p in tracked_files():
        if not glob_match(p, m["glob"]):
            continue
        f = ROOT / p
        if not f.is_file() or f.stat().st_size > MAX_FILE:
            continue
        files += 1
        for line in f.read_text(encoding="utf-8", errors="replace").splitlines():
            if len(line) < 4000 and rx.search(line):
                count += 1
    ok = count >= n if op == ">=" else count == n
    return ("PASS" if ok else "FAIL"), f"{count} matching line(s) in {files} file(s); expected {op}{n}"


def ev_file(spec: str) -> tuple[str, str]:
    m = re.match(r"^`(?P<p>.+?)`\s+(?P<w>exists|absent)\s*$", spec)
    if not m:
        return "ERROR", "cannot parse: file: `<path>` exists | absent"
    exists = (ROOT / m["p"]).exists()
    return ("PASS" if exists == (m["w"] == "exists") else "FAIL"), f"{m['p']} {'exists' if exists else 'absent'}"


def ev_cmd(spec: str, checks: dict | None) -> tuple[str, str]:
    m = re.match(r"^(?P<c>typecheck|unit|lint|contracts|integration)(?:\s+(?P<p>\S+))?\s*$", spec)
    if not m:
        return "UNVERIFIED", f"needs execution of a command the runner does not support ('{spec[:80]}'); never PASS from reading code: run it by hand or extend the runner catalog"
    if not checks:
        return "SKIPPED", "no runner results (run scripts/agent/verify.py first)"
    for c in checks["checks"]:
        if c["check"] == m["c"] and (c.get("package") or None) == (m["p"] if m["p"] not in (None, "-") else None):
            return ("PASS" if c["status"] == "PASS" else c["status"] if c["status"] in ("FAIL", "SKIPPED", "ERROR") else "FAIL"), f"runner result {c['status']} (state {checks.get('state_id')})"
    return "SKIPPED", "check not in the runner results"


def ev_test(spec: str, env: dict) -> tuple[str, str]:
    m = re.match(r"^`(?P<f>.+?)`\s*::\s*\"(?P<n>.+)\"\s*$", spec)
    if not m:
        return "ERROR", "cannot parse: test: `<test file>` :: \"<name>\""
    f = m["f"]
    pkg = next((p for p in core.PACKAGES if f.startswith(p + "/")), None)
    if not pkg or not (ROOT / f).is_file():
        return "FAIL", f"test file not found or not in a package: {f}"
    cmd = core.command("unit", pkg, ROOT)
    if not cmd:
        return "SKIPPED", "vitest not available"
    argv = [cmd[0][0], "run", f[len(pkg) + 1:], "-t", m["n"]]
    res = core.run(argv, cmd[1], env, timeout=600)
    s = core.vitest_summary(res["output"])
    if res["exit"] == 0 and s.get("tests_passed", 0) >= 1:
        return "PASS", f"{s['tests_passed']} test(s) passed for -t '{m['n']}'"
    return "FAIL", f"exit={res['exit']} tests_passed={s.get('tests_passed', 0)} (a missing or empty match is a failure)"


def run(a) -> int:
    run_dir = snapshot._run_dir(a.run_dir)
    plan_text = Path(a.plan).read_text(encoding="utf-8")
    pre = core.preflight()
    cl = run_dir / "checks" / f"{a.checks_label or a.label}.json"
    checks = json.loads(cl.read_text()) if cl.is_file() else None
    now = snapshot.take(ROOT, run_dir, a.label + "-acc")  # grep/file/test read the working tree: bind results to this state
    stale = bool(checks and (checks.get("state_id") != now["state_id"] or checks.get("state_uncertain") or now.get("uncertain")))
    if stale:
        print(f"NOTE: runner results are for state {checks.get('state_id')}, tree is now {now['state_id']}: cmd items become SKIPPED (re-run verify.py)")
        checks = None
    env = core.subprocess_env(pre)
    items = []
    for tid in a.section:
        body = section(plan_text, tid)
        if not body:
            items.append({"id": tid, "type": "section", "status": "ERROR", "evidence": f"section {tid} not found in plan"})
            continue
        for l in body:
            m = LINE.match(l)
            if not m:
                continue
            t, spec = m["type"], m["spec"]
            if t == "semantic":
                st, ev = "SEMANTIC", "judged by plan-verifier"
            elif t == "grep":
                st, ev = ev_grep(spec)
            elif t == "file":
                st, ev = ev_file(spec)
            elif t == "cmd":
                st, ev = ev_cmd(spec, checks)
            else:  # test runs code: needs the right toolchain
                st, ev = ("BLOCKED_ENV", "; ".join(pre["problems"])) if not pre["ok"] else ev_test(spec, env)
            items.append({"id": m["id"], "type": t, "spec": spec, "status": st, "evidence": ev})
    out = {"label": a.label, "plan": a.plan, "sections": a.section, "state_id": now["state_id"], "stale_checks": stale, "items": items}
    d = run_dir / "acceptance"
    d.mkdir(exist_ok=True)
    (d / f"{a.label}.json").write_text(json.dumps(out, indent=2) + "\n")
    for i in items:
        print(f"  {i['status']:9} {i['id']:12} {i['type']:8} {i['evidence']}")
    if any(i["status"] in ("FAIL", "ERROR", "BLOCKED_ENV") for i in items):
        return 1
    return 2 if any(i["status"] in ("SKIPPED", "UNVERIFIED") for i in items) else 0  # 2 = incomplete, never success


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--plan", required=True)
    r.add_argument("--section", action="append", required=True)
    r.add_argument("--label", required=True)
    r.add_argument("--checks-label")
    r.add_argument("--run-dir")
    return run(ap.parse_args())


if __name__ == "__main__":
    sys.exit(main())
