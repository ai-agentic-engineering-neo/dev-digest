# Severity rubric

One scale for every finding, aligned with the product's `Severity` enum
(`server/src/vendor/shared/contracts/findings.ts`): `CRITICAL | WARNING | SUGGESTION`.

**Severity comes from the map below, not from how bad something feels.** A reviewer may only mark a finding
CRITICAL when it matches a CRITICAL line in its skill's section (or the Global section) **and** the issue is in
code this diff adds or changes. When in doubt between CRITICAL and WARNING, choose WARNING.

## Global

| Severity | Meaning | Effect |
|---|---|---|
| **CRITICAL** | Breaks the build or tests, is exploitable, loses or corrupts data, crashes at runtime for sure, or breaks a hard rule listed below. | **Blocks** the PR and the merge unless the user waives it. |
| **WARNING** | Breaks a skill's review checklist or a recorded pitfall, but the app still works. | Reported, does not block. |
| **SUGGESTION** | Style, naming, optional improvement. | Reported, does not block. |

CRITICAL in any skill:
- Certain runtime crash on a normal path (undefined access on data that is always missing, infinite render loop,
  unhandled rejection that kills the process).
- Data loss or corruption: destructive migration without backfill, a multi-step write outside a transaction where
  a partial failure leaves rows inconsistent, a delete/update without a `where`.
- A security issue that the `security` section rates CRITICAL.

Not findings at all: issues in lines the diff did not touch, the skill's listed "known deviations", violations
already in `server/.dependency-cruiser-known-violations.json`, unless the diff makes them worse.

## Deterministic checks (from `checks.mjs`, no LLM)

| Check | Severity | Waivable |
|---|---|---|
| `typecheck` fails in a touched package | CRITICAL | no |
| `test` fails in a touched package | CRITICAL | no |
| a check could not run (deps missing, command error) | CRITICAL | no |
| `lint:arch` reports a new violation | CRITICAL | yes |
| the `lint:arch` baseline file grew | CRITICAL | yes |
| a `vendor/shared` file changed in one copy but not identically in the other | CRITICAL | yes |
| a provider secret (API key, token, private key), a DB URI with a password for a non-local host, or an added `.env*` file | CRITICAL | yes |
| a generic secret-named literal in added lines (`JWT_SECRET="…"`, `dbPassword = "…"`, env-style `KEY=value`) | WARNING | — |
| schema changed but `drizzle-kit generate` produces a new migration | CRITICAL | yes |
| migration check inconclusive (prompt or timeout) | WARNING | — |
| new `text(…, { enum })` column without a `check()` | WARNING | — |

## onion-architecture

CRITICAL (new or changed code only):
- A route, service or domain file imports `drizzle-orm`, `src/db` or a row type from `db/rows`.
- A Drizzle query outside a repository.
- A domain file imports Fastify, Drizzle, `postgres`, an SDK, `src/adapters` or an outer file of its module.

WARNING: any other item of the skill's review checklist: file in the wrong ring, route doing more than resolve
context → one use case → DTO, new or changed route without `params`/`body`/`response` schema, service taking the
whole `Container`, external system reached without a port, new adapter without a fake in `adapters/mocks.ts`,
hand-written DTO duplicating a contract, missing tests for the ring.

SUGGESTION: names that do not say the role, small placement nits.

## fastify-best-practices

CRITICAL: a handler that sends a reply twice or returns a value after `reply.send`; a thrown error in a
non-awaited callback that escapes the request lifecycle.

WARNING: request data used without schema validation, wrong status codes, async handler mixing `reply.send` and
`return`, plugin registered without encapsulation where it leaks decorators, logging full request bodies.

## drizzle-orm-patterns

CRITICAL: `sql.raw` or string-built SQL with request data (injection); a query on a tenant table without the
`workspace_id` scope (tenancy rule in `server/src/db/schema.ts`); update/delete without `where`.

