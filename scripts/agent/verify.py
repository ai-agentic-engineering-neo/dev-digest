#!/usr/bin/env python3
"""Verification Runner: deterministic checks on a snapshot of the working tree (no LLM).

  verify.py run --label L [--base HEAD|LABEL] [--packages server,client] [--checks typecheck,unit,...] [--no-reuse] [--run-dir D]

1. environment preflight: not OK => every check is BLOCKED_ENV, nothing runs, exit 3 (never PASS);
2. snapshot (stable tree, see snapshot.py) and scope (affected packages from the change vs --base);
3. checks via scripts/agent/checks_core.py (shared with pr-self-review); results are reused only when the
   identical (tree, environment fingerprint, check, package, command) already ran in THIS run;
4. results -> <run>/checks/L.json (+ full logs); overall PASS only if every requested check is PASS.

Exit: 0 PASS, 1 FAIL, 2 INCOMPLETE (something SKIPPED / not run), 3 BLOCKED_ENV.
Statuses: PASS, FAIL, ERROR (timeout/os error), SKIPPED (reason given), BLOCKED_ENV. SKIPPED is never PASS.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import checks_core as core  # noqa: E402
import snapshot  # noqa: E402


def _key(tree: str, env_fp: str, check: str, pkg: str | None, argv: list[str]) -> str:
    return hashlib.sha256("|".join([tree, env_fp, check, pkg or "-", " ".join(argv)]).encode()).hexdigest()[:20]


def _status(check: str, pkg: str | None, res: dict, root: Path) -> tuple[str, dict]:
    info: dict = {"exit": res["exit"], "duration_s": res["duration_s"]}
    if res.get("timed_out") or res.get("oserror") or res["exit"] is None:
        return "ERROR", info
    if check == "typecheck":
        errs = core.tsc_errors(res["output"], root / pkg, root)
        real = [e for e in errs if not e["noise"]]
        info["errors"] = len(real)
        if errs and len(real) != len(errs):
            info["noise_errors_ignored"] = [f"{e['file']}:{e['line']} {e['code']}" for e in errs if e["noise"]]
        if real:
            info["first_errors"] = [f"{e['file']}:{e['line']} {e['code']}" for e in real[:5]]
            return "FAIL", info
        if res["exit"] != 0 and not errs:
            return "FAIL", info  # non-zero without parseable errors: never PASS
        return "PASS", info
    if check in ("unit", "integration"):
        info.update(core.vitest_summary(res["output"]))
    return ("PASS" if res["exit"] == 0 else "FAIL"), info


def run(a) -> int:
    root = ROOT
    run_dir = snapshot._run_dir(a.run_dir)
    pre = core.preflight()
    out_dir = run_dir / "checks"
    (out_dir / "logs").mkdir(parents=True, exist_ok=True)
    result: dict = {"label": a.label, "env_ok": pre["ok"], "env_fingerprint": pre["env_fingerprint"], "checks": []}
    if not pre["ok"]:
        result.update(overall="BLOCKED_ENV", problems=pre["problems"], state_id=None)
        (out_dir / f"{a.label}.json").write_text(json.dumps(result, indent=2) + "\n")
        print("BLOCKED_ENV:", "; ".join(pre["problems"]))
        return 3
    snap = snapshot.take(root, run_dir, a.label)
    man = snapshot.diff(root, run_dir, a.base, a.label)
    paths = [f["path"] for f in man["files"]]
    pkgs = a.packages.split(",") if a.packages else core.affected_packages(paths)
    wanted = a.checks.split(",") if a.checks else None
    plan: list[tuple[str, str | None]] = []
    if core.contracts_relevant(paths) or (wanted and "contracts" in wanted):
        plan.append(("contracts", None))
    for p in pkgs:
        for c in ("typecheck", "unit") + (("lint",) if p == "client" else ()) + (("integration",) if p == "server" else ()):
            plan.append((c, p))
    if wanted:
        plan = [(c, p) for c, p in plan if c in wanted]
    result.update(state_id=snap["state_id"], tree=snap["tree"], base=a.base, packages=pkgs,
                  files_changed=len(paths), large_files=snap["large_files_over_5MB"])
    index_path = out_dir / "index.json"
    uncertain = snap.get("uncertain") or []
    if uncertain:  # the relevant input state cannot be fully confirmed: never reuse a previous result
        print("NOTE: state is uncertain (" + ", ".join(uncertain) + "): runner results will NOT be reused")
    result["state_uncertain"] = uncertain
    index = json.loads(index_path.read_text()) if index_path.exists() and not a.no_reuse and not uncertain else {}
    env = core.subprocess_env(pre)
    for check, pkg in plan:
        entry = {"check": check, "package": pkg}
        cmd = core.command(check, pkg, root)
        if not cmd:
            entry.update(status="SKIPPED", reason="no command (binary or config missing; install dependencies)")
        elif check == "integration" and (pre["resolved"].get("docker") or {}).get("daemon") != "up":
            entry.update(status="SKIPPED", reason="docker daemon down")
        else:
            argv, cwd = cmd
            key = _key(snap["tree"], pre["env_fingerprint"], check, pkg, argv)
            entry["key"] = key
            hit = index.get(key)
            if hit and hit["status"] in ("PASS", "FAIL"):
                entry.update(hit, reused=True)
            else:
                res = core.run(argv, cwd, env)
                (out_dir / "logs" / f"{key}.log").write_text(res["output"][-200000:])
                status, info = _status(check, pkg, res, root)
                entry.update(status=status, log=str(out_dir / "logs" / f"{key}.log"), reused=False, **info)
                index[key] = {k: v for k, v in entry.items() if k not in ("reused",)}
        result["checks"].append(entry)
    st = [c["status"] for c in result["checks"]]
    result["overall"] = ("FAIL" if any(s in ("FAIL", "ERROR") for s in st) else
                         "INCOMPLETE" if any(s != "PASS" for s in st) or not st else "PASS")
    (out_dir / f"{a.label}.json").write_text(json.dumps(result, indent=2) + "\n")
    index_path.write_text(json.dumps(index, indent=2) + "\n")
    print(f"state {snap['state_id']}  base={a.base}  files={len(paths)}  packages={pkgs}  overall={result['overall']}")
    for c in result["checks"]:
        extra = c.get("reason") or " ".join(f"{k}={c[k]}" for k in ("tests_passed", "errors", "files_passed") if k in c)
        print(f"  {c['status']:8} {c['check']:11} {c.get('package') or '-':14} {'(reused) ' if c.get('reused') else ''}{extra}")
    return {"PASS": 0, "FAIL": 1, "INCOMPLETE": 2}[result["overall"]]


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--label", required=True)
    r.add_argument("--base", default="HEAD")
    r.add_argument("--packages")
    r.add_argument("--checks")
    r.add_argument("--no-reuse", action="store_true")
    r.add_argument("--run-dir")
    return run(ap.parse_args())


if __name__ == "__main__":
    sys.exit(main())
