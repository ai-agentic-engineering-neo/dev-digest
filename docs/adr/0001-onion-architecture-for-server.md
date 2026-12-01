# ADR 0001: Onion Architecture for `server/`

- **Status:** Accepted
- **Date:** 2026-11-25
- **Scope:** `server/src` (Fastify API). Not `client/`, `reviewer-core/`, `e2e/`.
- **Enforced by:** skill `.claude/skills/onion-architecture/` (rules, bundled dependency-cruiser config, `scripts/check-layers.mjs`)
- **Executed by:** `server/specs/onion-migration.md`

## Context

The server was built as flat modules: `modules/<name>/routes.ts → service.ts → repository.ts`. Some parts
already pointed the right way: outside-world ports (`LLMProvider`, `GitHubClient`, `GitClient`,
`SecretsProvider`, `AuthProvider`) are interfaces in `src/vendor/shared/adapters.ts` with implementations in
`src/adapters/` and test doubles in `adapters/mocks.ts`; `pulls/findings.ts`, `cost.ts` and `status.ts`
were already pure functions. But the dependency direction was not held anywhere:

| Problem (at commit `e35fb7a`) | Example | Why it hurts |
|---|---|---|
| Drizzle queries in route handlers | `pulls/routes.ts` (≈20 `container.db` calls), `settings/`, `workspace/`, `polling/` routes | HTTP knows the schema; logic can't be tested without Fastify + Postgres |
| Services receive the whole `Container` | `repos/`, `reviews/`, `agents/`, `repo-intel/` services | hidden dependencies; any service can reach anything |
| DB row types in application code | `reviews/service.ts` uses `AgentRow` from `db/rows.ts` | schema changes leak into use cases |
| `platform/` imports modules | `platform/container.ts` → agents/reviews repositories, repo-intel service | inner ring depends on outer ring; circular wiring |
| Errors carry HTTP status | `AppError(code, message, statusCode)` thrown from services | business code decides transport details |
| No automated check | — | the rules lived only in reviewers' heads |

This matters now because the DB schema already holds tables for milestones M2–M8. Most upcoming work is
"one more query / one more route" inside existing modules, and agents copy the nearest example. Left as is,
every milestone would add more Drizzle-in-routes and more `Container`-taking services.

## Decision

Adopt Onion Architecture (Palermo) for every module, with dependencies pointing inward only, checked by
dependency-cruiser in CI:

```
src/kernel/                 innermost shared ring: ErrorCode/AppError, branded ids, generic ports; imports nothing
src/modules/<m>/domain/          entities, value objects, pure rules
src/modules/<m>/application/     use cases + ports.ts
src/modules/<m>/infrastructure/  Drizzle repositories + mappers, read models, module adapters
src/modules/<m>/http/            Fastify routes, zod request/response schemas, toDto
src/modules/<m>/index.ts         module composition root: createXModule(deps)
src/composition.ts          app composition root: builds modules, wires cross-module facades, registers jobs
src/platform/container.ts   adapters + runtime only; never imports modules/
src/http/error-status.ts    ErrorCode → HTTP status
```

Within that, four specific decisions were made:

### D1. One folder per ring (not file-name suffixes)

| Option | For | Against |
|---|---|---|
| **Folders `domain/ application/ infrastructure/ http/`** (chosen) | rules are plain path regexes in dependency-cruiser; the ring is visible in every import path and in review; matches the module template | more folders in small modules |
| Suffixes (`*.domain.ts`, `*.repo.ts`) | flat, fewer directories | rules depend on naming discipline; easy to get wrong silently; harder to read import direction |
| Flat modules with "rules by convention" | zero work | the status quo that produced the problems above |

Empty rings are not created (no rules → no `domain/`), but every module has at least `application/`,
`http/` and `index.ts`.

### D2. The domain has its own types — no `@devdigest/shared`, no `zod` in `domain/`

