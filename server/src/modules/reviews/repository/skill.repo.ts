import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ActiveSkill } from '../types.js';

/** The agent's skills that reach the prompt: link enabled AND skill enabled, in link order. */
export async function listActiveSkills(
  db: Db,
  workspaceId: string,
  agentId: string,
): Promise<ActiveSkill[]> {
  return db
    .select({
      name: t.skills.name,
      description: t.skills.description,
      body: t.skills.body,
      version: t.skills.version,
    })
    .from(t.agentSkills)
    .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
    .where(
      and(
        eq(t.agentSkills.agentId, agentId),
        eq(t.agentSkills.enabled, true),
        eq(t.skills.enabled, true),
        eq(t.skills.workspaceId, workspaceId),
      ),
    )
    .orderBy(asc(t.agentSkills.order));
}
