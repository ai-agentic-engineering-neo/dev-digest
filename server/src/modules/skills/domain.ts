import {
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  SkillType,
  type SkillImportFile,
  type SkillImportPreview,
} from '@devdigest/shared';
import { ValidationError } from '../../platform/errors.js';
import { REFERENCES_DIR, SKILL_FILE } from './constants.js';

/**
 * Domain ring for skills: pure rules, no I/O.
 *  - parse a skill's markdown (Claude skill frontmatter or a plain .md);
 *  - decide which archive entries may be read (SKILL.md + references/*.md) and
 *    which are skipped (scripts, binaries, unsafe paths) — skipped ones are
 *    never decompressed, let alone run;
 *  - render a skill as one prompt block, and pick the skills a run gets.
 */

export type ImportKind = 'markdown' | 'zip';

export type SkillDraft = SkillImportPreview['draft'];

/** Why an archive entry was not imported. The client maps these codes to text. */
export type SkipReason =
  | 'executable'
  | 'unsafe_path'
  | 'symlink'
  | 'encrypted'
  | 'system_file'
  | 'not_imported';

const EXECUTABLE_EXT =
  /\.(sh|bash|zsh|fish|py|js|mjs|cjs|ts|tsx|jsx|rb|pl|php|ps1|psm1|bat|cmd|exe|dll|so|dylib|bin|jar|class|wasm|appimage|command|run)$/i;

// ---------------------------------------------------------------- file kind

export function importKindOf(filename: string): ImportKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  if (lower.endsWith('.zip') || lower.endsWith('.skill')) return 'zip';
  throw new ValidationError('Unsupported file type: upload a .md, .zip or .skill file', { filename });
}

/** "flaky-test-patterns.zip" → "flaky-test-patterns". */
export function nameFromFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  return base.replace(/\.(md|markdown|zip|skill)$/i, '').trim() || 'imported-skill';
}

// ---------------------------------------------------------------- markdown

interface Frontmatter {
  data: Record<string, string>;
  ignored: string[];
  body: string;
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1);
  }
  return t;
}

/**
 * Minimal YAML-frontmatter reader: top-level `key: value`, quoted values and
 * `|` / `>` block scalars. Nested maps and lists are skipped (we only need
 * name, description and type). No YAML library, so no custom tags or anchors.
 */
function splitFrontmatter(text: string): Frontmatter {
  const lines = text.split('\n');
  if (lines[0]?.trim() !== '---') return { data: {}, ignored: [], body: text };
  const close = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (close === -1) return { data: {}, ignored: [], body: text };

  const data: Record<string, string> = {};
  const ignored: string[] = [];
  const fm = lines.slice(1, close);
  for (let i = 0; i < fm.length; i++) {
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(fm[i]!);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const raw = m[2]!;
    const block: string[] = [];
    while (i + 1 < fm.length && (/^\s+\S/.test(fm[i + 1]!) || fm[i + 1]!.trim() === '')) {
      block.push(fm[i + 1]!.trim());
      i++;
    }
    let value: string;
    if (/^[|>][+-]?$/.test(raw.trim())) {
      const kept = block.filter((l, idx) => l !== '' || idx < block.length - 1);
      value = raw.trim().startsWith('|') ? kept.join('\n') : kept.join(' ').replace(/\s+/g, ' ');
    } else if (raw.trim() === '' && block.length > 0) {
      ignored.push(key); // nested map / list
      continue;
    } else {
      value = unquote(raw);
    }
    if (key === 'name' || key === 'description' || key === 'type') data[key] = value.trim();
    else ignored.push(key);
  }
  return { data, ignored, body: lines.slice(close + 1).join('\n') };
}

function firstHeading(body: string): string | undefined {
  const m = /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(body);
  return m?.[1]?.trim();
}

function firstParagraph(body: string): string | undefined {
  const para: string[] = [];
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (t === '') {
      if (para.length > 0) break;
      continue;
    }
    if (t.startsWith('#') || t.startsWith('```')) {
      if (para.length > 0) break;
      continue;
    }
    para.push(t);
  }
  return para.length > 0 ? para.join(' ') : undefined;
}

