import type { SkillSource, SkillType } from '@devdigest/shared';

/** What the service hands the store to create a skill. */
export interface NewSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
}

/** Any subset of the editable fields of a skill. */
export interface SkillPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
}

/** The two file kinds the import accepts. */
export type ImportFileKind = 'markdown' | 'zip';

/** The markdown file picked out of an upload, before its fields are read. */
export interface ImportedMarkdown {
  text: string;
  /** Name to fall back on when neither front matter nor a heading names the skill. */
  fallbackName: string;
  /** Archive entries that were not read. Empty for a plain .md upload. */
  skippedFiles: string[];
}

/** One entry of a zip archive, read from its central directory without inflating it. */
export interface ArchiveEntry {
  name: string;
  originalSize: number;
}

/** The leading `---` block of a markdown file, split from the rest. */
export interface FrontMatterSplit {
  fields: Record<string, string>;
  body: string;
  warnings: string[];
}
