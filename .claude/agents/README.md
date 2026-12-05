# Project subagents

Claude Code subagents for DevDigest. This file is a map: what each agent is
for, what it may touch, and what goes in and out. The rules themselves live
in each agent's file; read that file before changing an agent.

## Agents

| Agent | Responsibility | Model | Writes | Input | Output |
|---|---|---|---|---|---|
| [brainstorm](brainstorm.md) | Turns a rough idea into 2–3 repo-grounded options, a recommendation and a change request for the planner | `opus` | nothing | a rough idea or problem | Brainstorm brief |
| [researcher](researcher.md) | Answers one concrete question with evidence, from the repo or external sources | `sonnet` | nothing | a specific question | Repo or External research report |
| [planner](planner.md) | Turns one change request into specs and a Development Plan that names the skills and checks for every step | `opus` | `<package>/specs/*.md`, `docs/plans/*.md` | a change request | specs `M<n>-<feature>.md`, `docs/plans/<slug>.md`, a "Plan ready" reply |
| [test-writer](test-writer.md) | Writes and runs tests for a plan step, spec or files; `tdd` (failing first) or `cover` mode | `sonnet` | test files, test helpers, e2e flows | plan step, spec or files + mode | tests + Test Report |
| [implementer](implementer.md) | Builds an approved plan step by step in server and client, runs the checks, records insights | `sonnet` | code and tests, except protected paths | `docs/plans/<slug>.md` | changed files + Implementation Report |
| [plan-verifier](plan-verifier.md) | Checks the finished code against every plan item and spec acceptance criterion, with evidence | `sonnet` | nothing | `docs/plans/<slug>.md` (+ base ref) | Plan verification: item table, VERIFIED / GAPS / INCOMPLETE |
| [architecture-reviewer](architecture-reviewer.md) | Reviews a change against the project's architecture lenses and critical rule ids | `opus` | nothing | range, base ref or files | Architecture review: findings with evidence, BLOCKING / WARNINGS / CLEAN / INCOMPLETE |
| [security-reviewer](security-reviewer.md) | Reviews a change for secrets, injection, XSS, path traversal, SSRF, unfenced PR content and leaked keys | `opus` | nothing | range, base ref or files | Security review: findings with evidence, BLOCKING / WARNINGS / CLEAN / INCOMPLETE |
| [doc-writer](doc-writer.md) | Documents implemented features with diagrams and ADRs, in the right docs section | `sonnet` | Markdown only: docs, READMEs, `TESTING.md`, ADRs; never code | plan, spec, feature or notes | docs + Documentation Report |

Every agent answers a vague request with a `## Clarification needed` block
instead of working: subagents cannot ask the user mid-task.

## Flow

```
request
  → brainstorm              (optional: options when the "what" is open)
  → you pick an option
  → researcher              (optional: facts the plan needs)
  → planner                 → specs, docs/plans/<slug>.md
  → you review the plan
  → test-writer             (optional, tdd: failing tests from the plan)
  → implementer             → code, tests, Implementation Report
  → test-writer             (optional, cover: fill test gaps)
  → plan-verifier           → Plan verification   (gaps → implementer)
  → architecture-reviewer   → Architecture review (criticals → implementer)
  → security-reviewer       → Security review     (criticals → implementer)
  → doc-writer              → docs, ADRs, Documentation Report
  → /pr-self-review         → PR
```

The main session passes results from one agent to the next. No agent spawns
another (`Agent` is not in their tools).

## Permissions

| | brainstorm | researcher | planner | test-writer | implementer | plan-verifier | architecture-reviewer | security-reviewer | doc-writer |
|---|---|---|---|---|---|---|---|---|---|
| Read, Grep, Glob | yes | yes | yes | yes | yes | yes | yes | yes | yes |
| Bash | no | read-only, by prompt | read-only (hook) | tests, typecheck, lint, installs (hook) | yes, minus denied commands (hook) | read-only + tests, typecheck, lint, `deps:validate` (hook) | read-only + `deps:validate` (hook) | read-only (hook) | read-only (hook) |
| Write, Edit | no | no | Write only, specs and plans (hook); no Edit | tests, helpers, e2e flows (hook) | all but protected paths (hook) | no | no | no | `.md` only: docs, READMEs, ADRs (hook) |
| Skill | no | no | no | yes, per file | yes, per step | no | no | no | no |
| WebSearch, WebFetch | no | yes | no | no | no | no | no | no | no |
| Agent | no | no | no | no | no | no | no | no | no |
| `permissionMode` | inherited | inherited | inherited | `acceptEdits` | `acceptEdits` | inherited | inherited | inherited | `acceptEdits` |
| Preloaded skills | — | — | onion, frontend-architecture | onion, frontend-architecture | onion, frontend-architecture | — | onion, frontend-architecture | `security` | `mermaid-diagram` |

