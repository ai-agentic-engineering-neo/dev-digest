import { unzipSync } from 'fflate';
import { SkillType, type SkillImportFile, type SkillImportPreview } from '@devdigest/shared';
import {
  IMPORT_MAX_ENTRIES,
  IMPORT_MAX_UNCOMPRESSED_BYTES,
  IMPORT_MAX_UPLOAD_BYTES,
  REFERENCES_DIR,
  SKILL_ENTRY_FILE,
} from '../constants.js';

/**
 * Skill import — pure parsing of an uploaded `.md` or `.zip` into the skill
 * "core" (name, description, type, markdown body). Nothing here touches the
 * disk, the network or the DB, and nothing in the upload is ever executed:
 * archive entries are decompressed in memory only when they are markdown we
 * read into the body; everything else is listed as skipped.
 */

/** A rejected upload. The service maps it to a 422 AppError. */
export class SkillImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SkillImportError';
  }
}

/** Extensions treated as executable / code: listed, never read. */
const EXECUTABLE_EXT = /\.(sh|bash|zsh|ps1|bat|cmd|py|js|mjs|cjs|ts|tsx|jsx|rb|pl|php|go|rs|java|exe|bin|dll|so|dylib|jar|wasm)$/i;
const ARCHIVE_EXT = /\.(zip|tar|tgz|gz|bz2|xz|7z|rar)$/i;
const MARKDOWN_EXT = /\.(md|markdown)$/i;
const OS_METADATA = /(^|\/)(__MACOSX\/|\.DS_Store$)/;
const MAX_NAME = 80;

const decoder = new TextDecoder('utf-8');

// ---- frontmatter ------------------------------------------------------------

export interface Frontmatter {
  [key: string]: string | Frontmatter;
}

function unquote(v: string): string {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

/**
 * Split `---` frontmatter from a markdown document. Supports the subset skill
 * files use: `key: value`, quoted values, `>` / `|` block scalars and one level
 * of nested maps (`metadata:` → `  type: rubric`). Unknown syntax is ignored.
 */
export function splitFrontmatter(text: string): { data: Frontmatter; body: string } {
  const src = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(src);
  if (!m) return { data: {}, body: src };
  const lines = m[1]!.split('\n');
  const data: Frontmatter = {};
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    i += 1;
    if (!kv) continue;
    const key = kv[1]!;
    const raw = kv[2]!;
    if (raw === '>' || raw === '|' || raw === '>-' || raw === '|-') {
      const block: string[] = [];
      while (i < lines.length && (/^\s+/.test(lines[i]!) || lines[i] === '')) {
        block.push(lines[i]!.trim());
        i += 1;
      }
      data[key] = raw.startsWith('>') ? block.join(' ').replace(/\s+/g, ' ').trim() : block.join('\n').trim();
    } else if (raw === '') {
      const nested: Frontmatter = {};
      while (i < lines.length && /^\s+\S/.test(lines[i]!)) {
        const nkv = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]!);
        if (nkv) nested[nkv[1]!] = unquote(nkv[2]!);
        i += 1;
      }
      data[key] = nested;
    } else {
      data[key] = unquote(raw);
    }
  }
  return { data, body: src.slice(m[0].length) };
}

function str(v: string | Frontmatter | undefined): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function pickType(data: Frontmatter): SkillType {
  const meta = typeof data.metadata === 'object' ? data.metadata : {};
  const candidate = str(data.type) ?? str(meta.type);
  const parsed = SkillType.safeParse(candidate);
  return parsed.success ? parsed.data : 'custom';
}

function firstHeading(body: string): string | undefined {
  const m = /^#\s+(.+)$/m.exec(body);
  return m ? m[1]!.trim() : undefined;
}

function baseName(path: string): string {
  const parts = path.replace(/\/+$/, '').split('/');
  return (parts[parts.length - 1] ?? path).replace(/\.[^.]+$/, '');
}

function toText(bytes: Uint8Array, path: string): string {
  if (bytes.includes(0)) throw new SkillImportError(`${path} is not a text file`);
  return decoder.decode(bytes);
}

// ---- archive ---------------------------------------------------------------

interface ArchiveSelection {
  root: string;
  used: string[];
  files: SkillImportFile[];
}

function classify(path: string, root: string): SkillImportFile {
  if (!path.startsWith(root)) {
    return { path, status: 'skipped', reason: 'Outside the skill folder' };
  }
  const rel = path.slice(root.length);
  if (rel === SKILL_ENTRY_FILE) return { path, status: 'used', reason: 'Skill definition' };
  if (rel.startsWith(REFERENCES_DIR) && MARKDOWN_EXT.test(rel)) {
    return { path, status: 'used', reason: 'Reference appended to the body' };
  }
  if (rel.startsWith('scripts/') || EXECUTABLE_EXT.test(rel)) {
    return { path, status: 'skipped', reason: 'Executable — never run or stored' };
  }
  if (ARCHIVE_EXT.test(rel)) return { path, status: 'skipped', reason: 'Nested archive — not opened' };
  return { path, status: 'skipped', reason: 'Not part of the skill core' };
}

