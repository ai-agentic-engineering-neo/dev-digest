"""Shared check core: ONE definition of the deterministic checks, used by both the agent verification
runner (scripts/agent/verify.py) and pr-self-review (.claude/skills/pr-self-review/scripts/run_checks.py).

Commands mirror the package scripts but call the local binaries directly (no package-manager indirection).
Everything runs with the toolchain resolved by the environment preflight (envcheck.py); when that preflight
fails, callers must not report PASS.
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import envcheck  # noqa: E402

PACKAGES = ("server", "client", "reviewer-core")
# Errors in these generated, git-ignored paths are reported as noise, never counted as a code failure.
TSC_NOISE_GLOBS = (".next/",)
TS_ERROR_RX = re.compile(r"^(?P<file>[^\s(][^(]*)\((?P<line>\d+),(?P<col>\d+)\): error (?P<code>TS\d+): (?P<msg>.*)$")

CHECK_IDS = ("contracts", "typecheck", "unit", "lint", "integration")


def preflight() -> dict:
    return envcheck.resolve()


def subprocess_env(res: dict | None = None) -> dict:
    return envcheck.subprocess_env(res)


def _bin(pkg_dir: Path, name: str) -> str | None:
    p = pkg_dir / "node_modules" / ".bin" / name
    return str(p) if p.exists() else None


def command(check: str, pkg: str | None, root: Path) -> tuple[list[str], Path] | None:
    """(argv, cwd) for a check, or None when it does not apply / its binary is missing."""
    if check == "contracts":
        script = root / "scripts" / "check-contracts.sh"
        return (["bash", str(script)], root) if script.is_file() else None
    if pkg not in PACKAGES:
        return None
    d = root / pkg
    if check == "typecheck":
        tsc = _bin(d, "tsc")
        return ([tsc, "--noEmit", "-p", "tsconfig.json", "--pretty", "false"], d) if tsc and (d / "tsconfig.json").is_file() else None
    if check in ("unit", "integration"):
        vt = _bin(d, "vitest")
        if not vt:
            return None
        if pkg == "server":
            return ([vt, "run", "--exclude", "**/*.it.test.ts"], d) if check == "unit" else ([vt, "run", ".it.test"], d)
        if check == "integration":
            return None
        return ([vt, "run", "--passWithNoTests"] if pkg == "reviewer-core" else [vt, "run"], d)
    if check == "lint":
        es = _bin(d, "eslint")
        return ([es, "."], d) if es and pkg == "client" and (d / "eslint.config.mjs").is_file() else None
    return None


def run(argv: list[str], cwd: Path, env: dict, timeout: int = 900) -> dict:
    t0 = time.time()
    try:
        r = subprocess.run(argv, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
        return {"exit": r.returncode, "output": (r.stdout or "") + (r.stderr or ""), "timed_out": False,
                "duration_s": round(time.time() - t0, 1)}
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or b"")
        return {"exit": None, "output": out.decode(errors="replace") if isinstance(out, bytes) else str(out),
                "timed_out": True, "duration_s": round(time.time() - t0, 1)}
    except OSError as e:
        return {"exit": None, "output": str(e), "timed_out": False, "duration_s": round(time.time() - t0, 1), "oserror": True}


def tsc_errors(output: str, pkg_dir: Path, root: Path) -> list[dict]:
    out = []
    for line in output.splitlines():
        m = TS_ERROR_RX.match(line.strip())
        if not m:
            continue
        p = (pkg_dir / m["file"]).resolve()
        rel = p.relative_to(root.resolve()).as_posix() if p.is_relative_to(root.resolve()) else m["file"]
        out.append({"file": rel, "line": int(m["line"]), "code": m["code"], "msg": m["msg"],
                    "noise": any(g in rel for g in TSC_NOISE_GLOBS)})
    return out


def vitest_summary(output: str) -> dict:
    s = {}
    for key, rx in (("tests_passed", r"Tests\s+(?:\d+ failed \| )?(\d+) passed"), ("tests_failed", r"Tests\s+(\d+) failed"),
                    ("files_passed", r"Test Files\s+(?:\d+ failed \| )?(\d+) passed")):
        m = re.search(rx, output)
        if m:
            s[key] = int(m.group(1))
    return s


def affected_packages(paths: list[str]) -> list[str]:
    """Which packages' checks a change can affect (AGENTS.md: reviewer-core is consumed as TS source by server;
    contracts live in two copies)."""
    pk: set[str] = set()
    for p in paths:
        if p.startswith("server/src/vendor/shared/"):
            pk.update(("server", "reviewer-core"))
        elif p.startswith("client/src/vendor/shared/"):
            pk.add("client")
        elif p.startswith("reviewer-core/"):
            pk.update(("reviewer-core", "server"))
        elif p.startswith("server/"):
            pk.add("server")
        elif p.startswith("client/"):
            pk.add("client")
    return sorted(pk)


def contracts_relevant(paths: list[str]) -> bool:
    return any("/src/vendor/shared/" in p for p in paths)
