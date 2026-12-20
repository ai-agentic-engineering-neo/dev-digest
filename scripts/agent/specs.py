#!/usr/bin/env python3
"""Spec layout, IDs and approval integrity for the SDD workflow (deterministic, no LLM).

Layout (one feature = one directory; sub-features nest ONE level below their parent):
  specs/<slug>/{spec.md, plan.md}                     cross-module (2+ modules)
  specs/<parent-slug>/<sub-slug>/{spec.md, plan.md}   sub-feature
  <package>/specs/<slug>/...                          one module (server|client|reviewer-core|mcp|e2e)
The slug is the Spec ID (cited as <slug>/AC-3); "spec" and "plan" are reserved names. Documents sealed before the F###-era rename keep
their original header ids (F001, F002, F002-01): LEGACY_IDS maps them so lint/plan_lint accept those bytes unchanged.

  specs.py next --slug S [--scope root|<package>] [--parent DIR]   print the feature dir specs/<slug> (does not create it; error if it exists)
  specs.py lint                                                     check headers/layout of every spec (exit 1 on errors)
  specs.py approve SPEC|PLAN --by-user                              draft -> approved + record sha256 (run ONLY after the user approved;
                                                                    a plan can be approved only while its spec verifies)
  specs.py verify SPEC|PLAN                                         exit 0 only if approved AND sha256 matches the record (fail closed)
  specs.py migrate-records --map OLD=NEW ...                        one-off: re-key approval records after `git mv`, only if sha256 still matches

Approval records live OUTSIDE the repo (~/.claude/plans/approvals.json): an independent integrity control next to the write guard.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGES = ("server", "client", "reviewer-core", "mcp", "e2e")
_BASE = r"(?:specs|(?:server|client|reviewer-core|mcp|e2e)/specs)"
_SLUG = r"(?!(?:spec|plan)(?:/|$))[a-z0-9][a-z0-9-]*"
FEATURE_DIR_RX = re.compile(rf"^{_BASE}/{_SLUG}(?:/{_SLUG})?$")
# Sealed (sha256-approved) documents keep their pre-rename header ids; new feature dir -> (legacy Spec ID, legacy feature dir).
LEGACY_IDS = {
    "reviewer-core/specs/slugify": ("F001", "reviewer-core/specs/F001-slugify"),
    "specs/project-context": ("F002", "specs/F002-project-context"),
    "specs/project-context/project-context-edit": ("F002-01", "specs/F002-project-context/F002-01-project-context-edit"),
}
STATUS_LOCKED_RX = re.compile(r"(?mi)^Status:\s*(approved|implemented)\b")
STATUSES = {"draft", "approved", "implemented"}
APPROVALS = Path.home() / ".claude" / "plans" / "approvals.json"


def spec_rel(feature_dir: str) -> str:
    return f"{feature_dir}/spec.md"


def plan_rel(feature_dir: str) -> str:
    return f"{feature_dir}/plan.md"


def spec_ids(feature_dir: str) -> set[str]:
    """Header ids accepted as this feature's 'Spec ID' / 'Plan for' (and as the prefix of AC citations): the slug, plus the sealed legacy id."""
    return {feature_dir.rsplit("/", 1)[-1]} | ({LEGACY_IDS[feature_dir][0]} if feature_dir in LEGACY_IDS else set())


def spec_paths(feature_dir: str) -> set[str]:
    """Accepted values of a plan's 'Spec:' header: the current path, plus the pre-rename path inside sealed plans."""
    old = LEGACY_IDS.get(feature_dir)
    return {spec_rel(feature_dir)} | ({f"{old[1]}/spec/SPEC.md"} if old else set())


def valid_feature_dir(rel) -> bool:
    return isinstance(rel, str) and ".." not in rel.split("/") and bool(FEATURE_DIR_RX.match(rel))


def is_locked_text(head: str) -> bool:
    """True when the document header says approved/implemented (such a spec is immutable for agents)."""
    return bool(STATUS_LOCKED_RX.search(head[:4096]))


def _roots(repo: Path) -> list[Path]:
    return [repo / "specs"] + [repo / p / "specs" for p in PACKAGES]


