"""Scenario tests for scripts/agent/guard_agent_writes.py (run: python3 -m pytest scripts/agent/tests -q)."""
import json
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import guard_agent_writes as g  # noqa: E402

NO_EXEC = lambda: []  # noqa: E731  (git config without exec-capable drivers)


@pytest.fixture()
def env(tmp_path):
    home = tmp_path / "home"
    run = home / ".claude" / "plans" / "feat" / "runs" / "20261130-000000-abcd"
    for t in ("planner", "architecture-reviewer", "plan-verifier"):
        (run / "artifacts" / t / "agentAAAA1111").mkdir(parents=True)
    (run / "artifacts" / "plan-verifier" / "agentBBBB2222").mkdir(parents=True)
    (home / ".claude" / "agent-runs").mkdir(parents=True)
    (home / ".claude" / "agent-runs" / "CURRENT.json").write_text(json.dumps({"run_dir": str(run)}))
    (home / ".claude" / "plans" / "feat-plan.md").write_text("approved plan")
    (tmp_path / "outside").mkdir()
    return {"home": home, "run": run, "tmp": tmp_path}


def W(agent, path, agent_id="agentAAAA1111", tool="Write"):
    return {"agent_type": agent, "agent_id": agent_id, "tool_name": tool, "tool_input": {"file_path": str(path)}}


def B(cmd, agent="researcher"):
    return {"agent_type": agent, "agent_id": "agentRRRR9999", "tool_name": "Bash", "tool_input": {"command": cmd}}


def verdict(p, home, surface=NO_EXEC):
    return g.decide(p, home, surface)[0]


# ------------------------------------------------------------------ writes: allowed
def test_main_session_unrestricted(env):
    assert verdict({"tool_name": "Write", "tool_input": {"file_path": "/etc/x"}}, env["home"]) == "allow"
    assert verdict({"tool_name": "Bash", "tool_input": {"command": "rm -rf x"}}, env["home"]) == "allow"


def test_unguarded_agents_untouched(env):
    assert verdict(W("implementer-backend", "/etc/x"), env["home"]) == "allow"


@pytest.mark.parametrize("agent", ["planner", "architecture-reviewer", "plan-verifier"])
def test_write_inside_own_dir_allowed(env, agent):
    p = env["run"] / "artifacts" / agent / "agentAAAA1111" / "plan.md"
    assert verdict(W(agent, p), env["home"]) == "allow"
    sub = env["run"] / "artifacts" / agent / "agentAAAA1111" / "sub" / "checkpoint.json"
    assert verdict(W(agent, sub), env["home"]) == "allow"


# ------------------------------------------------------------------ writes: denied
def _own(env, name="r.md", agent="planner"):
    return env["run"] / "artifacts" / agent / "agentAAAA1111" / name


def test_source_code_denied(env):
    assert verdict(W("planner", "/Users/olena/Desktop/AI/dev-digest/server/src/app.ts"), env["home"]) == "deny"


def test_agent_config_denied(env):
    assert verdict(W("planner", "/Users/olena/Desktop/AI/dev-digest/.claude/agents/planner.md"), env["home"]) == "deny"
    assert verdict(W("planner", "/Users/olena/Desktop/AI/dev-digest/.claude/settings.json"), env["home"]) == "deny"


def test_approved_plan_denied(env):
    assert verdict(W("planner", env["home"] / ".claude" / "plans" / "feat-plan.md"), env["home"]) == "deny"


def test_run_files_denied(env):
    for name in ("brief.md", "manifest.jsonl", "env.json"):
        assert verdict(W("planner", env["run"] / name), env["home"]) == "deny"


def test_other_agent_types_artifacts_denied(env):
    assert verdict(W("planner", env["run"] / "artifacts" / "architecture-reviewer" / "agentAAAA1111" / "x.md"), env["home"]) == "deny"


def test_other_agent_id_same_type_denied(env):
    p = env["run"] / "artifacts" / "plan-verifier" / "agentBBBB2222" / "x.md"
    assert verdict(W("plan-verifier", p, agent_id="agentAAAA1111"), env["home"]) == "deny"


def test_traversal_denied(env):
    assert verdict(W("planner", str(_own(env)) + "/../../../../brief.md"), env["home"]) == "deny"
    assert verdict(W("planner", str(env["run"] / "artifacts" / "planner" / "agentAAAA1111" / ".." / ".." / ".." / "brief.md")), env["home"]) == "deny"


def test_dotdot_that_stays_inside_is_fine(env):
    p = str(env["run"] / "artifacts" / "planner" / "agentAAAA1111" / "sub" / ".." / "ok.md")
    assert verdict(W("planner", p), env["home"]) == "allow"


def test_symlinked_subdir_denied(env):
    d = env["run"] / "artifacts" / "planner" / "agentAAAA1111"
    os.symlink(env["tmp"] / "outside", d / "escape")
    assert verdict(W("planner", d / "escape" / "x.md"), env["home"]) == "deny"


