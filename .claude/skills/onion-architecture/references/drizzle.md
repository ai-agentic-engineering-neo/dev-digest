# Drizzle as the driven adapter

The database is a tool the core *uses*. Drizzle lives only in the outer ring.

## Who may import Drizzle (OA-R1)

| Allowed | Not allowed |
|---|---|
| `modules/<m>/repository.ts`, `modules/<m>/repository/*.repo.ts` | `routes.ts` |
| `src/db/*` (schema, client, migrate, seed, rows) | `service.ts` (not even `db/rows.ts` types) |
| DB-backed adapters: `src/adapters/*`, `platform/jobs.ts` | `helpers.ts`, `constants.ts`, `types.ts` |
| `platform/container.ts`, `app.ts`, `server.ts` | `@devdigest/shared`, `reviewer-core` |

## Repository shape (OA-R2)

Reference: `server/src/modules/pulls/repository.ts`.

```ts
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { executor } from '../../db/tx.js';
import type { TxHandle } from '../../platform/unit-of-work.js';
import type { PullsStore } from './ports.js';
import type { PullRecord } from './types.js';

type PullRow = typeof t.pullRequests.$inferSelect;
function toPullRecord(row: PullRow): PullRecord { … }   // row type stops here

export class PullsRepository implements PullsStore {
  constructor(private readonly db: Db) {}

  async findPull(workspaceId: string, prId: string): Promise<PullRecord | undefined> {
    const [row] = await this.db.select().from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row ? toPullRecord(row) : undefined;
  }

  /** Part of a multi-write use case → accepts the tx handle. */
  async replaceDetail(prId: string, detail: PrDetail, tx?: TxHandle): Promise<void> {
    const ex = executor(this.db, tx);        // open tx, or the pool
    await ex.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
    …
  }
}
```

- Names describe intent (`findPull`, `upsertFromGitHub`, `latestReviewScores`), not SQL.
- Workspace scoping is a repository parameter, always.
- `onConflictDoUpdate`, raw `sql\`\``, pgvector `<=>` stay inside the method (OA-R4).
- A repository that a domain helper needs to type against means the helper is typed wrong. Give the helper a plain domain interface (`types.ts`) instead.

## Transactions (OA-A3, OA-R3)

The pieces (all in the server today):

| Piece | File | Ring |
|---|---|---|
| `UnitOfWork` port, opaque `TxHandle` | `src/platform/unit-of-work.ts` | port (no Drizzle import) |
| `DrizzleUnitOfWork`, `executor(db, tx)`, `DbOrTx` | `src/db/tx.ts` | infrastructure |
| `container.uow` (+ `ContainerOverrides.uow`) | `src/platform/container.ts` | composition root |
| `MockUnitOfWork` (counts `runs`) | `src/adapters/mocks.ts` | test fake |

The use case opens the transaction; repositories only accept the handle:

```ts
// modules/agents/service.ts (application)
const found = await this.container.uow.run(async (tx) => {
  const agent = await this.repo.getById(workspaceId, agentId, tx);
  if (!agent) return false;
  await this.repo.setSkills(agentId, skillIds, tx);   // delete + insert, atomic
  return true;
});

// modules/pulls/service.ts: network FIRST, then a short transaction
const pulls = await gh.listPullRequests({ owner, name });
const synced = await this.deps.uow.run(async (tx) => {
  const n = await this.deps.repo.upsertFromGitHub(workspaceId, repo.id, pulls, tx);
  await this.deps.repo.touchRepoPolled(repo.id, new Date(this.now()), tx);
  return n;
});
```

- Any throw inside `run` rolls everything back (Drizzle: `db.transaction(async (tx) => …)`; `tx.rollback()` throws; nested `tx.transaction` = SAVEPOINT).
- Thread `tx` through **every** call in the unit, reads included (`snapshotVersion → skillIdsForAgent(…, tx)`). A read on the pool won't see the transaction's own writes.
- Never open a transaction in a route. Never let a repository method open one that spans someone else's workflow.
- No network calls (LLM, GitHub) inside `run`: it holds a pooled connection (`max: 10`).
- Map unique/FK violations to `AppError` at the repository edge when the caller can act on them.
- Prove each new transaction with an `*.it.test.ts` that fails mid-way and asserts nothing was written (see `test/agents-atomic.it.test.ts`: the old code lost every skill; the new one keeps them).

## Row types (OA-D2)

`src/db/rows.ts` (`AgentRow`, `PullRow`…) is infrastructure. Services and helpers currently import it (legacy). New code passes DTOs from `@devdigest/shared` or a module `types.ts` interface instead.

## Sources

- Drizzle, [Transactions](https://orm.drizzle.team/docs/transactions)
- Sentry, [Atomic repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript): transaction created outside the repositories, `tx ?? db` inside them
- [Transactions with DDD and Repository pattern in TypeScript, part 2](https://medium.com/@joaojbs199/transactions-with-ddd-and-repository-pattern-in-typescript-a-guide-to-good-implementation-part-2-da0af3e10901): unit of work
- nest-drizzle-native, [production patterns](https://nest-native.github.io/nest-drizzle-native/docs/production-patterns): transaction boundary at the service method that owns the unit of work
- [Repository pattern with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae)
