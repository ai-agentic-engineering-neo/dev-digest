#!/usr/bin/env python3
"""Deterministic lint of a plan against its spec (no LLM): the cheap, pre-implementation replacement for a "plan verifier" agent.

  plan_lint.py <feature-dir> [--repo R] [--run-dir D]       exit 0 only when there is NOTHING to fix (fail closed)

Checks: spec approved + sha256 intact; plan headers; every spec AC is in the spec's Verification table, covered by >=1 task (`Covers`)
and has a test (a locked acceptance test row or a task `test:` acceptance naming it); every `Covers` id exists; typed acceptance lines
parse and `cmd:` uses only the runner catalog; locked tests are in no task's Files owned; contract files change only in Wave 0;
in multi-agent mode no file is owned twice within a wave and dependencies point to earlier waves; `modify:` paths exist and `create:`
paths do not. Run it before the plan is approved and again before the first implementer starts.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import specs  # noqa: E402

AC_RX = re.compile(r"(?:(?!AC-\d+/)[A-Za-z0-9][A-Za-z0-9-]*/)?\bAC-\d+\b")
CMD_RX = re.compile(r"^(typecheck|unit|lint|contracts|integration|locked)(?:\s+\S+)?\s*$")
LINE_RX = re.compile(r"^\s*[-*]\s*(?:\[[ xX]\]\s*)?\[(?P<id>[A-Za-z0-9._-]+)\]\s*(?P<type>cmd|grep|file|test|semantic)\s*:\s*(?P<spec>.+?)\s*$")
HEADER_FIELDS = ("Plan for", "Spec", "Created", "Status")


def section(text: str, title: str) -> str:
    m = re.search(rf"(?ms)^##\s+{re.escape(title)}[^\n]*\n(.*?)(?=^##\s|\Z)", text)
    return m.group(1) if m else ""


def norm_ids(raw: str, own: set[str]) -> tuple[set[str], set[str]]:
    """(AC ids of this spec, foreign ids) from free text; a `<slug>/AC-3` prefix equal to the spec's own id (slug or sealed legacy id) is the same as `AC-3`."""
    mine, foreign = set(), set()
    for t in AC_RX.findall(raw):
        pre, _, ac = t.rpartition("/")
        (mine if not pre or pre in own else foreign).add(ac if not pre or pre in own else t)
    return mine, foreign


def parse_tasks(plan: str) -> list[dict]:
    tasks = []
    body = plan.split("\n## Tasks", 1)[-1] if "\n## Tasks" in plan else ""
    for m in re.finditer(r"(?ms)^###\s+T(\d+)\s+—\s+(.*?)\n(.*?)(?=^###\s+T\d+\s+—|^##\s|\Z)", body):
        n, title, b = int(m[1]), m[2].strip(), m[3]
        g = lambda rx: (re.search(rx, b) or [None, None])[1]  # noqa: E731
        files = {"create": [], "modify": [], "unit": []}
        fl = g(r"\*\*Files owned:\*\*\s*(.+)") or ""
        for kind, seg in re.findall(r"(create|modify|unit tests[^:]*):\s*([^·]*)", fl):
            files["unit" if kind.startswith("unit") else kind] += re.findall(r"`([^`]+)`", re.sub(r"\([^)]*\)", "", seg))  # prose in (...) is not a path
        tasks.append({"n": n, "title": title, "wave": g(r"\*\*Wave:\*\*\s*(\d+)"), "depends": g(r"\*\*Depends on:\*\*\s*(.+)") or "",
                      "covers_raw": g(r"\*\*Covers:\*\*\s*(.+)") or "", "files": files,
                      "acc": [m2 for l in b.splitlines() if (m2 := LINE_RX.match(l))], "body": b})
    return tasks


def created_earlier(tasks: list[dict], t: dict) -> set[str]:
    """Paths created by tasks that come before t: a later task may legitimately modify them."""
    return {p for o in tasks if o["n"] < t["n"] for p in o["files"]["create"]}


