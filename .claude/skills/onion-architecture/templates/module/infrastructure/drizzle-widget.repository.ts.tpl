// Infrastructure ring: the only place in the module that imports drizzle-orm and db/schema.
// A read model (*.read-model.ts) here MAY also query tables owned by other modules (read side only).
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { WidgetRepository, WidgetsUnitOfWork } from '../application/ports.js';
import type { Widget, WidgetId } from '../domain/widget.js';
import { toDomain, toPersistence } from './widget.mapper.js';

/** Root db or a transaction handle: same query API. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export class DrizzleWidgetRepository implements WidgetRepository {
  constructor(private readonly db: DbOrTx) {}

  async findById(workspaceId: string, id: WidgetId): Promise<Widget | null> {
    const [row] = await this.db
      .select()
      .from(t.widgets)
      .where(and(eq(t.widgets.workspaceId, workspaceId), eq(t.widgets.id, id)));
    return row ? toDomain(row) : null;
  }

  async list(workspaceId: string): Promise<Widget[]> {
    const rows = await this.db.select().from(t.widgets).where(eq(t.widgets.workspaceId, workspaceId));
    return rows.map(toDomain);
  }

  async save(workspaceId: string, widget: Widget): Promise<void> {
    const values = { ...toPersistence(widget), workspaceId };
    await this.db
      .insert(t.widgets)
      .values(values)
      .onConflictDoUpdate({ target: t.widgets.id, set: { name: values.name, updatedAt: values.updatedAt } });
  }
}

export class DrizzleWidgetsUnitOfWork implements WidgetsUnitOfWork {
  constructor(private readonly db: Db) {}

  run<T>(work: (repos: { widgets: WidgetRepository }) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work({ widgets: new DrizzleWidgetRepository(tx) }));
  }
}
