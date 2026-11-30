# Drizzle: repositories are the only SQL

Drizzle is infrastructure. Every `select/insert/update/delete`, every `drizzle-orm` operator
(`eq`, `and`, `inArray`, `sum`…) and every import of `db/schema` lives in `modules/<name>/repository.ts`
(or `repository/` for big modules like `reviews`). Nowhere else in `modules/`.

## Shape of a repository

```ts
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ThingRow } from '../../db/rows.js';

export class ThingsRepository {
  constructor(private db: Db) {}

  async get(workspaceId: string, id: string): Promise<ThingRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.things)
      .where(and(eq(t.things.workspaceId, workspaceId), eq(t.things.id, id)));
    return row;
  }
}
```

- **Workspace scoping lives in the query.** Every method takes `workspaceId` and filters on it, so a caller can't forget.
- **Return** a row type from `db/rows.ts`, a DTO, or a narrow projection type declared in the
  repository. If you need a new row type, add `export type XRow = typeof t.x.$inferSelect` to `db/rows.ts`.
  Don't write `typeof schema.x.$inferSelect` in a service or helper, because that imports the schema module.
- **Name methods by intent** (`listLatestPerAgent`, `markDismissed`), not by SQL (`selectWhereJoin`).
  The method name is the port the application ring sees.
- **Convert driver quirks here.** For example, Drizzle `sum()` returns `string | null`, so `Number()` it after the null
  check before it leaves the repository.
- **Translate database errors into domain errors here.** Catch the Postgres code you expect and
  rethrow an `AppError` subclass, for example a unique violation (`23505`) becoming "already exists". Unknown errors propagate.

## Transactions

Today no code in `server/src` uses `db.transaction`. Don't add a Unit of Work abstraction until a use
case really needs atomic writes across repositories. When one does:

```ts
// db/client.ts (or next to Db): derive the tx type from Drizzle instead of hand-writing it
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

// repository: accept an optional tx, fall back to the pool
async insert(row: NewThing, tx?: Tx) { return (tx ?? this.db).insert(t.things).values(row).returning(); }

// service: owns the boundary (the use case decides what is atomic)
await this.container.db.transaction(async (tx) => {
  const thing = await this.things.insert(row, tx);
  await this.audit.record(thing.id, tx);      // sequential awaits, never Promise.all on one tx
});
```

- The transaction boundary belongs to the use case (service), not to the route and not to each repository.
- `tx.rollback()` throws, and any error thrown inside the callback rolls back. Don't swallow it.
- A nested `tx.transaction()` is a savepoint. Pass `{ isolationLevel, accessMode }` as the second argument when needed.
- Inside the callback, use `tx` for every write that must be atomic. Using `this.db` there runs on a
  different pooled connection, outside the transaction.

The `Tx` helper type and the `{ isolationLevel }` config type-check against drizzle-orm 0.45 (checked 2026-11-25).

## Schema and migrations (unchanged from server/AGENTS.md)

Edit `src/db/schema/*.ts`, then run `pnpm db:generate`. Never hand-edit `src/db/migrations/**`.
