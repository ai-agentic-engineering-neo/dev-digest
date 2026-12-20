"""Tests for the token-economy mechanisms: specs.spec_check / `specs.py check`, red_check.duplicates, plan_lint notes, session_report by_role."""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
import red_check  # noqa: E402
import session_report  # noqa: E402
import specs  # noqa: E402

SPEC = """## Acceptance criteria (EARS)
- AC-1 (US-1): WHEN x, the API shall y.
- AC-2 (US-1): WHEN x, the API shall y.
- AC-3: the UI shall a and the API shall b.

## Verification
| AC | level |
|---|---|
| AC-1 | unit |
| AC-2 | unit |
| AC-3 | unit |
"""


def test_advisory_warnings_are_not_errors():
    errs, warns = specs.spec_check(SPEC)
    assert errs == []
    text = " ".join(warns)
    assert "AC-2 duplicates AC-1" in text and "AC-3 has more than one 'shall'" in text


def test_structural_problems_are_errors():
    errs, _ = specs.spec_check(SPEC.replace("| AC-3 | unit |\n", "") + "- AC-1 again, the API shall z.\n")
    assert any("AC-3 is missing from the Verification" in e for e in errs)
    errs, _ = specs.spec_check("## Acceptance criteria\n- AC-1: a.\n- AC-1: b.\n\n## Verification\nAC-1\n")
    assert any("AC-1 is defined twice" in e for e in errs)
    assert specs.spec_check("# empty")[0]


def test_size_threshold_is_configurable_and_advisory():
    ac = "## Acceptance criteria\n" + "".join(f"- AC-{i}: shall do {i}.\n" for i in range(1, 14))
    ver = "\n## Verification\n" + " ".join(f"AC-{i}" for i in range(1, 14)) + "\n"
    errs, warns = specs.spec_check(ac + ver)
    assert not errs and any("13 ACs (> 12)" in w for w in warns)
    assert not any("consider splitting" in w for w in specs.spec_check(ac + ver, max_acs=20)[1])
    assert not any("consider splitting" in w for w in specs.spec_check(ac + ver, max_acs=0)[1])


def test_cli_exit_code_follows_errors_only(tmp_path, monkeypatch):
    d = tmp_path / "specs" / "demo"
    d.mkdir(parents=True)
    (d / "spec.md").write_text(SPEC)  # warnings only
    monkeypatch.setattr(specs, "ROOT", tmp_path)
    monkeypatch.setattr(sys, "argv", ["specs.py", "check", "specs/demo"])
    assert specs.main() == 0
    (d / "spec.md").write_text(SPEC.replace("| AC-3 | unit |\n", ""))
    assert specs.main() == 1


def test_duplicate_test_names_are_reported_across_files():
    items = [{"file": "a.test.ts", "test": "AC-1 does x"}, {"file": "b.test.ts", "test": "ac-1  does x"}, {"file": "b.test.ts", "test": "<suite>"}]
    assert len(red_check.duplicates(items)) == 1


def test_by_role_keeps_input_output_and_cache_apart():
    raw = {"turns": 2, "tool_calls": 1, "input_tokens": 10, "output_tokens": 20, "cache_creation_input_tokens": 30, "cache_read_input_tokens": 1000}
    est = {"usd": 0.5}
    agents = [{"subagent_type": "x", "raw": raw, "new_tokens": 60, "estimate": est}, {"subagent_type": "x", "raw": raw, "new_tokens": 60, "estimate": None}]
    o = session_report.by_role(agents)["x"]
    assert (o["input_tokens"], o["output_tokens"], o["cache_creation_input_tokens"], o["cache_read_input_tokens"]) == (20, 40, 60, 2000)
    assert o["new_tokens"] == 120 and o["usd"] == 0.5  # cache read is not part of "new"
