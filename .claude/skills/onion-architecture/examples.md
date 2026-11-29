# Onion Architecture: templates

Every template below is the `repos` module rewritten in the target shape. They were type-checked, unit-tested
and run through `pnpm lint:arch` inside `server/` on 2026-11-29 (then removed: the real `repos` module is not
migrated yet). Copy the shape, not the business details. Rules are in [SKILL.md](SKILL.md).

Files of one module:

```
modules/repos/
├── domain.ts        1. pure rules
├── ports.ts         2. interfaces the use cases need
├── service.ts       3. use cases, narrow deps, transaction boundary
├── repository.ts    4. Drizzle implementation, row mapping, DbOrTx
├── module.ts        5. composition
├── routes.ts        6. thin routes with request and response schemas
└── constants.ts
test/repos-service.test.ts   7. use case test with port fakes
```

## 1. Domain: pure rules (`domain.ts`)

No I/O, no framework, no Drizzle. Throws the existing error classes. Testable with plain values.

```ts
import type { Repo } from '@devdigest/shared';
import { ValidationError } from '../../platform/errors.js';

/** Domain ring: pure rules. Data in, data out; no I/O, no framework. */
export interface RepoRef {
  owner: string;
  name: string;
}

const GITHUB_REPO_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export function parseRepoRef(url: string): RepoRef {
  const match = GITHUB_REPO_URL.exec(url.trim());
  if (!match) throw new ValidationError('Not a GitHub repository URL', { url });
  return { owner: match[1]!, name: match[2]! };
}

export const fullNameOf = (ref: RepoRef): string => `${ref.owner}/${ref.name}`;

/** A repo can be refreshed only after its first clone finished. */
export function assertCanRefresh(repo: Repo): void {
  if (!repo.clone_path) throw new ValidationError('Repo has not been cloned yet', { repoId: repo.id });
}
```

## 2. Ports (`ports.ts`)

Shaped by what the use cases need, in domain types. `JobRunner` from `platform/jobs.ts` already satisfies
`JobQueue` structurally, so no adapter is needed for it.

```ts
import type { Repo } from '@devdigest/shared';

/** Application ring: what the use cases need from storage, in domain terms. */
export interface NewRepo {
  workspaceId: string;
  owner: string;
  name: string;
  fullName: string;
  createdBy: string;
}

export interface RepoRepository {
  findByFullName(workspaceId: string, fullName: string): Promise<Repo | null>;
  getById(workspaceId: string, id: string): Promise<Repo | null>;
  list(workspaceId: string): Promise<Repo[]>;
  insert(values: NewRepo): Promise<Repo>;
  /** Runs `fn` atomically. The repository passed to `fn` is bound to the transaction. */
  transaction<T>(fn: (repos: RepoRepository) => Promise<T>): Promise<T>;
}

/** The slice of JobRunner the use cases need (platform/jobs.ts satisfies it structurally). */
export interface JobQueue {
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<unknown>;
}
```

## 3. Use cases (`service.ts`)

Takes a narrow deps object, never `Container`. Owns the transaction boundary. Side effects outside the database
(jobs, GitHub calls) run after the transaction commits.

```ts
import type { Repo } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { CLONE_JOB_KIND } from './constants.js';
import { assertCanRefresh, fullNameOf, parseRepoRef } from './domain.js';
import type { JobQueue, RepoRepository } from './ports.js';

/** Narrow dependencies: only what these use cases call. Built in module.ts. */
export interface RepoServiceDeps {
  repos: RepoRepository;
  jobs: JobQueue;
}

/** Application ring: use cases. Orchestrates domain rules and ports; owns the transaction boundary. */
export class RepoService {
  constructor(private readonly deps: RepoServiceDeps) {}

  async add(workspaceId: string, userId: string, url: string): Promise<{ repo: Repo; created: boolean }> {
    const ref = parseRepoRef(url);
    const fullName = fullNameOf(ref);

    // Dedupe + insert must be atomic: the use case decides that, the repository implements it.
    const result = await this.deps.repos.transaction(async (repos) => {
      const existing = await repos.findByFullName(workspaceId, fullName);
      if (existing) return { repo: existing, created: false };
      const repo = await repos.insert({ workspaceId, ...ref, fullName, createdBy: userId });
      return { repo, created: true };
    });

    // Enqueue after commit, so a job never points at a rolled-back row.
    if (result.created) {
      await this.deps.jobs.enqueue(workspaceId, CLONE_JOB_KIND, { repoId: result.repo.id, ...ref });
    }
    return result;
  }

  list(workspaceId: string): Promise<Repo[]> {
    return this.deps.repos.list(workspaceId);
  }

  async refresh(workspaceId: string, id: string): Promise<{ status: 'refreshing' }> {
    const repo = await this.deps.repos.getById(workspaceId, id);
    if (!repo) throw new NotFoundError('Repo not found');
    assertCanRefresh(repo);
    await this.deps.jobs.enqueue(workspaceId, CLONE_JOB_KIND, { repoId: repo.id, owner: repo.owner, name: repo.name });
    return { status: 'refreshing' };
  }
}
```

