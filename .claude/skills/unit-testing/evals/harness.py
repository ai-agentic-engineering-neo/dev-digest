#!/usr/bin/env python3
"""Eval harness for the unit-testing skill.

  python3 harness.py prepare <iteration-dir>   # outputs/ dirs with fixtures + eval_metadata.json
  python3 harness.py grade   <iteration-dir>   # grading.json per run (regex graders + haiku llm judge)
  python3 harness.py timing  <run-dir> <total_tokens> <duration_ms>   # timing.json from a task notification

Graders follow the `claude plugin eval` format, so both ways of running grade the same:
- `type: regex` — graded here with the same pattern, target, match and flags the CLI uses.
- `type: llm`   — judged by `claude -p --model haiku`, one PASS/FAIL vote, like the CLI default judge.
  The judge sees the run's test files (plus a fresh vitest run for `tests-pass`). Verdicts are kept on
  rerun; delete grading.json to rejudge.
The assertion text is the `# ...` comment line in a regex grader's frontmatter, or an llm grader's body.
"""
import json
import re
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
import sys
from pathlib import Path

EVALS = Path(__file__).resolve().parent
REPO = EVALS.parents[3]
NODE_MODULES = REPO / "reviewer-core" / "node_modules"  # any package with vitest installed works
CONFIGS = ["with_skill", "without_skill"]
JUDGE_MODEL = "haiku"  # same as CI: claude plugin eval --judge-model haiku
JUDGE_VOTES = 3  # majority of N one-word votes; a single haiku vote flips on the same input
JUDGE_CONCURRENCY = 8  # parallel claude -p judge calls; they share one rate limit
FRONTMATTER = re.compile(r"^---\n(.*?)\n---\n(.*)$", re.S)
PY_FLAGS = {"i": re.I, "m": re.M, "s": re.S}  # JS flags g/d/u/v/y don't change a single search


def cases():
    return sorted(p for p in EVALS.iterdir() if (p / "prompt.md").exists())


def prompt_body(case: Path) -> str:
    return FRONTMATTER.match((case / "prompt.md").read_text()).group(2).strip()


def graders(case: Path):
    """Yield (id, meta, text, body). Frontmatter is flat `key: value` lines plus one `# description`."""
    for g in sorted((case / "graders").glob("*.md")):
        head, body = FRONTMATTER.match(g.read_text()).groups()
        meta, note = {}, ""
        for line in head.splitlines():
            if line.startswith("#"):
                note = line.lstrip("# ").strip()
            elif ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        body = body.strip()
        yield re.sub(r"^\d+-", "", g.stem), meta, (note or body), body