def test_symlink_then_dotdot_trick_denied(env):
    d = env["run"] / "artifacts" / "planner" / "agentAAAA1111"
    os.symlink(env["tmp"] / "outside", d / "escape")
    # lexically inside, but the OS resolves 'escape/..' to the parent of the symlink TARGET
    assert verdict(W("planner", str(d / "escape" / ".." / "x.md")), env["home"]) == "deny"


def test_symlinked_file_denied(env):
    d = env["run"] / "artifacts" / "planner" / "agentAAAA1111"
    os.symlink(env["tmp"] / "outside" / "t.md", d / "link.md")
    assert verdict(W("planner", d / "link.md"), env["home"]) == "deny"


def test_artifact_dir_itself_symlinked_denied(env):
    d = env["run"] / "artifacts" / "planner" / "agentCCCC3333"
    os.symlink(env["tmp"] / "outside", d)
    assert verdict(W("planner", d / "x.md", agent_id="agentCCCC3333"), env["home"]) == "deny"


@pytest.mark.parametrize("name", ["x.py", "x.sh", "x.ts", "x", "x.md.exe"])
def test_extensions_denied(env, name):
    assert verdict(W("planner", _own(env, name)), env["home"]) == "deny"


def test_relative_and_odd_paths_denied(env):
    assert verdict({"agent_type": "planner", "agent_id": "agentAAAA1111", "tool_name": "Write", "tool_input": {"file_path": "plan.md"}}, env["home"]) == "deny"
    assert verdict({"agent_type": "planner", "agent_id": "agentAAAA1111", "tool_name": "Write", "tool_input": {}}, env["home"]) == "deny"
    assert verdict({"agent_type": "planner", "agent_id": "agentAAAA1111", "tool_name": "Write", "tool_input": {"file_path": "/a\x00b.md"}}, env["home"]) == "deny"
    assert verdict(W("planner", env["run"] / "artifacts" / "planner" / "agentAAAA1111"), env["home"]) == "deny"


def test_bad_agent_id_denied(env):
    assert verdict(W("planner", _own(env), agent_id="../../x"), env["home"]) == "deny"
    assert verdict({"agent_type": "planner", "tool_name": "Write", "tool_input": {"file_path": str(_own(env))}}, env["home"]) == "deny"


def test_fail_closed_without_run_pointer(env):
    (env["home"] / ".claude" / "agent-runs" / "CURRENT.json").unlink()
    assert verdict(W("planner", _own(env)), env["home"]) == "deny"


def test_tampered_pointer_outside_plans_denied(env):
    evil = env["tmp"] / "evilrun"
    (evil / "artifacts" / "planner" / "agentAAAA1111").mkdir(parents=True)
    (env["home"] / ".claude" / "agent-runs" / "CURRENT.json").write_text(json.dumps({"run_dir": str(evil)}))
    assert verdict(W("planner", evil / "artifacts" / "planner" / "agentAAAA1111" / "x.md"), env["home"]) == "deny"


def test_other_file_tools_denied(env):
    for tool in ("Edit", "MultiEdit", "NotebookEdit"):
        for agent in ("planner", "architecture-reviewer", "plan-verifier", "researcher"):
            assert verdict(W(agent, _own(env), tool=tool), env["home"]) == "deny"


@pytest.mark.parametrize("agent", ["planner", "architecture-reviewer", "plan-verifier"])
def test_writers_have_no_bash(env, agent):
    assert verdict(B("git log -1", agent=agent), env["home"]) == "deny"


def test_researcher_cannot_write(env):
    assert verdict(W("researcher", _own(env, agent="researcher")), env["home"]) == "deny"


# ------------------------------------------------------------------ researcher bash
@pytest.mark.parametrize("cmd", [
    "git log --oneline -n 20", "git show HEAD~1:server/src/app.ts", "git blame -L 1,40 server/src/app.ts",
    "git diff HEAD~3 HEAD --stat", "git ls-files -m -o --exclude-standard", "git cat-file -p HEAD:README.md",
    "git log --grep='fix: a (b)' -n 5", "git branch", "git tag", "git branch --list", "git branch -a", "git tag --list", "git rev-parse HEAD",
    "rg -n 'workspaceId' server/src", "grep -rn foo server/src", "ls -la server", "wc -l README.md", "head -n 5 README.md",
])
def test_researcher_allowed(env, cmd):
    assert verdict(B(cmd), env["home"]) == "allow", cmd


