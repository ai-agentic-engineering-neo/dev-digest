import {
  SKILL_BODY_MAX,
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  SkillType,
  type SkillImportPreview,
  type SkillSource,
} from '@devdigest/shared';
import { BadRequestError } from '../../platform/errors.js';
import {
  ARCHIVE_MAX_ENTRIES,
  ARCHIVE_MAX_UNCOMPRESSED_BYTES,
  FALLBACK_SKILL_NAME,
  KNOWN_FRONT_MATTER_KEYS,
  SKILL_FILE_NAME,
} from './constants.js';
import type {
  ArchiveEntry,
  FrontMatterSplit,
  ImportFileKind,
  ImportedMarkdown,
  SkillPatch,
} from './types.js';

/**
 * Pure rules for the skills module: the version-bump rule and the import
 * parsing (file kind, archive entry choice, front matter, preview fields).
 * Nothing here reads files, inflates archives or evaluates code.
 */

const FRONT_MATTER_FENCE = '---';
const LANGUAGE_TAG = /^[A-Za-z][\w-]*$/;
/*
 * These run on uploaded text, so each regex only matches a short, anchored
 * prefix whose parts can't match the same characters (no backtracking blow-up).
 * The rest of the line is handled with plain string operations. Example of
 * what to avoid: /^#\s+(.+?)\s*#*\s*$/ took seconds for one heading line with a
 * few thousand spaces, and hours at the 50,000-character body limit.
 */
