# Severity

Only `critical` blocks. Be strict about what earns it: a false BLOCK costs trust in the gate.

## critical (blocks PR and merge)

All three conditions for LLM findings: **(a)** it is an added/changed line, **(b)** it breaks a hard rule written in a skill (MUST / MUST NOT / "never") or is a real security defect, **(c)** `evidence` quotes the line and `rule` names the rule. Otherwise `finalize.sh` downgrades it to `major`.

Typical criticals in this repo:
- Layer violations in **new** backend code: `routes.ts` -> `drizzle-orm`/`db/*`; `service.ts` -> drizzle/fastify/concrete adapter; adapter -> `modules/**`; business logic or SQL in a route; repository row types leaking out.
- UI MUST/MUST NOT: sibling-feature import, `fetch` outside `apiFetch`, server data mirrored into `useState`/store, `enum`, new `export *` barrel, domain logic inside a component.
- Security: secrets in the diff, injection, missing authz on a new route, unvalidated input reaching SQL/shell/FS, unsafe `dangerouslySetInnerHTML`.
- Repo rules (AGENTS.md "Do not touch"): edited existing migration, hand-edited lockfile, `docker compose down -v`.
- Contract change used by the UI without the mirror in `client/src/vendor/shared` (LLM escalates `SHARED-DRIFT` only with evidence that the UI consumes it).
- Zod v4 API; `.skip`/`.only`; placeholder/stub code presented as done.
- Failing typecheck or tests of a touched package (`CHECK-*`).

## major (reported, does not block)

Anti-patterns from React/Next/Fastify/Drizzle skills that are not hard rules, missing tests for new logic, `new Repository()` outside the container, lockfile changed without manifest, unclear naming of boundaries.

## minor (nit)

Style, small readability, optional improvements.

## pre_existing

A problem that was already there and the diff did not worsen. Listed separately, never blocks. Existing modules are grandfathered by `onion-architecture`.