| Option | For | Against |
|---|---|---|
| A. Allow `import type` from `@devdigest/shared` | no work; no mappers; server/client types match automatically | core depends on the API contract (reversed dependency); UI-driven shape (flat fields, strings for dates, `null` for rendering) leaks into rules; the contract exists in **two drifting copies** (`server/` and `client/` vendor); no room for invariants or branded ids |
| **B. Own domain types** (chosen) | real onion: the contract becomes an adapter on the outer ring; rich model (branded `RepoId`/`RunId`, value objects like `Money`, unions for states); API and rules evolve independently through M2–M8; trivial rule: `domain/` imports only `domain/` + `kernel/` | `toDto` / `toDomain` mappers; some duplication in simple entities; larger pilot |
| C. Allow only enum-like primitives from shared | smaller than B | not expressible as a file-level rule, so it erodes into A |

To keep B cheap: `toDto` lives in `http/` and is typed against the contract (`z.infer` of the response
schema), so drift breaks `tsc`, not production; modules without domain logic (`settings`, `workspace`)
have no `domain/` and map port types straight to DTOs in `http/`.

### D3. Migrate every module before M2 (not "new code only")

| Option | For | Against |
|---|---|---|
| A. New code only + frozen baseline | no up-front cost | M2–M8 features land inside legacy modules, so half of new code is legacy-shaped; two architectures side by side; agents copy the old one; the baseline never shrinks |
| B. Pilot one module (`pulls`) + baseline | a living example | the other modules stay in state A; the hardest patterns (`Container` services, jobs, SSE) are not exercised |
| **C. Full migration with a ratchet** (chosen) | one architecture; M2–M8 start clean; baseline only shrinks to zero; moving code changes no behaviour, and route-level / `*.it.test.ts` tests already guard behaviour; use cases gain fast unit tests on fakes | ~7 PRs before M2; regression risk in `reviews` (async runs, SSE); `repo-intel` is large |

Guard rails: one module per PR, move-only (no behaviour change; known bugs fixed only in separate, named
commits), each migrated module gets use-case unit tests. `repo-intel` may run in parallel with M2 behind
its facade. Order and gates: `server/specs/onion-migration.md`.

### D4. Errors carry only a `code`; HTTP status is mapped at the edge

| Option | For | Against |
|---|---|---|
| Keep `AppError(code, message, statusCode)` | no change | business code chooses transport details; the same rule can't be reused by a job or CLI without HTTP semantics |
| **`AppError(code, message, details?)` + `Record<ErrorCode, number>` in `src/http/error-status.ts`** (chosen) | rules stay transport-free; a new code without a status fails `tsc`; one place to review status semantics | touches every `new AppError(..., status)` call site (7 at decision time) |

The response envelope `{ error: { code, message, details } }` and every existing status stay unchanged.

## Consequences

- **Positive:** use cases are testable with in-memory fakes (no Postgres, no `buildApp`); Drizzle is
  confined to `infrastructure/`; cross-module coupling goes through `index.ts` facades and
  `composition.ts` only; violations are caught by `pnpm arch:check` / `check-layers.mjs` in CI, not in review.
- **Negative:** more files and mappers; a module factory per module; a temporary known-violations
  baseline while the migration runs.
- **Transition rules** (until a module is migrated): new code goes into ring folders inside the
  still-flat module, wired by its `index.ts` and called from the legacy `routes.ts` with one line; legacy
  files gain no new DB calls or `Container`-taking services (the checker flags both).
- **Read-side exception:** an `infrastructure/` read model may query any table in `db/schema`
  (e.g. PR-list rollups over `reviews`, `agent_runs`, `findings`). Domain and application never touch tables.
- **Tooling lesson:** in dependency-cruiser, `exclude` removes modules from the graph, so rules targeting
  them never fire; use `doNotFollow` for `src/vendor` and type-only packages.

## Validation

The skill that enforces this ADR was evaluated on six real tasks against this codebase (new endpoint,
new query, module migration, new job, extraction from `run-executor`, PR review), with and without the
skill: assertions passed 100% with the skill vs 48% without
(`.claude/skills/onion-architecture/evals/RESULTS.md`).

## References

- Jeffrey Palermo, [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/), [part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/), [part 4](https://jeffreypalermo.com/tag/onion-architecture)
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- Alexis King, [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)
- Martin Fowler, [Repository](https://martinfowler.com/eaaCatalog/repository.html)
- [dependency-cruiser rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)
- Full source list: `.claude/skills/onion-architecture/references.md`