## 4. Drizzle repository (`repository.ts`)

`implements` the port, maps rows, accepts `DbOrTx`. When a second repository needs `DbOrTx`, move the two type
aliases to `src/db/client.ts` next to `Db`.

```ts
import { and, eq } from 'drizzle-orm';
import type { Repo } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { NewRepo, RepoRepository } from './ports.js';

/** A Drizzle transaction handle, derived from Db so it follows driver/schema changes. */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Repositories accept either, so the same methods work inside and outside a transaction. */
export type DbOrTx = Db | Tx;

type RepoRow = typeof t.repos.$inferSelect;

/** Rows never leave this file: map them to the contract/domain type here. */
function rowToRepo(row: RepoRow): Repo {
  return {
    id: row.id,
    workspace_id: row.workspaceId,
    owner: row.owner,
    name: row.name,
    full_name: row.fullName,
    default_branch: row.defaultBranch,
    clone_path: row.clonePath,
    last_polled_at: row.lastPolledAt?.toISOString() ?? null,
    created_by: row.createdBy,
  };
}

/** Infrastructure ring: the only code that knows the `repos` table. Every query is workspace-scoped. */
export class DrizzleRepoRepository implements RepoRepository {
  constructor(private readonly db: DbOrTx) {}

  async findByFullName(workspaceId: string, fullName: string): Promise<Repo | null> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)));
    return row ? rowToRepo(row) : null;
  }

  async getById(workspaceId: string, id: string): Promise<Repo | null> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, id)));
    return row ? rowToRepo(row) : null;
  }

  async list(workspaceId: string): Promise<Repo[]> {
    const rows = await this.db.select().from(t.repos).where(eq(t.repos.workspaceId, workspaceId));
    return rows.map(rowToRepo);
  }

  async insert(values: NewRepo): Promise<Repo> {
    const [row] = await this.db.insert(t.repos).values(values).returning();
    return rowToRepo(row!);
  }

  transaction<T>(fn: (repos: RepoRepository) => Promise<T>): Promise<T> {
    // Inside a transaction, tx.transaction() opens a savepoint (Drizzle docs).
    return this.db.transaction((tx) => fn(new DrizzleRepoRepository(tx)));
  }
}
```

## 5. Composition (`module.ts`)

The only file in the module that chooses implementations. Register job handlers here too
(`container.jobs.register(KIND, (payload) => service.runX(parseXPayload(payload)))`), parsing the payload at the
boundary because it comes back from the database.

```ts
import type { Container } from '../../platform/container.js';
import { DrizzleRepoRepository } from './repository.js';
import { RepoService } from './service.js';

/**
 * Composition for this module: the only file that picks implementations.
 * routes.ts calls it once per app instance; tests build RepoService with fakes instead.
 */
export function makeReposModule(container: Container) {
  const service = new RepoService({
    repos: new DrizzleRepoRepository(container.db),
    jobs: container.jobs,
  });
  return { service };
}
```

For an adapter that needs secrets resolved per call, pass the factory, not the instance:
`new ReviewService({ repo, llm: (id) => container.llm(id) })`.

## 6. Thin routes with schemas (`routes.ts`)

Request **and** response schemas through the Zod type provider. The response schema strips fields that are not in
the contract. No queries, no `try/catch` for status codes: errors go to the handler in `app.ts`.

