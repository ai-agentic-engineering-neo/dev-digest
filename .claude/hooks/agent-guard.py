#!/usr/bin/env python3
"""PreToolUse hook for project subagents (wired in .claude/agents/*.md frontmatter).

  agent-guard.py readonly     researcher, planner: no file edits, Bash may only read
  agent-guard.py implementer  implementer: no commits/pushes, no destructive git or
                              docker, no e2e against the dev stack, no edits to
                              ratchet baselines or INSIGHTS.md
  agent-guard.py test-writer  test-writer: implementer rules, plus Edit/Write only on
                              test paths (TEST_PATHS) and no shell file writes,
                              installs, migrations or snapshot updates
  agent-guard.py reviewer     architecture-reviewer, plan-verifier: readonly, plus an
                              exact allowlist of check commands per module
                              (REVIEWER_CMDS: pnpm arch, depcruise, typecheck, unit;
                              optional `nvm exec` prefix; the hook's own table test
                              from the repo root)
  agent-guard.py doc-writer   doc-writer: Bash as readonly, Edit/Write only on doc
                              paths (DOC_PATHS); never CLAUDE.md, INSIGHTS.md,
                              docs/plans/ or .claude/

Exit 2 blocks the tool call and feeds stderr back to the agent; exit 0 allows it.
It turns the "don't" lines of the agent prompts into enforced limits. It is a guard
rail, not a sandbox: a pattern check can be bypassed by a determined one-liner, so
the prompts keep their rules too. Any internal error blocks the call (fail closed).
Tests: python3 .claude/hooks/test_agent_guard.py
"""
import json, os, re, sys

MODE = sys.argv[1] if len(sys.argv) > 1 else ""
MODES = ("readonly", "implementer", "test-writer", "reviewer", "doc-writer")

BASELINES = (".dependency-cruiser-known-violations.json", ".fua-baseline.json")

# Repo-relative POSIX paths, matched in full.
TEST_PATHS = [
    r"client/src/(?!vendor/).+\.test\.tsx?",
    r"client/src/test/.+\.tsx?",
    r"server/test/.+\.ts",
    r"server/src/.+\.test\.ts",
    r"reviewer-core/test/.+\.ts",
    r"reviewer-core/src/.+\.test\.ts",
    r"mcp/test/.+\.ts",
    r"mcp/src/.+\.test\.ts",
    r"e2e/flows/\d{2}-[a-z0-9-]+\.flow\.json",
    r"e2e/README\.md",
]
DOC_PATHS = [
    r"(README|TESTING)\.md",
    r"docs/(?!plans/).+\.md",
    r"(server|client|reviewer-core|e2e|mcp)/README\.md",
    r"(server|client|reviewer-core|e2e|mcp)/(docs|specs)/.+\.md",
    r"(server|client|reviewer-core)/src/.+/README\.md",
]

# reviewer: the only package-manager / node commands allowed, per module (cwd or last `cd`).
DEPCRUISE = (r"pnpm exec depcruise src \.\./reviewer-core/src --config \.dependency-cruiser\.cjs "
             r"--ignore-known \.dependency-cruiser-known-violations\.json --output-type (err|err-long|json)")
REVIEWER_CMDS = {
    "client": [r"pnpm arch", r"pnpm arch:imports", r"pnpm arch:check( --json)?", r"pnpm typecheck",
               r"pnpm test", r"pnpm exec vitest run"],
    "server": [r"pnpm typecheck", r"pnpm exec vitest run --exclude (['\"])\*\*/\*\.it\.test\.ts\1", DEPCRUISE],
    "reviewer-core": [r"npm test", r"npm run typecheck"],
    "e2e": [r"npm run typecheck"],
    "mcp": [r"npm test", r"npm run typecheck", r"npm run arch"],
}

