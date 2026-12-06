# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Where `server/src` code goes (kernel, module domain/application/infrastructure/http, composition roots), allowed imports, transition rules for flat modules, layer review; bundled dependency-cruiser rules + `scripts/check-layers.mjs` (changed files only); evals in `evals/` |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [frontend-architecture](frontend-architecture/SKILL.md) | Frontend | Where `client/src` code goes (route `_components`, shared `components/`, `lib/` topic modules, `vendor/ui`), helpers vs utils, business-logic layers, naming, barrel policy; enforced by `client/src/lib/architecture.test.ts`; evals in `evals/`; ADR 0002 |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Reads and appends non-obvious lessons to the module's `insights.md` (7 sections, no duplicates); signals when a file needs a cleanup |
| [insights-prune](insights-prune/SKILL.md) | Shared | User-only `/insights-prune`: verifies `insights.md` entries against the code and removes or rewrites proven-stale ones, committed on its own |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Pre-PR gate: routes every changed file to the skills above (`references/routing.json`), runs them as parallel reviewers + deterministic checks, blocks `git push` / `gh pr create|merge` on critical findings via a hook and a `devdigest/self-review` commit status; tests in `scripts/*.test.mjs`, evals in `evals/` |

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
