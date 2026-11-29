import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { RunSkillsRepository, UsedSkill } from '../application/ports.js';

export class DrizzleRunSkillsRepository implements RunSkillsRepository {
  constructor(private readonly db: Db) {}

  async record(workspaceId: string, runId: string, used: UsedSkill[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      // A skill may be deleted while the model is answering: skip it instead of
      // failing a finished run on the foreign key. The lock holds off new deletes.
      const rows = await tx
        .select({ id: t.skills.id })
        .from(t.skills)
        .where(
          and(
            eq(t.skills.workspaceId, workspaceId),
            inArray(t.skills.id, used.map((u) => u.skillId)),
          ),
        )
        .for('key share');
      const alive = new Set(rows.map((r) => r.id));
      const values = used.filter((u) => alive.has(u.skillId)).map((u) => ({ runId, ...u }));
      if (values.length === 0) return;
      await tx.insert(t.agentRunSkills).values(values).onConflictDoNothing();
    });
  }
}
