---
name: onion-architecture
description: "Enforces Onion Architecture in the backend (server/ and reviewer-core/): which ring code belongs to, which imports are allowed, and how services get their dependencies. Use when adding or changing a backend module, route, service, repository, adapter, job or transaction, when deciding where backend code should live, when reviewing a backend diff, or when `pnpm check:layers` fails. Covers Fastify, zod, Drizzle, the DI container and SDK adapters. Not for client/ or e2e/."
metadata:
  version: "1.0.0"
---

# Onion Architecture

Dependencies point inward only. Inner code declares the interfaces it needs, and outer code implements them.

- Code for each rule: [examples.md](examples.md)
- Each tool with its port and adapter, and the known exceptions: [layer-map.md](layer-map.md)
- Sources and changelog: [README.md](README.md)

## Rings

| Ring | Files | May import | Must not import |
|---|---|---|---|
| 1. Domain | `reviewer-core/src`, `@devdigest/shared`, and in a module: `types.ts`, `helpers.ts`, `constants.ts` | domain, zod; in a module also `platform/errors.ts` | `ports.ts`, services, anything with I/O |
| 2. Application | in a module: `service.ts`, `ports.ts`, executors, pipelines | domain, ports, pure libraries and `platform/` helpers without I/O | repositories, `db/`, `adapters/`, SDKs, Fastify, `Container` |
| 3. Infrastructure | in a module: `routes.ts`, `repository.ts`; also `adapters/`, `db/`, `platform/jobs.ts` | a route or repository: rings 1 and 2 of its module; an adapter: `@devdigest/shared`; all: `platform/` helpers and its own framework, SDK or `db/` | other ring 3 code (a route: the database; an adapter: `modules/`) |
| Composition root | `platform/container.ts`, `app.ts`, and `wiring.ts` in a module | container and app: everything; `wiring.ts`: its own module and the container | `wiring.ts`: another module's files |

- A route gets its service from `wiring.ts` and calls only that service: never a repository, the database, an adapter or an SDK. `getContext` from `_shared/context.ts` is the one other thing it needs.
- A repository contains queries only: it never calls a service, an adapter or the container.

## Where does this go?

| You are writing | Put it in |
|---|---|
| A type the module owns, including a response the client doesn't use yet | `types.ts` |
| A request or response type the client uses | `@devdigest/shared` (both copies) |
| A calculation, a rule, or a mapping between our own types | `helpers.ts` |
| Steps that load, decide and save | `service.ts` |
| An interface for something a service needs | `ports.ts` |
| An interface for a new external system (SDK, API, process) | `vendor/shared/adapters.ts` (both copies) |
| A query, or a mapping from a row | `repository.ts` |
| A call to an SDK, the file system or a process | `adapters/<name>/` |
| `new SomeRepository(...)`, `new SomeService(...)`, registering a job handler | `wiring.ts` |
| Status codes, params, turning events into SSE messages | `routes.ts` |

## Steps

**New module**

1. `types.ts` and `ports.ts`: what the module works with and what it needs from outside.
2. `helpers.ts`: the pure rules.
3. `service.ts`, with a test that uses fake ports.
4. `repository.ts`, with a `*.it.test.ts` for its SQL rules.
5. `wiring.ts`, then `routes.ts`.
6. Register the module in `src/modules/index.ts`: one import and one entry. Without this, the endpoint returns 404.
7. Run `pnpm typecheck`, `pnpm check:layers` and the tests.

Skip a file the module doesn't need, such as `helpers.ts`.

**New external service** (an SDK, an API or a process)

1. Port: an interface in `vendor/shared/adapters.ts` (both copies). Name it after what the app needs, not the SDK: `GitHubClient`, not `OctokitClient`. No SDK types in it.
2. Adapter: a class in `adapters/<name>/` that implements the port and wraps the SDK.
3. Mock: a test double in `adapters/mocks.ts`.
4. Container: a lazy getter in `platform/container.ts`, and a field in `ContainerOverrides` so tests can pass the mock.
5. Check: if it comes as a package, add it to `SDKS` in `server/dependency-cruiser/layer-rules.cjs`. Otherwise nothing stops a service from importing it.
6. Add a row to [layer-map.md](layer-map.md), and pass the port to your service in `wiring.ts`.

**Refactoring an older module** (only when asked)

