# Agents

Project subagents for DevDigest. Claude Code loads every `*.md` file here as a subagent. This page is a map of
the set: what each agent is for, what it may do, and what goes in and out. The rules themselves live in the agent
files. Read those before changing behaviour.

## The set

| Agent | Responsibility | Model | Tools | Preloaded skills | Hard limits (hooks) |
|---|---|---|---|---|---|
| [researcher](researcher.md) | Answers one concrete question from the repo, external sources, or both, with evidence | `sonnet` | Read, Grep, Glob, Bash, WebSearch, WebFetch | — | [planner-readonly-bash](hooks/planner-readonly-bash.mjs) |
| [planner](planner.md) | Turns a task into a Development Plan that respects modules, INSIGHTS, architecture skills and the skills the implementer will apply | `opus` | Read, Grep, Glob, Bash, Skill | onion-architecture, frontend-ui-architecture, zod, postgresql-table-design | [planner-readonly-bash](hooks/planner-readonly-bash.mjs) |
| [implementer](implementer.md) | Executes an approved plan in `client/` and `server/`, runs the touched packages' checks, reports with evidence | `inherit` | Read, Edit, Write, Grep, Glob, Bash, Skill | onion-architecture, frontend-ui-architecture, zod | [implementer-guard](hooks/implementer-guard.mjs), [implementer-stop-check](hooks/implementer-stop-check.mjs) |
| [test-writer](test-writer.md) | Writes client, server and reviewer-core tests with the project testing skills; proves each test can fail; reports suspected bugs | `inherit` | Read, Edit, Write, Grep, Glob, Bash, Skill | — (loads per test file) | [test-writer-guard](hooks/test-writer-guard.mjs), [implementer-stop-check](hooks/implementer-stop-check.mjs) `--agent test-writer` |
| [architecture-reviewer](architecture-reviewer.md) | Checks changed files against the onion rings and client structure rules: `lint:arch` first, then what rules can't express | `opus` | Read, Grep, Glob, Bash | onion-architecture, frontend-ui-architecture | [reviewer-readonly-bash](hooks/reviewer-readonly-bash.mjs) `--profile arch`, [reviewer-stop-check](hooks/reviewer-stop-check.mjs) |
| [plan-verifier](plan-verifier.md) | Checks finished code against every plan step, test-plan bullet, spec requirement and out-of-scope item | `opus` | Read, Grep, Glob, Bash | — | [reviewer-readonly-bash](hooks/reviewer-readonly-bash.mjs) `--profile verify`, [reviewer-stop-check](hooks/reviewer-stop-check.mjs) |
| [doc-writer](doc-writer.md) | Documents implemented behaviour in the right docs location, with Mermaid diagrams and grounded code references | `sonnet` | Read, Write, Edit, Grep, Glob, Bash | mermaid-diagram | [doc-writer-guard](hooks/doc-writer-guard.mjs), [planner-readonly-bash](hooks/planner-readonly-bash.mjs), [doc-writer-stop-check](hooks/doc-writer-stop-check.mjs) |

No agent has the `Agent` tool, so none can start other agents. The main session chains them.
Security review is the one role still outside this set: it is planned as a separate agent. Until then, the
`security` skill runs in `/pr-self-review`.

## Flow

```
task / spec ─► planner ─► Development Plan ─► user approves ─► implementer ─► test-writer (optional)
                  ▲                                                                  │
     researcher answers open questions                       architecture-reviewer + plan-verifier (parallel)
                                                                                     │
                                                                fixes ─► doc-writer ─► /pr-self-review full ─► PR
```

architecture-reviewer is the earlier whole-change pass. `/pr-self-review` stays the authoritative gate and
reviews with the same skills.

## Inputs and outputs