Agents without `Skill` read a skill's `SKILL.md` as a file when they need its
rules.

### The guard hook

[`hooks/guard.mjs`](hooks/guard.mjs) runs before every `Write`, `Edit` and
`Bash` call of each role wired in its frontmatter (all agents except
`researcher` and `brainstorm`; brainstorm has no Bash and no write tools). Roles live in one `ROLES` table. It denies:

- **every role:** `.env` files and `secrets.json`, `docker compose down -v`,
  git commands that change state, `gh` writes, `curl`/`wget`;
- **planner:** writes outside `<package>/specs/*.md` and `docs/plans/*.md`;
  shell writes; installs, scripts, builds, tests;
- **test-writer:** writes outside `server/test/**`, `reviewer-core/test/**`,
  `client/src/**/*.test.ts(x)` (not `vendor/`), `client/src/test/**`,
  `e2e/specs/NN-name.flow.json`; shell writes; `add`/`remove`/`update`,
  `db:*`, `build`;
- **implementer:** writes to `server/src/db/migrations/**`,
  `server/clones/**`, `client/src/vendor/ui/**`, `.claude/**`, `.github/**`,
  `docs/plans/**`, `CLAUDE.md`;
- **plan-verifier:** every write; shell writes; installs, builds, `db:*`;
- **architecture-reviewer, security-reviewer:** every write; shell writes;
  installs, scripts, builds, tests;
- **doc-writer:** writes outside `docs/**` (not `plans/`, `agent-prompts/`),
  root, package and module `README.md`, `<package>/docs/**`, `TESTING.md`;
  in `docs/decisions/` only `README.md` and `NNNN-<slug>.md`; shell writes;
  installs, scripts, builds, tests.

Shell-write rules match a command at a command position, so `grep -ln` is
not mistaken for `ln`. Paths under `.claude/worktrees/<name>/` are checked
as repo paths. The guard matches command text, not effects: a test script
that writes files is not caught. Tests:

```sh
node --test .claude/agents/hooks/guard.test.mjs
```

The `pr-self-review` gate in [`../settings.json`](../settings.json) applies on
top of this to every session.

## Artifacts

| Artifact | Written by | Read by | Format defined in |
|---|---|---|---|
| `<package>/specs/M<n>-<feature>.md` + index row | planner | everyone after it | `<package>/specs/_template.md` |
| `docs/plans/<slug>.md` | planner | test-writer, implementer, plan-verifier, doc-writer | [planner.md](planner.md), "Step 3" |
| tests, e2e flows | test-writer, implementer | plan-verifier | `TESTING.md`, package `AGENTS.md` |
| Test Report | test-writer | main session, implementer | [test-writer.md](test-writer.md), "Report" |
| Implementation Report | implementer | main session, plan-verifier, reviewers | [implementer.md](implementer.md), "Report" |
| Plan verification | plan-verifier | main session, implementer | [plan-verifier.md](plan-verifier.md), "Report" |
| Architecture review | architecture-reviewer | main session, implementer | [architecture-reviewer.md](architecture-reviewer.md), "Report" |
| Security review | security-reviewer | main session, implementer | [security-reviewer.md](security-reviewer.md), "Report" |
| docs, READMEs, ADRs `docs/decisions/NNNN-*.md` | doc-writer | everyone | [doc-writer.md](doc-writer.md); [`docs/decisions/`](../../docs/decisions/README.md) |
| Documentation Report | doc-writer | main session | [doc-writer.md](doc-writer.md), "Report" |
| `<package>/INSIGHTS.md` entries | implementer | planner, implementer, test-writer | `engineering-insights` skill |
| Research report | researcher | main session, planner | [researcher.md](researcher.md) |
| Brainstorm brief | brainstorm | main session, user, planner | [brainstorm.md](brainstorm.md), "Brief" |

