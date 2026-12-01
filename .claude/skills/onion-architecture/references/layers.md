# Layers: rings, folders, imports

## Contents
1. Ring map onto `server/src`
2. The kernel
3. Ring-by-ring rules
4. Composition roots
5. Shared folders outside modules
6. Cross-module access (and the read-side exception)
7. Automated enforcement (dependency-cruiser)

## 1. Ring map onto `server/src`

```
   +--------------------------------------------------------+
   | http/ (Fastify, zod, toDto)  |  infrastructure/ (Drizzle, SDK, read models)   outer, peers
   |  +--------------------------------------------------+  |
   |  | application/ (use cases, module ports)           |  |
   |  |  +--------------------------------------------+  |  |
   |  |  | domain/ (entities, value objects, rules)   |  |  |
   |  |  |  +--------------------------------------+  |  |  |
   |  |  |  | src/kernel/ (errors, ids, ports)     |  |  |  |   innermost, shared
   |  |  |  +--------------------------------------+  |  |  |
   |  |  +--------------------------------------------+  |  |
   |  +--------------------------------------------------+  |
   +--------------------------------------------------------+
   module index.ts and src/composition.ts sit outside and wire everything.
```

`http` and `infrastructure` are peers at the edge: neither imports the other.

| Path | Ring |
|---|---|
| `src/kernel/**` | kernel (shared innermost) |
| `src/modules/<m>/domain/**` | domain |
| `src/modules/<m>/application/**` | application (`ports.ts`, `<verb-noun>.ts` use cases) |
| `src/modules/<m>/infrastructure/**` | infrastructure (`*.repository.ts`, `*.read-model.ts`, `*.mapper.ts`) |
| `src/modules/<m>/http/**` | http (`routes.ts`, `schemas.ts`, `*.dto.ts`) |
| `src/modules/<m>/index.ts` | module composition root |
| `src/modules/_shared/**` | http helpers (`getContext`, `IdParams`) |
| `src/composition.ts` | app composition root (modules) |
| `src/platform/container.ts` | adapter/runtime container (no modules) |
| `src/platform/**` (rest) | runtime infrastructure (config, JobRunner, runBus, db helpers) |
| `src/http/error-status.ts` | http: `ErrorCode` → status |
| `src/adapters/**` | shared infrastructure (outside world) |
| `src/db/**` | shared persistence (schema, migrations, client) |
| `src/vendor/shared/**` | transport contracts + adapter ports (`@devdigest/shared`) |

## 2. The kernel

`src/kernel/` imports **nothing** (no `@devdigest/shared`, no `zod`, no Node modules). Every ring,
`platform/` and `adapters/` may import it.

```ts
// src/kernel/errors.ts
export type ErrorCode =
  | 'not_found' | 'validation_error' | 'external_service_error' | 'config_error'
  | 'invalid_repo_url' | 'invalid_run_request' | 'invalid_action' | 'github_comment_failed';

export class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly details?: unknown) {
    super(message);
    this.name = 'AppError';
  }
}
export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) { super('not_found', message, details); }
}
// ValidationError, ExternalServiceError, ConfigError: same pattern, same codes as today.
```

```ts
// src/kernel/ids.ts
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };
export type WorkspaceId = Brand<string, 'WorkspaceId'>;
export type RepoId = Brand<string, 'RepoId'>;
export type PullRequestId = Brand<string, 'PullRequestId'>;
export type AgentId = Brand<string, 'AgentId'>;
export type RunId = Brand<string, 'RunId'>;
```

```ts
// src/kernel/ports.ts (narrow, generic)
export interface Clock { now(): Date }
export interface Logger { info(o: object, msg?: string): void; warn(o: object, msg?: string): void; error(o: object, msg?: string): void }
export interface JobQueue { enqueue(workspaceId: string, kind: string, payload: unknown): Promise<unknown> }
export interface RunEvents { publish(runId: string, event: { kind: string; data?: unknown }): void }
export interface UnitOfWork<R> { run<T>(work: (repos: R) => Promise<T>): Promise<T> }
```

Only generic, cross-module concepts go here. Module-specific types stay in the module's `domain/`.

## 3. Ring-by-ring rules

### domain
- Plain TypeScript; deterministic (time and ids come in as arguments).
- MAY import own `domain/` and `src/kernel/**` (ids, `AppError` subclasses / codes).
- MUST NOT import `@devdigest/shared` (even `import type`), `zod`, `fastify`, `drizzle-orm`, `postgres`,
  `src/db/**`, `src/adapters/**`, `src/platform/**`, SDKs; MUST NOT read `process.env`.
- Errors: throw kernel errors (`new ValidationError(...)`, `new AppError('invalid_repo_url', ...)`).
  No per-module error base class.

