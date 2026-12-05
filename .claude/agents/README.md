# Agents

Custom Claude Code sub-agents for the DevDigest project. This README is a **map** — see each agent's own file for its rules.

## The flow

```
user feature request
       │
       ▼
   [ planner ] ─────── writes ───────▶ docs/plans/<slug>.md
                                              │
                      ┌───────────── reads ───┴─── reads ─────────┐
                      ▼                                           ▼
          [ implementer-backend ]                        [ implementer-ui ]
                      │                                           │
       server/** · reviewer-core/**                           client/**
       server/src/vendor/shared/**                          (reads shared, never writes)
                      │                                           │
                      └──────── structured reports ───────────────┘
                                   back to parent
                                        │
                      ┌─────────────────┼─────────────────┐
                      ▼                 ▼                 ▼
          [ plan-verifier ]  [ architecture-reviewer ]  [ test-writer ]
          (read-only · cites (read-only · cites          (writes tests
          per-REQ/step proof) per-finding proof)         under *.test.ts
                      │                 │                 and *.it.test.ts)
                      └─────────────────┼─────────────────┘
                                        ▼
                                  parent arbitrates
                                        │
                                        ▼
                                 [ doc-writer ]
                      writes README / INSIGHT.md / TESTING.md /
                      AGENTS.md / docs/** · never source
                                        │
                                        ▼
                               final report to user
```

Planner runs first; the two implementers launch **in parallel** from a single parent turn with the plan path as input. After implementers return, the three read-only reviewers (`plan-verifier`, `architecture-reviewer`) and the test-closer (`test-writer`) run in parallel; `doc-writer` runs last, sequentially.

## Agents

### [researcher.md](./researcher.md)
- **Responsibility:** Read-only research across the project and the public web.
- **Access:** `Read, Grep, Glob, WebFetch, WebSearch, Bash` (read-only allowlist), `AskUserQuestion`. No `Write`, `Edit`, `Agent`.
- **Model:** `sonnet`
- **Input:** A research question (text).
- **Output:** Structured markdown report in the reply (no files written).

### [planner.md](./planner.md)
- **Responsibility:** Turns a feature request into a self-contained implementation plan the two implementers can execute without follow-up.
- **Access:** `Read, Grep, Glob, Write` (scoped to `docs/plans/**` only), `Bash` (read-only allowlist), `Skill`. No `Edit`, no `Agent`.
- **Model:** `sonnet`
- **Input:** A feature request (text).
- **Output:** Plan file at `docs/plans/<slug>.md` + a one-line pointer message. The plan contains `## Requirements`, `## Contracts`, `## Backend steps`, `## UI steps`, `## Skills to invoke`, `## Validation`.

### [implementer-backend.md](./implementer-backend.md)
- **Responsibility:** Executes `## Backend steps` and `## Contracts` of a plan. Owns writes to shared Zod contracts.
- **Access:** `Read, Write, Edit, Grep, Glob, Bash` (scoped: `pnpm -C server`, `npm --prefix reviewer-core`, read-only git), `Skill`. No `Agent`.
- **Model:** `sonnet`
- **Input:** Plan file path (`docs/plans/<slug>.md`).
- **Output:** Code changes under `server/**`, `reviewer-core/**`, `server/src/vendor/shared/**`. Structured report in reply (status, per-step acceptance + red-flag, requirements coverage, verification run).

### [implementer-ui.md](./implementer-ui.md)
- **Responsibility:** Executes `## UI steps` and `## Contracts` of a plan. Reads shared contracts, never writes them.
- **Access:** `Read, Write, Edit, Grep, Glob, Bash` (scoped: `pnpm -C client`, read-only git), `Skill`. No `Agent`.
- **Model:** `sonnet`
- **Input:** Plan file path (`docs/plans/<slug>.md`).
- **Output:** Code changes under `client/**`. Structured report in reply (status, per-step acceptance + red-flag, requirements coverage, blocked-on-backend list, manual-verification list, verification run).

### [test-writer.md](./test-writer.md)
- **Responsibility:** Writes tests across all four suites (server hermetic `*.test.ts`, server integration `*.it.test.ts` via testcontainers, client RTL `*.test.ts(x)`, `reviewer-core` hermetic). Routes by target path. Never edits production code.
- **Access:** `Read, Write, Edit, Grep, Glob, Bash` (scoped: `pnpm -C server`, `pnpm -C client`, `npm --prefix reviewer-core`, read-only git), `Skill`. No `Agent`.
- **Model:** `sonnet`
- **Input:** A plan file path, a module/file path, or a diff range.
- **Output:** New/updated `*.test.ts(x)` / `*.it.test.ts` files + a structured report (tests added, skills invoked, coverage of input, gaps left open).

