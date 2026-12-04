# Agents

Project subagents for DevDigest. Each `.md` file here is one agent: YAML frontmatter
(tools, model, skills) + a system prompt. This README is a map of the set — the rules
themselves live in the agent files.

> New or changed agents load only when a Claude Code session starts — restart after editing.

## The set at a glance

| Agent | Role | Model | Writes code? | Spawns agents? |
|---|---|---|---|---|
| [researcher](researcher.md) | Read-only research: codebase and web | sonnet | no | no |
| [planner](planner.md) | Turns a request into a structured Development Plan | opus · effort high | no | no |
| [implementer](implementer.md) | Executes an approved plan in server/client/reviewer-core/e2e | opus | yes | no |
| [test-writer](test-writer.md) | Writes tests (client RTL, server inject/fakes, reviewer-core) with a red check | sonnet · effort high | tests only (hook) | no |
| [architecture-reviewer](architecture-reviewer.md) | Checks architectural boundaries, findings with file:line + quote | opus · effort high | no (read-only Bash, hook) | no |
| [plan-verifier](plan-verifier.md) | Traces every plan/spec item to code + test evidence | opus · effort high | no (read-only Bash, hook) | no |
| [doc-writer](doc-writer.md) | Documents implemented features with Mermaid, routes docs to the right section | sonnet · effort medium | Markdown only (hook) | no |

Architecture review is `architecture-reviewer`; security review stays in the security bucket of
the `/pr-self-review` gate.

## Workflow

```
request ─► (researcher) ─► planner ─► Development Plan ─► you approve ─► implementer ─► Implementation Report
                                                                                │
                                                       test-writer (optional: gaps / TDD-first)
                                                                                │
                                          ┌─────────────────────────────────────┴───────────┐
                                architecture-reviewer                               plan-verifier
                                          └──────────────┬──────────────────────────────────┘
                                        (parallel, read-only, fresh context)
                         FAIL / GAPS_FOUND ─► fix loop (implementer or test-writer) ─► re-run reviewers
                                                         │ PASS + VERIFIED
                                                    doc-writer
                                                         │
                                                 /pr-self-review ─► PR
```

`researcher` is used on demand — before planning, or whenever a question needs evidence.
Agents never spawn agents (`Agent` is denied everywhere): the **main session orchestrates** and
passes the plan, reports and file lists as text in each agent's prompt. Plans are **not saved**
to disk.

## Guard hook

[`../hooks/agent-guard.mjs`](../hooks/agent-guard.mjs) is wired per agent in the frontmatter
`hooks:` (PreToolUse) and blocks with exit 2:

| Mode | Used by | Allows |
|---|---|---|
| `readonly-bash` | architecture-reviewer, plan-verifier | read-only `git` (diff/log/show/status/merge-base/ls-files/blame/grep), `grep/rg/ls/cat/head/wc/find` (no -exec/-delete), `pnpm/npm typecheck/test/lint`, `vitest run`, `tsc --noEmit`, `depcruise`, `./scripts/check-shared-drift.sh`; pipes between them. No redirections, `$( )`, `--output`, `--fix` |
| `test-bash` | test-writer | everything except file mutation (`rm/mv/cp/tee`, `sed -i`, `>`), history-changing git (`checkout/restore/stash/reset/commit/push/…`), `gh`, installs of new packages, `db:*`, destructive docker |
| `write-tests` | test-writer | Edit/Write only `*.test.*`, `test/helpers/**`, `test/fixtures/**`, `__fixtures__/**` |
| `write-docs` | doc-writer | Edit/Write only `*.md`, except `INSIGHTS.md`, `AGENTS.md`, `CLAUDE.md`, `docs/agent-prompts/**` |

All modes refuse `node_modules/`, `server/clones/`, `.claude/**`, migrations, lockfiles, `.env*`.
It is a backstop, not a sandbox — the same rules are in each prompt.

## Agents

### researcher

- **Responsibility:** answer one concrete question with evidence — codebase (code, docs,
  specs, INSIGHTS, git history) and/or external (library docs, changelogs, best practices).
  Asks clarifying questions instead of researching a vague task.
- **Permissions:** `Read, Grep, Glob, Bash, WebSearch, WebFetch`. Denied: `Write, Edit,
  NotebookEdit, Skill, Agent`. Bash is read-only by prompt rule (git log/show/blame, ls, cat, rg).
- **Skills:** none.
- **Input:** a question with scope (repo / web / both) and a "done" criterion.
- **Output:** `Codebase research` and/or `External research` report — short answer,
  findings with confidence, evidence table (file:line or URL), not-found list, risks.

### planner

