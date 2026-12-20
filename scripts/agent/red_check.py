#!/usr/bin/env python3
"""RED-phase check: run the new acceptance tests and prove they fail for the RIGHT reason (deterministic, no LLM).

  red_check.py --files F... [--label L] [--allow-green NAME...] [--run-dir D]

Per test the outcome is one of:
  red_ok        failed with an assertion (AssertionError) or the stubs' NOT_IMPLEMENTED
  wrong_reason  failed for any other reason (missing module, syntax/transform error, "x is not a function", timeout) or did not run (skipped)
  green         passed before any implementation: it proves nothing (unless named in --allow-green)
  untagged      the test name carries no spec criterion id (AC-n)
Exit 0 only when every test is red_ok and tagged. 1 = a problem above, 2 = could not run (Docker down for *.it.test.ts, binary
missing), 3 = environment preflight failed. SKIPPED / BLOCKED are never PASS. Results: <run>/checks/red-<label>.json.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import checks_core as core  # noqa: E402

RED_RX = re.compile(r"AssertionError|NOT_IMPLEMENTED")
TAG_RX = re.compile(r"\bAC-\d+\b")


def classify(data: dict, allow_green: set[str] = frozenset()) -> list[dict]:
    items = []
    for tr in data.get("testResults", []):
        f = tr.get("name", "?")
        results = tr.get("assertionResults") or []
        if tr.get("status") == "failed" and not results:  # the suite itself failed: import / transform / syntax error
            items.append({"file": f, "test": "<suite>", "status": "wrong_reason", "detail": (tr.get("message") or "").strip().splitlines()[:1]})
            continue
        for r in results:
            name, st = r.get("fullName") or r.get("title") or "?", r.get("status")
            item = {"file": f, "test": name}
            if st == "passed":
                item.update(status="green" if name not in allow_green else "red_ok", detail=["passed before implementation"])
            elif st == "failed":
                msg = "\n".join(r.get("failureMessages") or [])
                ok = bool(RED_RX.search(msg))
                item.update(status="red_ok" if ok else "wrong_reason", detail=msg.strip().splitlines()[:1])
            else:
                item.update(status="wrong_reason", detail=[f"test did not run ({st})"])
            if item["status"] == "red_ok" and not TAG_RX.search(name) and name not in allow_green:
                item.update(status="untagged", detail=["no AC-n id in the test name"])
            items.append(item)
    return items


def duplicates(items: list[dict]) -> list[str]:
    """Identical test names across the batch: a cheap signal of duplicated coverage (warning only, never changes the verdict)."""
    seen: dict[str, str] = {}
    out = []
    for i in items:
        if i["test"] == "<suite>":
            continue
        k = re.sub(r"\s+", " ", i["test"]).strip().lower()
        if k in seen:
            out.append(f"{i['test']!r} ({seen[k]} and {i['file']})")
        seen.setdefault(k, i["file"])
    return out


def group(files: list[str]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for f in files:
        pkg = f.split("/", 1)[0]
        if pkg not in core.PACKAGES:
            raise ValueError(f"{f}: not inside a package ({core.PACKAGES})")
        out.setdefault(pkg, []).append(f)
    return out


def run(a) -> int:
    pre = core.preflight()
    out_dir = Path(a.run_dir) / "checks" if a.run_dir else None
    if out_dir is None:
        import run as runmod
        cur = runmod.current_run()
        out_dir = Path(cur["run_dir"]) / "checks" if cur else None
    if not pre["ok"]:
        print("BLOCKED_ENV:", "; ".join(pre["problems"]))
        return 3
    env = core.subprocess_env(pre)
    items, incomplete, skipped = [], [], set()
    try:
        groups = group(a.files)
    except ValueError as e:
        print("ERROR:", e, file=sys.stderr)
        return 1
    for pkg, files in groups.items():
        it_files = [f for f in files if f.endswith(".it.test.ts")]
        unit_files = [f for f in files if f not in it_files]
        for lane, fs in (("unit", unit_files), ("integration", it_files)):
            if not fs:
                continue
            cmd = core.command(lane, pkg, ROOT)
            if not cmd:
                incomplete.append(f"{pkg} {lane}: no runner (binary missing or lane not applicable)")
                skipped.update(fs)
                continue
            if lane == "integration" and (pre["resolved"].get("docker") or {}).get("daemon") != "up":
                incomplete.append(f"{pkg} integration: docker daemon down (SKIPPED, never PASS)")
                skipped.update(fs)
                continue
            vt, cwd = cmd[0][0], cmd[1]
            with tempfile.TemporaryDirectory() as td:
                outfile = Path(td) / "vitest.json"
                res = core.run([vt, "run", *[f[len(pkg) + 1:] for f in fs], "--reporter=json", f"--outputFile={outfile}"], cwd, env, timeout=600)
                if not outfile.is_file():
                    incomplete.append(f"{pkg} {lane}: vitest produced no report (exit {res['exit']}): {res['output'][-200:].strip()}")
                    skipped.update(fs)
                    continue
                items += classify(json.loads(outfile.read_text()), set(a.allow_green or []))
    for f in a.files:  # a requested file that produced no result is a failure, not a pass
        if f not in skipped and not any(i["file"].endswith(f) for i in items):
            items.append({"file": f, "test": "<file>", "status": "wrong_reason", "detail": ["no test result for this file"]})
    bad = [i for i in items if i["status"] != "red_ok"]
    dup = duplicates(items)
    verdict = "INCOMPLETE" if incomplete else ("FAIL" if bad or not items else "PASS")
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"red-{a.label}.json").write_text(json.dumps({"label": a.label, "verdict": verdict, "items": items, "incomplete": incomplete}, indent=2) + "\n")
    print(f"red_check {verdict}: {len(items) - len(bad)}/{len(items)} tests red for the right reason")
    for i in bad:
        print(f"  {i['status']:12} {i['file']} :: {i['test']} — {' '.join(i['detail'])[:140]}")
    for d in dup:
        print("  WARN duplicate test name (merge or parametrize with it.each):", d)
    for m in incomplete:
        print("  INCOMPLETE  ", m)
    return {"PASS": 0, "FAIL": 1, "INCOMPLETE": 2}[verdict]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--files", nargs="+", required=True)
    ap.add_argument("--label", default="red")
    ap.add_argument("--allow-green", nargs="*")
    ap.add_argument("--run-dir")
    return run(ap.parse_args())


if __name__ == "__main__":
    sys.exit(main())
