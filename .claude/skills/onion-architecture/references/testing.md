# Testing per ring

Onion's payoff is that each ring is testable at its own seam. Match the test to the ring, see [TESTING.md](../../../../TESTING.md) for lanes.

| Ring | Test kind | Doubles | Lane | Example |
|---|---|---|---|---|
| Domain (`helpers.ts`, reviewer-core) | plain unit | none | server-unit / reviewer-core | `pulls-status.test.ts`, `reviews-helpers.test.ts`, `repos-url.test.ts` |
| Ports (contracts) | contract/shape | none | server-unit | `contracts.test.ts` |
| Driven adapters | adapter unit | stubbed transport, no network | server-unit | `git-adapter-safety.test.ts`, `adapters.test.ts` |
| Application (`service.ts`) | service unit | in-memory store implementing the module port + `MockUnitOfWork` + mocks from `src/adapters/mocks.ts` | server-unit | `pulls-service.test.ts` (reference), `settings-test-connection.test.ts` |
| Repositories, SQL, transactions | integration | real Postgres (testcontainers) | server-integration (`*.it.test.ts`) | `agents-atomic.it.test.ts` (rollback), `agents-versions.it.test.ts` |
| Routes end-to-end | integration via `app.inject` | fakes for external ports, real DB | server-integration | `reviews.it.test.ts` |
| Architecture | static | none | server-unit `architecture` job + PostToolUse hook | `depcruise`, `scripts/check-arch-baseline.mjs` |

Rules:

- A domain test that needs a mock means the code isn't domain. Move it out, or inject the dependency as a parameter.
- Never call a real LLM or GitHub. Use `MockLLMProvider` / `MockGitHubClient`.
- A test that imports `test/helpers/pg.ts` must be named `*.it.test.ts`.
- Every new `db.transaction` gets an integration test that fails mid-way and asserts a rollback.
- Rate limit is off under `NODE_ENV=test`. Cover per-route caps explicitly.