REVIEWER_HELP = ("client: pnpm arch | arch:imports | arch:check [--json] | typecheck | test | exec vitest run; "
                 "server: pnpm typecheck | exec vitest run --exclude '**/*.it.test.ts' | the depcruise command from server/CLAUDE.md; "
                 "reviewer-core: npm test | npm run typecheck; e2e: npm run typecheck; mcp: npm test | npm run typecheck | npm run arch; "
                 "any of these may be prefixed with `nvm exec` (Node from .nvmrc); "
                 "repo root: python3 .claude/hooks/test_agent_guard.py")
HOOK_TEST = r"python3( -I)? \.claude/hooks/test_agent_guard\.py"
# Anything that runs code: in reviewer mode it must match REVIEWER_CMDS exactly.
RUNNERS = r"\b(pnpm|npm|npx|yarn|pnpx|node|depcruise\S*|vitest|tsc|next)\b"

GIT_WRITE = r"\bgit(\s+-C\s+\S+)?\s+(commit|push|reset|checkout|switch|restore|stash|merge|rebase|add|rm|mv|clean|apply|am|cherry-pick|revert|tag|init|clone|pull|fetch|gc|prune|worktree|submodule|config|update-ref|branch\s+-[dDmMcC])\b"
READONLY_WRITE_CMDS = {"rm", "rmdir", "mv", "cp", "tee", "touch", "mkdir", "chmod", "chown",
                       "ln", "truncate", "dd", "install", "patch", "rsync", "scp",
                       "curl", "wget", "docker", "docker-compose", "kill", "pkill",
                       "python", "python3", "node", "tsx", "ts-node", "deno", "bun", "perl", "ruby",
                       "sh", "bash", "zsh", "eval", "exec", "source", "sudo"}


def block(msg):
    sys.stderr.write(f"agent-guard ({MODE}): {msg}\n")
    sys.exit(2)


def strip_quotes(cmd):
    """Drop quoted strings so patterns like grep "=>" or rg "rm -rf" do not trigger.
    Double-quoted strings that contain $( or a backtick stay: they run commands."""
    bare = re.sub(r"'[^']*'", " ", cmd)
    return re.sub(r"\"(?:[^\"\\]|\\.)*\"", lambda m: m.group(0) if ("$(" in m.group(0) or "`" in m.group(0)) else " ", bare)


def tokens_of(bare):
    return re.findall(r"[^\s;&|()<>`]+", bare)


def has_redirect(bare):
    # Output redirection, except to /dev/null and fd duplication (2>&1).
    return ">" in re.sub(r"\d*>>?\s*/dev/null|\d*>&\d+|&>\s*/dev/null", " ", bare)


def readonly_bash(bare):
    if has_redirect(bare):
        block("output redirection writes files. Read-only agents may only read.")
    hit = sorted({t for t in tokens_of(bare) if os.path.basename(t) in READONLY_WRITE_CMDS})
    if hit:
        block(f"{', '.join(hit)} can change state. Use Read/Grep/Glob or read-only commands (ls, cat, grep, rg, find, git log/show/diff/blame, wc).")
    if re.search(r"\b(sed|perl)\s+(-\S*\s+)*-i", bare) or re.search(r"\bfind\b.*\s-(delete|exec|execdir|ok)\b", bare):
        block("in-place edits and find -delete/-exec are not allowed.")
    if re.search(r"\b(pnpm|npm|npx|yarn|pnpx)\b", bare):
        block("package managers install, build or run code. Read-only agents do not run them.")
    if re.search(GIT_WRITE, bare):
        block("this git subcommand changes the repository or talks to a remote.")
    if re.search(r"\bnvm\s+(?!(ls|list|current|which|version|--version|use)\b)\S", bare):
        block("this nvm subcommand installs Node or changes nvm state. Read-only agents may only run nvm ls/current/which/use.")