def next_dir(repo: Path, slug: str, scope: str = "root", parent: str | None = None) -> str:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", slug) or slug in ("spec", "plan"):
        raise ValueError("slug must be lowercase kebab-case (not 'spec' or 'plan')")
    if parent:
        parts = parent.split("/")
        top = len(parts) == (2 if parts[0] == "specs" else 3)
        if not valid_feature_dir(parent) or not top:
            raise ValueError("parent must be a top-level feature dir (sub-features nest one level only)")
        out = f"{parent}/{slug}"
    else:
        if scope != "root" and scope not in PACKAGES:
            raise ValueError(f"scope must be root or one of {PACKAGES}")
        out = f"specs/{slug}" if scope == "root" else f"{scope}/specs/{slug}"
    if (repo / out).exists():
        raise ValueError(f"{out} already exists: pick another slug")
    return out


def _header(text: str) -> dict[str, str]:
    out = {}
    for line in text.splitlines()[:15]:
        m = re.match(r"^(Spec ID|Plan for|Spec|Parent|Created|Status|Supersedes):\s*(.*)$", line)
        if m:
            out[m[1]] = m[2].strip()
    return out


def _exact_file(f: Path) -> bool:
    """is_file() that is case-sensitive even on case-insensitive filesystems (macOS): SPEC.md must not match spec.md."""
    return f.name in (os.listdir(f.parent) if f.parent.is_dir() else ()) and f.is_file()


def _has_spec(d: Path) -> bool:
    return _exact_file(d / "spec.md") or _exact_file(d / "spec" / "SPEC.md")


def _children(d: Path) -> list[Path]:
    return [c for c in sorted(d.iterdir()) if c.is_dir()]


def lint(repo: Path = ROOT) -> tuple[list[str], list[str]]:
    errors, info = [], []
    for root in _roots(repo):
        if not root.is_dir():
            continue
        for d in sorted(p for p in root.iterdir() if p.is_dir()):
            rel = d.relative_to(repo).as_posix()
            kids = [c for c in _children(d) if _exact_file(c / "spec.md")]
            if not _exact_file(d / "spec.md") and not kids:
                info.append(f"not a spec dir (no spec.md, not checked): {rel}")
                continue
            for r, p in [(rel, d)] + [(c.relative_to(repo).as_posix(), c) for c in kids]:
                if not valid_feature_dir(r):
                    errors.append(f"{r}: directory name does not match the layout")
                    continue
                sr, pr = spec_rel(r), plan_rel(r)
                if not _exact_file(repo / sr):
                    continue  # a parent with sub-features may have no umbrella spec
                ids = spec_ids(r)
                h = _header(( repo / sr).read_text(encoding="utf-8", errors="replace"))
                if h.get("Spec ID") not in ids:
                    errors.append(f"{sr}: 'Spec ID' must be {r.rsplit('/', 1)[-1]}, got {h.get('Spec ID')!r}")
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", h.get("Created", "")):
                    errors.append(f"{sr}: 'Created' must be YYYY-MM-DD")
                if h.get("Status") not in STATUSES:
                    errors.append(f"{sr}: 'Status' must be one of {sorted(STATUSES)}")
                if _exact_file(repo / pr):
                    ph = _header((repo / pr).read_text(encoding="utf-8", errors="replace"))
                    if ph.get("Plan for") not in ids:
                        errors.append(f"{pr}: 'Plan for' must be {r.rsplit('/', 1)[-1]}, got {ph.get('Plan for')!r}")
                    if ph.get("Spec") not in spec_paths(r):
                        errors.append(f"{pr}: 'Spec' must be {sr}, got {ph.get('Spec')!r}")
                    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", ph.get("Created", "")):
                        errors.append(f"{pr}: 'Created' must be YYYY-MM-DD")
                    if ph.get("Status") not in STATUSES:
                        errors.append(f"{pr}: 'Status' must be one of {sorted(STATUSES)}")
    return errors, info


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def doc_key(path: Path, repo: Path) -> tuple[str, str]:
    """(repo-relative key, 'spec'|'plan') of a spec/plan document (new or legacy layout); ValueError for anything else."""
    rel = Path(os.path.realpath(path)).relative_to(Path(os.path.realpath(repo))).as_posix()
    for kind, tail in (("spec", "/spec.md"), ("plan", "/plan.md")):
        if rel.endswith(tail) and valid_feature_dir(rel[: -len(tail)]):
            return rel, kind
    raise ValueError(f"not a spec/plan (<feature-dir>/spec.md or plan.md): {rel}")