def lint(feature_dir: str, repo: Path = ROOT, approvals: Path = specs.APPROVALS) -> tuple[list[str], list[str]]:
    errs: list[str] = []
    notes: list[str] = []
    if not specs.valid_feature_dir(feature_dir):
        return [f"invalid feature dir {feature_dir!r}"], notes
    sp, pp = repo / specs.spec_rel(feature_dir), repo / specs.plan_rel(feature_dir)
    ok, why = specs.verify(sp, repo, approvals)
    if not ok:
        errs.append(f"spec not approved and intact: {why}")
    if not pp.is_file():
        return errs + [f"missing {specs.plan_rel(feature_dir)}"], notes
    plan = pp.read_text(encoding="utf-8")
    spec = sp.read_text(encoding="utf-8") if sp.is_file() else ""
    head = specs._header(plan)
    own = specs.spec_ids(feature_dir)
    for f in HEADER_FIELDS:
        if not head.get(f):
            errs.append(f"plan header '{f}' is missing")
    if head.get("Plan for") and head["Plan for"] not in own:
        errs.append(f"'Plan for' must be {feature_dir.rsplit('/', 1)[-1]}")
    if head.get("Spec") and head["Spec"] not in specs.spec_paths(feature_dir):
        errs.append(f"'Spec' must be {specs.spec_rel(feature_dir)}")
    multi = bool(re.search(r"(?m)^Execution:\s*multi-agent", plan))
    if re.search(r"(?m)^Arch plan review:\s*required", plan):
        notes.append("Arch plan review: required -> run architecture-reviewer in plan mode before approving the plan")

    acs, _ = norm_ids(section(spec, "Acceptance criteria"), own)  # foreign `<slug>/AC-n` citations are not this spec's ACs
    if not acs:
        errs.append("the spec defines no AC-n ids")
    ver = section(spec, "Verification")
    errs += [f"{a} is not in the spec's Verification table" for a in sorted(acs, key=lambda x: int(x[3:])) if a not in norm_ids(ver, own)[0]]

    tasks = parse_tasks(plan)
    if not tasks:
        errs.append("the plan has no tasks (### T<n> — title)")
    locked_rows = []
    for row in section(plan, "Locked acceptance tests").splitlines():
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if len(cells) >= 2 and (m := re.search(r"`([^`]+)`", cells[0])):
            locked_rows.append((m[1], norm_ids(cells[1], own)[0]))
    locked_paths = {p for p, _ in locked_rows}
    covered, tested = set(), set().union(*(ids for _, ids in locked_rows)) if locked_rows else set()
    owner: dict[tuple[str, str], int] = {}
    waves = {t["n"]: (int(t["wave"]) if t["wave"] is not None else None) for t in tasks}
    for t in tasks:
        tid = f"T{t['n']}"
        mine, foreign = norm_ids(t["covers_raw"], own)
        covered |= mine
        errs += [f"{tid}: Covers names unknown id {x}" for x in sorted(foreign)]
        errs += [f"{tid}: Covers names {a}, which the spec does not define" for a in sorted(mine - acs)]
        if not mine and t["wave"] != "0":
            errs.append(f"{tid}: covers no AC (scope creep: move it to 'Proposed extras')")
        if t["wave"] is None and multi:
            errs.append(f"{tid}: no Wave in multi-agent mode")
        if not t["acc"]:
            errs.append(f"{tid}: no typed Acceptance lines")
        for a in t["acc"]:
            if a["type"] == "cmd" and re.fullmatch(r"(unit|integration)", a["spec"].strip()) and t["wave"] != "0":
                notes.append(f"{tid}: [{a['id']}] `{a['spec'].strip()}` runs the whole lane: scope it to this task's test files (full suite only at the gates)")
            if a["type"] == "cmd" and not CMD_RX.match(a["spec"]):
                errs.append(f"{tid}: [{a['id']}] cmd '{a['spec'][:50]}' is not in the runner catalog")
            if a["type"] == "test":
                tested |= set(AC_RX.findall(a["spec"]))
            if a["type"] == "grep" and "NOT_IMPLEMENTED" in a["spec"] and not re.search(r"expect\s+0\s*$", a["spec"]):
                errs.append(f"{tid}: [{a['id']}] asserts the Wave 0 stub body is present: a later task removes it, so the final gate would FAIL (use `file: ... exists` + typecheck; the RED check proves the stub)")
        for kind, paths in t["files"].items():
            for p in paths:
                if p in locked_paths:
                    errs.append(f"{tid}: locked test {p} must not be in Files owned")
                if p.endswith(".md") is False and kind == "modify" and not (repo / p).exists() and p not in created_earlier(tasks, t):
                    errs.append(f"{tid}: modify path does not exist: {p} (mark it create, or fix the path)")
                if kind == "create" and (repo / p).exists():
                    errs.append(f"{tid}: create path already exists: {p}")
                if re.search(r"/src/vendor/shared/", p) and t["wave"] not in (None, "0"):
                    errs.append(f"{tid}: contract file {p} outside Wave 0")
                if multi and t["wave"] is not None:
                    prev = owner.setdefault((t["wave"], p), t["n"])
                    if prev != t["n"]:
                        errs.append(f"{tid}: {p} is owned by T{prev} in the same wave")
        if multi:
            for d in re.findall(r"T(\d+)", t["depends"]):
                if int(d) not in waves:
                    errs.append(f"{tid}: depends on unknown T{d}")
                elif waves[int(d)] is not None and t["wave"] is not None and waves[int(d)] >= int(t["wave"]):
                    errs.append(f"{tid}: depends on T{d}, which is not in an earlier wave")
    errs += [f"{a}: covered by no task" for a in sorted(acs - covered, key=lambda x: int(x[3:]))]
    errs += [f"{a}: no test (a locked acceptance test row or a task `test:` acceptance must name it)" for a in sorted(acs & covered - tested, key=lambda x: int(x[3:]))]
    return errs, notes


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("feature_dir")
    ap.add_argument("--repo", default=str(ROOT))
    ap.add_argument("--run-dir")
    a = ap.parse_args()
    errs, notes = lint(a.feature_dir, Path(a.repo))
    for n in notes:
        print("note:", n)
    for e in errs:
        print("ERROR:", e)
    verdict = "FAIL" if errs else "PASS"
    print(f"plan_lint {verdict}: {len(errs)} problem(s)")
    if a.run_dir:
        d = Path(a.run_dir) / "checks"
        d.mkdir(parents=True, exist_ok=True)
        (d / "plan-lint.json").write_text(json.dumps({"verdict": verdict, "errors": errs, "notes": notes}, indent=2) + "\n")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main())
