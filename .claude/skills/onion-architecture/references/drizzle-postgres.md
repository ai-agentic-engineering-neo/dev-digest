# Drizzle / Postgres = infrastructure

Drizzle schema, queries and the `postgres` driver are an infrastructure detail. The only code that may import `drizzle-orm`, `postgres` or `src/db/schema` is a module's `repository.ts` (plus `db/**`, `container.ts`, seeds/migrations). Schema design rules: `drizzle-orm-patterns`, `postgresql-table-design`.

## Repository = adapter for a persistence port

```ts
// modules/<m>/ports.ts  (domain/ports ring; NO imports from db/)
export interface WidgetRecord { id: string; workspaceId: string; name: string; createdAt: Date }
export interface WidgetStore {
  get(workspaceId: string, id: string): Promise<WidgetRecord | null>;
  insert(input: { workspaceId: string; name: string }): Promise<WidgetRecord>;
}

// modules/<m>/repository.ts  (infrastructure)
export class WidgetRepository implements WidgetStore {
  constructor(private readonly db: Db) {}
  async get(workspaceId: string, id: string) {
    const [row] = await this.db.select().from(t.widgets)
      .where(and(eq(t.widgets.workspaceId, workspaceId), eq(t.widgets.id, id))).limit(1);
    return row ? toRecord(row) : null;          // map row -> plain type here
  }
  // ...
}
```

## Rules

1. **Repository is the only importer of Drizzle for its module.** Service gets a `WidgetStore` (interface) from `container`.
2. **Map at the boundary.** Return plain/contract types, not `typeof table.$inferSelect`. Row types (`db/rows.ts`) stay inside infrastructure. Note Drizzle returns `numeric` as `string`: convert in the mapper (see `server/INSIGHTS.md`, cost column).
3. **Query methods express intent** (`listOpenByRepo`, `completeRun`), not generic `find(where)`. A thin pass-through repository over the ORM adds no value.
4. **Workspace scoping lives in the repository signature**, so a service cannot forget it.
5. **Transactions:** the repository (or a unit-of-work method on the port) owns `db.transaction`; services call one port method for an atomic operation instead of passing a `tx` handle around.
6. **No schema changes by hand in migrations**: generate with `pnpm db:generate`. Do not edit existing migration files.
7. **Tests:** repository tests are integration (`*.it.test.ts`, testcontainers). Service tests use an in-memory `WidgetStore` fake.

## Pragmatism

Skip a separate `ports.ts` interface only when the repository has exactly one implementation **and** the service is never unit-tested without a DB. Otherwise declare the interface. Do not duplicate the Drizzle schema as a hand-written entity class; plain types or shared Zod contracts are enough.