def _load(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def record(key: str, payload: dict, approvals: Path = APPROVALS) -> dict:
    """Atomically store an integrity record (approved documents, lock seals) in the store outside the repo."""
    data = _load(approvals)
    data[key] = payload
    approvals.parent.mkdir(parents=True, exist_ok=True)
    tmp = approvals.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, approvals)
    return payload


def lookup(key: str, approvals: Path = APPROVALS) -> dict | None:
    rec = _load(approvals).get(key)
    return rec if isinstance(rec, dict) else None


def approve(doc: Path, repo: Path = ROOT, approvals: Path = APPROVALS) -> str:
    key, kind = doc_key(doc, repo)
    if kind == "plan":
        ok, msg = verify(repo / spec_rel(key.removesuffix("/plan.md")), repo, approvals)
        if not ok:
            raise ValueError(f"a plan can be approved only while its spec is approved and intact: {msg}")
    text = doc.read_text(encoding="utf-8")
    h = _header(text)
    if h.get("Status") != "draft":
        raise ValueError(f"Status must be 'draft' to approve (got {h.get('Status')!r}); a changed approved document needs a new one that supersedes it")
    m = re.search(r"(?ms)^## Open questions\s*\n(.*?)(?=^## |\Z)", text)
    if kind == "spec" and m and re.search(r"(?m)^\s*\d+\.", m[1]):
        raise ValueError("Open questions are not empty: resolve them before approving")
    text = re.sub(r"(?m)^Status:.*$", "Status: approved", text, count=1)
    doc.write_text(text, encoding="utf-8")
    return record(key, {"sha256": _sha(doc), "approved_at": time.strftime("%Y-%m-%d")}, approvals)["sha256"]


def verify(doc: Path, repo: Path = ROOT, approvals: Path = APPROVALS) -> tuple[bool, str]:
    """Fail closed: a missing record, a missing file, an unapproved status or any byte change is NOT ok."""
    try:
        key, _kind = doc_key(doc, repo)
        rec = _load(approvals).get(key)
        if not rec:
            return False, f"no approval record for {key}"
        if not doc.is_file():
            return False, f"{key} is missing (approved document deleted or moved)"
        if not is_locked_text(doc.read_text(encoding="utf-8", errors="replace")):
            return False, f"{key} is not marked approved/implemented"
        if _sha(doc) != rec["sha256"]:
            return False, f"{key} changed after approval (sha256 mismatch): needs explicit re-approval or a superseding document"
        return True, f"{key} matches the approval of {rec.get('approved_at')}"
    except (ValueError, OSError, KeyError) as e:
        return False, str(e)


def migrate_records(mapping: dict[str, str], repo: Path = ROOT, approvals: Path = APPROVALS) -> list[str]:
    """One-off, after `git mv`: re-key approval records OLD->NEW (repo-relative doc paths). Each moved file's sha256 must equal the
    stored one (unchanged bytes), otherwise nothing is written (all-or-nothing, never re-approves)."""
    data = _load(approvals)
    out = {}
    for old, new in mapping.items():
        rec = data.get(old)
        if not isinstance(rec, dict) or "sha256" not in rec:
            raise ValueError(f"no approval record under {old}")
        f = repo / new
        if not f.is_file() or _sha(f) != rec["sha256"]:
            raise ValueError(f"{new}: missing or bytes differ from the sealed {old} (record NOT migrated)")
        if new in data and data[new] != rec:
            raise ValueError(f"{new} already has a different approval record")
        out[old] = new
    for old, new in out.items():
        data[new] = data.pop(old)
    approvals.parent.mkdir(parents=True, exist_ok=True)
    tmp = approvals.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, approvals)
    return [f"{o} -> {n}" for o, n in out.items()]