/** Pick the skill root (shallowest folder holding SKILL.md) and classify entries. */
export function selectArchiveEntries(paths: string[]): ArchiveSelection {
  const files = paths.filter((p) => !p.endsWith('/') && !OS_METADATA.test(p));
  const entries = files.filter((p) => p === SKILL_ENTRY_FILE || p.endsWith(`/${SKILL_ENTRY_FILE}`));
  if (entries.length === 0) throw new SkillImportError(`The archive has no ${SKILL_ENTRY_FILE}`);
  const depth = (p: string) => p.split('/').length;
  const min = Math.min(...entries.map(depth));
  const top = entries.filter((p) => depth(p) === min);
  if (top.length > 1) {
    throw new SkillImportError(`The archive holds several skills (${top.join(', ')}); import one at a time`);
  }
  const root = top[0]!.slice(0, -SKILL_ENTRY_FILE.length);
  const classified = files.map((p) => classify(p, root)).sort((a, b) => a.path.localeCompare(b.path));
  return { root, files: classified, used: classified.filter((f) => f.status === 'used').map((f) => f.path) };
}

function readArchive(bytes: Uint8Array): Map<string, Uint8Array> & { names: string[] } {
  const names: string[] = [];
  let declared = 0;
  // First pass: list names only (filter returns false → nothing is inflated).
  try {
    unzipSync(bytes, {
      filter: (f) => {
        names.push(f.name);
        return false;
      },
    });
  } catch {
    throw new SkillImportError('The file is not a valid zip archive');
  }
  if (names.length > IMPORT_MAX_ENTRIES) {
    throw new SkillImportError(`The archive has ${names.length} entries (max ${IMPORT_MAX_ENTRIES})`);
  }
  const { used } = selectArchiveEntries(names);
  const wanted = new Set(used);
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(bytes, {
      filter: (f) => {
        if (!wanted.has(f.name)) return false;
        declared += f.originalSize;
        if (declared > IMPORT_MAX_UNCOMPRESSED_BYTES) {
          throw new SkillImportError('The archive expands beyond the size limit');
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof SkillImportError) throw err;
    throw new SkillImportError('The archive could not be decompressed');
  }
  const total = Object.values(out).reduce((n, b) => n + b.length, 0);
  if (total > IMPORT_MAX_UNCOMPRESSED_BYTES) {
    throw new SkillImportError('The archive expands beyond the size limit');
  }
  return Object.assign(new Map(Object.entries(out)), { names });
}

// ---- entry point -----------------------------------------------------------

function isZip(filename: string, bytes: Uint8Array): boolean {
  return /\.zip$/i.test(filename) || (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04);
}

function corePreview(
  markdown: string,
  fallbackName: string,
): Pick<SkillImportPreview, 'name' | 'description' | 'type' | 'body'> {
  const { data, body } = splitFrontmatter(markdown);
  const name = (str(data.name) ?? firstHeading(body) ?? fallbackName).slice(0, MAX_NAME);
  return { name, description: str(data.description) ?? '', type: pickType(data), body: body.trim() };
}

/**
 * Parse an upload into a preview. Throws SkillImportError for anything we
 * refuse (size, not markdown/zip, no SKILL.md, binary text).
 */
export function parseSkillUpload(filename: string, bytes: Uint8Array): SkillImportPreview {
  if (bytes.length === 0) throw new SkillImportError('The file is empty');
  if (bytes.length > IMPORT_MAX_UPLOAD_BYTES) {
    throw new SkillImportError(`The file is larger than ${IMPORT_MAX_UPLOAD_BYTES / 1024} KB`);
  }

  if (isZip(filename, bytes)) {
    const archive = readArchive(bytes);
    const { root, files } = selectArchiveEntries(archive.names);
    const entry = toText(archive.get(`${root}${SKILL_ENTRY_FILE}`)!, `${root}${SKILL_ENTRY_FILE}`);
    const fallback = root ? baseName(root) : baseName(filename);
    const core = corePreview(entry, fallback);
    const refs = files
      .filter((f) => f.status === 'used' && f.path !== `${root}${SKILL_ENTRY_FILE}`)
      .map((f) => `## Reference: ${f.path.slice(root.length)}\n\n${toText(archive.get(f.path)!, f.path).trim()}`);
    const body = [core.body, ...refs].filter(Boolean).join('\n\n');
    const skipped = files.filter((f) => f.status === 'skipped');
    const executable = skipped.filter((f) => f.reason.startsWith('Executable')).length;
    const warnings: string[] = [];
    if (!core.description) warnings.push('No description in the frontmatter — write one before saving.');
    if (executable > 0) warnings.push(`${executable} executable file(s) were ignored. Skills are text only.`);
    if (skipped.length > executable) warnings.push(`${skipped.length - executable} other file(s) were ignored.`);
    return { ...core, body, source_kind: 'archive', files, warnings };
  }

  if (!MARKDOWN_EXT.test(filename)) {
    throw new SkillImportError('Upload a .md file or a .zip archive');
  }
  const core = corePreview(toText(bytes, filename), baseName(filename));
  const warnings = core.description ? [] : ['No description in the frontmatter — write one before saving.'];
  return {
    ...core,
    source_kind: 'markdown',
    files: [{ path: filename, status: 'used', reason: 'Skill definition' }],
    warnings,
  };
}
