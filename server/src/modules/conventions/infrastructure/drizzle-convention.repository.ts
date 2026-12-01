import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ConventionRepository } from '../application/ports.js';
import {
  compareConventions,
  type Convention,
  type ConventionScan,
  type NewConvention,
} from '../domain/convention.js';
import { toConvention } from './convention.mapper.js';

/** Accepts the root db or a transaction handle (same query API). */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export class DrizzleConventionRepository implements ConventionRepository {
  constructor(private readonly db: DbOrTx) {}

  async lockForWrite(workspaceId: string, repoId: string): Promise<void> {
    await this.db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`conventions:${workspaceId}:${repoId}`}))`,
    );
  }

  async list(workspaceId: string, repoId: string): Promise<Convention[]> {
    const rows = await this.db.select().from(t.conventions).where(this.ofRepo(workspaceId, repoId));
    return rows.map(toConvention).sort(compareConventions);
  }

  async findScan(workspaceId: string, repoId: string): Promise<ConventionScan | null> {
    const [row] = await this.db
      .select({
        sampleCount: t.conventions.scanSampleCount,
        scannedAt: t.conventions.scannedAt,
      })
      .from(t.conventions)
      .where(and(this.ofRepo(workspaceId, repoId), isNotNull(t.conventions.scannedAt)))
      .orderBy(desc(t.conventions.scannedAt))
      .limit(1);
    if (!row?.scannedAt) return null;
    return { sampleCount: row.sampleCount ?? 0, scannedAt: row.scannedAt };
  }

  async findById(workspaceId: string, repoId: string, id: string): Promise<Convention | null> {
    const [row] = await this.db
      .select()
      .from(t.conventions)
      .where(and(this.ofRepo(workspaceId, repoId), eq(t.conventions.id, id)));
    return row ? toConvention(row) : null;
  }

  async update(
    workspaceId: string,
    repoId: string,
    convention: Convention,
  ): Promise<Convention | null> {
    const { id, rule, status, accepted } = convention;
    const [row] = await this.db
      .update(t.conventions)
      .set({ rule, status, accepted })
      .where(and(this.ofRepo(workspaceId, repoId), eq(t.conventions.id, id)))
      .returning();
    return row ? toConvention(row) : null;
  }

  async deletePending(workspaceId: string, repoId: string): Promise<void> {
    await this.db
      .delete(t.conventions)
      .where(and(this.ofRepo(workspaceId, repoId), eq(t.conventions.status, 'pending')));
  }

  async insertMany(workspaceId: string, repoId: string, items: NewConvention[]): Promise<void> {
    if (items.length === 0) return;
    await this.db
      .insert(t.conventions)
      .values(items.map((item) => ({ ...item, workspaceId, repoId })));
  }

  async markScanned(workspaceId: string, repoId: string, scan: ConventionScan): Promise<void> {
    await this.db
      .update(t.conventions)
      .set({ scanSampleCount: scan.sampleCount, scannedAt: scan.scannedAt })
      .where(this.ofRepo(workspaceId, repoId));
  }

  private ofRepo(workspaceId: string, repoId: string) {
    return and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId));
  }
}
