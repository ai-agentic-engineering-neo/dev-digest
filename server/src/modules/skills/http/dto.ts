import type {
  Skill as SkillDto,
  SkillImportPreview,
  SkillListItem,
  SkillStats,
  SkillVersion as SkillVersionDto,
} from '@devdigest/shared';
import type { SkillOverview, SkillUsageStats } from '../application/queries.js';
import type { Skill, SkillVersion } from '../domain/skill.js';
import type { SkillImportDraft } from '../domain/skill-import.js';

export function toSkillDto(skill: Skill): SkillDto {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    type: skill.type,
    source: skill.source,
    body: skill.body,
    enabled: skill.enabled,
    version: skill.version,
    evidence_files: skill.evidenceFiles,
  };
}

export function toSkillListItemDto(item: SkillOverview): SkillListItem {
  return {
    ...toSkillDto(item.skill),
    used_by_count: item.usedByCount,
    pull_rate: item.pullRate,
    accept_rate: item.acceptRate,
  };
}

export function toSkillVersionDto(version: SkillVersion): SkillVersionDto {
  return {
    version: version.version,
    body: version.body,
    note: version.note,
    created_at: version.createdAt.toISOString(),
  };
}

export function toSkillStatsDto(stats: SkillUsageStats): SkillStats {
  return {
    used_by: stats.usedBy,
    pull_rate: stats.pullRate,
    accept_rate: stats.acceptRate,
    findings_30d: stats.findings,
    findings_by_category: stats.findingsByCategory,
  };
}

export function toImportPreviewDto(draft: SkillImportDraft): SkillImportPreview {
  return {
    name: draft.name,
    description: draft.description,
    type: draft.type,
    body: draft.body,
    ignored_files: draft.ignoredFiles,
    warnings: draft.warnings,
  };
}
