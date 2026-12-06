# dev-digest — cross-package insights

Lessons that span packages or live outside them: `scripts/`, CI workflows, root `docker-compose.yml`, root docs.
A lesson about one package goes to that package's `insights.md` instead.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line in the root `CLAUDE.md` (**Cross-package gotchas**).
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-11-29 — a subagent drops its report template when asked to be brief
**Where:** `.claude/agents/researcher.md:99` (`Your final reply is always one of these templates`)
**Symptom:** a `claude -p --agent researcher` repo question ending in "answer briefly" came back as free prose, without the "Not found" or references sections.
**Cause:** the prompt listed the templates but did not say they outrank the caller's wording.
**Do instead:** state that the final reply is always the template, brevity shortens text inside sections only; retest with a "be brief" question.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-29 — `check-layers.mjs` exits 1 both for violations and for a crash
**Where:** `.claude/skills/pr-self-review/scripts/checks.mjs:96` (onion-layers check), `.claude/skills/onion-architecture/scripts/check-layers.mjs:166` (`process.exit`)
**Symptom:** a caller that treats exit 1 as "violations found" reads a missing/crashing checker (Node prints a stack, exit 1) as a FAIL with zero parsed violations.
**Cause:** exit 1 is the checker's "new error-level violations" code and also Node's default for an uncaught error or a missing script.
**Do instead:** accept exit 0/1 only when stdout contains a `check-layers:` line; anything else is `error` (pr-self-review then reports `incomplete`, never a silent pass).

### 2026-11-29 — a push/PR gate keyed on commit SHA and a clean tree loops on every harmless change
**Where:** `.claude/skills/pr-self-review/scripts/lib.mjs` (`assessCoverage`, `gateDecision`), `.claude/skills/pr-self-review/scripts/evaluate.mjs` (`evaluate`)
**Symptom:** the PR stayed blocked although 0 of 748 (skill, file) pairs needed re-review; an end-of-task `insights.md` edit or its revert asked for another run (a 21-agent run took about 1.97M subagent tokens).
**Cause:** version 1 compared the review's HEAD SHA and dirty flag, while the per-file content cache was ignored by the gate.
**Do instead:** judge HEAD by blob id against the cache; keep the gate independent of commits, the working tree and files no blocking skill owns.

### 2026-12-03 — a new agent in `agent-guard.mjs` is not guarded until `settings.json` names it too
**Where:** `.claude/settings.json:50` (agent-guard `case` pattern), `.claude/hooks/agent-guard.mjs:18` (`IN_PLACE`)
**Symptom:** the hook's `verdict` tests pass for an agent that the live session never sends to the hook (read from the wiring, not reproduced).
**Cause:** the hook command is a shell `case` that starts `node` only when the input contains one of the listed agent names.
**Do instead:** add the name to the `case` pattern and to `GUARDED` in `.claude/hooks/agent-guard.test.mjs`, whose `wiring` test checks the pattern only for the names in that list.

### 2026-12-06 — test-writer and doc-writer cannot write into a new package
**Where:** `.claude/hooks/agent-guard.mjs:26` (`TEST_PATHS`), `.claude/hooks/agent-guard.mjs:39` (`DOC_PATHS`, `DOC_DENIED`)
**Symptom:** for `mcp-server/` the test-writer is refused on `mcp-server/test/**` and the doc-writer on `mcp-server/README.md`; both lists name only `server|client|reviewer-core|e2e`, and `CLAUDE.md`/`insights.md` are denied to the doc-writer everywhere.
**Cause:** the guard allow-lists paths per known package; a new package is outside every list.
**Do instead:** when a plan adds a package, give its tests and package docs to the implementer (or ask the user to extend the guard lists in a separate change); never route them to test-writer/doc-writer until the lists name the package.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-21 — Claude Code shell check blocks `cd`/`cat` into `[repoId]` route folders
**Where:** n/a — Claude Code harness behavior; the affected paths are the `client/src/app/repos/[repoId]/` folders, no specific line
**Symptom:** Bash calls touching `client/src/app/repos/[repoId]/...` are refused ("cd whose target cannot be resolved", or "could not be checked for dangerous rm") even with no `rm`.
**Cause:** the bracketed Next.js dynamic-segment paths confuse the harness's command parser.
**Do instead:** use Read/Edit/Write with absolute paths, or a script in the scratchpad that takes the client root as an argument.