const FRONT_MATTER_KEY = /^([A-Za-z_][\w-]*)\s*:/;
const MULTILINE_VALUE = /^[|>][+-]?\d*$/;
const HEADING_PREFIX = /^#[ \t]+/;
const CODE_FENCE = /^\s*(```|~~~)/;

/** Only a body change creates a new version; name, description, type and enabled don't. */
export function isBodyChange(currentBody: string, patch: SkillPatch): boolean {
  return patch.body !== undefined && patch.body !== currentBody;
}

/**
 * A skill starts enabled unless it came from an import: someone else's
 * instructions stay out of every prompt until the user turns them on.
 * An explicit `enabled` always wins.
 */
export function resolveInitialEnabled(input: { source?: SkillSource; enabled?: boolean }): boolean {
  if (input.enabled !== undefined) {
    return input.enabled;
  }

  return input.source !== 'imported_file';
}

/** Decide how to read an upload from its filename. Anything but .md/.markdown/.zip is refused. */
export function detectImportFileKind(filename: string): ImportFileKind {
  const lowerName = filename.trim().toLowerCase();

  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) {
    return 'markdown';
  }

  if (lowerName.endsWith('.zip')) {
    return 'zip';
  }

  throw new BadRequestError('Only .md or .zip files can be imported.');
}

/** The filename without folders and without its last extension. */
export function getFileStem(path: string): string {
  const baseName = getBaseName(path);
  const dotIndex = baseName.lastIndexOf('.');

  if (dotIndex <= 0) {
    return baseName;
  }

  return baseName.slice(0, dotIndex);
}

/** Refuse an archive whose entry count or declared uncompressed size is over the limits. */
export function assertArchiveWithinLimits(entryCount: number, totalOriginalSize: number): void {
  if (entryCount > ARCHIVE_MAX_ENTRIES) {
    throw new BadRequestError(
      `The archive has more than ${ARCHIVE_MAX_ENTRIES} entries and was not opened.`,
    );
  }

  if (totalOriginalSize > ARCHIVE_MAX_UNCOMPRESSED_BYTES) {
    throw new BadRequestError(
      `The archive unpacks to more than ${ARCHIVE_MAX_UNCOMPRESSED_BYTES / 1_048_576} MB and was not opened.`,
    );
  }
}

/**
 * Pick the one markdown file an archive's skill lives in:
 * `SKILL.md` at the root or inside a single top-level folder, otherwise the
 * only .md file. Every other file is reported as skipped.
 */
export function pickArchiveMarkdown(
  entries: ArchiveEntry[],
  archiveName: string,
): { entryName: string; fallbackName: string; skippedFiles: string[] } {
  const files = entries.filter((entry) => {
    return !entry.name.endsWith('/');
  });
  const candidates = files.filter((entry) => {
    return !isArchiveMetadata(entry.name);
  });

  const chosen = chooseSkillFile(candidates) ?? chooseOnlyMarkdown(candidates);
  const skippedFiles = files
    .filter((entry) => {
      return entry.name !== chosen.name;
    })
    .map((entry) => {
      return entry.name;
    });

  return {
    entryName: chosen.name,
    fallbackName: getArchiveFallbackName(chosen.name, archiveName),
    skippedFiles,
  };
}

/**
 * Split a leading `---` … `---` block from the markdown. The block is read
 * with a small `key: value` parser; it is never handed to a YAML or JS
 * engine. A block opened with a language tag (`---js`) is dropped unread.
 */
export function splitFrontMatter(text: string): FrontMatterSplit {
  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const opener = lines[0] ?? '';

  if (!opener.startsWith(FRONT_MATTER_FENCE)) {
    return { fields: {}, body: normalized, warnings: [] };
  }

  const tag = opener.slice(FRONT_MATTER_FENCE.length).trim();
  const isPlainOpener = tag === '';
  const isLanguageOpener = LANGUAGE_TAG.test(tag);

  if (!isPlainOpener && !isLanguageOpener) {
    return { fields: {}, body: normalized, warnings: [] };
  }

  const closingIndex = lines.findIndex((line, index) => {
    return index > 0 && line.trimEnd() === FRONT_MATTER_FENCE;
  });

  if (closingIndex === -1) {
    return { fields: {}, body: normalized, warnings: [] };
  }

  const body = lines.slice(closingIndex + 1).join('\n');

  if (isLanguageOpener) {
    return {
      fields: {},
      body,
      warnings: [`Front matter marked as "${tag}" was ignored and not evaluated.`],
    };
  }

  const parsed = parseFrontMatterLines(lines.slice(1, closingIndex));

  return { fields: parsed.fields, body, warnings: parsed.warnings };
}

/** The text of the first `# ` heading outside code blocks, if any. */
export function findFirstHeading(markdown: string): string | undefined {
  let isInsideCodeBlock = false;

  for (const line of markdown.split('\n')) {
    if (CODE_FENCE.test(line)) {
      isInsideCodeBlock = !isInsideCodeBlock;
      continue;
    }

    if (isInsideCodeBlock) {
      continue;
    }

    const heading = extractHeadingText(line);
    if (heading) {
      return heading;
    }
  }

  return undefined;
}

/** "# Title ##  " → "Title"; undefined when the line isn't a level-1 heading or has no text. */
function extractHeadingText(line: string): string | undefined {
  const trimmedLine = line.trimEnd();
  const prefix = HEADING_PREFIX.exec(trimmedLine);

  if (!prefix) {
    return undefined;
  }

  let textEnd = trimmedLine.length;
  while (textEnd > prefix[0].length && trimmedLine[textEnd - 1] === '#') {
    textEnd -= 1;
  }

  const heading = trimmedLine.slice(prefix[0].length, textEnd).trimEnd();

  return heading.length > 0 ? heading : undefined;
}

/** Turn the chosen markdown file into the fields the user reviews before saving. */
export function buildImportPreview(markdown: ImportedMarkdown): SkillImportPreview {
  const split = splitFrontMatter(markdown.text);
  const warnings = [...split.warnings];

  const unknownKeys = Object.keys(split.fields).filter((key) => {
    return !(KNOWN_FRONT_MATTER_KEYS as readonly string[]).includes(key);
  });
  if (unknownKeys.length > 0) {
    warnings.push(`Unknown front matter keys were ignored: ${unknownKeys.join(', ')}.`);
  }

  const body = split.body.trim();
  if (body.length === 0) {
    throw new BadRequestError('The skill has no body text.');
  }

  if (body.length > SKILL_BODY_MAX) {
    throw new BadRequestError(
      `The skill body is longer than ${SKILL_BODY_MAX} characters.`,
    );
  }

  const rawName =
    split.fields.name?.trim() ||
    findFirstHeading(body) ||
    markdown.fallbackName.trim() ||
    FALLBACK_SKILL_NAME;
  const name = truncateField(rawName, SKILL_NAME_MAX, 'Name', warnings);

  const rawDescription = split.fields.description?.trim() ?? '';
  if (rawDescription.length === 0) {
    warnings.push(
      'No description found. Add a directive description (when to use the skill and what to check) before saving.',
    );
  }
  const description = truncateField(rawDescription, SKILL_DESCRIPTION_MAX, 'Description', warnings);

  const type = resolveSkillType(split.fields.type, warnings);

  return {
    name,
    description,
    type,
    body,
    skipped_files: markdown.skippedFiles,
    warnings,
  };
}

function parseFrontMatterLines(lines: string[]): {
  fields: Record<string, string>;
  warnings: string[];
} {
  const fields: Record<string, string> = {};
  let ignoredLineCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }

    const match = /^\s/.test(line) ? null : FRONT_MATTER_KEY.exec(line);
    const key = match?.[1];
    const value = stripQuotes(match ? line.slice(match[0].length).trim() : '');

    if (!key || MULTILINE_VALUE.test(value)) {
      ignoredLineCount += 1;
      continue;
    }

    fields[key.toLowerCase()] = value;
  }

  const warnings =
    ignoredLineCount > 0
      ? [
          `${ignoredLineCount} front matter line(s) were not simple "key: value" pairs and were ignored.`,
        ]
      : [];

  return { fields, warnings };
}

