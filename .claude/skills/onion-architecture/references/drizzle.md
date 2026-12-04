# Drizzle as the driven adapter

Drizzle and Postgres are **details**. "The database is not the center. It is external."
(Palermo). Drizzle API mechanics are in `drizzle-orm-patterns`; table design in
`postgresql-table-design`.

## Port in the core, implementation outside

```ts
// modules/reviews/application/ports.ts  (application ring: no drizzle import)
import type { Finding } from '../domain/finding.js';

export interface FindingsRepository {
  /** Finding plus the workspace that owns it, or undefined. */
  findWithOwner(findingId: string): Promise<{ finding: Finding; workspaceId: string } | undefined>;
  setStatus(findingId: string, status: Finding['status'], at: Date): Promise<Finding>;
}
```

```ts
// modules/reviews/infrastructure/reviews.repository.ts  (outer ring)
import { eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { FindingsRepository } from '../application/ports.js';
import { toFinding } from './mappers.js';

export class DrizzleFindingsRepository implements FindingsRepository {
  constructor(private readonly db: Db) {}

  async findWithOwner(findingId: string) {
    const [row] = await this.db
      .select({ finding: t.findings, workspaceId: t.pullRequests.workspaceId })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .where(eq(t.findings.id, findingId));
    return row && { finding: toFinding(row.finding), workspaceId: row.workspaceId };
  }
  // …
}
```

(Illustrative: check the real column names in `src/db/schema/` before copying.)

Rules:
- **Only repositories, `src/db/**`, adapters and `platform/jobs.ts` import `drizzle-orm`,
  `postgres` or `src/db/**`** (`persistence-only-in-infrastructure`).
- **Ports return domain or contract types.** `typeof t.findings.$inferSelect` (and
  `db/rows.ts` types) stay in infrastructure. The mapper is where a migration's ripple stops:
  "Separation prevents database changes … from forcing refactors in your domain layer."
- **Repositories are shaped by use cases and aggregates, not tables.** "A common mistake is
  creating one repository per database table" (Three Dots). Today's `ReviewRepository` facade
  over `repository/{pull,review,run}.repo.ts` is a reasonable shape. Give it a port.
- **Tenancy**: every repository method that reads user data takes or checks `workspaceId`,
  or the use case checks the owner it returns (as `actOnFinding` does).
- **Repositories don't decide business outcomes.** `setStatus` writes. *Whether* a finding
  may move to that status is a domain rule the use case checks first.

## Transactions: Unit of Work port

Drizzle's API is callback-based: `db.transaction(async (tx) => { … })`. Throwing (or
`tx.rollback()`, which throws) rolls back. Nested `tx.transaction()` uses savepoints. The second
argument takes `{ isolationLevel, accessMode, deferrable }` on Postgres.

Keep the boundary in the use case and the `tx` type out of the core:

```ts
// application/ports.ts
export interface TxRepos { findings: FindingsRepository; reviews: ReviewsRepository }
export interface UnitOfWork {
  run<T>(work: (repos: TxRepos) => Promise<T>): Promise<T>;
}

// infrastructure/unit-of-work.ts
export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(private readonly db: Db) {}
  run<T>(work: (repos: TxRepos) => Promise<T>) {
    return this.db.transaction((tx) =>
      work({ findings: new DrizzleFindingsRepository(tx), reviews: new DrizzleReviewsRepository(tx) }),
    );
  }
}

// application/reviews.service.ts
await this.deps.uow.run(async ({ reviews, findings }) => {
  const review = await reviews.insert(…);
  await findings.insertMany(review.id, kept);
});
```

- Repositories take `Db` in the constructor, so the same class works inside and outside a
  transaction. With drizzle-orm 0.45 the `tx` handle is assignable to `Db`
  (`PostgresJsDatabase<typeof schema>`, checked with tsc on 2026-12-02). If an upgrade breaks
  that, type the constructor as `Db | DbTx` with
  `type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0]`.
- Single-statement writes don't need the UoW. Use it when **two or more writes must succeed
  together** (review + findings, run row + trace).
- Don't run `Promise.all` of queries on one `tx`. Postgres executes them on one connection
  sequentially anyway, and errors get confusing. Await in order.
- Long work (LLM calls, git clones) never runs inside a transaction. Do I/O first, then write
  in one short transaction.
- Alternatives considered: passing an optional `tx` through every repository method (Sentry)
  leaks Drizzle's type into ports. Letting the repository own transactions (Classmethod) can't
  span two repositories.

## Read models (CQRS-lite)

For list or detail screens that only read (PR list with severity counts, run history):
- A repository *query method* may return a DTO-ready shape (`PullListItem[]`) built with joins
  and aggregates in SQL. No domain objects needed.
- It's still a repository method behind the port, and the route still calls a service method
  (it can be a one-liner). Pure derivations on the result (`deriveReviewStatus`,
  `rollupSeverities`) stay domain functions.

## Migrations

Schema lives in `src/db/schema/*.ts`. Change it, then `pnpm db:generate` creates a new
migration. Never edit existing migrations, and run `pnpm db:migrate` by hand (not on boot). The
schema already holds tables for all milestones, so check before adding one.
