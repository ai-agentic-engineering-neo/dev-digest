/**
 * Pure import parser: an uploaded `.md` / `.zip` → what the skill would become.
 * Nothing is executed or written anywhere. In an archive only the one chosen
 * markdown file is ever decompressed; every other entry is just listed.
 */
import { importInvalid, importNoMarkdown, importTooLarge } from './errors.js';
import { SKILL_LIMITS, SKILL_TYPES, type SkillType } from './skill.js';

export const IMPORT_LIMITS = {
  archiveBytes: 2 * 1024 * 1024,
  archiveEntries: 200,
  markdownBytes: 256 * 1024,
} as const;

/** One archive entry. Listing it costs nothing; only `read` decompresses. */
export interface ArchiveEntry {
  /** Path inside the archive; directories end with `/`. */
  path: string;
  /** Decompress this entry; throws `skill_import_too_large` past `maxBytes`. */
  read(maxBytes: number): Uint8Array;
}

export type IgnoredReason = 'executable' | 'unsupported';

export interface SkillImportDraft {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  ignoredFiles: { path: string; reason: IgnoredReason }[];
  warnings: string[];
}

const EXECUTABLE_EXTENSIONS = new Set([
  // shell / script languages
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'py', 'pyw', 'rb', 'pl', 'php',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx',
  // binaries
  'exe', 'dll', 'so', 'dylib', 'bin', 'o', 'a', 'class', 'jar', 'pyc', 'wasm', 'node',
  'com', 'msi', 'apk', 'app', 'deb', 'rpm',
]);

export function parseSkillMarkdown(bytes: Uint8Array, nameHint: string): SkillImportDraft {
  if (bytes.byteLength > IMPORT_LIMITS.markdownBytes) {
    throw importTooLarge('The markdown file is larger than 256 KB');
  }
  const text = decodeUtf8(bytes);
  const { fields, body: rawBody } = splitFrontmatter(text);
  const body = rawBody.trim();
  if (!body) throw importInvalid('The markdown file has no skill body');
  if (body.length > SKILL_LIMITS.bodyChars) {
    throw importTooLarge(`The skill body is longer than ${SKILL_LIMITS.bodyChars} characters`);
  }

  const warnings: string[] = [];
  const clip = (value: string, max: number, label: string): string => {
    if (value.length <= max) return value;
    warnings.push(`The ${label} was cut to ${max} characters`);
    return value.slice(0, max).trim();
  };

  const name = clip(fields.get('name') || nameHint.trim() || 'skill', SKILL_LIMITS.nameChars, 'name');
  const description = clip(
    fields.get('description') ?? '',
    SKILL_LIMITS.descriptionChars,
    'description',
  );

  const declared = fields.get('type');
  const type = SKILL_TYPES.find((t) => t === declared?.toLowerCase());
  if (!type) {
    warnings.push(
      declared
        ? `Unknown type "${declared.slice(0, 40)}", using "custom"`
        : 'No type in the frontmatter, using "custom"',
    );
  }

  return { name, description, type: type ?? 'custom', body, ignoredFiles: [], warnings };
}

/**
 * Pick `SKILL.md` (archive root, else the only top-level folder), else the only
 * `.md` file, and parse it.
 */
export function parseSkillArchive(entries: ArchiveEntry[], archiveName: string): SkillImportDraft {
  const files = entries.filter((e) => !e.path.endsWith('/'));
  const chosen = pickMarkdown(files);

  const segments = chosen.path.split('/');
  const fileName = segments[segments.length - 1]!;
  const folder = segments.length > 1 ? segments[segments.length - 2] : undefined;
  const nameHint = isSkillFile(fileName)
    ? (folder ?? stripExtension(archiveName))
    : stripExtension(fileName);

  const draft = parseSkillMarkdown(chosen.read(IMPORT_LIMITS.markdownBytes), nameHint);
  const ignoredFiles = files
    .filter((e) => e !== chosen)
    .map((e) => ({ path: e.path, reason: ignoredReason(e.path) }));
  return { ...draft, ignoredFiles };
}

