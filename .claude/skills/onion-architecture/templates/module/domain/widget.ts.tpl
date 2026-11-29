// Domain ring: plain TypeScript. MAY import own domain/ and src/kernel/**.
// MUST NOT import @devdigest/shared, zod, fastify, drizzle-orm, db, platform, adapters.
import { ValidationError } from '../../../kernel/errors.js';
import type { Brand, WorkspaceId } from '../../../kernel/ids.js';

/** Module-only id; ids shared across modules live in src/kernel/ids.ts. */
export type WidgetId = Brand<string, 'WidgetId'>;
export const asWidgetId = (s: string) => s as WidgetId;

export interface Widget {
  readonly id: WidgetId;
  readonly workspaceId: WorkspaceId;
  readonly name: string;
  readonly updatedAt: Date;
}

/** Pure rule: no I/O, time comes in as an argument. Throws kernel errors (code only, no status). */
export function rename(widget: Widget, name: string, now: Date): Widget {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120) {
    throw new ValidationError('Widget name must be 1-120 characters');
  }
  return { ...widget, name: trimmed, updatedAt: now };
}
