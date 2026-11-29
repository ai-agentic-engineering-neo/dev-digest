import type { Skill, SkillStats, SkillVersion } from '@devdigest/shared';
import type {
  SkillAgentUseRecord,
  SkillChanges,
  SkillRecord,
  SkillRunUsage,
  SkillVersionRecord,
} from './types.js';

/**
 * skills — pure domain functions (OA-D1). No I/O, no framework, no ORM.
 */

export function toSkillDto(record: SkillRecord): Skill {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    type: record.type,
    source: record.source,
    body: record.body,
    enabled: record.enabled,
    version: record.version,
    evidence_files: record.evidenceFiles,
    created_at: record.createdAt.toISOString(),
  };
}

export function toSkillVersionDto(record: SkillVersionRecord): SkillVersion {
  return {
    skill_id: record.skillId,
    version: record.version,
    body: record.body,
    created_at: record.createdAt.toISOString(),
  };
}

/**
 * True when a patch changes the skill's content (what the prompt sees) rather
 * than only toggling `enabled`. A content change bumps the version and
 * snapshots `skill_versions`.
 */
export function isContentChange(
  existing: Pick<SkillRecord, 'name' | 'description' | 'type' | 'body'>,
  patch: SkillChanges,
): boolean {
  return (
    (patch.name !== undefined && patch.name !== existing.name) ||
    (patch.description !== undefined && patch.description !== existing.description) ||
    (patch.type !== undefined && patch.type !== existing.type) ||
    (patch.body !== undefined && patch.body !== existing.body)
  );
}

/** Assemble the Stats DTO from its parts (pure). */
export function toSkillStatsDto(
  skillId: string,
  promptBlock: string,
  tokens: number,
  agents: SkillAgentUseRecord[],
  usage: SkillRunUsage,
): SkillStats {
  return {
    skill_id: skillId,
    prompt_block: promptBlock,
    tokens,
    agents: agents.map((a) => ({
      agent_id: a.agentId,
      agent_name: a.agentName,
      agent_enabled: a.agentEnabled,
      order: a.order,
    })),
    runs_total: usage.total,
    last_used_at: usage.lastUsedAt ? usage.lastUsedAt.toISOString() : null,
    recent_runs: usage.recent.map((r) => ({
      run_id: r.runId,
      ran_at: r.ranAt.toISOString(),
      agent_name: r.agentName,
      pr_id: r.prId,
      pr_number: r.prNumber,
      repo_id: r.repoId,
      status: r.status,
      findings: r.findings,
      skills_tokens: r.skillsTokens,
    })),
  };
}