MAX_ACS = int(os.environ.get("SPEC_MAX_ACS", "12"))  # advisory only; 0 disables. Heuristic: ~2 ACs per task x the planner's "> 6 tasks" multi-agent threshold


def spec_check(text: str, max_acs: int = MAX_ACS) -> tuple[list[str], list[str]]:
    """Deterministic spec checks (no LLM), run before the user approves. Returns (errors, warnings).

    errors   = structural, same rules plan_lint enforces later (no AC ids, a repeated AC id, an AC missing from Verification): exit 1.
    warnings = advisory (duplicate AC text, several `shall`, size above max_acs): never block, never touch approval (`approve` does not call this).
    """
    sec = re.search(r"(?ms)^##\s+Acceptance criteria[^\n]*\n(.*?)(?=^##\s|\Z)", text)
    ver = re.search(r"(?ms)^##\s+Verification[^\n]*\n(.*?)(?=^##\s|\Z)", text)
    acs = re.findall(r"(?m)^\s*[-*]\s*(AC-\d+)\b(.*)$", sec[1] if sec else "")
    errs, warns, seen, ids = [], [], {}, set()
    if not acs:
        errs.append("no `- AC-n` lines under '## Acceptance criteria'")
    for aid, body in acs:
        if aid in ids:
            errs.append(f"{aid} is defined twice")
        ids.add(aid)
        if not ver or not re.search(rf"\b{aid}\b", ver[1]):
            errs.append(f"{aid} is missing from the Verification table")
        key = re.sub(r"\s+", " ", re.sub(r"\(US-[^)]*\)|[:.]", "", body)).strip().lower()
        if key in seen:
            warns.append(f"{aid} duplicates {seen[key]} (same text): merge or drop it")
        seen.setdefault(key, aid)
        if len(re.findall(r"\bshall\b", body)) > 1:
            warns.append(f"{aid} has more than one 'shall': split it or drop the extra clause (one testable behaviour per AC)")
    if max_acs and len(acs) > max_acs:
        warns.append(f"{len(acs)} ACs (> {max_acs}): consider splitting into F###-NN sub-features (one test cycle each)")
    return errs, warns


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    ck = sub.add_parser("check")
    ck.add_argument("feature_dir")
    ck.add_argument("--max-acs", type=int, default=MAX_ACS, help="advisory size threshold (env SPEC_MAX_ACS, default 12, 0 = off)")
    n = sub.add_parser("next")
    n.add_argument("--slug", required=True)
    n.add_argument("--scope", default="root")
    n.add_argument("--parent")
    sub.add_parser("lint")
    a1 = sub.add_parser("approve")
    a1.add_argument("doc")
    a1.add_argument("--by-user", action="store_true", required=True)
    mr = sub.add_parser("migrate-records")
    mr.add_argument("--map", nargs="+", required=True, metavar="OLD=NEW")
    v = sub.add_parser("verify")
    v.add_argument("doc")
    a = ap.parse_args()
    try:
        if a.cmd == "next":
            print(next_dir(ROOT, a.slug, a.scope, a.parent))
        elif a.cmd == "lint":
            errs, info = lint()
            for i in info:
                print("info:", i)
            for e in errs:
                print("ERROR:", e)
            print("specs lint:", "OK" if not errs else f"{len(errs)} error(s)")
            return 1 if errs else 0
        elif a.cmd == "check":
            errs, warns = spec_check((ROOT / spec_rel(a.feature_dir)).read_text(encoding="utf-8"), a.max_acs)
            for x in errs:
                print("ERROR:", x)
            for x in warns:
                print("WARN:", x)
            print(f"specs check: {len(errs)} error(s) (fix before STOP 1), {len(warns)} advisory warning(s) (fix or justify)")
            return 1 if errs else 0
        elif a.cmd == "migrate-records":
            for line in migrate_records(dict(m.split("=", 1) for m in a.map)):
                print("migrated", line)
        elif a.cmd == "approve":
            print("approved, sha256", approve(Path(a.doc).resolve()))
        else:
            ok, msg = verify(Path(a.doc).resolve())
            print(("OK: " if ok else "FAIL: ") + msg)
            return 0 if ok else 1
    except ValueError as e:
        print("ERROR:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