### [architecture-reviewer.md](./architecture-reviewer.md)
- **Responsibility:** Read-only architectural audit of a diff or module against the dependency rule (onion), ports/adapter split, composition-root discipline, response-schema serializer discipline, and module cohesion. Every finding cites `file:line` proof + skill rule; vague findings are dropped.
- **Access:** `Read, Grep, Glob, Bash` (read-only allowlist), `Skill`. No `Write`, `Edit`, `WebFetch`, `WebSearch`, `Agent`, `AskUserQuestion`.
- **Model:** `sonnet`
- **Input:** A plan file path, a diff range (e.g., `main...HEAD`), or a module path.
- **Output:** Structured findings report with severity (CRITICAL / MAJOR / MINOR / INFO), each pinned to a skill rule and cited with `file:line`.

### [plan-verifier.md](./plan-verifier.md)
- **Responsibility:** Read-only plan-to-reality verifier. Walks every REQ-N and every step (B-N, U-N) in a plan and reports whether it shipped, whether its Acceptance holds, and whether its Red-flag check passes. Never substitutes general review for the per-point check.
- **Access:** `Read, Grep, Glob, Bash` (read-only git + Acceptance commands named by the plan), `Skill`. No `Write`, `Edit`, `WebFetch`, `WebSearch`, `Agent`, `AskUserQuestion`.
- **Model:** `sonnet`
- **Input:** A plan file path (`docs/plans/<slug>.md`) + optional diff range.
- **Output:** Exhaustive per-requirement and per-step verdict matrix (SATISFIED / PARTIAL / UNSATISFIED / BLOCKED), plan-vs-reality drift, red-flag triggers, and a one-line recommendation to the parent (`accept` / `re-run` / `re-plan` / `escalate`).

### [doc-writer.md](./doc-writer.md)
- **Responsibility:** Translates a shipped plan + diff into project documentation. Decides destination by content type — per-session learning → module `INSIGHT.md` (append-only, dated); cross-cutting invariant → root `AGENTS.md`; user-visible feature → `README.md`; testing practice → `TESTING.md`; feature doc → `docs/**`. Writes/edits docs only; never source.
- **Access:** `Read, Write, Edit, Grep, Glob, Bash` (read-only git + `date`), `Skill`. No `Agent`.
- **Model:** `sonnet`
- **Input:** Plan path + diff range + reviewer reports (plan-verifier, architecture-reviewer, test-writer); or just a diff range; or a specific doc-update request.
- **Output:** Edited docs + a report listing docs touched with placement rationale, INSIGHT entries added (dated), and open documentation debt.

## How planner and implementers chain

1. **Plan.** Parent invokes `planner`. It explores the repo read-only, writes `docs/plans/<slug>.md`, and replies with the path.
2. **Execute in parallel.** Parent launches `implementer-backend` and `implementer-ui` in the same turn, passing the plan path to both. Scopes are disjoint (`server/**` vs `client/**`), so they do not race on source files.
3. **Shared-contract handoff.** When a shared Zod schema changes, backend writes `server/src/vendor/shared/**` first. UI codes against the planned shape; if the file isn't updated yet, UI marks the step `blocked on B<n>` and continues with non-blocked work.
4. **Report.** Each implementer returns a fixed-anchor report (status, steps with `Acceptance` + `Red-flag` results, requirements coverage, verification output). Parent diffs the two reports to decide next action.

### Per-step task shape

Every step in a plan has: `Requirement`, `Depends on`, `File(s)`, `Change`, `Skills`, `Tests`, `Acceptance`, `Red-flag check`. Implementers execute in dependency order, invoke the listed skills via the `Skill` tool before touching code, self-verify with vitest + typecheck, and must actively check the red-flag before marking a step done. Strict mode: on any skill-vs-plan conflict or triggered red-flag, STOP and report — never silently fix.

## How the quality-gate agents chain after implementers

