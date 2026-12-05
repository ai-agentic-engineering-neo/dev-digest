# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Captures non-obvious learnings into per-module INSIGHT.md; closes the knowledge loop |
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Enforces onion/clean layering for the Fastify + Drizzle + Zod backend — ports, adapters, repositories, composition root |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [pr-self-review](pr-self-review/SKILL.md) | Workflow | Pre-PR local check: routes UI/backend diffs through the right skills, enforces DevDigest invariants, blocks merge on any CRITICAL finding |
| [uncovered-branches](uncovered-branches/SKILL.md) | Workflow / Testing | Pre-PR branch-coverage gate: enumerates decision points added by the diff, overlays v8 counters, reports uncovered gaps + test skeletons |
| [edge-cases](edge-cases/SKILL.md) | Workflow / Testing | Pre-PR semantic-coverage gate: for test files in the diff, flags missing scenarios from a fixed taxonomy (nullish / empty / boundary / error / partial failure / timezone / idempotency / concurrency) with per-gap skeletons |
| [over-mocking](over-mocking/SKILL.md) | Workflow / Testing | Pre-PR mock-sprawl gate: AST-walks test files for `vi.mock` / `vi.fn` / `vi.spyOn`, classifies assertions as behavioral vs tautological, blocks on domain-mocks-domain and repo-with-driver patterns |
| [flaky-tests](flaky-tests/SKILL.md) | Workflow / Testing | Pre-PR determinism gate: flags real timers, wall-clock reads, un-awaited async, shared module state, real network, un-seeded randomness, and `buildApp()` without close; separates hermetic from `*.it.test.ts` suites |
| [breaking-change](breaking-change/SKILL.md) | Workflow / Compatibility | Pre-PR cross-boundary contract gate: for HTTP routes, shared Zod/TS types, Drizzle schema + migrations, `Container` getters, `reviewer-core` exports, SSE events and agent prompts, grep-verifies in-repo consumers and blocks on CRITICAL breaks (live callers, destructive migration, error-envelope change) |
| [response-schema](response-schema/SKILL.md) | Workflow / API | Pre-PR response-shape gate: every Fastify route declares `schema.response`, handler never returns a raw Drizzle row, no hand-rolled error envelope, no `z.unknown()` on public endpoints, no `reply.send(err)`; cross-checks handler TS return type against the declared Zod schema |
| [breaking-change](breaking-change/SKILL.md) | Workflow / Compatibility | Pre-PR cross-boundary contract gate: for HTTP routes, shared Zod/TS types, Drizzle schema + migrations, `Container` getters, `reviewer-core` exports, SSE events and agent prompts; grep-verifies in-repo consumers, blocks CRITICAL breaks |
| [semver-discipline](semver-discipline/SKILL.md) | Workflow / Versioning | Pre-PR classifier: scores each workspace as MAJOR / MINOR / PATCH / NO-BUMP (inheriting `breaking-change` output as MAJOR), checks `package.json` bump + PR title + CHANGELOG agree, blocks MAJOR-shipped-as-PATCH and cross-workspace skew |
| [deprecation-policy](deprecation-policy/SKILL.md) | Workflow / Lifecycle | Pre-PR enforcer for `@deprecated` symbols: requires replacement pointer + removal target + `### Deprecated` CHANGELOG entry + test coverage; blocks early removal (before 1 MINOR), dual-column hard-drops without the three-PR dance, and replacement pointers that don't exist |

## What Are Skills?

Skills are modular packages that extend the AI agent with specialized knowledge and workflows. Unlike rules (always applied) or agents (invoked for specific tasks), skills are loaded on-demand when the agent determines they're relevant.

### Skills vs Rules vs Commands vs Agents

| Type | Scope | Loaded | Purpose |
|------|-------|--------|---------|
| **Rules** (`.mdc`) | Project conventions | Always or by file pattern | Persistent guardrails |
| **Commands** (`.md`) | User actions | On `/command` invocation | Slash commands |
| **Skills** (`.md`) | Domain knowledge | On-demand by agent | Specialized knowledge |
| **Agents** (`.md`) | Workflows | Via Task tool | Subagent orchestration |

## Creating New Skills

Each skill has:

- `SKILL.md` — Main skill file with rules and conventions (required)
- `examples.md` — Code examples showing good/bad patterns (recommended)
- `references.md` — Sources and rationale (optional)