function clip(value: string, max: number, field: string, warnings: string[]): string {
  if (value.length <= max) return value;
  warnings.push(`The ${field} was longer than ${max} characters and was cut.`);
  return value.slice(0, max).trimEnd();
}

/**
 * Turn a skill's markdown into an editable draft. Frontmatter wins; without it
 * the name comes from the first heading (or the file name) and the description
 * from the first paragraph. Unknown frontmatter keys (allowed-tools,
 * disable-model-invocation, …) don't apply to review agents and are reported.
 */
export function parseSkillMarkdown(
  text: string,
  fallbackName: string,
): { draft: SkillDraft; warnings: string[] } {
  const normalized = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const { data, ignored, body } = splitFrontmatter(normalized);
  const warnings: string[] = [];

  if (ignored.length > 0) {
    warnings.push(`Ignored frontmatter keys (not used by review agents): ${ignored.join(', ')}.`);
  }

  const trimmedBody = body.trim();
  if (trimmedBody === '') warnings.push('The skill body is empty.');

  let type: SkillType = 'custom';
  if (data.type !== undefined) {
    const parsed = SkillType.safeParse(data.type.toLowerCase());
    if (parsed.success) type = parsed.data;
    else warnings.push(`Unknown type "${data.type}", using "custom".`);
  }

  const name = clip(data.name || firstHeading(trimmedBody) || fallbackName, SKILL_NAME_MAX, 'name', warnings);
  const descriptionSource = data.description || firstParagraph(trimmedBody) || '';
  if (!data.description) {
    warnings.push('No description in the frontmatter: check the suggested one, it tells the agent when to apply the skill.');
  }
  const description = clip(descriptionSource, SKILL_DESCRIPTION_MAX, 'description', warnings);

  return { draft: { name, description, type, body: trimmedBody }, warnings };
}

// ---------------------------------------------------------------- archives

export interface ArchiveEntryInfo {
  path: string;
  size: number;
  directory: boolean;
  symlink: boolean;
  encrypted: boolean;
}

export interface ArchivePlan {
  /** Path of SKILL.md, or null when the archive has none. */
  core: string | null;
  /** references/*.md next to SKILL.md: shown in the preview, not merged. */
  references: string[];
  files: SkillImportFile[];
  warnings: string[];
}

export function isUnsafePath(path: string): boolean {
  return (
    path.startsWith('/') ||
    /^[A-Za-z]:/.test(path) ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').some((seg) => seg === '..')
  );
}

function isSystemFile(path: string): boolean {
  return path.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(path);
}

function isSkillFile(path: string): boolean {
  const parts = path.split('/');
  return parts.length <= 2 && parts[parts.length - 1]!.toLowerCase() === SKILL_FILE.toLowerCase();
}

/**
 * Decide what to read from an archive. Only SKILL.md (at the root or inside one
 * top-level folder) and markdown under its references/ are read; everything
 * else is listed as skipped with a reason and is never decompressed.
 */