1. **Parallel review.** Once both implementers return, the parent launches `plan-verifier`, `architecture-reviewer`, and `test-writer` **in parallel** from a single turn. Inputs: the plan path and the branch diff range. Scopes don't race: the two verifiers are read-only; `test-writer`'s only write surface is `**/*.test.ts(x)` and `**/*.it.test.ts`.
2. **Complementary, not overlapping.** `plan-verifier` checks compliance against the plan (did each REQ ship? did each Acceptance hold?). `architecture-reviewer` checks architectural quality *independent* of the plan (does the diff honor the dependency rule, response discipline, module cohesion?). Both return cited `file:line` proofs — no proof, no finding.
3. **Parent arbitrates.** Three reports converge. The parent decides: `accept`, `re-run <implementer> on <step-ids>`, `re-plan`, or `escalate to human`. Neither reviewer blocks on its own authority; both are report-only.
4. **Sequential doc pass.** Once the diff is accepted, `doc-writer` runs sequentially with the plan, diff, and the three reviewer reports. It routes content by the placement table (learning → `INSIGHT.md`; invariant → `AGENTS.md`; feature → `README.md`; test convention → `TESTING.md`; design doc → `docs/**`). `doc-writer` writes docs only; it has no authority over source.

## Resources used to build planner & implementers

### External