```ts
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { Repo, RepoInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { makeReposModule } from './module.js';

/** HTTP ring: validate, resolve context, call one use case, return the DTO. No queries, no rules. */
export default async function reposRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { service } = makeReposModule(app.container);

  app.post(
    '/repos',
    { schema: { body: RepoInput, response: { 200: Repo, 201: Repo } } },
    async (req, reply) => {
      const { workspaceId, userId } = await getContext(app.container, req);
      const { repo, created } = await service.add(workspaceId, userId, req.body.url);
      reply.status(created ? 201 : 200);
      return repo;
    },
  );

  app.get('/repos', { schema: { response: { 200: z.array(Repo) } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.post(
    '/repos/:id/refresh',
    { schema: { params: IdParams, response: { 200: z.object({ status: z.literal('refreshing') }) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.refresh(workspaceId, req.params.id);
    },
  );
}
```

## 7. Use case test with port fakes (`test/repos-service.test.ts`)

Hermetic: no DB, no `buildApp`, no casts. A fake implements the port in a few lines.

```ts
import { describe, expect, it } from 'vitest';
import type { Repo } from '@devdigest/shared';
import { RepoService } from '../src/modules/repos/service.js';
import type { JobQueue, NewRepo, RepoRepository } from '../src/modules/repos/ports.js';

/** Hand-written fake that implements the port: no casts, no patching private fields. */
class InMemoryRepoRepository implements RepoRepository {
  rows: Repo[] = [];
  async findByFullName(workspaceId: string, fullName: string) {
    return this.rows.find((r) => r.workspace_id === workspaceId && r.full_name === fullName) ?? null;
  }
  async getById(workspaceId: string, id: string) {
    return this.rows.find((r) => r.workspace_id === workspaceId && r.id === id) ?? null;
  }
  async list(workspaceId: string) {
    return this.rows.filter((r) => r.workspace_id === workspaceId);
  }
  async insert(v: NewRepo) {
    const repo: Repo = {
      id: `repo-${this.rows.length + 1}`,
      workspace_id: v.workspaceId,
      owner: v.owner,
      name: v.name,
      full_name: v.fullName,
      default_branch: 'main',
      clone_path: null,
      last_polled_at: null,
      created_by: v.createdBy,
    };
    this.rows.push(repo);
    return repo;
  }
  transaction<T>(fn: (repos: RepoRepository) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

class RecordingJobs implements JobQueue {
  enqueued: Array<{ kind: string; payload: unknown }> = [];
  async enqueue(_workspaceId: string, kind: string, payload: unknown) {
    this.enqueued.push({ kind, payload });
    return {};
  }
}

describe('RepoService.add', () => {
  it('creates the repo once and enqueues one clone', async () => {
    const repos = new InMemoryRepoRepository();
    const jobs = new RecordingJobs();
    const service = new RepoService({ repos, jobs });

    const first = await service.add('ws', 'user', 'https://github.com/acme/api.git');
    const second = await service.add('ws', 'user', 'https://github.com/acme/api');

    expect(first.created).toBe(true);
    expect(second).toEqual({ repo: first.repo, created: false });
    expect(jobs.enqueued).toHaveLength(1);
  });
});
```

## 8. Moving logic out of a fat handler (recipe)

For handlers like `GET /repos/:id/pulls` in `pulls/routes.ts`:

1. Write down what the handler does, in steps (load repo, sync from GitHub, upsert PRs, aggregate stats, map DTOs).
2. Pure calculations (score, severity rollup, cost sum) → `domain.ts` with unit tests on plain data first.
   Reuse what exists (`rollupSeverities` in `pulls/status.ts`).
3. Each query → a repository method returning domain types; the upsert becomes one method in one transaction.
   If another handler has the same query (`polling/routes.ts` has the same PR upsert), both call the new method.
4. GitHub calls stay behind `GitHubClient`; pass `() => container.github()` into the deps.
5. The orchestration → one use case method in `service.ts`.
6. The handler shrinks to context + one call + `response` schema. Keep the response identical (check with the
   existing `*.it.test.ts` for that route), then regenerate the dependency-cruiser baseline, which should shrink.
