"""Tests for scripts/agent/plan_lint.py and acceptance.name_pattern."""
import re
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / ".claude" / "skills" / "pr-self-review" / "scripts"))
import acceptance  # noqa: E402
import plan_lint as pl  # noqa: E402
import specs  # noqa: E402

FD = "specs/demo"
SPEC = """# Spec: demo
Spec ID: demo
Parent: none
Created: 2026-12-07
Status: draft
Supersedes: none

## Acceptance criteria (EARS)
- AC-1 WHEN x, the API shall y.
- AC-2 WHEN z, the UI shall w.

## Verification
| AC | level | where |
|---|---|---|
| AC-1 | unit | server |
| AC-2 | unit | client |

## Open questions
n/a
"""
PLAN = """# Plan: demo
Plan for: demo
Spec: specs/demo/spec.md
Created: 2026-12-07
Status: draft
Mode: standard
Execution: single-agent — criteria not met

## Locked acceptance tests (standard)
| Test file (NEW) | Covers (AC ids) | Lane | Needs stubs from |
|---|---|---|---|
| `server/test/a.test.ts` | AC-1 | unit | T1 |

## Tasks
### T1 — foundation
- **Track:** backend · **Wave:** 0 · **Depends on:** —
- **Covers:** —
- **Files owned:** create: `server/src/vendor/shared/x.ts`, `client/src/vendor/shared/x.ts`
- **Acceptance (typed):**
  - [T1.A1] cmd: typecheck server

### T2 — api
- **Track:** backend · **Wave:** 1 · **Depends on:** T1
- **Covers:** AC-1
- **Files owned:** create: `server/src/a.ts` · modify: `server/src/old.ts` · unit tests (free): `server/test/a-unit.test.ts`
- **Acceptance (typed):**
  - [T2.A1] cmd: typecheck server
  - [T2.A2] test: `server/test/a.test.ts` :: "AC-1"

### T3 — ui
- **Track:** ui · **Wave:** 1 · **Depends on:** T1
- **Covers:** AC-2
- **Files owned:** create: `client/src/b.tsx`
- **Acceptance (typed):**
  - [T3.A1] test: `client/src/b.test.tsx` :: "AC-2"
"""


@pytest.fixture()
def r(tmp_path):
    repo, appr = tmp_path / "repo", tmp_path / "approvals.json"
    (repo / FD / "spec").mkdir(parents=True)
    (repo / FD / "plan").mkdir(parents=True)
    (repo / "server/src").mkdir(parents=True)
    (repo / "server/src/old.ts").write_text("x")
    (repo / FD / "spec.md").write_text(SPEC)
    (repo / FD / "plan.md").write_text(PLAN)
    specs.approve(repo / FD / "spec.md", repo, appr)
    return {"repo": repo, "appr": appr}


def run(r, plan=None, spec=None):
    if plan is not None:
        (r["repo"] / FD / "plan.md").write_text(plan)
    if spec is not None:
        (r["repo"] / FD / "spec.md").write_text(spec)
    return pl.lint(FD, r["repo"], r["appr"])[0]


def has(errs, text):
    return any(text in e for e in errs)


def test_a_consistent_plan_passes(r):
    assert run(r) == []


def test_unapproved_or_tampered_spec_fails_closed(r):
    errs = run(r, spec=SPEC + "\nextra\n")
    assert has(errs, "not approved and intact")
    r["appr"].unlink()
    assert has(run(r), "no approval record")


def test_missing_plan_fails(r):
    (r["repo"] / FD / "plan.md").unlink()
    assert has(pl.lint(FD, r["repo"], r["appr"])[0], "missing")


def test_uncovered_ac_and_unknown_ac(r):
    assert has(run(r, PLAN.replace("- **Covers:** AC-2", "- **Covers:** AC-9")), "AC-2: covered by no task")
    assert has(run(r, PLAN.replace("- **Covers:** AC-2", "- **Covers:** AC-9")), "does not define")
    assert has(run(r, PLAN.replace("- **Covers:** AC-2", "- **Covers:** F009/AC-2")), "unknown id")


def test_ac_without_test_and_task_without_ac(r):
    assert has(run(r, PLAN.replace('test: `client/src/b.test.tsx` :: "AC-2"', "semantic: it works (risk: normal)")), "AC-2: no test")
    assert has(run(r, PLAN.replace("- **Covers:** AC-2", "- **Covers:** —")), "covers no AC")


def test_cmd_must_be_in_the_runner_catalog_and_acceptance_required(r):
    assert has(run(r, PLAN.replace("[T1.A1] cmd: typecheck server", "[T1.A1] cmd: rm -rf /")), "not in the runner catalog")
    assert has(run(r, PLAN.replace("- **Acceptance (typed):**\n  - [T3.A1] test: `client/src/b.test.tsx` :: \"AC-2\"", "")), "no typed Acceptance")


