import { eq } from 'drizzle-orm';
import { PrBrief } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { BriefStore } from './ports.js';

/** Owns `pr_brief`. A row that does not parse as the current `PrBrief` (an old shape) reads as no brief. */
export class BriefRepository implements BriefStore {
  constructor(private db: Db) {}

  async get(prId: string): Promise<PrBrief | undefined> {
    const [row] = await this.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId)).limit(1);
    if (!row) return undefined;
    const parsed = PrBrief.safeParse(row.json);
    return parsed.success ? parsed.data : undefined;
  }

  async save(prId: string, brief: PrBrief): Promise<void> {
    await this.db
      .insert(t.prBrief)
      .values({ prId, json: brief })
      .onConflictDoUpdate({ target: t.prBrief.prId, set: { json: brief } });
  }
}