def implementer_bash(bare, cwd):
    def has(p):
        return re.search(p, bare) is not None
    if has(r"\bgit(\s+-C\s+\S+)?\s+(commit|push|merge|rebase|cherry-pick|revert|tag|am|pull)\b"):
        block("commits, pushes, merges and history edits are left to the user.")
    if has(r"\bgit(\s+-C\s+\S+)?\s+(reset\s+.*--hard|reset\s+--hard|clean\s+-\S*f|checkout\s+(.*\s)?--(\s|$)|checkout\s+\.|restore\b|stash\b|branch\s+-[dD]|worktree\s+remove)"):
        block("this git command discards work in the tree. Undo your own change with Edit instead.")
    if has(r"\bdocker(-compose|\s+compose)\b.*\bdown\b.*\s(-v|--volumes)\b"):
        block("docker compose down -v deletes the dev database.")
    if has(r"depcruise-baseline|--update-baseline|\barch:[a-z:]*baseline\b"):
        block("updating an architecture baseline hides violations. Fix the code instead.")
    in_e2e = os.path.basename(cwd.rstrip("/")) == "e2e" or has(r"\bcd\s+\S*e2e\b")
    if in_e2e and has(r"\bnpm\s+(run\s+)?test\b"):
        block("npm test in e2e/ runs against the live dev stack. Use ./scripts/e2e.sh (hermetic) only when the plan asks for it.")


def test_writer_bash(bare, cwd):
    implementer_bash(bare, cwd)
    if has_redirect(bare):
        block("shell redirection writes files outside the path check. Write test files with Edit/Write.")
    write_cmds = {"tee", "cp", "mv", "rm", "rmdir", "touch", "mkdir", "truncate", "dd", "ln", "patch", "curl", "wget"}
    hit = sorted({t for t in tokens_of(bare) if os.path.basename(t) in write_cmds})
    if hit:
        block(f"{', '.join(hit)} writes files or the network outside the path check. Use Edit/Write on test files only.")
    if re.search(r"\b(sed|perl)\s+(-\S*\s+)*-i", bare) or re.search(r"\bgit(\s+-C\s+\S+)?\s+apply\b", bare):
        block("in-place edits and patches bypass the test-path check.")
    if re.search(r"\b(pnpm|npm|yarn)\s+(add|install|i|remove|rm|uninstall|update|up)\b", bare) or re.search(r"\b(npx|pnpx)\b", bare):
        block("installing or running ad-hoc packages is not allowed. Report a missing dependency as BLOCKED.")
    if re.search(r"\bdb:(migrate|generate|seed)\b", bare):
        block("migrations and seeds change the schema or the dev DB. test-writer only writes tests.")
    if re.search(r"\bvitest\b.*\s(-u|--update)\b", bare):
        block("updating snapshots hides regressions. Fix the test or report a product defect.")
    if re.search(r"\b(node|python3?|perl|ruby|sh|bash|zsh)\s+(-e|--eval|-p|--print|-c)\b", bare):
        block("inline code execution is not allowed. Write a test file and run it with the module's suite.")


def split_segments(cmd):
    """Split on && || ; | outside quotes; keep quotes inside segments."""
    segs, cur, q, i = [], "", None, 0
    while i < len(cmd):
        c = cmd[i]
        if q:
            cur += c
            if c == q:
                q = None
        elif c in "'\"":
            q = c
            cur += c
        elif cmd.startswith("&&", i) or cmd.startswith("||", i):
            segs.append(cur); cur = ""; i += 2; continue
        elif c in ";|\n":
            segs.append(cur); cur = ""
        else:
            cur += c
        i += 1
    segs.append(cur)
    return [s.strip() for s in segs if s.strip()]