function stripQuotes(value: string): string {
  const isQuoted =
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")));

  if (isQuoted) {
    return value.slice(1, -1);
  }

  return value;
}

function truncateField(value: string, max: number, label: string, warnings: string[]): string {
  if (value.length <= max) {
    return value;
  }

  warnings.push(`${label} was longer than ${max} characters and was shortened.`);

  return value.slice(0, max).trimEnd();
}

function resolveSkillType(rawType: string | undefined, warnings: string[]): SkillType {
  if (rawType === undefined || rawType.trim() === '') {
    return 'custom';
  }

  const parsed = SkillType.safeParse(rawType.trim().toLowerCase());
  if (parsed.success) {
    return parsed.data;
  }

  warnings.push(`Unknown type "${rawType}" was replaced with "custom".`);

  return 'custom';
}

function getBaseName(path: string): string {
  const segments = path.split('/').filter((segment) => {
    return segment !== '';
  });

  return segments[segments.length - 1] ?? '';
}

function getPathDepth(path: string): number {
  return path.split('/').length - 1;
}

/** macOS adds `__MACOSX/` and `._name` copies to archives; they are never the skill. */
function isArchiveMetadata(path: string): boolean {
  return path.startsWith('__MACOSX/') || getBaseName(path).startsWith('._');
}

function isMarkdownPath(path: string): boolean {
  const lowerPath = path.toLowerCase();

  return lowerPath.endsWith('.md') || lowerPath.endsWith('.markdown');
}

function chooseSkillFile(candidates: ArchiveEntry[]): ArchiveEntry | undefined {
  const skillFiles = candidates.filter((entry) => {
    return getBaseName(entry.name).toLowerCase() === SKILL_FILE_NAME && getPathDepth(entry.name) <= 1;
  });

  const rootFile = skillFiles.find((entry) => {
    return getPathDepth(entry.name) === 0;
  });
  if (rootFile) {
    return rootFile;
  }

  if (skillFiles.length > 1) {
    throw new BadRequestError(
      'The archive has several SKILL.md files in different folders. Keep one skill per archive.',
    );
  }

  return skillFiles[0];
}

function chooseOnlyMarkdown(candidates: ArchiveEntry[]): ArchiveEntry {
  const markdownFiles = candidates.filter((entry) => {
    return isMarkdownPath(entry.name);
  });

  if (markdownFiles.length === 0) {
    throw new BadRequestError('The archive has no markdown file. Add a SKILL.md.');
  }

  if (markdownFiles.length > 1) {
    throw new BadRequestError(
      'The archive has several .md files and no SKILL.md. Add a SKILL.md to mark the skill.',
    );
  }

  return markdownFiles[0]!;
}

function getArchiveFallbackName(entryName: string, archiveName: string): string {
  const isSkillFile = getBaseName(entryName).toLowerCase() === SKILL_FILE_NAME;

  if (!isSkillFile) {
    return getFileStem(entryName);
  }

  if (getPathDepth(entryName) === 1) {
    return entryName.split('/')[0] ?? getFileStem(archiveName);
  }

  return getFileStem(archiveName);
}
