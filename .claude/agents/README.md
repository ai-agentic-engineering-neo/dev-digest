# Agents

Project subagents for DevDigest. Claude Code loads every `*.md` file here as a subagent. This page is a map of
the set: what each agent is for, what it may do, and what goes in and out. The rules themselves live in the agent
files. Read those before changing behaviour.

## The set

| Agent | Responsibility | Model | Tools | Preloaded skills | Hard limits (hooks) |
|---|---|---|---|---|---|
| [researcher](researcher.md) | Answers one concrete question from the repo, external sources, or both, with evidence | `sonnet` | Read, Grep, Glob, Bash, WebSearch, WebFetch | — | none. Read-only is a prompt rule only |
| [planner](planner.md) | Turns a task into a Development Plan that respects modules, INSIGHTS, architecture skills and the skills the implementer will apply | `opus` | Read, Grep, Glob, Bash, Skill | onion-architecture, frontend-ui-architecture, zod, postgresql-table-design | [planner-readonly-bash](hooks/planner-readonly-bash.mjs) |
| [implementer](implementer.md) | Executes an approved plan in `client/` and `server/`, runs the touched packages' checks, reports with evidence | `inherit` | Read, Edit, Write, Grep, Glob, Bash, Skill | onion-architecture, frontend-ui-architecture, zod | [implementer-guard](hooks/implementer-guard.mjs), [implementer-stop-check](hooks/implementer-stop-check.mjs) |

No agent has the `Agent` tool, so none can start other agents. The main session chains them.
Architecture and security review are deliberately outside this set. They are planned as separate agents and
do not exist here yet.

## Flow

```
task / spec ──► planner ──► Development Plan ──► user approves ──► implementer ──► Implementation Report
                   ▲                                                                   │
        researcher answers open questions                    architecture / security review agents (planned)
                                                                                       │
                                                                       /pr-self-review full ──► PR
```

## Inputs and outputs

| Agent | Needs in its prompt | Returns | Returns instead when blocked |
|---|---|---|---|
| researcher | One concrete question: scope, repo vs external | Repo, external or combined research report: findings with `path:line`/URL evidence, confidence, "Not found" | `Clarification needed` (1–4 questions) |
| planner | The task, ideally with its spec (`<module>/specs/`, `docs/specs/`) | Development Plan: Goal, Scope, Context used, Constraints, **Skill map**, Steps (Files / Change / Acceptance / Verify), Test plan, Risks, Notes for reviewers | `Clarification needed` |
| implementer | The **full text** of an approved Development Plan | Implementation Report: Status, per-step table with skills loaded, Changes, Verification with command output, Deviations, Blockers, facts for reviewers, follow-ups, INSIGHTS candidates | `Plan issues`, or a report with `Status: PARTIAL / BLOCKED` |

Agents never write their outputs to files. The main session saves a plan if needed and records INSIGHTS
candidates via `/engineering-insights`.

## Shared contract: skill routing

[`../skills/pr-self-review/routing.json`](../skills/pr-self-review/routing.json) decides which project skill owns a
file. Three places use it:
- the planner builds the plan's **Skill map** from it;
- the implementer loads skills by it, and `implementer-stop-check` enforces this by importing pr-self-review's own
  `routeFile`;
- `/pr-self-review` reviews by it.

Changing a skill's `include` globs therefore changes planning, implementation checks and the PR gate together.
`security` is routed for review only. The implementer does not load it.

## Permissions and enforcement

Limits that must hold are enforced by `tools` and hooks, because `permissionMode` is overridden by the main
session's mode (see root [INSIGHTS.md](../../INSIGHTS.md)). The project-wide pr-self-review hook in
[`../settings.json`](../settings.json) also runs inside subagents.

| Hook | Event | Blocks |
|---|---|---|
| `planner-readonly-bash` | PreToolUse Bash | anything not on a read-only allowlist (git log/show/diff/grep/blame…, ls, cat, grep, jq, find without -exec/-delete, `gh pr/issue view/list`). Also blocks `$(…)`, output redirection to files and background jobs |
| `implementer-guard` | PreToolUse Bash, Write, Edit, MultiEdit, NotebookEdit, Read | commit/push/PR and destructive git; `docker compose down` and volumes; `db:migrate`/`db:seed`/`drizzle-kit push`; recursive `rm`; installs from the repo root; edits to `server/src/db/migrations/`, `.claude/`, `.git/`, `.env*`, lockfiles, `CLAUDE.md`, `INSIGHTS.md`; reading `.env` |
| `implementer-stop-check` | Stop (runs as SubagentStop) | finishing while `typecheck` fails in a changed package, or while a changed file's routed skills were neither preloaded nor loaded via `Skill`. After 3 consecutive blocks it lets the agent finish, and the agent must then report the failure |

The hooks are best-effort guards for an honest agent. They match command text and are not a sandbox.
Known gap: `implementer-stop-check` looks at the whole working tree, so changes left by someone else also count.

```sh
node --test .claude/agents/hooks/hooks.test.mjs   # Node ≥ 22; pass the file, not the directory
```

## Sources behind planner and implementer

Checked on 2026-11-29 against Claude Code 2.1.332.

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
| A Stop hook in subagent frontmatter runs as SubagentStop; exit 2 keeps the agent working | [1], [4], [10] |
| Real feedback each step, explicit stopping conditions; `maxTurns` returns partial, resumable output | [5], [1] |
| Review by someone other than the author, so the implementer does not self-review architecture or security | [4] |
| A rule without exceptions belongs in a hook, not in prompt emphasis | [4] |
| Return a condensed summary (about 1–2k tokens) | [6] |
| `isolation: worktree` branches from the default branch, so it is not used; `memory` would add Write, so it is not set on the planner | [1] |
| Key instructions first, because skill content can be truncated after compaction | [2] |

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

Repo sources: [INSIGHTS.md](../../INSIGHTS.md) and the module `INSIGHTS.md` files (contract drift, `e07efea`,
`docker compose down -v`, drizzle-kit prompts, OrbStack skips, `@devdigest/shared` runtime imports),
[CLAUDE.md](../../CLAUDE.md), [TESTING.md](../../TESTING.md), [routing.json](../skills/pr-self-review/routing.json).

Not verified: `Bash(...)` patterns inside a subagent's `tools:`, and whether SubagentStop has the 8-block cap of
Stop. The stop check counts its own blocks.

## Changing the set

- Keep `description` short and specific. Put rules in the body, hard rules first.
- New hard limit: add it to a hook and a test in `hooks.test.mjs`, not only to the prompt.
- New project skill: route it in `routing.json` (pr-self-review fails on unrouted skills). Planner and implementer
  pick it up from there. Add it to an agent's `skills:` only if nearly every task needs it.
- Update this table when an agent's tools, model, skills or outputs change.
