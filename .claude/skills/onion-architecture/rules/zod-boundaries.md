# Zod: parse at the boundary, trust inside

Alexis King, "Parse, don't validate": turn less-structured input into a more-structured type **once**,
at the edge, and pass the typed result inward. Checks scattered through processing code ("shotgun
parsing") are how invalid states slip through.

## Where parsing happens

| Boundary | Who parses | With what |
|---|---|---|
| HTTP request | `routes.ts` | `schema.params/querystring/body` through `fastify-type-provider-zod` |
| LLM output | reviewer-core / `llm.completeStructured({ schema })` | the contract schema (`Review`, …) |
| GitHub, git and SDK responses | the adapter | a Zod schema or explicit mapping into a `contracts/` type |
| Environment and config | `platform/config.ts` | at boot |
| DB rows | the repository | trusted: the schema is ours. Convert only driver quirks (`sum()` → `Number`) |

## Inside the onion

- Accept `z.infer<typeof X>` types, not `unknown`, then re-check them.
- Don't call `.parse()` again in a service on data a route or adapter already parsed. If the service needs
  a stronger invariant (for example, a non-empty list), make it a type (refined schema or branded type) at
  the boundary instead of an `if` in the middle.
- Contracts that cross packages live in `vendor/shared/contracts`. A module-local request schema can live in
  `routes.ts` or `_shared/schemas.ts`.
- Keep it proportionate. Don't build a branded type to remove one impossible branch.
