---
name: response-schema
description: "Reads Fastify route handlers in the current branch's diff and checks that what the server SENDS OUT is as disciplined as what it accepts in — every route has a declared `schema.response`, no handler returns a raw Drizzle row (leaking `workspaceId` / `createdBy` / audit columns), no hand-rolled error envelope bypasses `platform/errors.ts`, no `z.unknown()` / `.passthrough()` on public endpoints, no `reply.send(err)` leaking a stack trace. Validates the handler's TypeScript return type against the declared Zod response to catch drift the serializer would silently fix. BLOCKS when a CRITICAL leak ships (raw tenant-row on a public route, raw error, bypassed envelope). Pairs with fastify-best-practices, zod, breaking-change, onion-architecture, security — invoke before opening a pull request or whenever the user asks 'is my response schema right?', 'am I leaking anything?', 'why is my handler shape untyped?'. Trigger terms: response schema, serialize response, missing response schema, raw row leak, reply.send error, error envelope, loose response type, before pull request."
metadata:
  tags: workflow, api, contracts, fastify, zod, pre-pr, severity-gate, devdigest
---

# Response Schema — DevDigest

A pre-PR check that answers one question: **is the server sending out what it says it does, and nothing more?**

Fastify + `fastify-type-provider-zod` gives you two guarantees for free when both halves are wired — Zod on `body`/`params` rejects bad input *and* Zod on `response` strips extra fields + rejects wrong shapes *before* they hit the wire. Most DevDigest routes only wire the request half today. The handler is on the honour system: a tired day, a hurried refactor, and `return rows` leaks `workspaceId` / `createdBy` / `createdAt` to every client parsing that payload. This skill reads each changed route, probes for the ten shapes we already know are landmines, and refuses to green-light a PR that ships one.

Invoke explicitly. Use it:
- After editing anything under `server/src/modules/**/routes.ts`, before `pr-self-review` / `gh pr create`.
- When the user says *"is my response schema right?"*, *"am I leaking anything?"*, *"should I return the row?"*.
- When a reviewer asks about envelope / wire-format consistency on a specific PR.

## When to use

Load when the diff touches:
- `server/src/modules/**/routes.ts` — route declarations.
- `server/src/modules/**/service.ts` / `helpers.ts` — if they change a `to*Dto` mapper (handlers often return its result directly, so a mapper break IS a route break).
- `server/src/modules/**/repository.ts` — if a row shape changes (routes inheriting the row inherit the leak).
- `server/src/vendor/shared/contracts/**` — if a shared Zod DTO used as the declared response is edited.
- `server/src/platform/errors.ts` — the one `{ error: { code, message, details } }` envelope that every client hook in `client/src/lib/api.ts` parses.

Skip:
- Doc-only, `*.test.*`, lockfile, migration-only diffs.
- `/health*` endpoints — deliberately bare `{ status: "ok" }`, exempt from schema.
- SSE stream endpoints (`fastify-sse-v2` manages its own framing — a separate skill will cover event payload shapes).

## Core principle

**What the server returns IS the contract.** Request-validation catches bad inputs; response-validation catches bad outputs. Without the second half every handler is one tired commit away from leaking a tenant column to a client that didn't ask for it. The skill reports the gaps, grades by what crosses the wire, and blocks on CRITICAL leaks. Strictest by default — overrides are cheap.

## Step 1 — Detect scope

Run in order, first with output:

```sh
git diff --name-only --diff-filter=ACMR origin/main...HEAD
git diff --name-only --diff-filter=ACMR HEAD
git status --porcelain
```

Keep only files matching one of the boundary globs above. Parse each route file with the TypeScript compiler API and collect every `app.get|post|put|delete|patch(...)` call; extract its path, method, the `schema` option, and the handler function's return type.

For each handler, also follow the return value: if it's `return service.foo(...)` or `return repo.bar(...)`, pull the return type of that call. This is how Signal 2 (raw-row leak) gets caught even when the handler itself has no inline shape.

Empty result → emit `NO ROUTE-BEARING FILES IN DIFF` and exit.

## Step 2 — The response-shape taxonomy

| # | Signal | What to find |
|---|---|---|
| 1 | **Missing `schema.response`** | Route declares `schema: { body, params }` with no `response` entry for the 200 status (or the primary success code) |
| 2 | **Raw-row leak** | Handler returns `repo.getById(...)` / `.list(...)` / `.insert(...)` directly without a `to*Dto` map step |
| 3 | **Internal field in the serialised payload** | Declared or inferred shape contains `workspace_id`, `workspaceId`, `created_by`, `createdBy`, `created_at`, `updated_at`, an audit column, or a `*_hash` / `*_token` / `*_key` / `*_secret` / `salt` field |
| 4 | **Overly-loose shape** | Response schema uses `z.unknown()`, `z.any()`, `.passthrough()`, `.catchall(z.any())`, or `z.object({}).passthrough()` where a concrete shape exists |
| 5 | **Success/error branch mismatch** | Handler returns `{ foo }` on one branch and `{ bar }` on another with no discriminated-union schema; or returns a row on success and a plain string on failure |
| 6 | **Hand-rolled error envelope** | `reply.send({ error: "..." })` / `reply.send({ ok: false, message: "..." })` / `reply.status(422).send("bad")` instead of `throw new AppError(...)` — bypasses the single envelope declared in `platform/errors.ts` |
| 7 | **204 route with a body** | `reply.status(204).send({...})`, or a 204 handler with a declared response body |
| 8 | **Status-code-specific schema missing** | Route emits non-2xx responses with payload (e.g. 422 validation details, 404 not-found) but only the 200 schema is declared |
| 9 | **`reply.send(err)` of a caught error** | `catch (err) { reply.send(err) }` — passes the raw `Error` to `reply`, leaking the stack / internal message to the client |
| 10 | **Shape mismatch: array vs single** | Schema says `z.array(X)` but handler conditionally returns a single `X`, or vice versa — the serializer silently coerces or 500s depending on config |

