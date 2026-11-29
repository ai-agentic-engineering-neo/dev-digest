# Adding a port + adapter

Use this when the server needs a new external system: a new LLM vendor, a code host, a search engine, a CLI tool.

> "Externalize infrastructure and write adapter code so that the infrastructure does not become tightly coupled." — Palermo

## Steps

1. **Port (inner).** Add an interface to `server/src/vendor/shared/adapters.ts`, shaped by what the use case needs, in domain words and domain types. Don't mirror the SDK's method list. If only one module uses it, `modules/<m>/ports.ts` is fine.
   ```ts
   export interface IssueTracker {
     findLinkedIssues(repo: RepoRef, prNumber: number): Promise<LinkedIssue[]>;
   }
   ```
   If the client also needs the types, update `client/src/vendor/shared` too (the two copies drift; see server INSIGHTS).
2. **Adapter (outer).** `server/src/adapters/<tool>/<impl>.ts` implements the port. It is the **only** file that imports the SDK (`oa-sdk-only-in-adapters`).
   - Validate the foreign payload with Zod, then map it to the port's types.
   - Map SDK errors: auth or missing key → `ConfigError`, upstream failure → `ExternalServiceError`.
   - Resilience (retry, timeout) via `platform/resilience.ts`, not hand-rolled.
   - Keys come from `SecretsProvider`, never `process.env` directly.
3. **Fake.** Add `MockIssueTracker implements IssueTracker` to `src/adapters/mocks.ts`. Deterministic, no network.
4. **Wire.** In `platform/container.ts`, add a lazy getter (or an `async` factory when it needs a secret, like `github()`) plus an `overrides.issueTracker` slot in `ContainerOverrides`. This is the only place that writes `new JiraIssueTracker(…)`.
5. **Use.** The service receives the port, either through its constructor (preferred for new code) or via `container.issueTracker()` for legacy services, and never sees the concrete class.
6. **Test.** Contract test for the adapter with a recorded or stubbed HTTP response (no real calls). Service test with the fake.

## Adapter checklist

- [ ] SDK imported only in `src/adapters/<tool>/`
- [ ] Returns shared/domain types, never SDK types
- [ ] Foreign payload validated with Zod
- [ ] Errors mapped to `AppError` subclasses
- [ ] Fake in `mocks.ts` + `ContainerOverrides` slot
- [ ] No import of `modules/*/(routes|service|repository)` (`oa-adapters-no-app`)

## Not a port

Pure in-process libraries with no I/O (`zod`, `graphology`, `p-queue`) can be used directly. `js-tiktoken` is pure too, but it sits behind the `Tokenizer` port because we may swap it. The question to ask: *would a test need to fake it, or would we ever swap it?* If yes, make it a port.

## Sources

- Alistair Cockburn, [Hexagonal Architecture (Ports & Adapters)](https://alistaircockburn.com/Articles/Hexagonal-Architecture)
- Herberto Graça, [Explicit Architecture](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/): ports belong to the core, driving vs driven adapters
- Remo Jansen, [Onion architecture in Node.js with TypeScript](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad)