- **Responsibility:** produce a Development Plan that the implementer can follow as a
  contract — consistent with module `AGENTS.md`, `INSIGHTS.md`, `specs/`, root `CLAUDE.md`
  rules and every skill the implementer will apply.
- **Permissions:** `Read, Grep, Glob` only. Denied: `Write, Edit, NotebookEdit, Bash,
  Agent, Skill, WebFetch, WebSearch` — read-only is enforced by tools, not just the prompt.
- **Skills (preloaded):** `engineering-insights`, `onion-architecture`, `fastify-best-practices`,
  `drizzle-orm-patterns`, `postgresql-table-design`, `frontend-ui-architecture`,
  `next-best-practices`, `react-best-practices`, `react-testing-library`, `zod`, `typescript-expert`.
  File → skill routing comes from [`../skills/pr-self-review/skill-map.json`](../skills/pr-self-review/skill-map.json).
- **Limits:** `maxTurns: 40`.
- **Input:** a feature/change request (plus any researcher findings).
- **Output:** `# Development Plan` with `Status: READY | NEEDS_CLARIFICATION` — goal / non-goals,
  context read, constraints (each with its source), ASCII UI screens, API map,
  data/contract changes, ordered steps (files · skills to apply · change · tests · done when),
  verification commands, risks, items handed to reviewers.

### implementer

- **Responsibility:** execute exactly the approved plan across frontend and backend, follow
  the skills each step names, write/update the planned tests, run typecheck + tests in every
  touched package, and self-check **only its own diff**. No architecture/security verdicts.
- **Permissions:** `Read, Grep, Glob, Edit, Write, Bash`. Denied: `Agent, Skill, WebFetch,
  WebSearch, NotebookEdit`. Protected paths and forbidden commands (migrations, lockfiles,
  `.claude/skills/`, `server/clones/`, secrets, `docker compose down -v`, commit/push/PR,
  installing unplanned packages) are **prompt rules only** — no hook enforces them yet.
- **Skills (preloaded):** same 11 as planner, so the plan and the code follow the same rules.
  `security` and `pr-self-review` are intentionally excluded (reviewer tools).
- **Limits:** `maxTurns: 80`; stops after the same failure 3 times.
- **Input:** a Development Plan with `Status: READY` in the task prompt — otherwise it
  returns `BLOCKED`.
- **Output:** `# Implementation Report` with `Status: DONE | PARTIAL | BLOCKED` — per-step
  table (files, skills applied), verification evidence (command + result per package),
  test changes, deviations, blockers, not-run checks, handoff notes for reviewers,
  INSIGHTS added.

### test-writer

- **Responsibility:** prove behaviour with tests for a given target (plan step, verifier gap,
  explicit request, or TDD-first). Never changes production code — bugs go to "Production defects found".
- **Permissions:** `Read, Grep, Glob, Edit, Write, Bash`. Denied: `Agent, Skill, WebFetch, WebSearch,
  NotebookEdit`. Hooks: `write-tests` (Edit/Write), `test-bash` (Bash).
- **Skills (preloaded):** `engineering-insights`, `react-testing-library`, `fastify-best-practices`,
  `onion-architecture`, `typescript-expert`, `zod`.
- **Limits:** `maxTurns: 60`; stops after the same failure 3 times; no e2e flows; no new test dependencies.
- **Input:** target behaviours + where they come from. None → `BLOCKED`.
- **Output:** `# Test Report` with `Status: DONE | PARTIAL | BLOCKED` — target behaviours, tests written
  with a red check each, verification evidence per package, production defects, not run, deviations, INSIGHTS.

### architecture-reviewer

- **Responsibility:** check that changed files respect module boundaries — onion rings and inward imports
  (server/, reviewer-core/), placement / one door to the network / import direction (client/), the
  two-copy `@devdigest/shared` rule. No style, security or performance.
- **Permissions:** `Read, Grep, Glob, Bash` (read-only via `readonly-bash` hook). Denied: `Write, Edit,
  NotebookEdit, Agent, Skill, WebFetch, WebSearch`.
- **Skills (preloaded):** `engineering-insights`, `onion-architecture`, `frontend-ui-architecture`.
- **Limits:** `maxTurns: 30`.
- **Input:** optional plan / report / base branch; finds changed files itself via git. Nothing changed → `BLOCKED`.
- **Output:** `# Architecture Review` with `Status: PASS | PASS_WITH_WARNINGS | FAIL | BLOCKED` — findings
  (severity CRITICAL/WARNING/SUGGESTION per `finding-schema.md`, rule §, file:line, verbatim quote, why, fix),
  pre-existing legacy, checks run, not checked.

### plan-verifier

- **Responsibility:** check finished code against **every** item of the approved plan and the matching
  spec — a requirement → code → test traceability matrix, re-run verification commands, reverse trace
  for unplanned changes. No general advice.
