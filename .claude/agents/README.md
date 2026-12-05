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
                      ▼                                           ▼
       server/** · reviewer-core/**                           client/**
       server/src/vendor/shared/**                          (reads shared, never writes)
                      │                                           │
                      └──────── structured report ────────────────┘
                                   back to parent
```

Planner runs first; the two implementers launch **in parallel** from a single parent turn with the plan path as input.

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

## How planner and implementers chain

1. **Plan.** Parent invokes `planner`. It explores the repo read-only, writes `docs/plans/<slug>.md`, and replies with the path.
2. **Execute in parallel.** Parent launches `implementer-backend` and `implementer-ui` in the same turn, passing the plan path to both. Scopes are disjoint (`server/**` vs `client/**`), so they do not race on source files.
3. **Shared-contract handoff.** When a shared Zod schema changes, backend writes `server/src/vendor/shared/**` first. UI codes against the planned shape; if the file isn't updated yet, UI marks the step `blocked on B<n>` and continues with non-blocked work.
4. **Report.** Each implementer returns a fixed-anchor report (status, steps with `Acceptance` + `Red-flag` results, requirements coverage, verification output). Parent diffs the two reports to decide next action.

### Per-step task shape

Every step in a plan has: `Requirement`, `Depends on`, `File(s)`, `Change`, `Skills`, `Tests`, `Acceptance`, `Red-flag check`. Implementers execute in dependency order, invoke the listed skills via the `Skill` tool before touching code, self-verify with vitest + typecheck, and must actively check the red-flag before marking a step done. Strict mode: on any skill-vs-plan conflict or triggered red-flag, STOP and report — never silently fix.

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

## Conventions

- **No preloaded skills.** `skills:` frontmatter is intentionally omitted. Agents invoke the `Skill` tool at the moments listed in their body.
- **No `Agent` tool on implementers or researcher.** Sub-agents cannot spawn sub-agents.
- **Disjoint write scopes.** Backend writes `server/`, `reviewer-core/`, `server/src/vendor/shared/`. UI writes `client/`. Neither writes root `package.json` / `pnpm-lock.yaml` — new dependencies are reported, not installed.
- **Plans are immutable during implementation.** Implementers never edit `docs/plans/**`. Changes to a plan mean the planner reruns and writes `<slug>-v2.md`.
- **Model: `sonnet` for all four.** Change per invocation if a planner needs deeper reasoning.
