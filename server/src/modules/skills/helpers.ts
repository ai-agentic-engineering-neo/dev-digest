import type { Skill, SkillSource, SkillType } from '@devdigest/shared';
import type { SkillRow } from './repository.js';

/**
 * Pure helpers for the skills module — DB row ⇄ DTO mapping, markdown
 * frontmatter parsing, and the config-version-bump rule.
 */

/** Map a persisted skill row to the public `Skill` DTO. */
export function toSkillDto(row: SkillRow): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as SkillType,
    source: row.source as SkillSource,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidence_files: row.evidenceFiles ?? null,
  };
}

/** Parse YAML-ish frontmatter (name, description, type) from a markdown file. */
export function parseSkillMarkdown(text: string): {
  frontmatter: { name?: string; description?: string; type?: string };
  body: string;
} {
  const m = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { frontmatter: {}, body: text.trim() };
  const fm: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^(\w[\w-]*)\s*:\s*(.+)$/.exec(line.trim());
    if (!kv) continue;
    let v = kv[2]!.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    fm[kv[1]!.toLowerCase()] = v;
  }
  return { frontmatter: fm, body: (m[2] ?? '').trimStart() };
}

/** Narrow a user-supplied type string to the SkillType union (default: custom). */
export function coerceSkillType(raw: string | undefined): SkillType {
  const ALL: SkillType[] = ['rubric', 'convention', 'security', 'custom'];
  return (ALL as readonly string[]).includes(raw ?? '') ? (raw as SkillType) : 'custom';
}

/** Fields whose change bumps the skill's config version (anything but `enabled`). */
export interface ConfigChangePatch {
  name?: string;
  description?: string;
  type?: string;
  body?: string;
}

/**
 * True when a patch changes config (vs. just toggling `enabled`) relative to the
 * existing row — a config change bumps the version and snapshots skill_versions.
 */
export function isSkillConfigChange(
  existing: Pick<SkillRow, 'name' | 'description' | 'type' | 'body'>,
  patch: ConfigChangePatch,
): boolean {
  return (
    (patch.name !== undefined && patch.name !== existing.name) ||
    (patch.description !== undefined && patch.description !== existing.description) ||
    (patch.type !== undefined && patch.type !== existing.type) ||
    (patch.body !== undefined && patch.body !== existing.body)
  );
}

/** Derive a default skill name from an uploaded filename (strip extension). */
export function skillNameFromFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  return base.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').trim() || 'imported-skill';
}
