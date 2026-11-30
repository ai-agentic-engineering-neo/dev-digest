# Testing by ring

The point of the onion is that the core runs without infrastructure, so most tests need neither Docker nor network.

| Ring | Test type | Tools | Naming |
|---|---|---|---|
| Domain (`helpers`, reviewer-core) | pure unit | vitest | `*.test.ts` |
| Application (`service.ts`) | unit with fakes | in-memory port fakes + `adapters/mocks.ts` via `Container` `overrides` | `*.test.ts` |
| Infrastructure: repository | integration | testcontainers Postgres (`test/helpers/pg.ts`) | **`*.it.test.ts`** (CI splits by suffix) |
| Infrastructure: adapter | contract/unit with HTTP/fs stubbed | vitest | `*.test.ts` |
| Presentation (`routes.ts`) | route-level with injected container | `app.inject` + mocks | `*.test.ts` |

## Rules

1. A test that imports `test/helpers/pg.ts` MUST be named `*.it.test.ts`.
2. A service test that needs Docker is a layering smell: the service is reaching past its port. Inject a fake instead.
3. Fakes implement the **same port** as production code; do not mock Drizzle chains.
4. Commands: unit `pnpm exec vitest run --exclude '**/*.it.test.ts'`; integration `pnpm exec vitest run .it.test`.
5. Layering rules are not covered by unit tests; they are checked in review via the SKILL.md checklist. An automated import check is only a draft (see [enforcement](enforcement.md)).