| Agent | Needs in its prompt | Returns | Returns instead when blocked |
|---|---|---|---|
| researcher | One concrete question: scope, repo vs external | Repo, external or combined research report: findings with `path:line`/URL evidence, confidence, "Not found" | `Clarification needed` (1–4 questions) |
| planner | The task, ideally with its spec (`<module>/specs/`, `docs/specs/`) | Development Plan: Goal, Scope, Context used, Constraints, **Skill map**, Steps (Files / Change / Acceptance / Verify), Test plan, Risks, Notes for reviewers | `Clarification needed` |
| implementer | The **full text** of an approved Development Plan | Implementation Report: Status, per-step table with skills loaded, Changes, Verification with command output, Deviations, Blockers, facts for reviewers, follow-ups, INSIGHTS candidates | `Plan issues`, or a report with `Status: PARTIAL / BLOCKED` |
| test-writer | The plan's Steps and Test plan plus the implementer report, or a target with its expected behaviour | Test Report: tests per plan item with mutant results, 3× runs, skipped count, Suspected bugs (`it.fails`), changed assertions, Not covered, skills loaded | `Clarification needed`, or `Status: BLOCKED` |
| architecture-reviewer | Base ref (default `origin/main`); optionally the plan's and implementer's reviewer notes | Architecture Review: verdict, Deterministic checks (`lint:arch`, baseline count), Findings with `path:line` and rule, Pre-existing, Checked and clean, Not verifiable | `Nothing to review` |
| plan-verifier | The full plan text; optionally spec paths, implementer report, base ref | Plan Verification Report: matrix `S/T/R/O` × method × verdict (`Met / Partially met / Not met / Not verifiable / Needs runtime`) × evidence, Unplanned changes, Checks run, Contradictions | `Clarification needed`, `Nothing implemented` |
| doc-writer | The plan plus the plan-verifier report, or other material plus the audience | Documentation pages, plus a Documentation Report: files with Diátaxis type, Claims checked (`path:line`), Diagrams, Not documented, Proposed edits outside docs | `Clarification needed` |

Agents never write their reports to files. The main session saves a plan if needed and records INSIGHTS
candidates via `/engineering-insights`.

## Shared contract: skill routing

[`../skills/pr-self-review/routing.json`](../skills/pr-self-review/routing.json) decides which project skill owns a
file. Four places use it:
- the planner builds the plan's **Skill map** from it;
- the implementer loads skills by it, and `implementer-stop-check` enforces this by importing pr-self-review's own
  `routeFile`;
- the test-writer is held to the same routing for test files. Its profile exempts `security`,
  `react-best-practices` and `next-best-practices`, and adds `server/test/**` → `onion-architecture`;
- `/pr-self-review` reviews by it.

Changing a skill's `include` globs therefore changes planning, implementation checks and the PR gate together.

## Permissions and enforcement

Limits that must hold are enforced by `tools` and hooks, because `permissionMode` is overridden by the main
session's mode (see root [INSIGHTS.md](../../INSIGHTS.md)). The project-wide pr-self-review hook in
[`../settings.json`](../settings.json) also runs inside subagents.

