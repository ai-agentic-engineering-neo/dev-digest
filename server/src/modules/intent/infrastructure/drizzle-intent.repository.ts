import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { IntentRepository } from '../application/ports.js';
import type { PrIntent } from '../domain/intent.js';
import { IntentStoreError } from './intent-store.error.js';
import { toColumns, toDomain } from './intent.mapper.js';

export class DrizzleIntentRepository implements IntentRepository {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, prId: string): Promise<PrIntent | null> {
    const [row] = await this.db
      .select()
      .from(t.prIntent)
      .where(and(eq(t.prIntent.workspaceId, workspaceId), eq(t.prIntent.prId, prId)));
    return row ? toDomain(row) : null;
  }

  async upsert(workspaceId: string, prId: string, intent: PrIntent): Promise<void> {
    const columns = toColumns(intent);
    try {
      await this.db
        .insert(t.prIntent)
        .values({ ...columns, prId, workspaceId })
        .onConflictDoUpdate({
          target: t.prIntent.prId,
          set: columns,
          // Never overwrite a row of another workspace.
          setWhere: eq(t.prIntent.workspaceId, workspaceId),
        });
    } catch (err) {
      // The raw error carries the parameters, and the error handler logs it whole.
      throw new IntentStoreError(err);
    }
  }
}