def prepare(it: Path):
    for case in cases():
        d = it / case.name
        for cfg in CONFIGS:
            out = d / cfg / "outputs"
            out.mkdir(parents=True, exist_ok=True)
            shutil.copytree(case / "files", out, dirs_exist_ok=True)
            link = out / "node_modules"
            if not link.exists():
                link.symlink_to(NODE_MODULES)
        meta = {"eval_name": case.name, "prompt": prompt_body(case),
                "assertions": [t for _, _, t, _ in graders(case)]}
        (d / "eval_metadata.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
        print(f"prepared {d}")


def grade_regex(meta, pattern, out: Path):
    target = meta.get("target", "last_message")
    m = re.fullmatch(r"\{\s*source:\s*file,\s*path:\s*([^}]+?)\s*\}", target)
    if not m:  # shortcut: trace/last_message/files targets need the run transcript; add when a case uses them
        return None, f"MANUAL (regex target {target} needs the transcript)"
    path = out / m.group(1)
    if not path.exists():
        return False, f"[regex] {m.group(1)} not found"
    flags = 0
    for f in meta.get("flags", ""):
        flags |= PY_FLAGS.get(f, 0)
    hits = [h.group(0) for h in re.finditer(pattern, path.read_text(), flags)]
    match = meta.get("match", "contains")
    lines = lambda: sorted({path.read_text()[: path.read_text().find(h)].count("\n") + 1 for h in hits})
    if match == "contains":
        return bool(hits), f"[regex] {len(hits)} match(es)"
    if match == "not_contains":
        return not hits, f"[regex] {len(hits)} forbidden match(es)" + (f" near lines {lines()[:8]}" if hits else "")
    n = int(match.split(":")[1])
    return len(hits) == n, f"[regex] {len(hits)} match(es), expected {n}"


def vitest_output(out: Path) -> str:
    r = subprocess.run([str(NODE_MODULES / ".bin" / "vitest"), "run"], cwd=out,
                       capture_output=True, text=True, timeout=300)
    return f"exit code {r.returncode}\n{(r.stdout + r.stderr)[-3000:]}"


def judge(criteria: str, out: Path, cid: str):
    """LLM judge on JUDGE_MODEL, one vote, PASS/FAIL — the same shape `claude plugin eval` uses.

    shortcut: the CLI judge reads the run trace; locally we show it the test files (and, for
    tests-pass, a fresh vitest run) because subagent transcripts are not saved. Upgrade if a
    criterion needs the trace itself.
    """
    material = "\n\n".join(f"=== {p.name} ===\n{p.read_text()}" for p in sorted(out.glob("*.ts")))
    if cid == "tests-pass":
        material += f"\n\n=== last vitest run (just executed) ===\n{vitest_output(out)}"
    prompt = ("You are grading the output of a coding agent against a criterion.\n\n"
              f"Criterion: {criteria}\n\nAgent output:\n{material}\n\n"
              "Respond with exactly one word: PASS or FAIL.")
    votes = []
    for _ in range(JUDGE_VOTES):
        r = subprocess.run(["claude", "-p", "--model", JUDGE_MODEL, "--tools", "", "--no-session-persistence"],
                           input=prompt, capture_output=True, text=True, timeout=300)
        reply = r.stdout.strip()
        votes.append(bool(re.search(r"\bPASS\b", reply, re.I)) and not re.search(r"\bFAIL\b", reply, re.I))
    passed = sum(votes) > len(votes) / 2
    return passed, f"[{JUDGE_MODEL} judge] votes: {' '.join('PASS' if v else 'FAIL' for v in votes)}"


def grade_one(case: Path, run: Path, pool):
    out = run / "outputs"
    prev = {}
    if (run / "grading.json").exists():  # keep llm verdicts already filled in
        prev = {e["text"]: e for e in json.loads((run / "grading.json").read_text())["expectations"]}
    jobs = []
    for cid, meta, text, body in graders(case):
        kind = meta.get("type")
        if kind == "regex":
            jobs.append((text, kind, grade_regex(meta, body, out)))
        elif text in prev and prev[text]["evidence"].startswith(f"[{JUDGE_MODEL} judge]"):
            jobs.append((text, kind, (prev[text]["passed"], prev[text]["evidence"])))  # delete grading.json to rejudge
        else:
            jobs.append((text, kind, pool.submit(judge, body, out, cid)))
    exps = [{"text": t, "passed": r.result()[0] if hasattr(r, "result") else r[0],
             "evidence": r.result()[1] if hasattr(r, "result") else r[1], "type": k} for t, k, r in jobs]
    passed = sum(e["passed"] for e in exps)
    summary = {"passed": passed, "failed": len(exps) - passed, "total": len(exps),
               "pass_rate": round(passed / len(exps), 2) if exps else 0}
    (run / "grading.json").write_text(json.dumps({"expectations": exps, "summary": summary}, indent=2, ensure_ascii=False))
    return f"{case.name}/{run.name}: {passed}/{len(exps)}"


def grade(it: Path):
    runs = [(c, it / c.name / cfg) for c in cases() for cfg in CONFIGS if (it / c.name / cfg / "outputs").exists()]
    # judge calls are I/O-bound subprocesses: run every llm grader of every run at once
    with ThreadPoolExecutor(max_workers=JUDGE_CONCURRENCY) as judges, ThreadPoolExecutor(max_workers=len(runs) or 1) as runners:
        for line in runners.map(lambda cr: grade_one(*cr, judges), runs):
            print(line)


def timing(run: Path, tokens: str, ms: str):
    (run / "timing.json").write_text(json.dumps(
        {"total_tokens": int(tokens), "duration_ms": int(ms), "total_duration_seconds": round(int(ms) / 1000, 1)}))


if __name__ == "__main__":
    cmd, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 2 else (None, [])
    if cmd in ("prepare", "grade") and len(args) == 1:
        {"prepare": prepare, "grade": grade}[cmd](Path(args[0]).resolve())
    elif cmd == "timing" and len(args) == 3:
        timing(Path(args[0]).resolve(), args[1], args[2])
    else:
        sys.exit(__doc__)
