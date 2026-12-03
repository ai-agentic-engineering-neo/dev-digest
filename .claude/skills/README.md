# Skills

Reusable AI skills that provide specialized knowledge and workflows. Canonical location is `.claude/skills/` with a symlink at `.cursor/skills/ → ../.claude/skills` for Cursor compatibility. Shared with the team via version control.

## Catalog

| Skill | Scope | Description |
|-------|-------|-------------|
| [fastify-best-practices](fastify-best-practices/SKILL.md) | Backend | Fastify routes, plugins, JSON-schema validation, error handling |
| [drizzle-orm-patterns](drizzle-orm-patterns/SKILL.md) | Backend | Drizzle schema, queries, relations, transactions, migrations |
| [onion-architecture](onion-architecture/SKILL.md) | Backend | Onion / ports & adapters layering for `server/` + `reviewer-core/`: rings, import direction, thin routes, repositories, transactions, dependency-cruiser guard + ratchet, `new-module.mjs` generator, reference module `pulls` (v1.1.0) |
| [postgresql-table-design](postgresql-table-design/SKILL.md) | Backend | Postgres schema design, data types, indexing, constraints |
| [next-best-practices](next-best-practices/SKILL.md) | Frontend | Next.js App Router, RSC boundaries, data fetching, optimization |
| [react-best-practices](react-best-practices/SKILL.md) | Frontend | React anti-patterns, state management, hooks rules |
| [frontend-ui-architecture](frontend-ui-architecture/SKILL.md) | Frontend | Where code lives in `client/`: pages, `_components`, `lib`, constants/helpers, data layer, imports, Tailwind, i18n; enforced by `pnpm arch` (v1.1.0) |
| [react-testing-library](react-testing-library/SKILL.md) | Frontend | General-purpose React Testing Library guide with Vitest |
| [zod](zod/SKILL.md) | Full-stack | Zod schema validation, parsing, error handling, type inference |
| [typescript-expert](typescript-expert/SKILL.md) | Full-stack | Type-level programming, performance, tooling, migrations |
| [security](security/SKILL.md) | Full-stack | OWASP Top 10:2025, auth, injection, uploads, secrets |
| [mermaid-diagram](mermaid-diagram/SKILL.md) | Shared | Mermaid diagrams in markdown (flowcharts, sequence, ERD, …) |
| [engineering-insights](engineering-insights/SKILL.md) | Shared | Read/append module `INSIGHTS.md` — append-only learnings loop |

## Path → skills map

Single source for which skills apply to which files. The `planner` agent names a
skill and rule for every plan step from this table, and the `implementer` agent
loads skills from it (see [../agents/README.md](../agents/README.md)). `planner`, `implementer` and
`architecture-reviewer` preload `frontend-ui-architecture` and `onion-architecture`; `test-writer`
preloads `react-testing-library` and `engineering-insights`; `doc-writer` preloads `mermaid-diagram`;
the rest are read or invoked per step. Change it here only — the agents read it instead of keeping their own copy.

| Paths / topic | Skills | Enforced by |
|---|---|---|
| `client/src/**`: file placement, imports, data layer, i18n | `frontend-ui-architecture` | `pnpm arch` (client) |
| `client/src/**`: components, hooks, RSC, App Router | `next-best-practices`, `react-best-practices` | `pnpm typecheck`, `pnpm test` (client) |
| `server/src/**`, `reviewer-core/src/**`: layers, import direction | `onion-architecture` | depcruise (`server/CLAUDE.md`), PostToolUse hook `onion-check.sh` |
| `server/src/modules/**/routes.ts`, plugins | `fastify-best-practices` | server unit / route smoke |
| `server/src/db/**`, repositories, migrations | `drizzle-orm-patterns`, `postgresql-table-design` | `pnpm db:generate`, server integration |
| `@devdigest/shared` contracts, validation: **both** copies `server/src/vendor/shared` and `client/src/vendor/shared` | `zod` | `diff` of both copies, `typecheck` in every consumer, `pnpm build` (client) |
| Non-trivial types, generics, tsconfig aliases | `typescript-expert` | `typecheck` |
| Secrets, user input, auth (implementation reference; review is a separate agent) | `security` | — |
| Existing component/hook tests (only when a plan changes asserted behaviour) | `react-testing-library` | `pnpm test` (client) |
| New tests in `client/src/**/*.test.ts(x)` (test-writer) | `react-testing-library`, `frontend-ui-architecture` (P4 colocation, S3 every namespace) | `pnpm test` (client) |
| New tests in `server/test/**`, `server/src/**/*.test.ts`, `reviewer-core/test/**` (test-writer) | `onion-architecture` (`references/testing.md`, OA-T1), `fastify-best-practices` (route tests via `inject`) | server unit / integration, `npm test` (reviewer-core) |
| `mcp/src/**`: devdigest-mcp stdio server (thin HTTP client, layers `domain` ← `api` ← `tools` ← entry) | `typescript-expert`, `zod`, `security` (rules in `mcp/CLAUDE.md`) | `npm run typecheck`, `npm run arch`, `npm test` (mcp) |
| New tests in `mcp/test/**`, `mcp/src/**/*.test.ts` (test-writer) | `typescript-expert` | `npm test` (mcp) |
| New e2e flows `e2e/flows/*.flow.json` (test-writer) | — (rules in `e2e/CLAUDE.md`) | `./scripts/e2e.sh` |
| Architecture review of a diff (architecture-reviewer) | `onion-architecture`, `frontend-ui-architecture` | depcruise, `pnpm arch` |
| README, `docs/`, ADR, diagrams (doc-writer) | `mermaid-diagram` | manual render check |
| Any module, before and after work | `engineering-insights` | append via `append-insight.mjs` only |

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
