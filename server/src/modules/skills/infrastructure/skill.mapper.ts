import type * as t from '../../../db/schema.js';
import type { Skill, SkillVersion } from '../domain/skill.js';

export function toSkill(row: typeof t.skills.$inferSelect): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    source: row.source,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidenceFiles: row.evidenceFiles ?? null,
  };
}

export function toSkillVersion(row: typeof t.skillVersions.$inferSelect): SkillVersion {
  return { version: row.version, body: row.body, note: row.note, createdAt: row.createdAt };
}
