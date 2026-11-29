# Severity scale for pr-self-review

One scale for every reviewer. Each skill has its own vocabulary (react-best-practices tags rules
CRITICAL/HIGH/MEDIUM, security has severity × confidence, onion-architecture has error/warn).
Map them onto this scale. Only **critical** blocks the PR, so it has the strictest bar.

## The scale

| Severity | Meaning | Blocks? |
|---|---|---|
| **critical** | Merging this would break something real: a bug, a security hole, data loss, or a hard rule of this repo that CI or another agent depends on. | Yes |
| **high** | A real defect or a clear rule violation, but nothing breaks right away: missing response schema, missing tests for new logic, a performance trap. | No, but listed first |
| **medium** | Hurts maintainability or the conventions: naming, misplaced helper, duplication. | No |
| **low** | Style or a suggestion. Report at most a few of these. | No |

## A finding is critical only if ALL of these hold

1. It is on a line this change **adds or modifies**, or something this change newly makes
   reachable. Old code is not your concern: report it as `high` at most, or not at all.
2. You can quote the offending code in `evidence` and name the concrete failure: what input or
   state, what goes wrong.
3. Your `confidence` is `high`: you read the surrounding code and the failure is not hypothetical.
4. It fits one of the categories below.

If any of the four fails, use `high`. `finalize.mjs` demotes criticals that miss 1 or 3
automatically, and an independent verifier re-checks every critical that remains. A false critical
blocks someone's PR, so when in doubt, it is `high`.

## What counts as critical, per skill

- **security**: injection (SQL via `sql.raw`/string concatenation, command via `exec` with input,
  path traversal), missing auth/workspace check on a route that touches another workspace's data,
  secrets or tokens in code or logs, XSS through `dangerouslySetInnerHTML` with untrusted data,
  SSRF via user-controlled URLs. Security's own CRITICAL, and HIGH that is exploitable with high
  confidence.
- **onion-architecture**: a new import that breaks the dependency rule (`domain/` importing
  drizzle/zod/fastify/shared contracts; `application/` importing `db/` or `Container`; a route
  running Drizzle queries). The deterministic `check-layers.mjs` already reports import
  violations; add only what it can't see, for example a use case that receives `Container`.
  Misplaced but harmless code is `high`/`medium`.
- **frontend-architecture**: an import against the zone direction (`lib` → `components`, a route
  importing a sibling route's private folder). The guard test covers most of these; naming and
  barrel style are `medium`.
- **react-best-practices**: the skill's CRITICAL rules when they cause a bug in this code:
  conditional hooks, state mutation, missing/unstable `key` that breaks reconciliation, effects
  causing an infinite loop, stale-closure bugs.
- **next-best-practices**: server-only code or secrets reaching a client component, `"use client"`
  boundary that breaks the build, async API misuse that throws at runtime.
- **drizzle-orm-patterns / postgresql-table-design**: a query that skips the `workspaceId` filter,
  a multi-write without a transaction where partial writes corrupt data, a destructive schema change
  without a migration path (dropping a column with data, `NOT NULL` without default on a filled table).
- **fastify-best-practices**: a route without input validation that reaches the DB or the file
  system, an error path that leaks stack traces or internals.
- **zod**: a contract change that makes the server and client disagree on a shape in use;
  `parse` on untrusted input where a throw crashes a handler that lacks error mapping.
- **typescript-expert**: `as any` / `@ts-ignore` that hides a real type error on changed code
  paths. Plain `any` in new code is `medium`.
- **react-testing-library**: never critical. A test that cannot fail (asserts nothing) is `high`.

## Fields

- `rule`: a short kebab-case id of the broken rule (`conditional-hook`, `domain-imports-zod`,
  `sql-injection`). Use the same id for the same problem so `self-review-ignore(<rule>)` works.
- `evidence`: the exact code (one to five lines) copied from the file.
- `why`: the concrete consequence in one sentence.
- `fix`: what to change and where (file, ring, function). Prefer "move X to Y" over "consider".
