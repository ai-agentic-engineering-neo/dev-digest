# Ports, adapters, DI and background work

## Ports and adapters we already have

| Port (interface) | Declared in | Adapter(s) | Test double |
|---|---|---|---|
| `LLMProvider` | `@devdigest/shared/adapters.ts` | `adapters/llm/openai.ts`, `adapters/llm/anthropic.ts`, `OpenRouterProvider` (reviewer-core) | `adapters/mocks.ts` |
| `GitHubClient` | `@devdigest/shared/adapters.ts` | `adapters/github/octokit.ts` | mocks |
| `GitClient` | `@devdigest/shared/adapters.ts` | `adapters/git/simple-git.ts` | mocks |
| `CodeIndex` | `@devdigest/shared/adapters.ts` | `adapters/codeindex/ripgrep.ts` | mocks |
| `Embedder` | `@devdigest/shared/adapters.ts` | `adapters/embedder/openai.ts` | mocks |
| `SecretsProvider`, `AuthProvider` | `@devdigest/shared/adapters.ts` | `adapters/secrets/local.ts`, `adapters/auth/local.ts` | overrides |
| `DepGraph`, `Tokenizer` | next to the adapter (`adapters/depgraph`, `adapters/tokenizer`) | dependency-cruiser, js-tiktoken | overrides |
| `RepoIntel` (facade) | `modules/repo-intel/types.ts` | `RepoIntelService` | `ContainerOverrides.repoIntel` |

## Adding a new external tool

1. **Design the port from the use case's needs**, not from the SDK's surface. "Ports should be
   created to fit the Domain needs, not simply mimic the tools APIs." Keep it small, with
   one port per capability.
2. Put the port in `@devdigest/shared/adapters.ts` when the client or reviewer-core also needs
   it, otherwise next to the module's `ports.ts` (or in `src/adapters/<tool>/index.ts` for
   infrastructure-wide ports like `Tokenizer`).
3. Implement it in `src/adapters/<tool>/<vendor>.ts`. SDK types (`Octokit`, `OpenAI.ChatCompletion`)
   never appear in the port signature. Map them inside the adapter.
4. Parse or narrow the third-party response in the adapter (see [zod-boundaries.md](zod-boundaries.md)),
   and translate SDK errors into `ExternalServiceError` or another taxonomy error.
5. Add a lazy getter in `platform/container.ts` and an override field in `ContainerOverrides`.
6. Add a double to `src/adapters/mocks.ts` and test the adapter's mapping in a unit test.

Adapters must not import feature modules or the container (`adapters-do-not-know-modules`).
If an adapter needs a constant that lives in a module (today: `depgraph` and `astgrep` read
`modules/repo-intel/constants.ts`), move the constant into the adapter or the port, or pass it
in as constructor config from the composition root.

## Composition root

- `platform/container.ts` is the only place that constructs shared adapters and repositories.
  It resolves secrets lazily through `SecretsProvider` and honours `ContainerOverrides`.
- A module's Fastify plugin composes **its** services from the container, passing narrow
  ports: `new AgentsService({ agents: container.agentsRepo, llm: (p) => container.llm(p) })`.
- Services, use cases and domain code **never** see `Container`. Passing the container is the
  service-locator anti-pattern: dependencies become invisible, tests need the whole world, and
  the dependency rule can't be checked (`application-depends-on-ports-only` flags it).
- No DI library. The hand-written container is explicit and typed, and Palermo's own sample
  "works just fine without" one.

## Background work, events, logging, time

| Concern | Infrastructure today | Port the core should see |
|---|---|---|
| Background jobs | `platform/jobs.ts` (`JobRunner`, p-queue, DB-backed) | `JobScheduler { enqueue(kind, payload) }`, or the use case is itself the job body and the route/plugin schedules it |
| Live run events (SSE) | `platform/sse.ts` (`RunBus`) | `RunEvents { emit(runId, event) }` |
| Run logging | `platform/run-logger.ts` | same `RunEvents` port, or a `RunLog` port |
| Time | `new Date()` | `Clock = () => Date`, passed in so rules are deterministic |
| Request logger | Fastify `req.log` | a `Logger` interface (`{ info, warn, error }`), already used by `run-executor` |

Rules from server CLAUDE.md still apply: background work goes through `JobRunner`, never bare
promises, and a failed fire-and-forget job must not crash the API (see `server/INSIGHTS.md`).