Plans live in [`docs/plans/`](../../docs/plans/README.md).

## Sources behind the agents

Read by the `researcher` agent on 2026-11-29; some pages were read only in
part.

**Claude Code and Anthropic**

| Rule | Source | Applied in |
|---|---|---|
| Limits come from the tool list, enforced by Claude Code, not from the prompt | [Best practices](https://code.claude.com/docs/en/best-practices) | `tools` / `disallowedTools` everywhere; reviewers have no Write/Edit; the guard for path limits |
| A Read/Grep/Glob/Bash list can still change files through Bash; `disallowedTools` applies first | [Subagents](https://code.claude.com/docs/en/sub-agents) | read-only Bash rules in the guard |
| `skills:` only preloads; other skills stay reachable through the Skill tool | [Subagents](https://code.claude.com/docs/en/sub-agents) | preloads above; test-writer and implementer load the rest per file or step |
| Blocking `Skill` is done through tools | [Subagents](https://code.claude.com/docs/en/sub-agents) | brainstorm, researcher, planner, reviewers, doc-writer |
| `AskUserQuestion` is removed from every subagent | [Subagents](https://code.claude.com/docs/en/sub-agents) | "Step 0" → `## Clarification needed` |
| Subagents do not see the conversation; the delegation names the files | [Subagents](https://code.claude.com/docs/en/sub-agents) | every agent's "Input" |
| Subagents can nest unless `Agent` is removed; the main session chains them | [Subagents](https://code.claude.com/docs/en/sub-agents) | `Agent` disallowed; the flow above |
| A parent mode overrides `permissionMode` | [Subagents](https://code.claude.com/docs/en/sub-agents) | tools and the guard, not `permissionMode`, are the boundary |
| A `PreToolUse` hook in frontmatter can deny a tool call | [Subagents](https://code.claude.com/docs/en/sub-agents) | `hooks:` → `guard.mjs` |
| `description` decides delegation; details go in the body | [Subagents](https://code.claude.com/docs/en/sub-agents) | each description: what, when, what it returns |
| Write the spec to a file; build from it in a fresh context with a definition of done | [Best practices](https://code.claude.com/docs/en/best-practices) | specs + `docs/plans/<slug>.md`; implementer takes only the path |
| Give the agent a check it can run; ask for evidence, the command and its output | [Best practices](https://code.claude.com/docs/en/best-practices) | `Check:` per step; Runs and Checks tables; plan-verifier evidence rule |
| Review in a fresh agent; a reviewer asked to find problems always finds something — report correctness gaps, skip style | [Best practices](https://code.claude.com/docs/en/best-practices) | implementer does no review; reviewers' hard exclusions; plan-verifier gives no advice |
| Verify a change against the spec: every requirement implemented, edge cases tested | [Best practices](https://code.claude.com/docs/en/best-practices) | plan-verifier items |
| Plan as structured output, validate, then execute | [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | fixed plan and report formats; you review the plan first |
| Flag only above 80% confidence; hard exclusions; file/line/severity/fix; re-verify each finding | [claude-code-security-review prompt](https://raw.githubusercontent.com/anthropics/claude-code-security-review/main/.claude/commands/security-review.md) (third-party hosted; thresholds may change) | architecture-reviewer and security-reviewer rules, verification step, Dismissed. Deviation: Bash kept read-only, for `deps:validate` and `git diff` |
| TDD: tests from expected input/output, confirm they fail, no implementation, the implementation does not change the tests | [Claude Code best practices (older post)](https://www.anthropic.com/research/claude-code-best-practices) | test-writer `tdd` mode; plan-verifier overfitting note |
| CLAUDE.md is a concise map, not enforcement; block with a hook | [Memory](https://code.claude.com/docs/en/memory) | doc-writer never expands map files; limits live in `guard.mjs` |

**Testing and documentation**

| Rule | Source | Applied in |
|---|---|---|
| Test the way a user uses the software; query priority `getByRole` … `getByTestId` last | [Guiding principles](https://testing-library.com/docs/guiding-principles/), [query priority](https://testing-library.com/docs/queries/about/#priority) | test-writer client rules |
| Four doc types, one per page, link the others | [Diátaxis](https://diataxis.fr/), [compass](https://diataxis.fr/compass/) | doc-writer rules |
| Docs as code: in the repo, plain text, reviewed | [Write the Docs](https://www.writethedocs.org/guide/docs-as-code/) | doc-writer writes Markdown reviewed in the PR |
| Document what is implemented, active voice, accessible | [Google developer style](https://developers.google.com/style/highlights) | "Implemented behaviour only"; diagram lead-ins |
| Mermaid renders on GitHub in fenced blocks; broken syntax shows an error | [GitHub docs](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) | doc-writer diagrams |
| C4 levels; context + container are enough for most teams | [C4 model](https://c4model.com/) | diagram level per docs folder |
| ADR = one significant decision + rationale; immutable, superseded, numbers not reused | [adr.github.io](https://adr.github.io/), [Nygard 2011](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) | doc-writer ADRs; `docs/decisions/` |

**Repo rules**

| Rule | Source | Applied in |
|---|---|---|
| A feature starts from a spec in each package it touches | [`AGENTS.md`](../../AGENTS.md), `<package>/specs/README.md` | planner "Step 2" |
| Which skill governs which files | [`routing.json`](../skills/pr-self-review/routing.json) | planner "Skill map"; implementer and test-writer skill loading; architecture-reviewer lenses |
| What may be CRITICAL, rule ids, finding fields | [`criticals.md`](../skills/pr-self-review/criticals.md), `reviewer-prompt.md` | architecture-reviewer and security-reviewer severities; test-writer "Never" list |
| Two `@devdigest/shared` copies change together | `AGENTS.md`, `.github/workflows/client.yml` (`diff -r`) | planner, implementer, plan-verifier, architecture-reviewer |
| Never edit an applied migration; `pnpm db:generate` | `AGENTS.md` (Do not touch) | guard; implementer; architecture-reviewer check |
| Onion layering, `deps:validate`, test doubles per ring | [`server/AGENTS.md`](../../server/AGENTS.md), `onion-architecture` | preloads; architecture-reviewer; test-writer |
| Client layout, data flow, strings, helper tests | [`client/AGENTS.md`](../../client/AGENTS.md), `frontend-architecture` | preloads; implementer self-check; test-writer |
| Typological tests, `.it.test.ts`, hermetic mocks; e2e on seed data | [`TESTING.md`](../../TESTING.md), [`e2e/AGENTS.md`](../../e2e/AGENTS.md) | test-writer |
| Untrusted content through `wrapUntrusted`; grounding gate intact | `AGENTS.md`, `reviewer-core/AGENTS.md` | planner, implementer; security-reviewer (`repo/untrusted-not-fenced`), architecture-reviewer (grounding gate) |
| Read `INSIGHTS.md` first; `engineering-insights` at the end | `AGENTS.md` (Read when) | planner, implementer, test-writer |
| Where a document goes; ADRs in `docs/decisions/` | [`docs/README.md`](../../docs/README.md) | doc-writer placement table |
| PRs only after `/pr-self-review` | [`../settings.json`](../settings.json) | guard denies `gh pr`, commits |

**Design choices with no source behind them:** the models (`opus` where
judgement dominates — brainstorm, planner, architecture-reviewer,
security-reviewer; `sonnet` elsewhere);
one responsibility per agent; the implementer stops on a mismatch instead of
rewriting the plan; the plan-verifier statuses (met / partial / not met /
cannot verify — no standard found) and all verdict names; the
diagram-type-per-purpose mapping.

## Changing an agent

- Keep the description short: what the agent does, when to use it, what it
  returns.
- A new role, protected path or command goes into `ROLES` in
  `hooks/guard.mjs` with allowed and denied cases in `guard.test.mjs`, not
  only into the prompt.
- If a skill is added to `routing.json`, add it to the planner's "Skill map"
  and to the skill tables of the implementer and test-writer, so the plan,
  the build, the tests and the review stay aligned.
- Agents are loaded at session start: open a new session (or `/agents`) to
  pick up a change.
