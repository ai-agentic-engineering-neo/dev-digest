// Infrastructure ring: rows never leave this folder.
import type * as t from '../../../db/schema.js';
import type { WorkspaceId } from '../../../kernel/ids.js';
import { asWidgetId, type Widget } from '../domain/widget.js';

export type WidgetRow = typeof t.widgets.$inferSelect;
export type WidgetInsert = typeof t.widgets.$inferInsert;

export function toDomain(row: WidgetRow): Widget {
  return {
    id: asWidgetId(row.id),
    workspaceId: row.workspaceId as WorkspaceId,
    name: row.name,
    updatedAt: row.updatedAt,
  };
}

export function toPersistence(w: Widget): WidgetInsert {
  return { id: w.id, workspaceId: w.workspaceId, name: w.name, updatedAt: w.updatedAt };
}