def test_locked_test_must_not_be_owned(r):
    assert has(run(r, PLAN.replace("unit tests (free): `server/test/a-unit.test.ts`", "unit tests (free): `server/test/a.test.ts`")), "locked test")


def test_paths_exist_or_are_new(r):
    assert has(run(r, PLAN.replace("modify: `server/src/old.ts`", "modify: `server/src/nope.ts`")), "does not exist")
    assert has(run(r, PLAN.replace("create: `server/src/a.ts`", "create: `server/src/old.ts`")), "already exists")


def test_contract_files_only_in_wave_0(r):
    assert has(run(r, PLAN.replace("create: `client/src/b.tsx`", "create: `client/src/vendor/shared/y.ts`")), "outside Wave 0")


def test_multi_agent_wave_conflicts_and_dependencies(r):
    multi = PLAN.replace("single-agent — criteria not met", "multi-agent — a, b, c")
    assert run(r, multi) == []
    clash = multi.replace("create: `client/src/b.tsx`", "create: `server/src/a.ts`")
    assert has(run(r, clash), "owned by T2 in the same wave")
    assert has(run(r, multi.replace("**Depends on:** T1\n- **Covers:** AC-2", "**Depends on:** T2\n- **Covers:** AC-2")), "not in an earlier wave")
    assert has(run(r, multi.replace("**Depends on:** T1\n- **Covers:** AC-2", "**Depends on:** T7\n- **Covers:** AC-2")), "unknown T7")


def test_spec_ac_must_be_in_its_verification_table(r):
    assert has(run(r, spec=SPEC.replace("| AC-2 | unit | client |\n", "")), "not in the spec's Verification")


def test_arch_plan_review_note(r):
    errs, notes = pl.lint(FD, r["repo"], r["appr"])
    assert notes == []
    (r["repo"] / FD / "plan.md").write_text(PLAN.replace("Mode: standard", "Mode: standard\nArch plan review: required — contracts"))
    assert any("architecture-reviewer" in n for n in pl.lint(FD, r["repo"], r["appr"])[1])


# ------------------------------------------------------------------ acceptance.name_pattern
@pytest.mark.parametrize("name,text,expect", [("AC-3", "AC-3 returns 422", True), ("AC-3", "AC-30 returns 422", False),
                                              ("F001-01/AC-3", "F001-01/AC-3 x", True), ("does it [work]?", "does it [work]?", True),
                                              ("a.b", "axb", False)])
def test_name_pattern_is_literal_and_word_bounded(name, text, expect):
    assert bool(re.search(acceptance.name_pattern(name), text)) is expect


def test_parse_tasks_ignores_prose_in_parentheses_and_allows_modify_of_earlier_create():
    plan = PLAN.split("## Tasks")[0] + """## Tasks
### T1 — stub
- **Wave:** 0
- **Files owned:** create: `server/src/new_mod.ts` · modify: `server/src/index.ts` (one line `export { x } from './new_mod.js';` after `groundFindings`)
### T2 — impl
- **Wave:** 1
- **Files owned:** modify: `server/src/new_mod.ts`
"""
    tasks = pl.parse_tasks(plan)
    assert tasks[0]["files"]["modify"] == ["server/src/index.ts"]
    assert pl.created_earlier(tasks, tasks[1]) == {"server/src/new_mod.ts"}
    assert pl.created_earlier(tasks, tasks[0]) == set()


def test_stub_state_grep_is_rejected_but_expect_zero_is_fine(r):
    bad = PLAN.replace("[T1.A1] cmd: typecheck server", "[T1.A1] grep: `NOT_IMPLEMENTED` in `server/src/**` expect =1")
    ok = PLAN.replace("[T1.A1] cmd: typecheck server", "[T1.A1] grep: `NOT_IMPLEMENTED` in `server/src/**` expect 0")
    assert has(run(r, bad), "Wave 0 stub body")
    assert not has(run(r, ok), "Wave 0 stub body")


def test_whole_lane_cmd_is_a_note_not_an_error(r):
    plan = PLAN.replace("[T2.A1] cmd: typecheck server", "[T2.A1] cmd: unit")
    (r["repo"] / FD / "plan.md").write_text(plan)
    errs, notes = pl.lint(FD, r["repo"], r["appr"])
    assert errs == [] and any("runs the whole lane" in n for n in notes)
    wave0 = PLAN.replace("[T1.A1] cmd: typecheck server", "[T1.A1] cmd: unit")
    (r["repo"] / FD / "plan.md").write_text(wave0)
    assert not any("whole lane" in n for n in pl.lint(FD, r["repo"], r["appr"])[1])