WARNING: N+1 queries in a loop, multi-step write without a transaction (when it cannot corrupt data), selecting
whole rows to return to the client, duplicating a query that already exists in another repository.

## postgresql-table-design

CRITICAL: migration that drops a column or table, narrows a type, or adds `NOT NULL` without a default or backfill
on a table that has data; a new tenant table without `workspace_id`.

WARNING: `text` enum without a `check()`, missing index on a foreign key used in filters, timestamps without time
zone, nullable column that is always required.

## zod

CRITICAL: none on its own (unvalidated input is a `fastify-best-practices` or `security` finding).

WARNING: `z.any()`/`z.unknown()` where the shape is known, a hand-written type duplicating `z.infer`, a contract
changed without both `vendor/shared` copies (also caught deterministically), `parse` where the error must be
handled (`safeParse`).

## frontend-ui-architecture

CRITICAL (new or changed code only):
- A runtime (value) import from `@devdigest/shared` in client code. It passes tsc and vitest but breaks `next dev`
  (client INSIGHTS). `import type` is fine.
- `fetch` or `api.*` called from a component outside `lib/`.

WARNING: any other item of the skill's review checklist: file not where the placement table says, generic
`utils`/`common`/`misc` names, fat `page.tsx`, imports across routes or upward, duplicated constants or token maps,
hardcoded UI strings or colours, new logic in `helpers.ts`/`lib/` without a colocated test.

## react-best-practices

CRITICAL: a hook called conditionally or in a loop; state set during render causing a render loop.

WARNING: effect with missing or wrong dependencies, derived state copied into `useState`, array index as `key` in
a reorderable list, effects used for data that TanStack Query should own.

## next-best-practices

CRITICAL: server-only code or secrets (non-`NEXT_PUBLIC_` env, Node-only modules) imported into a `"use client"`
module.

WARNING: `"use client"` on a page that does not need it, missing Suspense around async boundaries, data fetching
in a client component where a server component fits, wrong use of async request APIs.

## react-testing-library

CRITICAL: none.

WARNING: a test with no assertion, not awaiting async queries or `userEvent`, `getByTestId` where a role query
works, testing implementation details (internal state, class names).

## security

Mapped from the `security` skill's Severity Classification:
- **CRITICAL** = the skill's CRITICAL and HIGH: injection (SQL, command via `simple-git`/`child_process` with
  request data, path traversal in clone or file paths), auth bypass or missing workspace scoping, IDOR, SSRF from
  user-supplied URLs, hardcoded secrets, secrets or tokens in logs, untrusted PR content reaching an LLM prompt
  without the `<untrusted>` wrapping, shell injection in hook or dev scripts.
- **WARNING** = MEDIUM: missing rate limit, CORS misconfiguration, verbose errors to clients (e.g. raw `e.message`),
  missing input validation.
- **SUGGESTION** = LOW: defence in depth.

Report only exploitable issues with a concrete data-flow path (the skill's "HIGH confidence only" rule).

## typescript-expert

CRITICAL: none.

WARNING: `any`, `as unknown as T`, non-null assertions on external data, `@ts-ignore`/`@ts-expect-error` without a
reason, widened public types.

## INSIGHTS-derived

Reviewers treat every INSIGHTS entry they are given as a check (`rule: "INSIGHTS: <entry title>"`, default WARNING).
These are mapped explicitly:

| Pitfall | Severity |
|---|---|
| Runtime import from `@devdigest/shared` in client code | CRITICAL |
| `docker compose down -v` in scripts or docs as an instruction | CRITICAL (wipes the dev DB) |
| Drizzle `text` enum without a CHECK constraint | WARNING |
| New package script without the raw command in the CI workflow | WARNING |

## Spec conformance

Spec findings never block: `missing` and `partial` criteria → WARNING; code that does the opposite of a stated
behaviour → WARNING marked "contradicts spec", shown in full in the report and the PR summary.