def reviewer_bash(cmd, cwd):
    module = os.path.basename(cwd.rstrip("/"))
    root = os.environ.get("CLAUDE_PROJECT_DIR") or ""
    at_root = bool(root) and os.path.realpath(cwd or ".") == os.path.realpath(root)
    for seg in split_segments(cmd):
        m = re.fullmatch(r"cd\s+(\S+)", seg)
        if m:
            module = os.path.basename(m.group(1).strip("'\"").rstrip("/")) or module
            at_root = False
            continue
        # Trailing stderr merge / discard is fine on an allowed check.
        core = re.sub(r"\s+(\d*>&\d+|\d*>>?\s*/dev/null|&>\s*/dev/null)", "", seg).strip()
        core = re.sub(r"\s+", " ", core)
        # The hook's own table test: read-only (it only pipes JSON into this hook), and no agent may edit it.
        if at_root and re.fullmatch(HOOK_TEST, core):
            continue
        bare = strip_quotes(seg)
        if re.search(RUNNERS, bare):
            if re.search(r"baseline|--output-to|\s(-u|--update)\b|\bbuild\b", bare):
                block("baseline, snapshot, output-file and build commands write to the tree. Reviewers only run checks.")
            # `nvm exec` with no version runs the check on the Node from the repo .nvmrc (dependency-cruiser needs 22 / >=24).
            core = re.sub(r"^nvm exec (--silent )?", "", core)
            if not any(re.fullmatch(p, core) for p in REVIEWER_CMDS.get(module, [])):
                block(f"{core!r} in {module!r} is not an allowed check. Allowed (run from the module dir or after cd): {REVIEWER_HELP}. "
                      "If a check is unavailable, use the Implementation Report output and mark it 'надано, не перезапущено'.")
            continue
        readonly_bash(bare)


def rel_path(path, cwd):
    """Repo-relative POSIX path, or None if it resolves outside the project root."""
    root = os.environ.get("CLAUDE_PROJECT_DIR") or cwd
    if not root or not path:
        return None
    full = path if os.path.isabs(path) else os.path.join(cwd or root, path)
    root_r, full_r = os.path.realpath(root), os.path.realpath(full)
    rel = os.path.relpath(full_r, root_r)
    if rel == "." or rel.startswith(".." + os.sep) or rel == "..":
        return None
    return rel.replace(os.sep, "/")


def main():
    mode = MODE
    if mode not in MODES:
        block(f"unknown mode {mode!r}; expected readonly, implementer, test-writer, reviewer or doc-writer.")
    data = json.load(sys.stdin)
    tool = data.get("tool_name", "")
    inp = data.get("tool_input") or {}
    cwd = data.get("cwd") or ""

    # ---------- file tools ----------
    if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
        path = inp.get("file_path") or inp.get("notebook_path") or ""
        base = os.path.basename(path)
        if mode in ("readonly", "reviewer"):
            block(f"{tool} is not allowed for a read-only agent.")
        if base in BASELINES:
            block(f"{base} is a ratchet baseline. Fix the violation instead of baselining it.")
        if base == "INSIGHTS.md":
            block("INSIGHTS.md is append-only and is written only via the engineering-insights script (append-insight.mjs).")
        if mode == "test-writer":
            rel = rel_path(path, cwd)
            if rel is None or not any(re.fullmatch(p, rel) for p in TEST_PATHS):
                block(f"test-writer changes only test files ({rel or path}). If the test needs a product, mock or config change, stop and return BLOCKED.")
        if mode == "doc-writer":
            rel = rel_path(path, cwd)
            if base == "CLAUDE.md" or rel is None or not any(re.fullmatch(p, rel) for p in DOC_PATHS):
                block(f"doc-writer writes only documentation ({rel or path}). Put changes outside its zone into the report as proposals.")
        sys.exit(0)

    if tool != "Bash":
        sys.exit(0)

    cmd = inp.get("command") or ""
    bare = strip_quotes(cmd)

    if mode in ("readonly", "doc-writer"):
        readonly_bash(bare)
    elif mode == "implementer":
        implementer_bash(bare, cwd)
    elif mode == "test-writer":
        test_writer_bash(bare, cwd)
    elif mode == "reviewer":
        reviewer_bash(cmd, cwd)
    sys.exit(0)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:  # fail closed
        block(f"guard error ({exc.__class__.__name__}: {exc}); call blocked.")