1. Cover today's behavior with a test if there is none. Responses and status codes must stay the same.
2. Take one endpoint at a time: move its queries to `repository.ts`, with a port and types of its own.
3. Move the decisions from the route to the service.
4. Replace `Container` in the service with a `deps` object, built in `wiring.ts`.
5. Run `pnpm check:layers:update`. The list must get shorter, and the diff must only delete entries.
6. Update the known exceptions in [layer-map.md](layer-map.md#known-exceptions), and any ❌ snippet in [examples.md](examples.md) that showed this code.

## Rules

**Fastify**
- A route does four things: parse, `getContext`, one service call, set the status.
- `req`, `reply` and `app` never go into a service. Pass plain values.
- A new handler in an older `routes.ts` still goes through `wiring.ts` and a service, even if the handlers around it query the database.

**Zod**
- Parse data where it enters: HTTP input in the route schema, job payloads at the start of the handler, provider responses in the adapter.
- Schemas check shape. Rules that need data ("already exists", "not allowed now") go in the service or a helper.
- Don't parse the same shape again further in.

**Services**
- The constructor takes one `deps` object with only the ports it uses. Never `Container`, `Db` or a repository class.
- Report problems by throwing an `AppError` subclass, such as `NotFoundError`. The global handler builds the response, so routes don't send error bodies.
- Keep ports small. If a port is hard to fake in a test, it does too much.
- Pass config as values (`cloneDir: string`), not the config object.
- Logic that depends on the current time takes it as an argument (`now: Date = new Date()`), so tests can set it.
- GitHub and LLM clients depend on keys that can change at runtime, so inject a function: `getGitHub: () => Promise<GitHubClient>`.

**Drizzle**
- In a module, only the repository imports `drizzle-orm`, `db/schema` or `db/rows`. This includes `import type`.
- A repository implements a port and returns types from `types.ts` or `@devdigest/shared`, never `$inferSelect` rows.
- One repository covers data that changes together, such as a PR with its files and commits. Don't create one per table.
- A repository may query any table in `db/schema`, also one another module mainly uses. It may not import that module's repository.
- Scope every query by `workspaceId`. For a table without that column (e.g. `pr_files`), the service first loads the parent row for that workspace.

**Transactions**
- A single write needs no transaction.
- Writes that belong to one repository: open the transaction inside one repository method.
- Writes across several repositories: the service calls a transaction port that hands it the stores. The Drizzle `transaction` object never reaches the service.
- Don't keep a transaction open during a network or LLM call. Load first, call next, save last.

**Adapters**
- Implement a port, turn SDK errors into `AppError` subclasses, and return our types, not the SDK's. Some older adapters still let SDK errors through.
- Never import from `modules/` or the container.

**Other modules, jobs and events**
- Never import from another module's folder, constants included. This applies to `wiring.ts` too.
- No circular imports. Move the shared part to a file further in, such as `types.ts`.
- Need another module's feature, the job queue or the run bus? Declare an interface with just the methods you use in your own `ports.ts`, and pass the matching container getter in `wiring.ts`. TypeScript matches them by shape. If there is no getter, add one to `container.ts`.
- To stream live events, the service returns an `AsyncIterable` and the route turns it into SSE messages.
- Values that several modules share go in `modules/_shared/constants.ts`. If an older module owns the value, move it there and re-export it from the old file.
- The job runner logs a failed job and saves its error, so callers don't handle that. The request has already been answered by then, so don't report the job as finished: return its id.

## Keep it small

A simple read needs a thin service, one port and a repository method or two. Don't add mapper classes, use-case classes, a generic Unit of Work or a DI library until a second real case needs them.

## Existing code

- Older modules break these rules. [layer-map.md](layer-map.md#known-exceptions) explains each group and how to fix it.
- Planned work is in `server/docs/refactoring-backlog.md`.
- Don't copy their patterns, and don't refactor them unless asked. Say so when a task touches one.
- A small edit to an existing handler or function stays where it is, in the style around it. Adding a field is not a reason to add rings.
- New endpoints and new files follow the rules, even inside an older module.
- Accepted exceptions: `reviewer-core/src/llm/` uses the OpenAI SDK (shared with CI), and `AppError` carries an HTTP status.

## Why these choices

Our sources disagree on three points. This is what we picked:

- **Ports live in the application ring** (`ports.ts`), or in `vendor/shared/adapters.ts` for external systems. Palermo puts them in the first ring around the domain model, Allegro in the domain, and Graça in the application ring.
- **A route never calls a repository.** Palermo and Graça let an outer ring call any inner ring. Seemann bans UI code from using data access, and we follow that, so each rule has one place to live.
- **The service decides what is in a transaction.** Sentry opens it in the controller, Allegro in the application ring. We follow Allegro, and a port hides Drizzle.

Row types never leave the repository, because Martin's Clean Architecture bans passing database rows inward. One rule is our own: each module has a `wiring.ts`, so the check can tell wiring from a route that reaches for the database.

Onion Architecture isn't free. Palermo calls it inappropriate for small websites, and Allegro calls it a poor fit for more technical services. That is why "Keep it small" matters as much as the rings.

## Check

Run in `server/` after any backend change:

```sh
pnpm check:layers
```

- It fails only on violations that aren't in `server/dependency-cruiser/known-layer-violations.json`. Fix the import; never add a new entry to the list.
- After removing an old violation, run `pnpm check:layers:update`. The diff must only delete entries. Only adding a new rule to the check may add some.

The check sees imports, not behavior. It also can't see a new query in a file whose database imports are already in the known list, such as `pulls/routes.ts`. Review these by hand:

- [ ] A new route handler uses the container only for `getContext`, and `wiring.ts` does the rest
- [ ] No network or LLM call inside a transaction
- [ ] No business decisions in a route or repository
- [ ] No `deps` entry the service doesn't use
- [ ] Every query scoped by `workspaceId`, directly or through its parent row
- [ ] Services tested with fake ports, routes with `app.inject`, repositories in `*.it.test.ts`
