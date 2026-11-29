// Application ring: module-specific ports, shaped by the use cases. Every method takes workspaceId first.
// Generic ports (Clock, Logger, JobQueue, RunEvents, UnitOfWork) come from src/kernel/ports.ts.
import type { UnitOfWork } from '../../../kernel/ports.js';
import type { Widget, WidgetId } from '../domain/widget.js';

export interface WidgetRepository {
  findById(workspaceId: string, id: WidgetId): Promise<Widget | null>;
  list(workspaceId: string): Promise<Widget[]>;
  save(workspaceId: string, widget: Widget): Promise<void>;
}

export type WidgetsUnitOfWork = UnitOfWork<{ widgets: WidgetRepository }>;