Add a finding only when the probe matches in the diff.

## Step 3 — TS-type cross-check

For every route with a declared `schema.response[200] = SomeZod`, also check that the handler's inferred TypeScript return type is assignable to `z.infer<typeof SomeZod>`. If not, the serializer silently drops / defaults the mismatched field and the client receives the "declared" shape — which looks fine until the behaviour matters.

Mechanism (static, no `tsc` run): use the TS compiler API's `TypeChecker.getReturnTypeOfSignature(handlerSignature)` and compare its shape against the schema's `.shape`. Flag any object key that is in the TS return but not in the schema (dropped silently) OR in the schema but not in the TS return (populated as `undefined` in flight).

Report as part of Signal 2 or Signal 10 depending on which side has the extra key.

## Step 4 — Severity grading

| Severity | Trigger |
|---|---|
| **CRITICAL** | Signal 2 or 3 where the leaking row is in a tenant-scoped table (`workspaceId` column present in the Drizzle schema) AND the route is reachable by a client hook (grep `client/src/lib/hooks` for the path). Also: Signal 9 (raw error leak) unconditionally. Also: any `/settings/api-keys` / secrets-adjacent surface emitting an untyped response. |
| **HIGH** | Signal 1 on a NEW route (missing response schema entirely); Signal 6 (bypassing the error envelope — breaks `client/src/lib/api.ts` parsing at runtime); Signal 4 on a public endpoint; Signal 5; Signal 3 on a route that's internal-only. |
| **MEDIUM** | Signal 1 on an existing route the diff only touches incidentally; Signal 8; Signal 10; Signal 2 when the mapper exists but was forgotten only on the 404/422 branch. |
| **INFO** | Signal 7 (204 with body — cosmetic, the serializer will drop it); Signal 4 on an internal-only route. |

Pick the higher when two apply. When uncertain between HIGH and CRITICAL, prefer CRITICAL.

## Step 5 — Suggest a fix per signal

Snippets ≤ 10 lines. Don't write to disk — propose inline.

- **Signal 1 — missing schema.response** → declare with the shared DTO:
  ```ts
  app.get("/skills", {
    schema: { response: { 200: z.array(Skill) } },
  }, async (req) => service.list(workspaceId));
  ```

- **Signal 2 — raw-row leak** → route through the mapper:
  ```ts
  const rows = await repo.list(workspaceId);
  return rows.map(toSkillDto);            // yes
  // return rows;                         // no — leaks workspaceId, createdBy, createdAt
  ```

- **Signal 3 — internal field in the shape** → if the DTO is inferred from the row and leaks, split it: `Skill` (public) vs `SkillInternal` (never serialised). Never return an internal shape; map it to the public one at the service layer.

- **Signal 4 — loose shape** → pick the concrete contract. If the shape really is dynamic (JSON config, output_schema), use a discriminated union keyed by a `kind` field, not `.passthrough()`:
  ```ts
  const OutputSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("findings"), fields: z.array(z.string()) }),
    z.object({ kind: z.literal("conformance"), spec_id: z.string() }),
  ]);
  ```

- **Signal 5 — branch mismatch** → declare a discriminated-union success shape, OR narrow to a single shape by moving the error branch to `throw new AppError(...)`.

- **Signal 6 — hand-rolled envelope** → throw a typed error, let the global handler serialise:
  ```ts
  throw new NotFoundError("Skill not found");              // yes
  // reply.status(404).send({ error: "..." });             // no
  ```

- **Signal 8 — missing non-2xx schemas** → add them; promote the envelope to a shared Zod export:
  ```ts
  // server/src/vendor/shared/contracts/errors.ts (new — a one-time extraction)
  export const ApiErrorBody = z.object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().optional(),
    }),
  });
  // route:
  schema: {
    response: { 200: Skill, 404: ApiErrorBody, 422: ApiErrorBody },
  }
  ```
  (The skill *suggests* the shared `ApiErrorBody` extraction. The one-line move is a `breaking-change`-adjacent PR, so pair the two skills if the extraction lands in this PR.)