@pytest.mark.parametrize("cmd", [
    "git log | head", "git log > out.txt", "git log >> out.txt", "git log; rm -rf x", "git log && rm x", "git log & rm x",
    "echo hi > f", "cat a > b", "git log $(whoami)", "git log `id`", "git log ${HOME}", "git log\nrm x",
    "FOO=1 git log", "git -c core.pager=x log", "git -C /tmp log", "git config user.name x", "git push", "git commit -m x",
    "git checkout main", "git reset --hard", "git clean -fdx", "git stash", "git status", "git fetch", "git apply p.diff",
    "git branch newbranch", "git branch -v newbranch", "git branch -vv x", "git branch --verbose x", "git branch --list -dr origin/x",
    "git branch -a -dr x", "git branch --list --del x", "git branch --list --set-upstream-to=origin/x", "git branch -l -fd x",
    "git branch --list -- x", "git branch --list=x -m y", "git tag -l -d v1", "git tag -ld v1", "git tag --list --del v1",
    "git branch -n5", "git tag v1 HEAD", "git tag -a v1 -m x", "git tag --force v1", "git tag --contains=HEAD -fa v1", "git branch -D x", "git branch -m a b", "git tag v1", "git tag -d v1",
    "git diff --output=f.txt", "git log --output=f", "git show --textconv HEAD:x", "git cat-file --filters HEAD:x",
    "git diff --ext-diff", "git grep -O less foo", "git log --paginate",
    "rg --pre 'sh -c x' foo", "rg --pre=cmd foo", "rg -z foo", "rg --search-zip foo", "rg --hostname-bin=x foo",
    "sed -i s/a/b/ f", "python3 -c 'open(1)'", "node -e x", "bash -c 'rm x'", "sh -c x", "cp a b", "mv a b", "rm a", "tee f",
    "find . -delete", "awk '{print}' f", "curl http://x", "tail -f x | cat", "ls (x)", "cat <(ls)", "git log \\\n x", "2>&1 git log",
    "", "   ",
])
def test_researcher_denied(env, cmd):
    assert verdict(B(cmd), env["home"]) == "deny", repr(cmd)


@pytest.mark.parametrize("cmd", [
    "git branch -v", "git branch -vv", "git branch -r", "git branch --list 'feat/*'", "git branch -a --contains HEAD",
    "git branch --merged=main", "git branch --show-current", "git tag -n", "git tag -n v1", "git tag -l 'v1.*'",
    "git tag --contains HEAD", "git tag --points-at=HEAD", "git tag --list --no-column",
])
def test_researcher_branch_tag_listing_variants_allowed(env, cmd):
    assert verdict(B(cmd), env["home"]) == "allow", cmd


def test_researcher_git_disabled_when_exec_drivers_configured(env):
    assert verdict(B("git log -1"), env["home"], surface=lambda: ["diff.x.textconv"]) == "deny"
    assert verdict(B("rg foo"), env["home"], surface=lambda: ["diff.x.textconv"]) == "allow"  # not a git command


def test_researcher_git_denied_when_config_unreadable(env):
    def boom():
        raise RuntimeError("no git")
    assert verdict(B("git log -1"), env["home"], surface=boom) == "deny"


def test_exec_config_regex():
    for l in ("diff.external=x", "diff.foo.textconv=cat", "filter.lfs.clean=git-lfs", "core.fsmonitor=true"):
        assert g.GIT_EXEC_CONFIG.match(l), l
    for l in ("user.name=x", "core.editor=vim", "alias.co=checkout"):
        assert not g.GIT_EXEC_CONFIG.match(l), l


# ------------------------------------------------------------------ SubagentStart + main()
def test_subagent_start_creates_dir_and_reports_path(env):
    out = g.subagent_start({"agent_type": "plan-verifier", "agent_id": "agentCCCC3333"}, env["home"])
    d = env["run"] / "artifacts" / "plan-verifier" / "agentCCCC3333"
    assert d.is_dir() and str(d) in out["hookSpecificOutput"]["additionalContext"]
    assert g.subagent_start({"agent_type": "implementer-backend", "agent_id": "agentDDDD4444"}, env["home"]) is None


def test_subagent_start_without_run_forbids_writes(env):
    (env["home"] / ".claude" / "agent-runs" / "CURRENT.json").unlink()
    out = g.subagent_start({"agent_type": "planner", "agent_id": "agentAAAA1111"}, env["home"])
    assert "may NOT write" in out["hookSpecificOutput"]["additionalContext"]


def test_cli_exit_codes(env, monkeypatch):
    import io
    monkeypatch.setattr(Path, "home", lambda: env["home"])
    monkeypatch.setattr(g, "git_exec_surface", NO_EXEC)

    def run(payload):
        monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(payload)))
        monkeypatch.setattr(sys, "argv", ["guard"])
        return g.main()
    assert run(W("planner", _own(env))) == 0
    assert run(W("planner", "/etc/passwd")) == 2
    assert run({"tool_name": "Write", "tool_input": {"file_path": "/etc/x"}}) == 0
    monkeypatch.setattr(sys, "stdin", io.StringIO("not json"))
    assert g.main() == 0  # malformed payload never bricks the main session
    log = (env["home"] / ".claude" / "agent-runs" / "guard.log").read_text().splitlines()
    assert any(json.loads(l)["verdict"] == "deny" for l in log) and any(json.loads(l)["verdict"] == "allow" for l in log)
