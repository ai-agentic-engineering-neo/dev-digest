#!/usr/bin/env python3
"""Working-tree snapshots for the agent workflow (deterministic, no LLM, no commits).

A snapshot is a git TREE object of the code as it is on disk right now (uncommitted edits, deletions and new
files included; ignored files excluded), built with a temporary index (`git read-tree HEAD` + `git add -A`)
and a separate object directory inside the run dir. The repository's index, refs and object store are not touched.
Take snapshots only after implementers have finished writing: each snapshot is built twice and must match.

  snapshot.py take  --label L [--run-dir D]                 write snapshots/L.json, print the state id
  snapshot.py diff  --from A --to B [--run-dir D]           change manifest + patch between two snapshots (A may be HEAD)
  snapshot.py state --label L [--run-dir D]                 print the stored state id

state id = <tree[:12]>.<env fingerprint[:8]>  (tree = code, fingerprint = toolchain + lockfiles).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / ".claude" / "skills" / "pr-self-review" / "scripts"))
import envcheck  # noqa: E402
from common import glob_match  # noqa: E402  (shared gitignore-style glob matcher)

LARGE_BYTES = 5 * 1024 * 1024


def _git(root: Path, args: list[str], env: dict | None = None) -> str:
    r = subprocess.run(["git", "-c", "core.quotepath=false", *args], cwd=root, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)} failed: {r.stderr.strip()[:300]}")
    return r.stdout


def _tree_once(root: Path, objdir: Path) -> str:
    git_dir = Path(_git(root, ["rev-parse", "--absolute-git-dir"]).strip())
    objdir.mkdir(parents=True, exist_ok=True)
    idx = objdir.parent / f"index.{os.getpid()}"
    env = os.environ.copy()
    env.update(GIT_INDEX_FILE=str(idx), GIT_OBJECT_DIRECTORY=str(objdir),
               GIT_ALTERNATE_OBJECT_DIRECTORIES=str(git_dir / "objects"))
    try:
        _git(root, ["read-tree", "HEAD"], env)
        _git(root, ["add", "-A", "--", "."], env)
        return _git(root, ["write-tree"], env).strip()
    finally:
        idx.unlink(missing_ok=True)


def stable_tree(root: Path, objdir: Path, tries: int = 4) -> str:
    for _ in range(tries):
        a = _tree_once(root, objdir)
        b = _tree_once(root, objdir)
        if a == b:
            return a
        time.sleep(0.4)
    raise RuntimeError("working tree kept changing while snapshotting; wait until writers have finished")


def _snap_dir(run_dir: Path) -> Path:
    d = run_dir / "snapshots"
    d.mkdir(parents=True, exist_ok=True)
    return d


def raw_state(root: Path) -> tuple[str, list[str]]:
    """Fingerprint of the RAW bytes of every tracked + untracked (non-ignored) file as they are on disk, independent of git's
    line-ending/attribute filters (a tree hash cannot see a CRLF-only edit under text=auto). Also returns reasons the state
    cannot be fully confirmed ("uncertain"): case-only renames on a case-insensitive FS and nested git repositories."""
    paths = sorted({p for p in _git(root, ["ls-files", "-z", "-c", "-o", "--exclude-standard"]).split("\0") if p})
    h = hashlib.sha256()
    uncertain: list[str] = []
    listings: dict[str, set[str]] = {}
    for p in paths:
        f = root / p
        try:
            if f.is_symlink():
                digest = hashlib.sha256(os.readlink(f).encode()).hexdigest()
            elif f.is_file():
                d = hashlib.sha256()
                with open(f, "rb") as fh:
                    for chunk in iter(lambda: fh.read(1 << 20), b""):
                        d.update(chunk)
                digest = d.hexdigest()
            else:
                continue  # deleted, directory or gitlink
        except OSError:
            digest = "unreadable"
        h.update(p.encode() + b"\0" + digest.encode() + b"\n")
        parent = str(f.parent)
        names = listings.get(parent)
        if names is None:
            try:
                names = set(os.listdir(parent))
            except OSError:
                names = set()
            listings[parent] = names
        if f.name not in names and len(uncertain) < 5:
            uncertain.append(f"case_mismatch:{p}")
    for d in _git(root, ["ls-files", "-z", "-o", "--exclude-standard", "--directory"]).split("\0"):
        if d.endswith("/") and (root / d / ".git").exists():
            uncertain.append(f"nested_repo:{d}")
    return h.hexdigest(), uncertain


def take(root: Path, run_dir: Path, label: str) -> dict:
    sd = _snap_dir(run_dir)
    for _ in range(4):
        tree = stable_tree(root, sd / "objects")
        raw, uncertain = raw_state(root)
        raw2, _u = raw_state(root)
        if raw == raw2 and tree == _tree_once(root, sd / "objects"):
            break
        time.sleep(0.4)
    else:
        raise RuntimeError("working tree kept changing while snapshotting; wait until writers have finished")
    head = _git(root, ["rev-parse", "HEAD"]).strip()
    env = envcheck.resolve()
    changed = [l for l in _git(root, ["diff-tree", "-r", "--no-renames", "--name-only", "HEAD", tree], _objenv(root, sd)).splitlines() if l]
    large = [p for p in changed if (root / p).is_file() and (root / p).stat().st_size > LARGE_BYTES]
    rec = {"label": label, "tree": tree, "raw_fingerprint": raw, "head": head, "env_fingerprint": env["env_fingerprint"], "env_ok": env["ok"],
           "state_id": f"{tree[:12]}.{raw[:8]}.{env['env_fingerprint'][:8]}", "taken_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
           "files_changed_vs_head": len(changed), "large_files_over_5MB": large, "uncertain": uncertain}
    (sd / f"{label}.json").write_text(json.dumps(rec, indent=2) + "\n")
    return rec


def _objenv(root: Path, sd: Path) -> dict:
    git_dir = Path(_git(root, ["rev-parse", "--absolute-git-dir"]).strip())
    env = os.environ.copy()
    env.update(GIT_OBJECT_DIRECTORY=str(sd / "objects"), GIT_ALTERNATE_OBJECT_DIRECTORIES=str(git_dir / "objects"))
    return env


def load(run_dir: Path, label: str, root: Path = ROOT) -> dict:
    if label == "HEAD":
        return {"label": "HEAD", "tree": _git(root, ["rev-parse", "HEAD^{tree}"]).strip()}
    return json.loads((run_dir / "snapshots" / f"{label}.json").read_text())


def security_globs() -> list[str]:
    try:
        return json.loads((HERE / "security-critical.json").read_text())["globs"]
    except (OSError, ValueError, KeyError):
        return []


def diff(root: Path, run_dir: Path, a: str, b: str) -> dict:
    sd = _snap_dir(run_dir)
    sa, sb = load(run_dir, a, root), load(run_dir, b, root)
    env = _objenv(root, sd)
    status = {}
    for line in _git(root, ["diff-tree", "-r", "-M", "--name-status", sa["tree"], sb["tree"]], env).splitlines():
        parts = line.split("\t")
        code = parts[0]
        if code.startswith("R"):
            status[parts[2]] = ("R", parts[1])
        else:
            status[parts[1]] = (code[0], None)
    nums = {}
    for line in _git(root, ["diff-tree", "-r", "-M", "--numstat", sa["tree"], sb["tree"]], env).splitlines():
        add, dele, path = line.split("\t", 2)
        if " => " in path:  # rename: "old => new" or "dir/{old => new}/f"
            path = re.sub(r"\{(.*?) => (.*?)\}", r"\2", path).split(" => ")[-1].replace("//", "/")
        nums[path] = (None if add == "-" else int(add), None if dele == "-" else int(dele))
    sec = security_globs()
    files = []
    for path, (st, old) in sorted(status.items()):
        add, dele = nums.get(path, (None, None))
        files.append({"path": path, "status": st, "old_path": old, "additions": add, "deletions": dele,
                      "binary": add is None and st != "D", "new_file": st == "A",
                      "package": path.split("/")[0] if "/" in path else None,
                      "security_critical": any(glob_match(path, g) for g in sec)})
    patch = _git(root, ["diff", "-M", "--binary", sa["tree"], sb["tree"]], env)
    name = f"{a}..{b}"
    (sd / f"{name}.patch").write_text(patch)
    man = {"from": a, "to": b, "from_state": sa.get("state_id"), "to_state": sb.get("state_id"),
           "files": files, "totals": {"files": len(files), "added": sum(1 for f in files if f["status"] == "A"),
                                      "deleted": sum(1 for f in files if f["status"] == "D"),
                                      "security_critical": sum(1 for f in files if f["security_critical"]),
                                      "additions": sum(f["additions"] or 0 for f in files),
                                      "deletions": sum(f["deletions"] or 0 for f in files)}}
    (sd / f"{name}.manifest.json").write_text(json.dumps(man, indent=2) + "\n")
    return man


def _run_dir(arg: str | None) -> Path:
    if arg:
        return Path(arg)
    sys.path.insert(0, str(HERE))
    import run as runmod
    cur = runmod.current_run()
    if not cur:
        raise SystemExit("no run dir: pass --run-dir or create a run (scripts/agent/run.py new)")
    return Path(cur["run_dir"])


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    for n in ("take", "state"):
        p = sub.add_parser(n)
        p.add_argument("--label", required=True)
        p.add_argument("--run-dir")
        p.add_argument("--root", default=str(ROOT))
    d = sub.add_parser("diff")
    d.add_argument("--from", dest="a", required=True)
    d.add_argument("--to", dest="b", required=True)
    d.add_argument("--run-dir")
    d.add_argument("--root", default=str(ROOT))
    a = ap.parse_args()
    rd, root = _run_dir(a.run_dir), Path(a.root)
    if a.cmd == "take":
        rec = take(root, rd, a.label)
        print(rec["state_id"], f"files_changed_vs_head={rec['files_changed_vs_head']}",
              "LARGE:" + ",".join(rec["large_files_over_5MB"]) if rec["large_files_over_5MB"] else "")
    elif a.cmd == "state":
        print(load(rd, a.label, root)["state_id"])
    else:
        t = diff(root, rd, a.a, a.b)["totals"]
        print(json.dumps(t))
    return 0


if __name__ == "__main__":
    sys.exit(main())
