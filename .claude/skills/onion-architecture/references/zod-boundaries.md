# Zod: parse at the boundary, trust types inside

> "Push the burden of proof upward as far as possible, but no further." (Alexis King,
> *Parse, don't validate*)

Parsing turns less-structured input into a more precise type, *once*, where the data enters.
After that, the type carries the proof and nothing downstream re-checks it. Zod API details
are in the `zod` skill.

## Where untrusted data enters this backend, and who parses it

| Entry point | Ring | Who parses | How |
|---|---|---|---|
| HTTP params/body/query | outer (http) | the route `schema` | `fastify-type-provider-zod`; failure becomes 422 via `app.ts` |
| Env vars / config | outer (platform) | `platform/config.ts` | parsed once at boot; nothing else reads `process.env` |
| Secrets file | outer (adapter) | `adapters/secrets/local.ts` | behind `SecretsProvider` |
| LLM structured output | core library | `reviewer-core` (`parseWithRepair`, Zod → JSON Schema) | then the grounding gate |
| GitHub / OpenRouter / OpenAI responses | outer (adapter) | the adapter | parse or narrow fields you rely on; port returns typed data |
| JSON from DB columns (`jsonb`) | outer (repository) | the repository/mapper | parse when the column holds external or versioned data (traces, agent config) |
| Files read from disk (prompts, repo files) | outer (platform/adapter) | `contained-read`, `prompts.ts` | path containment + typed result |

## Rules

- **The core receives parsed types** and does not call `.parse()` on them again. Re-parsing
  every layer is "overvalidation": wasted work and logic that drifts.
- **Shape at the edge, meaning in the core.** Zod checks shape and format (uuid, enum,
  non-empty). Rules that need state ("agent is disabled", "finding already dismissed", "PR
  belongs to another workspace") are domain checks in the use case or domain function, raising
  domain errors.
- **One source of truth for types**: schema first, `z.infer` for the type. Contract schemas
  live in `@devdigest/shared` (edit the server copy, then `scripts/sync-shared.sh` mirrors it,
  per root CLAUDE.md).
- **The domain uses `import type`** from `@devdigest/shared`, never the runtime schema
  (`domain-uses-shared-types-only`). That keeps Zod out of the domain bundle and keeps parsing
  at the edges.
- **Branded types** (`z.string().uuid().brand<'FindingId'>()`) are welcome for IDs that are
  easy to mix up (finding vs review vs run id). Brand at the edge and accept the branded type in
  the core.
- **Never `as` external data** into a type. Types are erased at runtime, so an `as` on a JSON
  payload is an unchecked claim.
- **Coercion with care**: `z.coerce.number()` turns `"abc"` into `NaN`. Prefer explicit
  preprocessing for query strings.
- **Response schemas** may be declared on routes for serialization. A serialization failure is
  a 500 that never leaks the object (already handled in `app.ts`).
