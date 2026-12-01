# Composition root & DI

`server/src/platform/container.ts` is the **only** place in the server package that calls `new SomeAdapter(...)`. Everything else receives dependencies as interfaces. This gives us: one wiring diagram, one swap point for tests, and zero import cycles.

## Why a hand-rolled container

The container is ~200 lines, has no decorators, no reflect-metadata, and is fully type-checked. A DI library (Nest, Inversify, tsyringe) would buy us very little for an app this size and would add a layer of magic between the ports and their implementations.

Keep it this way: adding a new adapter is a getter on `Container` and a line in `ContainerOverrides`.

## Adding a new adapter

1. **Port** in `@devdigest/shared/ports/<name>.ts` — the interface the domain sees.
2. **Adapter** in `server/src/adapters/<name>/<impl>.ts` — `implements <Port>`.
3. **Wire** it in `server/src/platform/container.ts`:
   - Add a field: `private _foo?: FooClient;`
   - Add an override slot: `foo?: FooClient` in `ContainerOverrides`.
   - Add a lazy getter:
     ```ts
     get foo(): FooClient {
       if (this.overrides.foo) return this.overrides.foo;
       this._foo ??= new ConcreteFoo(/* resolved secrets, config, siblings */);
       return this._foo;
     }
     ```
4. **Test seam**: `new Container(config, db, { foo: fakeFoo })` lets any test inject a fake.

## Secret-dependent adapters

Adapters that need a secret (GitHub, LLM providers, embedder) must:
- Resolve the secret through `container.secrets.get(KEY)` — never `process.env` directly in the adapter.
- Build lazily on first use (`async github(): Promise<GitHubClient>`), so the server boots even without keys configured.
- Be cleared when a key changes: call `container.invalidateSecretCaches()` after `secrets.set(...)`.

See `platform/container.ts` for the `llm(id)`, `github()`, `embedder()` patterns.

## Repositories in the container

Shared repositories (`agentsRepo`, `reviewRepo`) live on the container because they are consumed by **multiple** modules — the container is the right scope.

Module-internal repositories (e.g., `PullsRepository`) are constructed in the module's `routes.ts` / plugin from `container.db`. They do not need to be on the container unless another module needs them.

## Tests and `ContainerOverrides`

```ts
// server/test/helpers.ts
import { Container } from '../src/platform/container.js';
import { buildApp } from '../src/app.js';
import { fakeGitHub, fakeLLM } from '../src/adapters/mocks.js';

export async function buildTestApp() {
  const db = await testDb();  // testcontainers Postgres
  const container = new Container(testConfig, db, {
    github: fakeGitHub(),
    llm: { openai: fakeLLM(), anthropic: fakeLLM(), openrouter: fakeLLM() },
  });
  return buildApp(container);
}
```

- Unit tests of a service: construct the service directly with inline fakes — no container needed.
- Integration tests (`*.it.test.ts`): real Postgres via testcontainers, faked external I/O via `ContainerOverrides`.
- E2E (`e2e/`): real stack, fake keys configured via Settings UI seed.

## Cross-module access

When module A needs module B's service, it goes through the container, not by importing B's internals:

```ts
// Good
const review = container.reviewRepo;

// Bad — reaches into another module's internals
import { ReviewRepository } from '../reviews/repository.js';
```

If a cross-module need keeps repeating, that is a signal: promote the entity to the shared layer, or expose it on the container.

## Reaping orphaned state at boot

`app.ts` reaps orphaned `running` review runs on boot — a single-instance assumption. If the app ever runs as replicas, this becomes incorrect (two replicas both reaping on boot = race). Replace with heartbeats before scaling out. This is documented in `server/src/platform/AGENTS.md`.

## Anti-patterns

- **Constructing adapters in a module.** `new OctokitGitHubClient(token)` in `modules/pulls/routes.ts` — violation. Use `container.github()`.
- **Grabbing `process.env` in a service.** Config and secrets flow through `container.config` and `container.secrets`. Services take plain parameters.
- **Returning the container from a route.** Routes pull what they need off the container and pass it into the service; the container itself is not a service.
- **Mutating container state at request time.** Adapters are singletons per app instance; request-scoped state goes on `request.decorator`.