export function ignoredReason(path: string): IgnoredReason {
  const segments = path.toLowerCase().split('/');
  const file = segments.pop()!;
  if (segments.includes('scripts')) return 'executable';
  const dot = file.lastIndexOf('.');
  return dot >= 0 && EXECUTABLE_EXTENSIONS.has(file.slice(dot + 1)) ? 'executable' : 'unsupported';
}

export function stripExtension(filename: string): string {
  return filename.replace(/\.(md|zip)$/i, '');
}

function pickMarkdown(files: ArchiveEntry[]): ArchiveEntry {
  // macOS archives carry `__MACOSX/…/._SKILL.md` resource forks: never candidates.
  const real = files.filter((e) => !isJunk(e.path));
  const markdown = real.filter(
    (e) => e.path.toLowerCase().endsWith('.md') && ignoredReason(e.path) !== 'executable',
  );

  const atRoot = markdown.find((e) => isSkillFile(e.path));
  if (atRoot) return atRoot;

  const folders = new Set(
    real.filter((e) => e.path.includes('/')).map((e) => e.path.slice(0, e.path.indexOf('/'))),
  );
  if (folders.size === 1) {
    const [folder] = folders;
    const inFolder = markdown.find((e) => {
      const rest = e.path.slice(folder!.length + 1);
      return e.path.startsWith(`${folder}/`) && isSkillFile(rest);
    });
    if (inFolder) return inFolder;
  }

  if (markdown.length === 1) return markdown[0]!;
  throw importNoMarkdown(
    markdown.length === 0
      ? 'The archive has no markdown file'
      : 'The archive has several markdown files and no SKILL.md to choose',
  );
}

function isSkillFile(path: string): boolean {
  return path.toLowerCase() === 'skill.md';
}

function isJunk(path: string): boolean {
  return path.startsWith('__MACOSX/') || path.split('/').pop()!.startsWith('._');
}

function decodeUtf8(bytes: Uint8Array): string {
  let text: string;
  try {
    // The decoder also drops a leading BOM.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw importInvalid('The markdown file is not valid UTF-8 text');
  }
  if (text.includes('\u0000')) throw importInvalid('The markdown file contains binary data');
  return text.replace(/\r\n?/g, '\n');
}

/**
 * Minimal YAML-subset frontmatter reader: top-level `key: value`, quoted values,
 * block scalars (`|`, `>`) and indented continuation lines. Nothing else is
 * interpreted (no anchors, tags or nested objects).
 */
function splitFrontmatter(text: string): { fields: Map<string, string>; body: string } {
  const fields = new Map<string, string>();
  const lines = text.split('\n');
  if (lines[0]?.trimEnd() !== '---') return { fields, body: text };
  const end = lines.findIndex((line, i) => i > 0 && line.trimEnd() === '---');
  if (end === -1) return { fields, body: text };

  let i = 1;
  while (i < end) {
    const match = /^([A-Za-z_][\w-]*):(.*)$/.exec(lines[i]!);
    i += 1;
    if (!match) continue;
    const inline = match[2]!.trim();
    const continuation: string[] = [];
    while (i < end && (lines[i]!.trim() === '' || /^\s/.test(lines[i]!))) {
      continuation.push(lines[i]!.trim());
      i += 1;
    }
    const block = /^([|>])[+-]?$/.exec(inline);
    const value = block
      ? continuation.join(block[1] === '|' ? '\n' : ' ')
      : unquote([inline, ...continuation].join(' ').trim());
    fields.set(match[1]!.toLowerCase(), value.trim());
  }
  return { fields, body: lines.slice(end + 1).join('\n') };
}

function unquote(value: string): string {
  const quote = value[0];
  if (value.length < 2 || (quote !== '"' && quote !== "'") || !value.endsWith(quote)) return value;
  const inner = value.slice(1, -1);
  return quote === '"' ? inner.replace(/\\(["\\])/g, '$1') : inner.replace(/''/g, "'");
}