### 2026-11-29 — skill-creator `run_eval` reads ~0% triggers for code-placement skills
**Where:** n/a — external tool (skill-creator `scripts/run_eval.py`, `run_single_query`), not repo code
**Symptom:** `trigger-evals.json` for `frontend-architecture` scored 0/10, then 1/10 should-trigger hits, even with a "load it FIRST" description.
**Cause:** `run_eval` returns False at the first tool call that is not `Skill`/`Read` of the skill. Here, `engineering-insights` ("call at the START of every task") fires first, and for "where should this code go" queries Claude runs `Bash`/`Glob` on the code before loading any skill. Also, `run_eval` writes temp files into `<project>/.claude/commands/`.
**Do instead:** run it in a scratch copy of `.claude/skills` without `engineering-insights`, never in the shared checkout. Read the score as "skill loaded before any exploration", not as "skill used". For real usage, run `claude plugin eval` on the case folders. Details: `.claude/skills/frontend-architecture/evals/RESULTS.md`.

### 2026-11-29 — Node 22 `node --test <directory>` fails with MODULE_NOT_FOUND
**Where:** n/a — Node v22.23.5 test runner CLI, not repo code (affects `.claude/skills/pr-self-review/scripts/pr-self-review.test.mjs`)
**Symptom:** `node --test .claude/skills/pr-self-review/scripts/` → `Cannot find module '…/scripts'`, 1 failing pseudo-test.
**Cause:** in Node 22 the positional args of `--test` are files/globs; a bare directory is loaded as a module.
**Do instead:** pass the file (`node --test …/pr-self-review.test.mjs`) or a glob (`node --test '…/*.test.mjs'`).

### 2026-11-29 — PreToolUse hook `if: "Bash(git push*)"` also fires for compound commands
**Where:** `.claude/settings.json` (`hooks.PreToolUse`, pr-self-review gate)
**Symptom:** worry that `cd repo && git push` slips past an `if`-filtered hook.
**Cause:** the `if` rule is matched per subcommand like permission rules; verified live: `cd … && git push --dry-run` was blocked by the gate.
**Do instead:** keep `if` filters (they avoid spawning node on every Bash call and make `onFailure: "block"` safe), plus a regex in the script for forms `if` can't see (`git -C path push`).

### 2026-11-29 — check a branch in the browser without touching the dev DB or `client/.next`
**Where:** `scripts/e2e.sh:148` (`next dev -p "$WEB_PORT"`)
**Symptom:** `e2e.sh` starts a second `next dev` in `client/`, which shares `.next` with a dev server already on :3000 (risk read from the script, breakage not reproduced); it also needs `agent-browser`.
**Cause:** the script isolates ports and Postgres, not the build directory.
**Do instead:** rsync `server client reviewer-core e2e` (no `node_modules`, `.next`, `.env`, clones) to a scratch dir, symlink each `node_modules`, run a throwaway Postgres on :5433, then migrate, seed and start API :3101 and web :3100 from the copy. This worked with the Browser pane.

### 2026-11-29 — pr-self-review can need more reviewers than can run at once
**Where:** `.claude/skills/pr-self-review/SKILL.md:62` (`all in one message`)
**Symptom:** with 33 reviewer groups, only 20 Agent calls started; the rest failed with `Concurrent subagent limit reached`.
**Cause:** Claude Code caps concurrent subagents (`CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`, 20 in that session).
**Do instead:** launch the failed groups in waves as slots free up, then check `run/findings/` against `run/prompts/` before finalize.

### 2026-11-29 — Claude Code 2.1.302 subagents get Grep/Glob without Bash when `tools` lists them
**Where:** `.claude/agents/researcher.md:4` (`tools`)
**Symptom:** native Linux/macOS builds have no Grep/Glob by default, so a no-shell search agent looks impossible.
**Cause:** searches normally go through Bash; naming `Grep, Glob` in an agent's `tools` without `Bash` restores them for that agent.
**Do instead:** for a read-only agent list `Read, Grep, Glob` and omit `Bash` (and `Skill`, so it cannot invoke skills); check the `init` event of `--output-format stream-json`.

### 2026-11-29 — a subagent that has `Bash` silently loses the `Grep, Glob` named in its `tools`
**Where:** `.claude/agents/implementer.md:4` (`tools`)
**Symptom:** in a headless trial run on 2.1.302 the `implementer` listed only Read, Edit, Write, Bash and Skill, while the read-only `planner` had Read, Grep and Glob.
**Cause:** on native builds searches go through Bash, so the two names are dropped without an error once `Bash` is in the list.
**Do instead:** word search steps in a Bash agent's prompt so that `grep` through Bash also satisfies them, and ask a trial run to list its tools.