- **Signal 9 — `reply.send(err)`** → re-throw, never serialise the raw error:
  ```ts
  try { await service.foo() } catch (err) { throw err; }  // yes
  // catch (err) { reply.send(err); }                     // no — leaks stack
  ```

- **Signal 10 — array vs single mismatch** → match the schema literally, or wrap at the handler's edge:
  ```ts
  return [result];                                        // when schema is z.array(X)
  ```

## Step 6 — Verdict & merge gate

- `MERGE BLOCKED` — any CRITICAL. State the exact `file:line`, the route, and the leaking field name. Refuse `gh pr create` / `git push -u origin` unless the user says *"accept the leak"*, *"follow-up PR #<link>"*, or *"internal-only route — approved"*. Override is recorded verbatim.
- `READY — WITH GAPS` — ≥ 1 HIGH, zero CRITICAL. Surface the HIGH list + fix snippets.
- `READY` — only MEDIUM / INFO / clean. Include INFO additions in the suggested PR description.

## Step 7 — Report format

Emit one Markdown block.

```
# Response Schema — <branch> vs main

## Scope
- Route files changed: 2
  - server/src/modules/skills/routes.ts   (6 routes, 4 declared response, 2 missing)
  - server/src/modules/agents/routes.ts   (9 routes, 0 missing — touched incidentally)

## Findings
| Severity | File:Line | Route | Signal | Fix |
| CRITICAL | server/src/modules/skills/routes.ts:65 | GET /skills | #2 raw-row leak | map through toSkillDto; see §Fixes |
| CRITICAL | server/src/modules/skills/routes.ts:81 | POST /skills | #9 reply.send(err) | throw err instead |
| HIGH     | server/src/modules/skills/routes.ts:95 | PUT /skills/:id | #1 no schema.response | declare 200 = Skill |
| HIGH     | server/src/modules/agents/routes.ts:124 | POST /agents/:id/skills | #4 z.unknown() in a public response | tighten to AgentSkillLink[] |
| MEDIUM   | server/src/modules/skills/routes.ts:120 | POST /skills/import/preview | #8 missing 422 schema | add { 422: ApiErrorBody } |

## Fix snippets
### CRITICAL · skills/routes.ts:65
```ts
app.get("/skills", {
  schema: { response: { 200: z.array(Skill) } },
}, async (req) => {
  const { workspaceId } = await getContext(app.container, req);
  return service.list(workspaceId);   // service returns Skill[] via toSkillDto — do NOT return repo rows
});
```
### CRITICAL · skills/routes.ts:81
```ts
app.post("/skills", { schema: { body: CreateSkillBody, response: { 201: Skill, 422: ApiErrorBody } } },
  async (req, reply) => {
    try {
      const skill = await service.create(workspaceId, body);
      reply.status(201);
      return skill;
    } catch (err) {
      throw err;   // never reply.send(err) — the global handler maps it to the envelope
    }
  },
);
```

## Verdict
MERGE BLOCKED — 2 CRITICAL, 2 HIGH, 1 MEDIUM
Blockers:
  server/src/modules/skills/routes.ts:65  — GET /skills returns raw rows (workspaceId leaks)
  server/src/modules/skills/routes.ts:81  — reply.send(err) on POST /skills (stack leaks)
```

See [`examples.md`](examples.md) for three walked-through fixtures (new route missing schema + raw-row leak, hand-rolled envelope, loose `z.unknown()` on a public endpoint).

## Non-goals

- **Not a schema generator.** Doesn't infer / write Zod schemas for you.
- **Not an OpenAPI tool.** Pair with `@fastify/swagger` separately; this skill only checks that the response schema EXISTS and is DISCIPLINED.
- **Not a replacement for `fastify-best-practices`.** That skill covers hooks, plugins, encapsulation — this one is laser-focused on the response half of schema-first routes.
- **Not a security scanner.** Pair with `security` for OWASP checks; this skill catches the shape-level leaks that security's keyword rules miss.
- **Not a runtime request recorder.** Static diff analysis only — no `app.inject()` dry-run.
- **Does not cover SSE event payload shapes.** A follow-up `sse-schema` skill will own that.
- **Does not open the PR.**

## Pairs with

- [`fastify-best-practices`](../fastify-best-practices/SKILL.md) — invokes this skill as a sub-check when the diff touches a route.
- [`zod`](../zod/SKILL.md) — complementary on the shape of the Zod schema itself; this skill cares about whether it exists on the response slot and matches the handler's return type.
- [`breaking-change`](../breaking-change/SKILL.md) — a tightened response schema (narrowed optional, removed field) IS a break; this skill flags the narrowing, that skill measures the consumer impact.
- [`onion-architecture`](../onion-architecture/SKILL.md) — a handler returning a raw row AND skipping `to*Dto` usually ALSO leaks the repository past the service layer. Both skills fire on the same line; fix once.
- [`security`](../security/SKILL.md) — overlapping on Signals 3 and 9; this skill is shape-driven, security's keyword rules catch obvious key leaks.
- [`pr-self-review`](../pr-self-review/SKILL.md) — the parent pre-PR gate; routes diffs touching routes.ts through this skill as a sub-check.
