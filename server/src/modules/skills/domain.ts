import type { SkillSource, SkillType } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import {
  DEFAULT_SKILL_TYPE,
  SKILL_BODY_MAX,
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_PATTERN,
  SKILL_TYPES,
} from './constants.js';

/**
 * Skills domain: pure rules. Parsing an uploaded markdown file into a skill
 * core, name normalisation, the version-bump rule and the vetting rule. No I/O.
 */

export interface ParsedSkill {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  warnings: string[];
}

/** Name used when neither frontmatter, heading nor filename yields a valid one. */
const FALLBACK_NAME = 'imported-skill';

/** Thrown when an uploaded file can't become a skill (mapped to HTTP 400). */
export class SkillImportError extends AppError {
  constructor(message: string, details?: unknown) {
    super('skill_import_invalid', message, 400, details);
  }
}

/** Lowercase kebab-case, ≤ 64 chars; '' when nothing usable remains. */
export function toKebabCase(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
}

export function isValidSkillName(name: string): boolean {
  return SKILL_NAME_PATTERN.test(name);
}

function isSkillType(value: string): value is SkillType {
  return (SKILL_TYPES as readonly string[]).includes(value);
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    return v.slice(1, -1).trim();
  }
  return v;
}

/**
 * Split a leading `---` frontmatter block off the markdown. Only flat
 * `key: value` lines are understood (no nesting/lists); anything else is ignored.
 */
function splitFrontmatter(text: string): {
  meta: Record<string, string>;
  body: string;
  unterminated: boolean;
} {
  const lines = text.split('\n');
  if (lines[0]?.trim() !== '---') return { meta: {}, body: text, unterminated: false };
  const end = lines.findIndex((l, i) => i > 0 && (l.trim() === '---' || l.trim() === '...'));
  if (end === -1) return { meta: {}, body: text, unterminated: true };
  const meta: Record<string, string> = {};
  for (const line of lines.slice(1, end)) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (m) meta[m[1]!.toLowerCase()] = unquote(m[2]!);
  }
  return { meta, body: lines.slice(end + 1).join('\n'), unterminated: false };
}

/** First `# ` heading text, if any. */
function firstH1(body: string): string | undefined {
  const m = /^#[ \t]+(.+?)[ \t#]*$/m.exec(body);
  return m?.[1]?.trim() || undefined;
}

/** First prose paragraph (skips headings, fences, lists and quotes), whitespace-collapsed. */
function firstParagraph(body: string): string | undefined {
  const paragraphs = body.split(/\n\s*\n/);
  for (const p of paragraphs) {
    const lines = p
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));
    if (lines.length === 0) continue;
    const first = lines[0]!;
    if (first.startsWith('```') || first.startsWith('~~~') || /^([-*+]|\d+\.)\s/.test(first)) continue;
    const text = lines.map((l) => l.replace(/^>\s?/, '')).join(' ').replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  return undefined;
}

/** File name without directories and extension; for `SKILL.md` the parent dir. */
function nameFromFilename(filename: string): string {
  const parts = filename.split(/[\\/]/).filter(Boolean);
  const base = (parts[parts.length - 1] ?? '').replace(/\.[^.]+$/, '');
  if (base.toLowerCase() === 'skill' && parts.length > 1) return parts[parts.length - 2]!;
  return base;
}

/**
 * Parse an uploaded markdown file into a skill core.
 *
 * - Frontmatter (`---` block with `name:`, `description:`, `type:`; quoted or
 *   bare values) wins when present.
 * - Otherwise name = first `# ` heading (or the filename), description = the
 *   first prose paragraph.
 * - The name is normalised to kebab-case; type falls back to `custom`.
 * - Body = the markdown without the frontmatter.
 * Throws `SkillImportError` for an empty or oversized body.
 */
export function parseSkillMarkdown(text: string, filename: string): ParsedSkill {
  const warnings: string[] = [];
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const { meta, body: rawBody, unterminated } = splitFrontmatter(normalized);
  if (unterminated) warnings.push('Frontmatter is not closed with "---"; it was treated as body text.');

  const body = rawBody.trim();
  if (body.length === 0) throw new SkillImportError('The skill body is empty.');
  if (body.length > SKILL_BODY_MAX) {
    throw new SkillImportError(
      `The skill body is ${body.length} characters; the limit is ${SKILL_BODY_MAX}.`,
    );
  }

  // ---- name
  const rawName = meta.name || firstH1(body) || nameFromFilename(filename);
  let name = toKebabCase(rawName);
  if (!isValidSkillName(name)) {
    const fromFile = toKebabCase(nameFromFilename(filename));
    name = isValidSkillName(fromFile) ? fromFile : FALLBACK_NAME;
    warnings.push(`Could not derive a valid name from "${rawName}"; using "${name}".`);
  } else if (meta.name && name !== meta.name) {
    warnings.push(`Name "${rawName}" was normalised to "${name}".`);
  }

  // ---- description
  let description = meta.description || firstParagraph(body) || '';
  if (!description) warnings.push('No description found; add one before saving.');
  if (description.length > SKILL_DESCRIPTION_MAX) {
    description = `${description.slice(0, SKILL_DESCRIPTION_MAX - 1).trimEnd()}…`;
    warnings.push(`Description was truncated to ${SKILL_DESCRIPTION_MAX} characters.`);
  }

  // ---- type
  let type: SkillType = DEFAULT_SKILL_TYPE;
  const rawType = meta.type?.toLowerCase();
  if (!rawType) {
    warnings.push(`No type declared; defaulted to "${DEFAULT_SKILL_TYPE}".`);
  } else if (isSkillType(rawType)) {
    type = rawType;
  } else {
    warnings.push(`Unknown type "${meta.type}"; defaulted to "${DEFAULT_SKILL_TYPE}".`);
  }

  return { name, description, type, body, warnings };
}

/**
 * Skills from outside the workspace are someone else's instructions: they are
 * saved disabled and must be enabled by hand after review.
 */
export function requiresVetting(source: SkillSource): boolean {
  return source === 'imported_file' || source === 'imported_url' || source === 'community';
}

/** Only a body change creates a new version (snapshot in skill_versions). */
export function nextSkillVersion(
  existing: { version: number; body: string },
  patch: { body?: string },
): number | undefined {
  return patch.body !== undefined && patch.body !== existing.body ? existing.version + 1 : undefined;
}

/** Pick the skill core out of an archive's markdown entries. */
export function pickSkillEntry(paths: string[]): string {
  const depth = (p: string) => p.split('/').length;
  const byDepth = (a: string, b: string) => depth(a) - depth(b) || a.localeCompare(b);
  const skillMd = paths
    .filter((p) => (p.split('/').pop() ?? '').toLowerCase() === 'skill.md')
    .sort(byDepth);
  if (skillMd[0]) return skillMd[0];
  if (paths.length === 1) return paths[0]!;
  if (paths.length === 0) {
    throw new SkillImportError('The archive contains no markdown (.md) file.');
  }
  throw new SkillImportError(
    `The archive has ${paths.length} markdown files but no SKILL.md; add a SKILL.md or upload a single .md file.`,
    { markdown_files: paths },
  );
}