export function planArchive(entries: ArchiveEntryInfo[]): ArchivePlan {
  const files = entries.filter((e) => !e.directory);
  const warnings: string[] = [];

  const safe = (e: ArchiveEntryInfo) => !isUnsafePath(e.path) && !e.symlink && !isSystemFile(e.path);
  const candidates = files
    .filter((e) => safe(e) && isSkillFile(e.path))
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  const coreEntry = candidates[0];
  if (candidates.length > 1) {
    warnings.push(`Found ${candidates.length} SKILL.md files; using ${coreEntry!.path}.`);
  }
  const core = coreEntry?.path ?? null;
  const prefix = core && core.includes('/') ? core.slice(0, core.lastIndexOf('/') + 1) : '';

  const references: string[] = [];
  const out: SkillImportFile[] = [];
  for (const e of files) {
    let status: SkillImportFile['status'] = 'skipped';
    let reason: SkipReason | null = null;
    if (isUnsafePath(e.path)) reason = 'unsafe_path';
    else if (e.symlink) reason = 'symlink';
    else if (isSystemFile(e.path)) reason = 'system_file';
    else if (e.path === core) status = 'core';
    else if (e.encrypted) reason = 'encrypted';
    else if (EXECUTABLE_EXT.test(e.path) || /(^|\/)scripts\//.test(e.path)) reason = 'executable';
    else if (
      core &&
      e.path.startsWith(prefix + REFERENCES_DIR) &&
      /\.(md|markdown)$/i.test(e.path)
    ) {
      status = 'reference';
      references.push(e.path);
    } else reason = 'not_imported';

    if (status === 'core' && e.encrypted) {
      throw new ValidationError('SKILL.md is encrypted and cannot be read', { path: e.path });
    }
    out.push({ path: e.path, size: e.size, status, reason });
  }

  const skippedExec = out.filter((f) => f.reason === 'executable').length;
  if (skippedExec > 0) {
    warnings.push(`${skippedExec} executable file(s) were skipped. Nothing from the archive is ever run.`);
  }
  return { core, references, files: out, warnings };
}

// ---------------------------------------------------------------- prompt

export interface PromptSkillCandidate {
  id: string;
  name: string;
  description: string;
  body: string;
  enabled: boolean;
  version: number;
  order: number;
}

/** One skill as a prompt block: name, its description (when to apply it), then the body. */
export function renderSkillBlock(skill: Pick<PromptSkillCandidate, 'name' | 'description' | 'body'>): string {
  const description = skill.description.replace(/\s+/g, ' ').trim();
  const header = `### ${skill.name.trim()}`;
  return description
    ? `${header}\n> ${description}\n\n${skill.body.trim()}`
    : `${header}\n\n${skill.body.trim()}`;
}

/**
 * The skills a run gets: linked AND globally enabled, in link order. Disabled
 * ones are returned separately so the run log can say they were skipped.
 */
export function selectPromptSkills(linked: PromptSkillCandidate[]): {
  included: PromptSkillCandidate[];
  excluded: PromptSkillCandidate[];
} {
  const ordered = [...linked].sort((a, b) => a.order - b.order);
  return {
    included: ordered.filter((s) => s.enabled),
    excluded: ordered.filter((s) => !s.enabled),
  };
}

export interface PromptSkills {
  /** Rendered blocks, in prompt order, for `reviewPullRequest({ skills })`. */
  blocks: string[];
  /** What went into the prompt, with each block's token cost (trace `skills_used`). */
  used: Array<{ id: string; name: string; version: number; tokens: number }>;
  /** Linked but globally disabled: logged as skipped, never sent. */
  skipped: Array<{ id: string; name: string }>;
  linked: number;
}

/**
 * Everything a run needs about its skills: select linked + enabled ones in
 * order, render one block each and count each block's tokens with `count`
 * (the tokenizer is passed in, so this stays pure).
 */
export function preparePromptSkills(
  linked: PromptSkillCandidate[],
  count: (text: string) => number,
): PromptSkills {
  const { included, excluded } = selectPromptSkills(linked);
  const blocks = included.map(renderSkillBlock);
  return {
    blocks,
    used: included.map((s, i) => ({ id: s.id, name: s.name, version: s.version, tokens: count(blocks[i]!) })),
    skipped: excluded.map((s) => ({ id: s.id, name: s.name })),
    linked: linked.length,
  };
}

/** One run-log line: `Skills: N linked, M enabled → T tokens [a, b]`. */
export function skillsLogLine(p: PromptSkills, totalTokens: number): string {
  const names = p.used.map((s) => s.name).join(', ');
  return `Skills: ${p.linked} linked, ${p.used.length} enabled → ${totalTokens} tokens [${names}]`;
}

/** A new body (ignoring surrounding whitespace) creates a new immutable version. */
export function isBodyChange(currentBody: string, nextBody: string | undefined): boolean {
  return nextBody !== undefined && nextBody.trim() !== currentBody.trim();
}