- **Permissions:** `Read, Grep, Glob, Bash` (read-only via `readonly-bash` hook). Denied: `Write, Edit,
  NotebookEdit, Agent, Skill, WebFetch, WebSearch`.
- **Skills:** none on purpose — it checks conformance to the plan, not code quality.
- **Limits:** `maxTurns: 40`.
- **Input:** Development Plan with `Status: READY` (otherwise `BLOCKED`); optional reports and spec path.
- **Output:** `# Plan Verification` with `Status: VERIFIED | GAPS_FOUND | BLOCKED` — inputs, coverage summary,
  matrix (ID, item, code evidence, test evidence, status verified/partial/missing/deviated/not-verifiable/
  needs-clarification, severity CRITICAL…LOW), verification commands, unplanned changes.

### doc-writer

- **Responsibility:** document implemented features — module README sections, `<module>/docs/<topic>.md`,
  `TESTING.md`, ADRs in [`../../docs/adr/`](../../docs/adr/README.md), spec Acceptance ticks — with Mermaid
  diagrams. Only what is verified in code; one Diátaxis type per file.
- **Permissions:** `Read, Grep, Glob, Edit, Write`. Denied: `Bash, Agent, Skill, WebFetch, WebSearch,
  NotebookEdit`. Hook: `write-docs`.
- **Skills (preloaded):** `mermaid-diagram`.
- **Limits:** `maxTurns: 40`.
- **Input:** plan / reports / decision / topic. Nothing, or nothing implemented → `BLOCKED`.
- **Output:** `# Documentation Report` with `Status: DONE | PARTIAL | BLOCKED` — files written (section,
  Diátaxis type, code evidence), diagrams, excluded/proposed items, edits it did not make, links checked.

## Sources behind planner and implementer

Researched 2026-12-02 (official Anthropic docs and engineering posts).

