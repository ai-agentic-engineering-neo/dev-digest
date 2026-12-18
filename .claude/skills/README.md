# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Onion / ports & adapters for server + reviewer-core: layer import rules, lite module layout, Fastify/Zod/Drizzle/SDK placement, DI, tests per layer |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-architecture](frontend-architecture/SKILL.md) | Frontend | Where files live, component folder anatomy, logic vs UI, server/client boundary, naming, clean functions, imports, re-render hygiene, caching/memoization, SEO |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [unit-testing](unit-testing/SKILL.md) | Full-stack | Rules for plain `*.test.ts`: fixed clock, cleanup, I/O-only mocks, fake LLM provider, no dynamic snapshots, behaviour comment per assertion |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Capture non-obvious lessons into each package's append-only `INSIGHTS.md` (fixed sections, quality gate, safe-append script) |
| [pr-self-review](pr-self-review/SKILL.md) | Shared | Pre-PR gate: routes every changed file to the matching skills, runs deterministic checks, verifies CRITICALs; one CRITICAL blocks `git push` / `gh pr create` / `gh pr merge` |
| [sdd](sdd/SKILL.md) | Shared | `/sdd` — runs the whole Spec Driven Development pipeline (spec → plan → RED/lock → GREEN waves → final gate → bounded fix loop → docs/self-review); 3 user stops + 1 conditional, resumable |
| [run-plan](run-plan/SKILL.md) | Shared | `/run-plan` — cheap autonomous run of an already approved spec+plan (no spec-creator/planner): RED/lock → GREEN (`mode:single\|multi`) → final gate on Sonnet → autonomous fix loop (`max-fix:N`) → docs/self-review; no approval stops |
| [workflow-retro](workflow-retro/SKILL.md) | Shared | Manual retrospective of a finished multi-agent session: deterministic numbers (`scripts/agent/session_report.py`: agents, launch order, tokens by role, anomaly flags, duplicated reads, vs previous run) + interpretation and concrete actions; report stays outside git |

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
