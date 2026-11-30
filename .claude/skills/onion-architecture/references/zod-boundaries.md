# Zod at the boundaries

Zod 3 only (do not use v4 API). API details: `zod` skill.

## Principle: parse once, at the edge, then trust types

"Parse, don't validate": turn untrusted input into a precise type at the boundary and let inner code rely on it; scattered re-checks ("shotgun parsing") hide where trust begins.

| Boundary | Where to parse | Mechanism |
|---|---|---|
| HTTP request | route | `schema: { params, body, querystring }` (type provider) |
| LLM / external JSON response | adapter | `Schema.parse` / structured-output helper inside the adapter; port returns typed result |
| GitHub / git payloads | adapter | map SDK types to shared contract types; do not leak `octokit` types through the port |
| DB rows | repository | mapper to plain/contract type (no Zod needed unless a JSON column) |
| Config / env | `platform/config.ts` | single parse at boot |

## Rules

1. Contracts live in `@devdigest/shared` (Zod) and are the DTO language between rings. Mirror changes the UI uses into `client/src/vendor/shared`.
2. Services accept inferred types (`z.infer`) and never call `Schema.parse(req.body)`. Sole deliberate exception in this repo: `POST /pulls/:id/review` (tolerant body parse).
3. Inner rings may import the **types** of shared contracts; they must not depend on Fastify-specific Zod glue.
4. Do not create a second hand-written type that mirrors a Zod schema: `export type X = z.infer<typeof X>`.
5. Parse failures at the edge surface as validation errors through the shared error handler, not as `500`.