### application
- One use case per action: `execute(cmd: XCommand): Promise<XResult>`.
- `ports.ts`: module-specific ports (repositories, read models, other modules' facades as interfaces).
  Generic ports (`Clock`, `JobQueue`, `UnitOfWork`, `Logger`, `RunEvents`) come from `kernel/ports`.
- MAY `import type` adapter ports from `@devdigest/shared` (`GitHubClient`, `GitClient`, `LLMProvider`).
- MUST NOT import `fastify`, `drizzle-orm`, `src/db/**` (incl. `db/rows.ts`), concrete adapters,
  `platform/**`, `Container`, other modules, `http/`, `infrastructure/`.

### infrastructure
- Implements ports: `DrizzlePullsRepository implements PullsRepository`, mapper next to it.
- MAY import `drizzle-orm`, `src/db/**`, SDKs, `src/adapters/**`, `src/kernel/**`.
- MUST NOT import `fastify`, `http/`, or another module's rings.
- Zod parsing of foreign payloads (LLM JSON, GitHub, job payloads) happens here or in `src/adapters/`.

### http
- Fastify plugin: schemas, request context, command, one use-case call, `toDto`.
- MAY import own `application/` + `domain/` types, `src/kernel/**`, `@devdigest/shared` contracts,
  `zod`, `modules/_shared/*`.
- MUST NOT import `drizzle-orm`, `src/db/**`, `infrastructure/**`, `Container`, or use `container.db`.
- Request context: target `_shared/context` takes the `AuthProvider` port, not `Container`
  (acceptance: no `Container` import under `modules/**` except `index.ts`).

## 4. Composition roots

- **Module `index.ts`**: `createXModule(deps)` → `{ routes, facade?, registerJobs? }`. Builds repositories
  from `Db`, use cases from ports. The only file in the module that sees every ring. No business logic.
- **`src/composition.ts`**: the app composition root for modules. Reads adapters from the container,
  calls every `createXModule`, passes facades as other modules' ports, calls each `registerJobs` once,
  decorates Fastify with `app.modules`. Honors `ContainerOverrides.repoIntel` (uses the override instead
  of the real facade) so tests keep working.
- **`src/platform/container.ts`**: adapters + runtime only (`db`, `config`, `secrets`, `auth`, `jobs`,
  `runBus`, `git`, `github`, `llm`, `codeIndex`, `embedder`, `depgraph`, `tokenizer`, `priceBook`).
  It MUST NOT import `modules/**` (no `agentsRepo`, `reviewRepo`, `repoIntel`).

Only `composition.ts` and module `index.ts` files may import another module's `index.ts`.

## 5. Shared folders outside modules

- `src/adapters/`: implementations of `@devdigest/shared/adapters.ts` ports; may import `kernel/`.
  Changing a port means changing BOTH `vendor/shared` copies (server and client). Constants an adapter
  needs (e.g. repo-intel's for `adapters/astgrep`) move to the adapter or `kernel/`, never imported from a module.
- `src/db/`: schema, migrations, client. Imported by `infrastructure/`, `platform/`, `composition.ts` only.
- `src/platform/`: runtime; may import `kernel/`, `db/`, `adapters/`; never `modules/**` or `composition.ts`.
- `src/http/error-status.ts`: the one `ErrorCode` → status map.

## 6. Cross-module access (and the read-side exception)

- A module exposes a **facade** (and its port types) from `index.ts`.
- A consumer declares what it needs as a port in its own `application/ports.ts`
  (e.g. `interface PullsSync { syncFromGitHub(workspaceId: string, repoId: RepoId): Promise<void> }`);
  `composition.ts` passes the other module's facade in.
- NEVER import `../<other>/application|domain|infrastructure|http/**` or legacy `repository.js`/`service.js`.
- **Read-side exception:** an `infrastructure/` read model MAY query any table in `db/schema`
  (e.g. `pulls/infrastructure/pr-list.read-model.ts` reads `reviews`, `agent_runs`, `findings`).
  It still returns its own read-model type declared in `application/ports.ts`. Writes to another
  module's tables always go through that module's facade. Domain/application never touch tables.

## 7. Automated enforcement (dependency-cruiser)

The rules live in `assets/dependency-cruiser.cjs` (canonical; copy it to `server/.dependency-cruiser.cjs`
when the repo adopts it). `scripts/check-layers.mjs` uses the repo copy if present, else the asset, and
reports only violations in files you changed (vs `HEAD`, or `--base <ref>`; `--all` for everything).

Rule names you will see: `kernel-imports-nothing`, `domain-depends-only-on-domain-and-kernel`,
`application-no-outer-rings`, `infrastructure-no-http`, `http-no-persistence`,
`inner-shared-never-imports-modules`, `only-composition-imports-modules`, `composition-imports-module-index-only`,
`no-cross-module-internals`, `module-index-imports-only-other-index`,
`legacy-routes-no-new-persistence` (a flat `routes.ts` must not gain DB imports), `legacy-flat-module-file`
(warn: flat file still to migrate), `no-circular`.

The read-side exception needs no rule: `infrastructure/` → `src/db/` is allowed for any table.
During migration, unmigrated modules sit in a known-violations baseline
(`depcruise --output-type baseline`) that only shrinks; the checker passes it with `--ignore-known`.
