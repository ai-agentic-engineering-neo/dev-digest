# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Layering for `server/` and `reviewer-core/`: rings, ports, wiring, and what `pnpm deps:validate` enforces |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [frontend-architecture](frontend-architecture/SKILL.md) | Frontend | Where code goes in `client/`: what a `.tsx` may hold, `constants.ts` / `helpers.ts` / `styles.ts`, where shared code lives, import direction |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [unit-testing](unit-testing/SKILL.md) | Full-stack | Rules for plain `*.test.ts`: fixed clock, cleanup after each test, doubles only at I/O boundaries, LLM via a fake provider, no snapshots of dynamic output, a comment before each assertion |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Append non-obvious lessons to the touched module's `INSIGHTS.md` at wrap-up or as they happen |
| [dependency-checker](dependency-checker/SKILL.md) | Shared | External npm and internal path-alias dependencies across packages: Mermaid graph, size table, P0–P2 findings |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [run-plan](run-plan/SKILL.md) | Workflow | Runs an approved `docs/plans/<slug>.md` through the project subagents in a fixed order: implementer per package lane, plan-verifier, fixes, reviewers, doc-writer |
| [workflow-retro](workflow-retro/SKILL.md) | Workflow | Measures a pipeline run from the session logs on disk (tokens, cache read, tool calls, duration, concurrency, per agent, subagents included in `deep` mode), turns it into concrete actions and appends a row to `docs/retros/ledger.md` |
| [pr-self-review](pr-self-review/SKILL.md) | Workflow | The gate before a pull request: reviewers per skill lens from `routing.json`, a script-made verdict, and a hook that refuses to open a PR without it. User-invoked only |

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