- [Claude Code — Sub-agents (official docs)](https://code.claude.com/docs/en/sub-agents) — canonical frontmatter shape (`name`, `description`, `tools`, `model`), tool restriction, context isolation (sub-agents start with no conversation history).
- [Run Claude Code Subagents in Parallel Without Clobbering](https://youcanbuildthings.substack.com/p/run-claude-code-subagents-in-parallel) — parallel-execution pitfalls (silent file collisions), handoff-file pattern over JSON, single-writer rules for shared files.
- [Claude Code Subagents: how to write custom subagents](https://fablerlabs.com/claude-code-subagents) — anti-patterns catalogue (single responsibility, specific descriptions, `disallowedTools` usage).
- [Claude Code Subagents Guide: Frontmatter & Failure Modes](https://yozm.blog/en/claude-code-subagent-productivity-guide) — description-length caveats, proactive-invocation triggers in `description:`.
- [Claude Code Subagents and Multi-Agent Workflows 2026](https://explainx.ai/blog/claude-code-subagents-multi-agent-workflows-2026) — planner → implementer chaining patterns, strict-mode stop-and-report discipline.

### Internal

- [`../../AGENTS.md`](../../AGENTS.md) — project invariants baked into every agent: `LocalNoAuthProvider`, grounding mandatory, `INJECTION_GUARD` on untrusted text, mixed package managers (`pnpm` for server/client, `npm` for `reviewer-core`), secrets off-repo, migrations not auto-applied.
- [`researcher.md`](./researcher.md) — baseline agent template. Frontmatter shape, read-only `Bash` allowlist, structured-output protocol, and the "stop and report" pattern were copied forward to planner + implementers.
- [`../skills/README.md`](../skills/README.md) — skill catalogue. Implementers invoke skills via the `Skill` tool on demand; no skill bodies are preloaded into context.
- Module `INSIGHT.md` files (linked from `AGENTS.md`) — per-module learnings the planner consults when scoping steps. Implementers may append to them via the `engineering-insights` skill.

## Resources used to build quality-gate & doc agents

### External

**General (applies to all four)**
- [Claude Code — Sub-agents (official docs)](https://code.claude.com/docs/en/sub-agents) — canonical frontmatter fields, context isolation (sub-agents start fresh — no prior conversation history), `permissionMode` for read-only reviewer-type agents.
- [Claude Code Subagents Guide: Frontmatter & Failure Modes](https://yozm.blog/en/claude-code-subagent-productivity-guide) — named failure modes: file-collision risks under parallel execution, "over-trusting reviewers" (reviewers find something even when the work is fine), excessive-parallelization token waste.
- [How to Build Custom Sub-Agents in Claude Code: YAML, Tools, and Triggers](https://www.mindstudio.ai/blog/build-custom-sub-agents-claude-code-yaml) — fixed four-field finding schema (location + problem + reason + fix) with categorical severity; the closest published analog to DevDigest's `file:line` + skill-rule citation requirement.

**test-writer**
- [AI Agents for Unit Test Generation: A Practical Guide](https://www.dbedford.dev/blog/ai-agents-unit-testing) — the "plan before generation" gate that prevents tautological tests; agents excel at structure, humans decide correctness.
- [Testing React and Next.js Applications: The Complete 2026 Guide](https://qaskills.sh/blog/react-nextjs-testing-complete-guide) — Vitest branch-coverage thresholds, RTL query-priority order, anti-patterns to avoid (fireEvent vs userEvent, getByTestId abuse).
- [I replaced my entire test suite with AI agents: Here's what actually broke](https://blog.logrocket.com/replaced-test-suite-ai-agents/) — documented failure modes: happy-path bias, missing error/empty-state coverage, skipped complex stateful flows.

**architecture-reviewer**
- [Adversarial Review: Structured Disagreement for Grounded Agentic Code Review](https://arxiv.org/abs/2608.18167) — reviewer agents converge on false consensus without evidence; mandating structured disagreement with cited proof prevents it. Three-role setup (coder / reviewer / critic-of-the-review) outperforms larger teams.
- [A Multi-Agent Framework for Evidence-Grounded Automated Code Review](https://www.researchgate.net/publication/416504011_A_Multi-Agent_Framework_for_Evidence-Grounded_Automated_Code_Review) — specialized sub-roles each citing concrete diff context; maps to DevDigest's one-skill-per-axis invocation pattern.

**plan-verifier**
- [AgentLTL: A Trace-Verification Framework for Measuring, Enforcing, and Training Procedural Compliance](https://arxiv.org/abs/2607.02599) — per-step procedural compliance verification; the principle "the procedure itself is part of correctness" maps to the Acceptance-and-Red-flag check per step.
- [What Multi-Agent Outputs Need to Pass Enterprise Audit](https://www.augmentcode.com/guides/multi-agent-outputs-n-pass-enterprise-audit) — output must connect each automated decision to source evidence; each plan step resolves to either a `file:line` match or an explicit "NOT FOUND" verdict — no general recommendations substituted.

**doc-writer**
- [Building a Documentation Agent: AI That Writes and Maintains Technical Docs](https://callsphere.ai/blog/building-documentation-agent-ai-writes-maintains-technical-docs) — structured output schema per update (`{file_path, affected_section, old_content, new_content, reasoning}`); changelog as append-only.
- [Docs overhaul: placement rules and page kinds](https://github.com/Pullwright/agent-ops/issues/2087) — without placement rules, doc agents mix as-built reference, decision logs, plans, and reports; validates the placement-table approach.
- [Best Agent Skills for Documentation and Technical Writing in 2026](https://agentndx.ai/blog/best-agent-skills-for-documentation-and-technical-writing-2026) — append-only `MEMORY.md` / learning-log patterns survive context resets; same rationale as DevDigest's `INSIGHT.md` governance.

### Internal

- [`engineering-insights-research.md`](../../engineering-insights-research.md) — governance doc for INSIGHT.md consumed by `doc-writer`.
- [`../../TESTING.md`](../../TESTING.md) — suite map consumed by `test-writer` to route by target path.
- [`../../docs/plans/`](../../docs/plans/) — immutable plan artifacts; consumed by `plan-verifier` and `doc-writer`, never edited.
- Module `INSIGHT.md` files (listed in root `AGENTS.md`) — `doc-writer`'s append targets; one of the canonical set per module.

## Conventions

- **No preloaded skills.** `skills:` frontmatter is intentionally omitted. Agents invoke the `Skill` tool at the moments listed in their body.
- **No `Agent` tool on implementers or researcher.** Sub-agents cannot spawn sub-agents.
- **Disjoint write scopes.** Backend writes `server/`, `reviewer-core/`, `server/src/vendor/shared/`. UI writes `client/`. Neither writes root `package.json` / `pnpm-lock.yaml` — new dependencies are reported, not installed.
- **Plans are immutable during implementation.** Implementers never edit `docs/plans/**`. Changes to a plan mean the planner reruns and writes `<slug>-v2.md`.
- **Model: `sonnet` for all four.** Change per invocation if a planner needs deeper reasoning.
- **Disjoint write scopes (extended for the quality-gate agents).** `test-writer` writes only `**/*.test.ts(x)` and `**/*.it.test.ts`. `architecture-reviewer` and `plan-verifier` write nothing. `doc-writer` writes only docs (`README.md`, `AGENTS.md`, `INSIGHT.md`, `TESTING.md`, `docs/**`). None of them touch source, root `package.json`, or lockfiles.
- **Append-only `INSIGHT.md`.** Only `doc-writer` edits `INSIGHT.md`, and only via the `engineering-insights` skill, in append-only dated-entry format. Implementers do not append to `INSIGHT.md` during feature work — they report learnings for `doc-writer` to route.
- **Every finding has a proof.** `architecture-reviewer` and `plan-verifier` never emit a claim without `file:line` evidence. A finding without a proof is dropped, not softened. Severity (CRITICAL / MAJOR / MINOR / INFO) is pinned to a skill-rule classification, not vibe-graded.