### 2026-11-29 — headless `claude -p` in an untrusted clone runs settings hooks but ignores allow rules
**Where:** `.claude/settings.json` (`hooks.PreToolUse`, `permissions.allow`)
**Symptom:** a trial run in a fresh clone printed `Ignoring 12 permissions.allow entries … workspace has not been trusted`, while `agent-guard` still refused Edit, Write, Bash and Agent calls (Claude Code 2.1.302).
**Cause:** on this version the trust dialog gates the project allow list, not the project's settings hooks.
**Do instead:** test hooks and agents in a disposable clone with `--agent`, passing the needed commands through `--allowedTools`; do not mark the clone as trusted just for that.

### 2026-11-30 — agent-browser fails under a deep `HOME`
**Where:** n/a — external CLI (agent-browser 0.45.0)
**Symptom:** every flow fails at `agent-browser open`; the direct command says `Session name 'default' is too long. Socket path would be 133 bytes (max 103)`.
**Cause:** the daemon socket lives under `HOME`, and a scratch `HOME` for a keyless `./scripts/e2e.sh` run is long.
**Do instead:** also set `AGENT_BROWSER_SOCKET_DIR` to a short directory, such as one under `/run/user/<uid>/`.

### 2026-12-06 — the PR gate judges the main checkout, so Claude cannot open a PR for a side test branch
**Where:** `.claude/skills/pr-self-review/scripts/gate.mjs` (`$CLAUDE_PROJECT_DIR` HEAD), `.claude/settings.json` (`hooks.PreToolUse`)
**Symptom:** opening a 1-file test PR from a temporary `git worktree` is blocked with the main branch's numbers (31 files, 2025 lines); `cd <worktree> && …` does not help, and even a `printf`/heredoc whose text contains the PR-create command is blocked.
**Cause:** the gate evaluates the HEAD of `$CLAUDE_PROJECT_DIR`, not the cwd or `--head` branch, and matches the command text.
**Do instead:** push the test branch (push from the worktree passes), then ask the user to run the PR-create command in their own terminal; write files that mention the command with the Write tool, not Bash.

### 2026-12-06 — `gh pr edit` fails on this fork with a Projects (classic) GraphQL error
**Where:** n/a — external CLI (`gh`, GitHub GraphQL `repository.pullRequest.projectCards`)
**Symptom:** `gh pr edit 6 --body …` exits 1: "Projects (classic) is being deprecated … (repository.pullRequest.projectCards)".
**Cause:** `gh pr edit` still queries `projectCards`, which GitHub now rejects.
**Do instead:** `gh api -X PATCH repos/<owner>/<repo>/pulls/<n> -f body="…"` (or `-f title=…`).

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-29 — a colon followed by a space in an agent `description` breaks the YAML frontmatter
**Where:** `.claude/agents/researcher.md:3` (`description`)
**Symptom:** a strict YAML parser fails with `mapping values are not allowed here`; headless `claude -p --agent researcher` runs still answered like the agent, so behaviour tests did not show it.
**Cause:** `description` is an unquoted YAML scalar, where `: ` starts a new mapping.
**Do instead:** avoid `: ` in unquoted frontmatter values (or quote the value) and after each edit parse the frontmatter, e.g. `python3 -c` with `yaml.safe_load`.

### 2026-12-06 — agent-guard blocks a Bash command that merely contains the word `db:seed` or `seed`
**Where:** `.claude/hooks/agent-guard.mjs:147` (`words.some(... db:seed ...)`)
**Symptom:** an implementer's `Bash` call writing a test file or editing docs via heredoc/python was refused with "migrating or seeding the development database is not allowed", although it ran nothing against the DB.
**Cause:** the hook scans the words of the whole command string, including heredoc bodies and python snippets, not only the program being run.
**Do instead:** create or edit files that mention `db:seed` with the Write/Edit tools, not through a Bash heredoc or `python3 -`; keep Bash for commands that run.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

### 2026-11-29 — pr-self-review skill + push/PR gate
Added `.claude/skills/pr-self-review` (routing → parallel skill reviewers + deterministic checks → verified criticals → verdict in code) and Bash hooks in `.claude/settings.json`; `git push` / `gh pr create|merge` now need a passing review of HEAD. Evals iteration-1: 100% vs 70% baseline; in checkouts without `node_modules` the verdict is `incomplete`. Left: make `devdigest/self-review` a required check in GitHub branch protection (user setting).

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->

- resolved 2026-11-22: «README advises `docker compose down -v`, e2e README forbids it» (asked 2026-11-21) — f4441c1 replaced the root README's "Reset everything" with "Need a clean DB" (`README.md:160`); all docs now agree: clean DB via `./scripts/e2e.sh`, never `down -v` (root `CLAUDE.md`, **Do not touch**).
