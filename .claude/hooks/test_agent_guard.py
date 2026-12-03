#!/usr/bin/env python3
"""Table tests for agent-guard.py. Run: python3 .claude/hooks/test_agent_guard.py"""
import json, os, subprocess, sys

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent-guard.py")


def run(mode, tool, tool_input, cwd="/repo", env=None):
    payload = json.dumps({"tool_name": tool, "tool_input": tool_input, "cwd": cwd})
    env = env or {**os.environ, "CLAUDE_PROJECT_DIR": "/repo"}
    p = subprocess.run([sys.executable, "-I", HOOK, mode], input=payload, text=True, capture_output=True, env=env)
    return p.returncode, p.stderr.strip()


def bash(c):
    return {"command": c}


def file(p):
    return {"file_path": p}


CASES = [
    # (mode, expected, tool, input, cwd)
    *[("readonly", "allow", "Bash", bash(c), "/repo") for c in [
        "ls -la server", "cat a.ts | head -40", 'rg "=>" client/src', "grep -rn 'rm -rf' .",
        "git log --oneline -5", "git diff --stat", "git show HEAD:README.md", "git blame -L 1,5 x.ts",
        'find . -name "*.ts" -not -path "*/node_modules/*"', "ls missing 2>/dev/null",
        "grep x y 2>&1 | wc -l", "git branch --show-current", "wc -l server/src/*.ts",
        "git status --short", "head -n 20 INSIGHTS.md",
    ]],
    *[("readonly", "block", "Bash", bash(c), "/repo") for c in [
        "echo x > a.md", "cat a >> b", "rm -rf build", "ls | xargs rm", 'sed -i "" s/a/b/ f',
        "find . -name x -delete", "find . -exec touch {} +", "git commit -m x", "git -C server checkout main",
        "git stash", "pnpm install", "npx tsc", 'node -e "1"', "python3 x.py", "curl https://x",
        "cat a | tee b", "mkdir d", "git branch -D x", "docker compose up", 'bash -c "ls"',
        'echo "$(rm -rf x)"', "git fetch origin",
    ]],
    ("readonly", "block", "Edit", file("/repo/a.ts"), "/repo"),
    ("readonly", "block", "Write", file("/repo/a.ts"), "/repo"),
    ("readonly", "allow", "Read", file("/repo/a.ts"), "/repo"),
    *[("implementer", "allow", "Bash", bash(c), "/repo") for c in [
        "pnpm typecheck", 'pnpm exec vitest run --exclude "**/*.it.test.ts"', "pnpm arch", "git status",
        "git diff --stat", "pnpm db:generate", "npm run typecheck", "rm src/old.ts", "./scripts/e2e.sh",
        "npm test", "git log -3",
        'node "$CLAUDE_SKILL_DIR/scripts/append-insight.mjs" --module server --section "What Works" --entry "- x"',
    ]],
    ("implementer", "allow", "Bash", bash("npm run e2e:hermetic"), "/repo/e2e"),
    ("implementer", "allow", "Bash", bash("npm run typecheck"), "/repo/e2e"),
    ("implementer", "allow", "Edit", file("/repo/server/src/a.ts"), "/repo"),
    *[("implementer", "block", "Bash", bash(c), "/repo") for c in [
        "git commit -m x", "git push", "git reset --hard HEAD", "git checkout -- src/a.ts", "git checkout .",
        "git restore a.ts", "git clean -fd", "git stash", "docker compose down -v",
        "docker-compose down --volumes", "pnpm arch:imports:baseline",
        "node ../.claude/skills/frontend-ui-architecture/scripts/check.mjs --update-baseline",
        "cd e2e && npm test", "git pull", "pnpm test && git commit -am wip",
    ]],
    ("implementer", "block", "Bash", bash("npm test"), "/repo/e2e"),
    ("implementer", "block", "Edit", file("/repo/server/.dependency-cruiser-known-violations.json"), "/repo"),
    ("implementer", "block", "Write", file("/repo/client/.fua-baseline.json"), "/repo"),
    ("implementer", "block", "Edit", file("/repo/server/INSIGHTS.md"), "/repo"),
    ("bogus", "block", "Bash", bash("ls"), "/repo"),

    # ---------- test-writer ----------
    *[("test-writer", "allow", t, file(p), "/repo") for t in ("Edit", "Write") for p in [
        "/repo/client/src/lib/github-urls.test.ts",
        "/repo/client/src/app/agents/_components/AgentCard/AgentCard.test.tsx",
        "/repo/client/src/test/fixtures.ts", "/repo/server/test/x.test.ts", "/repo/server/test/x.it.test.ts",
        "/repo/server/test/helpers/runs.ts", "/repo/server/src/modules/pulls/helpers.test.ts",
        "/repo/reviewer-core/test/x.test.ts", "/repo/e2e/flows/08-skills.flow.json", "/repo/e2e/README.md",
        "client/src/lib/a.test.ts", "/repo/mcp/test/tools.test.ts", "/repo/mcp/test/fakes/api.ts",
        "/repo/mcp/src/domain/format.test.ts",
    ]],
    *[("test-writer", "block", t, file(p), "/repo") for t in ("Edit", "Write") for p in [
        "/repo/client/src/lib/github-urls.ts", "/repo/server/src/adapters/mocks.ts",
        "/repo/server/src/modules/pulls/service.ts", "/repo/reviewer-core/src/index.ts",
        "/repo/client/src/vendor/ui/primitives/Markdown.test.tsx", "/repo/client/messages/en/common.json",
        "/repo/server/vitest.config.ts", "/repo/e2e/run.ts", "/repo/server/INSIGHTS.md",
        "/repo/client/.fua-baseline.json", "/repo/server/test/../src/app.ts", "/etc/passwd",
        "/repo/.claude/agents/test-writer.md", "/repo/docs/plans/x.md",
        "/repo/mcp/src/domain/format.ts", "/repo/mcp/vitest.config.ts", "/repo/mcp/INSIGHTS.md", "/repo/.mcp.json",
    ]],
    *[("test-writer", "allow", "Bash", bash(c), "/repo") for c in [
        "pnpm test", "pnpm exec vitest run --exclude '**/*.it.test.ts'", "pnpm exec vitest run .it.test",
        "npm run typecheck", "./scripts/e2e.sh", "git diff --stat", "git status", "ls",
        "pnpm test 2>&1 | tail -20",
        'node "$CLAUDE_SKILL_DIR/scripts/append-insight.mjs" --module client --section "What Works" --entry "- x"',
    ]],
    ("test-writer", "allow", "Bash", bash("npm test"), "/repo/reviewer-core"),
    *[("test-writer", "block", "Bash", bash(c), "/repo") for c in [
        "echo x > client/src/a.ts", "cat a | tee b", 'sed -i "" s/a/b/ f', "cp a b", "mv a b", "rm src/a.ts",
        "git apply p.diff", "git commit -m x", "git stash", "pnpm add vitest", "npm install", "pnpm db:migrate",
        "pnpm arch:check:baseline", "pnpm exec vitest run -u", 'node -e "1"', "curl https://x",
        "docker compose down -v", "npx tsc", 'bash -c "ls"',
    ]],
    ("test-writer", "block", "Bash", bash("npm test"), "/repo/e2e"),

    # ---------- reviewer (architecture-reviewer, plan-verifier) ----------
    *[("reviewer", "allow", "Bash", bash(c), "/repo/client") for c in [
        "pnpm arch", "pnpm arch:imports", "pnpm arch:check --json", "pnpm typecheck", "pnpm test",
        "pnpm exec vitest run", "pnpm arch 2>&1 | tail -20",
    ]],
    *[("reviewer", "allow", "Bash", bash(c), "/repo/server") for c in [
        "pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err",
        "pnpm exec vitest run --exclude '**/*.it.test.ts'", 'pnpm exec vitest run --exclude "**/*.it.test.ts"',
        "pnpm typecheck",
    ]],
    *[("reviewer", "allow", "Bash", bash(c), "/repo/reviewer-core") for c in ["npm test", "npm run typecheck"]],
    *[("reviewer", "allow", "Bash", bash(c), "/repo/mcp") for c in ["npm test", "npm run typecheck", "npm run arch", "nvm exec --silent npm run arch"]],
    ("reviewer", "allow", "Bash", bash("cd mcp && nvm exec --silent npm run arch 2>&1 | tail -20"), "/repo"),
    *[("reviewer", "block", "Bash", bash(c), "/repo/mcp") for c in ["npm run build", "npm install", "node dist/index.js", "npx depcruise src"]],
    *[("reviewer", "allow", "Bash", bash(c), "/repo") for c in [
        "cd client && pnpm arch 2>&1 | tail -20", "cd server && pnpm typecheck", "git diff main...HEAD --stat",
        "git diff --name-only HEAD~1...HEAD",
        "diff -u server/src/vendor/shared/contracts/platform.ts client/src/vendor/shared/contracts/platform.ts",
        "git blame -L 1,5 x.ts", 'rg "import " client/src', 'rg "pnpm build|rm -rf" .', "ls",
    ]],
    ("reviewer", "block", "Edit", file("/repo/docs/x.md"), "/repo"),
    ("reviewer", "block", "Write", file("/repo/client/src/a.test.ts"), "/repo"),
    *[("reviewer", "block", "Bash", bash(c), "/repo/client") for c in [
        "pnpm arch:check:baseline", "pnpm arch:imports:baseline", "pnpm exec vitest run -u", "pnpm build",
        "pnpm arch > out.txt",
    ]],
    *[("reviewer", "block", "Bash", bash(c), "/repo/server") for c in [
        "pnpm exec vitest run", "pnpm exec vitest run .it.test", "pnpm test",
        "pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --output-type json --output-to x.json",
        "depcruise-baseline src", "pnpm db:migrate",
    ]],
    ("reviewer", "block", "Bash", bash("npm test"), "/repo/e2e"),
    # nvm exec (Node from .nvmrc) in front of an allowed check; the hook's own table test from the root.
    *[("reviewer", "allow", "Bash", bash(c), "/repo/client") for c in [
        "nvm exec pnpm arch", "nvm exec --silent pnpm arch 2>&1", "nvm exec --silent pnpm arch:imports",
    ]],
    ("reviewer", "allow", "Bash", bash("nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err"), "/repo/server"),
    *[("reviewer", "allow", "Bash", bash(c), "/repo") for c in [
        "cd client && nvm exec --silent pnpm arch 2>&1 | tail -20", "python3 .claude/hooks/test_agent_guard.py",
        "python3 -I .claude/hooks/test_agent_guard.py 2>&1 | tail -3", "nvm ls", "nvm current",
    ]],
    *[("reviewer", "block", "Bash", bash(c), "/repo/client") for c in [
        "nvm exec 23 pnpm arch", "nvm exec node x.js", "nvm exec pnpm build", "nvm exec pnpm arch:check:baseline",
        "nvm exec pnpm install", "python3 .claude/hooks/test_agent_guard.py",
    ]],
    *[("reviewer", "block", "Bash", bash(c), "/repo") for c in [
        "nvm install 22", "nvm alias default 22", "nvm uninstall 23", "python3 .claude/hooks/agent-guard.py reviewer",
        "python3 .claude/hooks/test_agent_guard.py > out.txt", "python3 -c 'print(1)'",
        "cd server && python3 .claude/hooks/test_agent_guard.py",
    ]],
    *[("readonly", "block", "Bash", bash(c), "/repo") for c in ["nvm install 22", "nvm alias default 22"]],
    *[("reviewer", "block", "Bash", bash(c), "/repo") for c in [
        "pnpm install", "npx depcruise src", "node x.js", "echo x > a.md",
        "cd client && pnpm arch && rm -rf src", "git commit -m x", "pnpm arch",
    ]],

    # ---------- doc-writer ----------
    *[("doc-writer", "allow", t, file(p), "/repo") for t in ("Edit", "Write") for p in [
        "/repo/README.md", "/repo/TESTING.md", "/repo/docs/agent-prompts/README.md", "/repo/server/README.md",
        "/repo/server/docs/adr/0002-x.md", "/repo/client/docs/x.md", "/repo/server/specs/M1-run-cost-badge.md",
        "/repo/server/src/modules/repo-intel/README.md", "/repo/e2e/README.md",
        "/repo/mcp/README.md", "/repo/mcp/docs/adr/0001-x.md", "/repo/mcp/specs/README.md",
    ]],
    *[("doc-writer", "block", t, file(p), "/repo") for t in ("Edit", "Write") for p in [
        "/repo/docs/plans/2026-11-29-x.md", "/repo/CLAUDE.md", "/repo/server/CLAUDE.md", "/repo/server/INSIGHTS.md",
        "/repo/.claude/agents/README.md", "/repo/.claude/skills/zod/README.md", "/repo/server/src/app.ts",
        "/repo/client/messages/en/common.json", "/repo/server/docs/x.png", "/outside/a.md",
        "/repo/mcp/CLAUDE.md", "/repo/mcp/INSIGHTS.md", "/repo/mcp/src/index.ts",
    ]],
    *[("doc-writer", "allow", "Bash", bash(c), "/repo") for c in ["git log --oneline -5", 'rg "POST /repos" server/src', "ls"]],
    *[("doc-writer", "block", "Bash", bash(c), "/repo") for c in ["pnpm install", "npx mmdc -i a.mmd", "echo x > README.md"]],
]


def main():
    failed = 0
    for mode, want, tool, tool_input, cwd in CASES:
        rc, err = run(mode, tool, tool_input, cwd)
        got = "block" if rc == 2 else "allow" if rc == 0 else f"error({rc})"
        if got != want:
            failed += 1
            print(f"FAIL [{mode}] {tool} {json.dumps(tool_input)} want={want} got={got} {err}")
    # Malformed input must fail closed, in every mode.
    modes = ("readonly", "implementer", "test-writer", "reviewer", "doc-writer")
    for mode in modes:
        p = subprocess.run([sys.executable, "-I", HOOK, mode], input="not json", text=True, capture_output=True)
        if p.returncode != 2:
            failed += 1
            print(f"FAIL [{mode}] malformed input: want=block got rc={p.returncode}")
    total = len(CASES) + len(modes)
    print(f"{total - failed}/{total} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
