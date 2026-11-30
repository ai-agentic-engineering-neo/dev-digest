#!/usr/bin/env python3
"""Environment preflight for the agent workflow (deterministic, no LLM).

Reads the REQUIRED Node / package-manager versions from project config (never from agent
contracts), finds a matching toolchain on this machine, and reports whether checks may run.
A failed preflight means checks must not be reported as PASS (fail closed).

  envcheck.py                 human summary (exit 0 ok, 3 not ok)
  envcheck.py --json          full JSON on stdout
  envcheck.py --write FILE    also write the JSON to FILE
  envcheck.py --print-path    print the PATH prefix to use (exit 3 if not ok); used by with-env.sh

Requirement sources, strongest wins (max major): package.json `engines.node` / `packageManager`,
.nvmrc / .node-version, `.github/workflows/*.yml` (node-version, pnpm/action-setup version),
AGENTS.md ("Node ≥N", "pnpm ≥N"). Toolchain search: current PATH, then nvm (NVM_DIR or ~/.nvm).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PKGS = ("server", "client", "reviewer-core", "e2e")
SCHEMA = 1


def _run(cmd, env=None, timeout=15):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)
        return r.returncode, (r.stdout or "").strip()
    except (OSError, subprocess.TimeoutExpired):
        return 127, ""


def _ver(s):
    m = re.search(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", s or "")
    return tuple(int(x or 0) for x in m.groups()) if m else None


def _read(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _pkg_json(rel: str) -> dict:
    try:
        return json.loads(_read(ROOT / rel) or "{}")
    except ValueError:
        return {}


def requirements() -> dict:
    node, pnpm = [], []
    for rel in ["package.json"] + [f"{k}/package.json" for k in PKGS]:
        d = _pkg_json(rel)
        e = (d.get("engines") or {}).get("node")
        if e and _ver(e):
            node.append((_ver(e)[0], f"{rel}#engines.node={e}"))
        pm = d.get("packageManager") or ""
        if pm.startswith("pnpm@") and _ver(pm):
            pnpm.append((_ver(pm)[0], f"{rel}#packageManager={pm}"))
    for name in (".nvmrc", ".node-version"):
        v = _ver(_read(ROOT / name))
        if v:
            node.append((v[0], name))
    for wf in sorted((ROOT / ".github" / "workflows").glob("*.y*ml")):
        txt = _read(wf)
        for m in re.finditer(r"node-version:\s*['\"]?(\d+)", txt):
            node.append((int(m.group(1)), f".github/workflows/{wf.name}"))
        for m in re.finditer(r"pnpm/action-setup@[^\n]*\n\s*with:\s*\n\s*version:\s*['\"]?(\d+)", txt):
            pnpm.append((int(m.group(1)), f".github/workflows/{wf.name}"))
    doc = _read(ROOT / "AGENTS.md")
    m = re.search(r"Node\s*(?:≥|>=)\s*(\d+)", doc)
    if m:
        node.append((int(m.group(1)), "AGENTS.md"))
    m = re.search(r"pnpm\s*(?:≥|>=)\s*(\d+)", doc)
    if m:
        pnpm.append((int(m.group(1)), "AGENTS.md"))

    def fold(items):
        if not items:
            return None
        majors = sorted({i[0] for i in items})
        return {"min_major": max(majors), "conflict": len(majors) > 1, "sources": [f"{s} -> {v}" for v, s in items]}

    return {"node": fold(node), "pnpm": fold(pnpm)}


def node_candidates() -> list[dict]:
    out, seen = [], set()

    def add(bin_dir: Path, via: str):
        exe = bin_dir / "node"
        if not exe.exists() or str(bin_dir) in seen:
            return
        code, ver = _run([str(exe), "--version"])
        v = _ver(ver)
        if code == 0 and v:
            seen.add(str(bin_dir))
            out.append({"version": ".".join(map(str, v)), "tuple": v, "bin_dir": str(bin_dir), "via": via})

    w = shutil.which("node")
    if w:
        add(Path(w).parent, "PATH")
    nvm = Path(os.environ.get("NVM_DIR") or Path.home() / ".nvm") / "versions" / "node"
    if nvm.is_dir():
        for d in sorted(nvm.iterdir()):
            add(d / "bin", "nvm")
    return out


def choose_node(cands: list[dict], min_major: int):
    ok = [c for c in cands if c["tuple"][0] >= min_major]
    if not ok:
        return None
    best_major = min(c["tuple"][0] for c in ok)  # closest to the required (CI) major
    return max((c for c in ok if c["tuple"][0] == best_major), key=lambda c: c["tuple"])


def resolve() -> dict:
    req = requirements()
    problems, warnings = [], []
    res = {"schema": SCHEMA, "requirements": req, "resolved": {}, "path_prefix": []}
    cands = node_candidates()
    need_node = (req["node"] or {}).get("min_major")
    if not need_node:
        problems.append("no Node requirement found in project config")
        node = max(cands, key=lambda c: c["tuple"]) if cands else None
    else:
        node = choose_node(cands, need_node)
        if not node:
            found = ", ".join(c["version"] for c in cands) or "none"
            problems.append(f"Node >= {need_node} required (project config); found: {found}")
    if (req["node"] or {}).get("conflict"):
        warnings.append("Node requirement sources disagree: " + "; ".join(req["node"]["sources"]))
    env = os.environ.copy()
    if node:
        env["PATH"] = node["bin_dir"] + os.pathsep + env.get("PATH", "")
        res["path_prefix"].append(node["bin_dir"])
        res["resolved"]["node"] = {k: node[k] for k in ("version", "bin_dir", "via")}
    needs_pnpm = [p for p in PKGS if (ROOT / p / "pnpm-lock.yaml").is_file()]
    if needs_pnpm:
        path = shutil.which("pnpm", path=env["PATH"])
        code, ver = _run([path, "--version"], env=env) if path else (127, "")
        need = (req["pnpm"] or {}).get("min_major")
        v = _ver(ver)
        if not path or code != 0 or not v:
            problems.append(f"pnpm not found for packages with pnpm-lock.yaml: {', '.join(needs_pnpm)}")
        elif need and v[0] < need:
            problems.append(f"pnpm >= {need} required; found {ver}")
        else:
            res["resolved"]["pnpm"] = {"version": ver, "path": path}
    npm_path = shutil.which("npm", path=env["PATH"])
    if any((ROOT / p / "package-lock.json").is_file() for p in PKGS):
        code, ver = _run([npm_path, "--version"], env=env) if npm_path else (127, "")
        if code == 0:
            res["resolved"]["npm"] = {"version": ver, "path": npm_path}
        else:
            problems.append("npm not found for packages with package-lock.json")
    code, ver = _run(["git", "--version"])
    res["resolved"]["git"] = {"version": ver} if code == 0 else None
    if code != 0:
        problems.append("git not found")
    code, ver = _run(["docker", "info", "--format", "{{.ServerVersion}}"], timeout=6)
    docker_up = code == 0 and bool(ver)  # an empty ServerVersion means no reachable daemon
    res["resolved"]["docker"] = {"daemon": "up", "version": ver} if docker_up else {"daemon": "down"}
    if not docker_up:
        warnings.append("docker daemon is down: integration lanes (*.it.test.ts) must be reported SKIPPED, not PASS")
    for p in PKGS:
        if (ROOT / p / "package.json").is_file() and not (ROOT / p / "node_modules").is_dir():
            warnings.append(f"{p}/node_modules missing: install dependencies before checks")
    locks = {p: hashlib.sha256((ROOT / p / f).read_bytes()).hexdigest()[:16]
             for p in PKGS for f in ("pnpm-lock.yaml", "package-lock.json") if (ROOT / p / f).is_file()}
    fp = {k: (res["resolved"].get(k) or {}).get("version") for k in ("node", "pnpm", "npm", "git")}
    res["env_fingerprint"] = hashlib.sha256(json.dumps([fp, locks], sort_keys=True).encode()).hexdigest()[:16]
    res["problems"], res["warnings"], res["ok"] = problems, warnings, not problems
    return res


def subprocess_env(res: dict | None = None) -> dict:
    """os.environ with the resolved toolchain first on PATH (for runners / other scripts)."""
    res = res or resolve()
    env = os.environ.copy()
    if res["path_prefix"]:
        env["PATH"] = os.pathsep.join(res["path_prefix"]) + os.pathsep + env.get("PATH", "")
    return env


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--write")
    ap.add_argument("--print-path", action="store_true")
    a = ap.parse_args()
    res = resolve()
    if a.write:
        Path(a.write).parent.mkdir(parents=True, exist_ok=True)
        Path(a.write).write_text(json.dumps(res, indent=2) + "\n")
    if a.print_path:
        if not res["ok"]:
            print("; ".join(res["problems"]), file=sys.stderr)
            return 3
        print(os.pathsep.join(res["path_prefix"]))
        return 0
    if a.json:
        print(json.dumps(res, indent=2))
    else:
        r = res["resolved"]
        print("env:", "OK" if res["ok"] else "NOT OK", "| fingerprint", res["env_fingerprint"])
        for k in ("node", "pnpm", "npm", "docker"):
            print(f"  {k:6}", json.dumps(r.get(k)))
        for k in ("node", "pnpm"):
            q = res["requirements"][k]
            print(f"  need {k}: >= {q['min_major']}  ({len(q['sources'])} sources)" if q else f"  need {k}: none")
        for p in res["problems"]:
            print("  PROBLEM:", p)
        for w in res["warnings"]:
            print("  warning:", w)
    return 0 if res["ok"] else 3


if __name__ == "__main__":
    sys.exit(main())
