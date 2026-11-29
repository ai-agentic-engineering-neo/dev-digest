# Drizzle: repositories in the infrastructure ring

Query syntax, relations, migrations → `drizzle-orm-patterns`. Table design → `postgresql-table-design`.

## Where Drizzle may appear

`drizzle-orm`, `src/db/schema`, `src/db/client` (`Db`), `src/db/rows.ts` and `$inferSelect`/`$inferInsert`
types are imported **only** from:
- `src/modules/<m>/infrastructure/**`
- `src/db/**` (schema, migrations, seed)
- `src/platform/**` (creates the handle, JobRunner persistence) and `src/composition.ts` (passes `Db` to factories)
- module `index.ts` (only the `Db` **type**, to build repositories)

Anywhere else is a violation. Schema and migrations stay in `src/db/`; that is not a violation.

**Read-side exception:** an `infrastructure/` read model MAY query any table in `db/schema`, including
tables another module owns (e.g. the PR list rolls up `reviews`, `agent_runs`, `findings`). It returns a
read-model type declared in `application/ports.ts`. Writes to another module's tables go through that
module's facade. Domain and application never touch tables.

## Port first (application)

```ts
// modules/pulls/application/ports.ts
import type { RepoId, PullRequestId as PullId } from '../../../kernel/ids.js';
import type { UnitOfWork } from '../../../kernel/ports.js';
import type { PullRequest, PullFiles } from '../domain/pull.js';

export interface PullRepository {
  findById(workspaceId: string, id: PullId): Promise<PullRequest | null>;
  listByRepo(workspaceId: string, repoId: RepoId): Promise<PullRequest[]>;
  replaceFiles(workspaceId: string, id: PullId, files: PullFiles): Promise<void>;
}

export interface PullListItem { pull: PullRequest; findingsTotal: number | null; costUsd: number | null }

/** Read model for the PR list: may join tables owned by other modules (read-side exception). */
export interface PrListReadModel {
  listWithAggregates(workspaceId: string, repoId: RepoId): Promise<PullListItem[]>;
}

/** Kernel UnitOfWork bound to this module's repositories. */
export type PullsUnitOfWork = UnitOfWork<{ pulls: PullRepository }>;
```

- `workspaceId` is the **first parameter of every method**. Scoping is the repository's job, not the
  handler's. A lookup by globally unique id must still filter on `workspaceId`.
- Ports return **domain types** (or a read model declared in `ports.ts`), never `typeof t.x.$inferSelect`.
- Ports are named for what the use case needs (`replaceFiles`), not CRUD on tables.

## Implementation + mapper (infrastructure)

```ts
// modules/pulls/infrastructure/pull.mapper.ts
import type * as t from '../../../db/schema.js';
import type { PullRequestId, RepoId } from '../../../kernel/ids.js';
import type { PullRequest } from '../domain/pull.js';

type PullRow = typeof t.pullRequests.$inferSelect;

export function toDomain(row: PullRow): PullRequest {
  return {
    id: row.id as PullRequestId,   // brand at the boundary, only in mappers
    repoId: row.repoId as RepoId,
    number: row.number,
    title: row.title,
    status: row.status as PullRequest['status'],
    openedAt: row.openedAt ?? null,
  };
}
```

```ts
// modules/pulls/infrastructure/drizzle-pull.repository.ts
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullRepository } from '../application/ports.js';
import type { PullRequestId as PullId } from '../../../kernel/ids.js';
import type { PullFiles, PullRequest } from '../domain/pull.js';
import { toDomain } from './pull.mapper.js';

/** Accepts the root db or a transaction handle (same query API). */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export class DrizzlePullRepository implements PullRepository {
  constructor(private readonly db: DbOrTx) {}

  async findById(workspaceId: string, id: PullId): Promise<PullRequest | null> {
    const [row] = await this.db
      .select()
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, id)));
    return row ? toDomain(row) : null;
  }
  // ...
}
```

- Mappers `toDomain(row)` / `toPersistence(entity)` live next to the repository, in `infrastructure/`.
- Rows never leave this ring. `db/rows.ts` is an infrastructure convenience, not an application type.

## Transactions: `UnitOfWork` (port in `kernel/ports.ts`)

```ts
// modules/pulls/infrastructure/drizzle-uow.ts
import type { Db } from '../../../db/client.js';
import type { PullsUnitOfWork } from '../application/ports.js';
import { DrizzlePullRepository } from './drizzle-pull.repository.js';

export class DrizzlePullsUnitOfWork implements PullsUnitOfWork {
  constructor(private readonly db: Db) {}
  run<T>(work: (repos: { pulls: DrizzlePullRepository }) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work({ pulls: new DrizzlePullRepository(tx) }));
  }
}
```

```ts
// application use case: decides the boundary, never sees `tx`
await this.deps.uow.run(async ({ pulls }) => {
  await pulls.replaceFiles(cmd.workspaceId, pull.id, detail.files);
  await pulls.updateStats(cmd.workspaceId, pull.id, detail.stats);
});
```

- The use case decides *where* the transaction starts and ends; infrastructure decides *how*.
- NEVER import `PgTransaction` or pass `tx` through application or domain code.
- External calls (GitHub, LLM) happen **before** `uow.run`, not inside the transaction.

## Testing

Drizzle repositories are tested in `*.it.test.ts` against Postgres via `test/helpers/pg.ts`
(testcontainers). A test importing `helpers/pg.ts` MUST be named `*.it.test.ts` (CI split).
Use cases never need Postgres: they get in-memory fakes of these ports (see `di-and-testing.md`).
