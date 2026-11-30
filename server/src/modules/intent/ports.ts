import type { PrDetail, RepoRef } from '@devdigest/shared';
import type { StoredIntent } from './types.js';

/**
 * Persistence port for the intent use cases. `IntentRepository` (Drizzle)
 * implements it; hermetic service tests pass an in-memory fake.
 */
export interface IntentStore {
  find(prId: string): Promise<StoredIntent | undefined>;
  /** Upsert by `pr_id` (one current row per PR). */
  save(row: Omit<StoredIntent, 'computedAt'>): Promise<StoredIntent>;
}

/** Read-only view of a persisted PR (the pulls module's facade). */
export interface PrSnapshotReader {
  persistedDetail(
    workspaceId: string,
    prId: string,
  ): Promise<{ detail: PrDetail; repo: RepoRef & { id: string } }>;
}