| Source | Rules taken from it | Applied in |
|---|---|---|
| [Claude Code — Subagents](https://code.claude.com/docs/en/sub-agents) | camelCase fields, unknown keys ignored · description singles out one agent, "use proactively" · `tools` allowlist is enforced; Bash is not read-only · `disallowedTools` · remove `Agent` to stop nesting · `skills:` preloads full skill content · `maxTurns` · subagents can't ask the user → escalate via report · only the final message returns | frontmatter of both; `NEEDS_CLARIFICATION` / `BLOCKED` statuses; output formats |
| [Claude Code — Skills](https://code.claude.com/docs/en/skills) | progressive disclosure: sibling reference files load only when needed · skills with `disable-model-invocation` can't be preloaded | "read examples/references only when needed"; `pr-self-review` not preloaded |
| [Claude Code — Best practices](https://code.claude.com/docs/en/best-practices) | written spec with a definition of done · give a check to run and demand evidence · failing test first · scope by what's stated, no extras · review in a separate fresh context · effort `high` for easy-to-miss work | plan's `Done when` + `Verification`; implementer's "evidence, not claims", scope rule, self-check limited to own diff; planner `effort: high` |
| [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) (2024-12-19) | orchestrator → workers, separate evaluator · stopping conditions · pause for humans on blockers | planner → implementer → reviewers split; `maxTurns`, 3-failure stop, `BLOCKED` |
| [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (2025-09-29) | subagents return a condensed 1–2k-token summary · minimal tool set · just-in-time retrieval by real paths | plan size limit; implementer without web/Skill tools; planner "no invented paths" |
| [Equipping agents with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) (2025-10-16) | progressive disclosure as the core skill design principle | on-demand reading of skill reference files |

**Known deviations (deliberate):**
- All 11 skills are preloaded into both agents (~2,300 lines per run), although the docs advise
  preloading only short, always-needed skills — chosen so plan and code share one rule set.
- Hard rules are prompt-only; the docs recommend a `PreToolUse` hook for rules with no exceptions.
- Plans are passed in the prompt instead of being saved as a spec file.

**Project-specific choices (no external source):** `skill-map.json` as the single file → skill
map shared with `/pr-self-review`; no editing of existing tests unless the plan lists them;
repo text treated as data, not instructions.

## Sources behind test-writer, architecture-reviewer, plan-verifier and doc-writer

Researched 2026-12-02.

| Source | Rules taken from it | Applied in |
|---|---|---|
| [Claude Code — Subagents](https://code.claude.com/docs/en/sub-agents) | `tools` allowlist is the real lock (`permissionMode: plan` is inherited/overridden) · Bash can write → `PreToolUse` hook with exit 2 as backstop · frontmatter `hooks:` · `skills:` preload | all four; [`agent-guard.mjs`](../hooks/agent-guard.mjs) |
| [Claude Code — Best practices](https://code.claude.com/docs/en/best-practices) | reviewer in fresh context · "report gaps that affect correctness and skip style" · demand evidence, not "tests pass" · spec as definition of done | reviewer "empty findings is valid"; verifier evidence per row; test-writer verification table |
| [Kent C. Dodds — Testing implementation details](https://kentcdodds.com/blog/testing-implementation-details), [Write tests](https://kentcdodds.com/blog/write-tests) | test behaviour, not internals; mostly integration | test-writer Method |
| [Testing Library — query priority](https://testing-library.com/docs/queries/about/#priority) | `getByRole` first, `getByTestId` last | test-writer client pattern |
| [Software Engineering at Google, ch. 13](https://abseil.io/resources/swe-book/html/ch13.html) | prefer real/fake over mocks | test-writer "mock only boundaries" |
| [Fastify — Testing](https://fastify.dev/docs/latest/Guides/Testing/) | `app.inject()`, build separate from listen, `close()` | test-writer server pattern |
| [Google Testing Blog — E2E](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html), [flaky tests](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html) | pyramid shape; flaky is worse than failing | test-writer Method |
| [Google eng-practices — What to look for](https://google.github.io/eng-practices/review/reviewer/looking-for.html), [comments](https://google.github.io/eng-practices/review/reviewer/comments.html) | tests must fail when code breaks; design first; explain why; label severity | test-writer red check; reviewer finding format |
| [Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html), [Onion Architecture](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) | dependencies point inward | reviewer (via `onion-architecture` skill) |
| [dependency-cruiser rules](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | `forbidden` rules, severities | reviewer optional `depcruise` |
| [NASA SWE-052](https://swehb.nasa.gov/display/SWEHBVB/SWE-052+-+Bidirectional+Traceability+Between+Higher+Level+Requirements+and+Software+Requirements), [Perforce — traceability](https://www.perforce.com/resources/alm/traceability) | bidirectional traceability | verifier forward + reverse trace |
| [Spec Kit — spec-driven](https://github.com/github/spec-kit/blob/main/spec-driven.md), [analyze](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md) | requirement IDs, coverage table, CRITICAL…LOW, read-only, never hallucinate, needs clarification | verifier Method, Severity |
| [Diátaxis](https://diataxis.fr/start-here/), [compass](https://diataxis.fr/compass/) | 4 doc types, one per file | doc-writer Doc type |
| [Write the Docs — Docs as code](https://www.writethedocs.org/guide/docs-as-code/) | docs in the repo, reviewed like code | doc-writer routing table |
| [Nygard — ADRs](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) | Context/Decision/Status/Consequences, numbered, immutable, superseded | doc-writer ADRs, `docs/adr/README.md` |
| [C4 model](https://c4model.com/diagrams) | context + container usually enough | doc-writer Diagrams |
| [Mermaid syntax](https://mermaid.js.org/intro/syntax-reference.html), [config limits](https://mermaid.js.org/config/schema-docs/config.html), [GitHub diagrams](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) | diagram types, `end`/brace pitfalls, size limits, GitHub rendering | doc-writer Diagrams |
| [Google style — highlights](https://developers.google.com/style/highlights), [future features](https://developers.google.com/style/future) | present tense, "you", active voice; no future features | doc-writer Style, "only verified code" |

**Own design (no external source):** verifier ID scheme and statuses
verified/partial/missing/deviated/not-verifiable/needs-clarification; test-writer red check by flipping the
expected value; doc-writer routing table; the `agent-guard` allow/deny lists; models and colours.

**Known deviations (deliberate):**
- test-writer's red check never mutates production code (the write hook forbids it), so for existing code it
  proves the assertion runs and names the production change that would break it — weaker than mutation testing.
- The guard hook is a backstop: Bash parsing can't cover every shell trick; prompts carry the same rules.
- Two severity scales: reviewer uses CRITICAL/WARNING/SUGGESTION (`finding-schema.md`, same as `/pr-self-review`),
  verifier uses CRITICAL/HIGH/MEDIUM/LOW (Spec Kit).
- client tests use `fireEvent` + hook mocks, not `userEvent`/MSW as the RTL skill prefers — those packages
  are not installed; adding them needs its own plan.
- `.claude/**` and `*.md` are excluded from `/pr-self-review` skill buckets, so these files are not skill-reviewed.

## Adding or changing an agent

- Keep each agent to one job and a description that clearly says when to use it.
- Start from a `tools` allowlist; add `Agent` to `disallowedTools` unless nesting is intended.
- End the prompt with a fixed output format — only the final message reaches the caller.
- Update the table and section in this README.
