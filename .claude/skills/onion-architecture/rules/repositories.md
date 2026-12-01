# Repositories

Repositories are the **only** place in a module that may import `drizzle-orm` or touch the `db` client. They sit between a domain service and the database, translating between domain types (what services use) and row types (what Drizzle returns).

## Rule

- `modules/<name>/service.ts` **MUST NOT** import `drizzle-orm`, `../../db/*`, or raw tables.
- `modules/<name>/routes.ts` **MUST NOT** touch the database directly — call the service.
- `modules/<name>/repository.ts` is the only Drizzle caller in the module.
- Cross-module reads also go through a repository — `container.agentsRepo`, `container.reviewRepo` already exist for shared entities.

## Shape of a repository

```ts
// modules/pulls/repository.ts
import { eq, and } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { pulls } from '../../db/schema.js';
import type { PullMeta, PullRow } from '@devdigest/shared';

export class PullsRepository {
  constructor(private readonly db: Db) {}

  async upsert(meta: PullMeta): Promise<PullRow> {
    const [row] = await this.db
      .insert(pulls)
      .values(toRow(meta))
      .onConflictDoUpdate({
        target: [pulls.owner, pulls.repo, pulls.number],
        set: toRow(meta),
      })
      .returning();
    return toDomain(row);
  }

  async byId(id: string): Promise<PullRow | null> {
    const [row] = await this.db.select().from(pulls).where(eq(pulls.id, id));
    return row ? toDomain(row) : null;
  }
}
```

- Constructor takes the `Db` — never a Fastify instance, never an adapter.
- Methods accept and return **domain types**, not raw Drizzle rows (`toRow`, `toDomain`).
- `db` is injected, so integration tests swap in a testcontainers Postgres.

## Service ↔ repository contract

```ts
// modules/pulls/service.ts
import type { GitHubClient, PullRow } from '@devdigest/shared';
import type { PullsRepository } from './repository.js';

export class PullsService {
  constructor(private github: GitHubClient, private pulls: PullsRepository) {}

  async importPull(owner: string, repo: string, n: number): Promise<PullRow> {
    const meta = await this.github.fetchPullMeta(owner, repo, n);
    return this.pulls.upsert(meta);
  }
}
```

The service knows about **what** (fetch, upsert) but not **how** (Octokit / Drizzle). Swap either side in tests without touching the service.

## Transactions

Transactions are a repository concern when the unit of work is a single aggregate. When a use case spans multiple repositories, the **service** opens the transaction and passes `tx` down:

```ts
// service.ts — orchestrates a cross-aggregate transaction
await this.db.transaction(async (tx) => {
  await this.pulls.upsertWith(tx, meta);
  await this.reviews.createRunWith(tx, meta.id);
});
```

Expose `*With(tx, …)` variants on repositories so the service picks either `db` or `tx`. The transaction lives at the service layer because it is business policy ("these two writes succeed together"), not infrastructure detail.

See `references.md` → *Repository Pattern in Nest.js with Drizzle ORM* for the canonical reference on this pattern.

## Query complexity

Repositories hide SQL complexity. If a service builds a `where` clause by composing `and(eq(...), …)`, Drizzle is leaking. Move the predicate into a named repository method (`byOwnerAndState`, `pendingSince`, …).

## No ORM types in the domain

Never export a Drizzle inferred type from `@devdigest/shared`. Domain types are defined in `shared` by Zod/TypeScript; repositories map rows **into** them. This prevents schema churn in `db/schema.ts` from rippling through services.

## Anti-patterns

- **"Just this once" direct `db` access in a service.** It won't stay "just this once".
- **Repository returning a Drizzle `$type` directly.** Leak. Always map.
- **Repository calling an adapter (e.g., GitHub).** Repositories talk to the database only. If a use case mixes DB + external I/O, that is the service's job to orchestrate.
- **Repository logging business events.** That is a service / route concern; repositories should be boringly data-in / data-out.