| Hook | Wired on | Blocks |
|---|---|---|
| `planner-readonly-bash` | PreToolUse Bash (planner, doc-writer) | anything not on a read-only allowlist (git log/show/diff/grep/blame…, ls, cat, grep, jq, find without -exec/-delete, `gh pr/issue view/list`), `$(…)`, `$VAR`/`${…}` and brace expansion, unquoted `(`/`)` (subshells, zsh glob qualifiers, `=(…)`), output redirection to files (incl. `>&2x` and `uniq`'s output operand), `git grep -O`/`--open…`, any `.env` argument, background jobs. `sort` and `uniq` take only allowlisted flags (`sort --compress-program` runs a program) |
| `reviewer-readonly-bash` | PreToolUse Bash, `--profile arch\|verify` | the planner allowlist plus exact shapes: `arch` adds `pnpm lint:arch` and `depcruise` to stdout; `verify` adds typecheck, test and `vitest run` (no `-u`, `--outputFile`, `--coverage`, watch; a value flag such as `-t` never takes a following flag as its value) |
| `implementer-guard` | PreToolUse Bash, Write, Edit, MultiEdit, NotebookEdit, Read, Grep | commit/push/PR and destructive git; `docker compose down` and volumes; `db:migrate`/`db:seed`/`drizzle-kit push`; recursive `rm`; installs from the repo root; edits to `server/src/db/migrations/`, `.claude/`, `.git/`, `.env*`, lockfiles, `CLAUDE.md`, `INSIGHTS.md`; Bash writes or `cd`/`pushd` that name `.claude` or `.git`; `git config` writes; reading or grepping `.env`. Paths are checked after resolving symlinks and match case-insensitively (macOS filesystem) |
| `test-writer-guard` | same as implementer-guard | everything implementer-guard blocks, plus writes outside test paths, Write on production code, any install, Bash file writes, `vitest -u`, `e2e:hermetic`. Edit on production source is allowed only to plant a mutant: it snapshots the file first, keyed by `agent_id` |
| `doc-writer-guard` | PreToolUse Write, Edit, MultiEdit, NotebookEdit, Read, Grep | Markdown outside `docs/**`, `<module>/docs/**` and README files; specs, `docs/agent-prompts/*` (except its README), fixtures, design-specs, `server/clones/**`, `CLAUDE.md`, `INSIGHTS.md`, in any letter case; Read and Grep of `.env` |
| `implementer-stop-check` | PreToolUse SubagentHandback + Stop, `--agent implementer\|test-writer` | handing back while typecheck fails in a changed package or a changed file's routed skills were not loaded. test-writer also: changed unit tests fail, or a mutant is still in place (restored from the snapshot, then reported once) |
| `reviewer-stop-check` | PreToolUse SubagentHandback + Stop, `--agent architecture-reviewer\|plan-verifier` | a report that skips `lint:arch` for server changes or has findings without `path:line` in Location/Evidence; a matrix missing a plan step, using another verdict, or a `Met` without evidence in its Evidence column |
| `doc-writer-stop-check` | PreToolUse SubagentHandback + Stop | inline code spans on added doc lines that name a path, route, identifier or alias not found in the repo |

**When the checks run.** Subagents finish by calling `SubagentHandback`. This was observed in Claude Code
2.1.332 with a probe agent on 2026-11-29:
- **PreToolUse `SubagentHandback`:** the report is in `tool_input.message`, and exit 2 blocks the delivery, so the
  agent reads the reason and fixes the report. All report and finish checks run here.
- **SubagentStop:** fires only after the report was delivered. Exit 2 no longer makes the agent continue. The
  stop hooks therefore only do what must happen anyway: restoring the test-writer's mutated files.

Every check stops blocking after 3 attempts (`lib/stop-state.mjs`). The agent must then report the failure.
Shared helpers live in [`hooks/lib/`](hooks/lib/):
- `hook-input.mjs`: where the report and transcript come from, per event;
- `transcript.mjs`: transcript parsing;
- `test-paths.mjs`: the test-writer's paths;
- `snapshots.mjs`: mutant snapshots.

The hooks are best-effort guards for an honest agent. They match command text and are not a sandbox.

**Known gaps:**
- the finish checks look at the whole working tree, so changes left by someone else also count;
- the doc claim check is a heuristic. On the existing READMEs it produced 4 false positives in 253 spans, and it
  also found real stale claims (`toReview`).

**Known limits (security).** Each `/pr-self-review full` pass on the hooks found new bypasses in the same code,
because bash and zsh have many ways to spell one command. Fixed bypasses are covered by `hooks.test.mjs`; these
remain by design:
- **The finish checks run agent-written code.** `implementer-stop-check` runs `typecheck` and, for the
  test-writer, the changed test files, as the user, without a permission prompt, and returns up to 40 lines of
  output to the agent. A test can read `.env` or write anywhere. Running that code is the point of the check.
- **The `.env` read rule is a deny-list of readers** (`cat`, `rg`, `nl`, `base64`, …). Any program missing from
  it, or one the implementer writes itself, can print the file. A Grep over a whole folder relies on the Grep tool
  skipping hidden and git-ignored files.
- **The implementer and test-writer keep general Bash.** Their guards block known dangerous shapes; they do not
  allowlist commands like the read-only agents do.
- **Read-only agents trust the flags of simple commands** (`cat`, `grep`, `diff`, `jq`, …) that have no known
  write or exec option. `sort` and `uniq` have flag allowlists, and `file` was removed, after reviews found write
  and exec flags in them.

A real boundary needs the OS sandbox or `permissions.deny` rules, not more patterns. That is a separate task:
first check whether those settings also apply to subagents.

```sh
node --test .claude/agents/hooks/hooks.test.mjs   # Node ≥ 22; pass the file, not the directory
```

## Verified live (Claude Code 2.1.332, 2026-11-29)

- **test-writer:** Write on production code is blocked. Edit plants a mutant, so `agent_id` reaches PreToolUse.
  A mutant the agent left in place was restored by the stop hook.
- **doc-writer:** writes to `docs/specs/` and `server/CLAUDE.md` are blocked.
- **Probe agent:** a PreToolUse `SubagentHandback` hook blocked the first report, and the agent fixed it before
  delivery.
- **plan-verifier (2026-11-30):** a hand-back missing the `S2` row was blocked at `PreToolUse:SubagentHandback`
  ("Report check 1/3 failed"), and the agent delivered a fixed report. The run also showed that evidence must be
  read from the Evidence column only: a backticked word in Requirement had let "same as S1" pass.
- **architecture-reviewer (2026-11-30):** on a branch with only `.claude/` changes it reported nothing to review
  without running lint:arch.

## Sources

### Behind planner and implementer

| Rule | Source |
|---|---|
| Least-privilege `tools` allowlist; bloated tool sets are a common failure mode | [1], [6], [7] |
| Bash is not read-only; restrict it with a PreToolUse hook (exit 2) | [1], [10] |
| `permissionMode` is overridden by the parent session's mode, so it is not relied on | [1] |
| `skills:` preloads full skill content; other skills stay loadable via `Skill`; subagents don't inherit the parent's skills | [1], [9] |
| Specific, action-oriented `description` with "use proactively"; detail goes in the body | [1] |
| A subagent starts with fresh context, so the plan must be self-contained and passed in full | [1], [9] |
| Delegation brief = objective, output format, tools, boundaries; effort scaled to the task | [8] |
| Plan → validate → execute with a structured intermediate artefact | [3] |
| Spec first; give the agent a pass/fail check and ask for evidence, not "all tests pass" | [4] |
| Real feedback each step, explicit stopping conditions; `maxTurns` returns partial, resumable output | [5], [1] |
| Review by someone other than the author, so the implementer does not self-review architecture or security | [4] |
| A rule without exceptions belongs in a hook, not in prompt emphasis | [4] |
| Return a condensed summary (about 1–2k tokens) | [6] |
| `isolation: worktree` branches from the default branch, so it is not used; `memory` would add Write, so it is not set on read-only agents | [1] |
| Key instructions first, because skill content can be truncated after compaction | [2] |

### Behind test-writer, architecture-reviewer, plan-verifier and doc-writer

| Rule | Source |
|---|---|
| Tests verify correctness, not define the solution; report bad tests instead of working around them | [11], [12] |
| See a test fail first; mutation testing shows what coverage misses; Stryker supports Vitest but is too heavy per loop | [12], [13], [14] |
| Generators that repair failing tests entrench bugs; generated tests can enforce faults; invented symbols are the top compile error | [15], [16], [17] |
| RTL: `getByRole` first, `getByTestId` last; no implementation details; `userEvent` over `fireEvent` (overridden here: not installed) | [18], [19], [20] |
| Vitest 2.1.9: `vi.mock` is hoisted; mock restore is off by default; machine-readable reporters | [21] |
| A reviewer asked to find problems always finds something: fixed scope, fresh context, read-only tools | [4] |
| Findings need `path:line`; don't report what CI enforces; verify before reporting; drop findings you are not sure of | [22], [23] |
| `--ignore-known` separates new dependency violations from the baseline | [24] |
| Trace every requirement to objective evidence; read-only coverage analysis | [25], [26] |
| One Diátaxis type per page; timeless present tense; incorrect docs are worse than missing ones | [27], [28], [29] |
| ADRs record decisions immutably; C4 context and container levels suffice; Mermaid renders on GitHub | [30], [31], [32] |
| LLM-written descriptions are often inaccurate; trace documented entities back to code | [33] |

1. [Claude Code: Subagents](https://code.claude.com/docs/en/sub-agents)
2. [Claude Code: Skills](https://code.claude.com/docs/en/skills)
3. [Agent Skills best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)
4. [Claude Code: Best practices](https://code.claude.com/docs/en/best-practices)
5. [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
6. [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
7. [Writing tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents)
8. [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
9. [Agent SDK: Subagents](https://code.claude.com/docs/en/agent-sdk/subagents)
10. [Claude Code: Hooks](https://code.claude.com/docs/en/hooks)
11. [Claude prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)
12. [Claude Code best practices (2025 post, TDD section)](https://www.anthropic.com/research/claude-code-best-practices)
13. [StrykerJS Vitest runner](https://stryker-mutator.io/docs/stryker-js/vitest-runner/)
14. [Mutation-guided LLM test generation at Meta](https://arxiv.org/html/2501.12862v1)
15. [Design choices of LLM test generators](https://arxiv.org/html/2412.14137v1)
16. [Risks of LLM-generated tests for regression (preprint)](https://arxiv.org/abs/2610.11835)
17. [Large-scale study of LLM test generation](https://arxiv.org/html/2407.00225v3)
18. [Testing Library: query priority](https://testing-library.com/docs/queries/about/#priority)
19. [Common mistakes with React Testing Library](https://kentcdodds.com/blog/common-mistakes-with-react-testing-library)
20. [Testing implementation details](https://kentcdodds.com/blog/testing-implementation-details)
21. [Vitest v2: `vi` API](https://v2.vitest.dev/api/vi.html) · [config](https://v2.vitest.dev/config/) · [reporters](https://v2.vitest.dev/guide/reporters)
22. [Claude Code: Code Review](https://code.claude.com/docs/en/code-review.md) · [Customize](https://code.claude.com/docs/en/code-review-customize.md)
23. [code-review plugin command](https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/plugins/code-review/commands/code-review.md)
24. [dependency-cruiser 17.4.3 CLI](https://raw.githubusercontent.com/sverweij/dependency-cruiser/v17.4.3/doc/cli.md)
25. [NASA: requirements verification matrix](https://www.nasa.gov/reference/appendix-d-requirements-verification-matrix) · [product verification](https://www.nasa.gov/reference/5-3-product-verification/)
26. [Spec Kit `/analyze`](https://raw.githubusercontent.com/github/spec-kit/main/templates/commands/analyze.md)
27. [Diátaxis compass](https://diataxis.fr/compass/) · [how to use](https://diataxis.fr/how-to-use-diataxis/)
28. [Google style: timeless documentation](https://developers.google.com/style/timeless-documentation) · [tense](https://developers.google.com/style/tense)
29. [Write the Docs: docs principles](https://www.writethedocs.org/guide/writing/docs-principles/) · [docs as code](https://www.writethedocs.org/guide/docs-as-code/)
30. [Documenting architecture decisions (Nygard)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
31. [C4 model: diagrams](https://c4model.com/diagrams)
32. [GitHub: creating Mermaid diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) · [Mermaid C4 syntax](https://mermaid.js.org/syntax/c4.html)
33. [Inaccurate LLM-generated code comments](https://arxiv.org/abs/2406.14836) · [hallucination detection in code summaries](https://arxiv.org/abs/2410.14748)

**Repo sources:**
- [INSIGHTS.md](../../INSIGHTS.md) and the module `INSIGHTS.md` files: contract drift, `e07efea`, `docker compose down -v`,
  drizzle-kit prompts, OrbStack skips, `@devdigest/shared` runtime imports, `e2e:hermetic`;
- [CLAUDE.md](../../CLAUDE.md), [TESTING.md](../../TESTING.md), [routing.json](../skills/pr-self-review/routing.json);
- [severity.md](../skills/pr-self-review/severity.md) for reviewer severities.

**Not verified:**
- `Bash(...)` patterns inside a subagent's `tools:`;
- a standard "Met / Not met" verdict vocabulary: plan-verifier's scale is adapted from NASA's verification methods;
- whether any source requires barring a test-writer from production code: the guard follows the convergent advice
  to isolate the test-writer and report suspected bugs instead.

## Changing the set

- Keep `description` short and specific. Put rules in the body, hard rules first.
- New hard limit: add it to a hook and a test in `hooks.test.mjs`, not only to the prompt.
- New report or finish check: wire it on PreToolUse `SubagentHandback` **and** Stop (the contract test enforces
  this), and keep side effects that must always happen in the Stop path.
- Frontmatter edits take effect in the next session. A new agent file is picked up after your next message.
- New project skill: route it in `routing.json` (pr-self-review fails on unrouted skills). Planner and implementer
  pick it up from there. Add it to an agent's `skills:` only if nearly every task needs it.
- Update this page when an agent's tools, model, skills, hooks or outputs change.
