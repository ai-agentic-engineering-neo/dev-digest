/* skill-import.ts — turn an uploaded .md / .zip into skill fields, in the browser.
   A skill is text only: from an archive we unpack exactly one markdown file.
   Everything else is only listed by name — never unpacked, stored or run. */
import { unzipSync, type UnzipFileInfo } from "fflate";

export const MAX_SKILL_BYTES = 256 * 1024;
export const MAX_ARCHIVE_BYTES = 5 * 1024 * 1024;

export type SkillImportErrorCode =
  | "unsupported"
  | "too_large"
  | "invalid_zip"
  | "no_markdown"
  | "ambiguous"
  | "empty";

export class SkillImportError extends Error {
  constructor(public code: SkillImportErrorCode) {
    super(code);
    this.name = "SkillImportError";
  }
}

export interface ParsedSkill {
  name: string;
  description: string;
  body: string;
  /** Archive entries that were ignored. */
  skipped: string[];
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Line parser for the two frontmatter keys we use (incl. indented continuation lines). */
function parseFrontmatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  let key: string | null = null;
  for (const line of match[1]!.split(/\r?\n/)) {
    const entry = /^([\w-]+):(.*)$/.exec(line);
    if (entry) {
      key = entry[1]!;
      const value = entry[2]!.trim();
      meta[key] = /^[>|][+-]?$/.test(value) ? "" : value;
    } else if (key && /^\s+\S/.test(line)) {
      meta[key] = `${meta[key]} ${line.trim()}`.trim();
    }
  }
  for (const k of Object.keys(meta)) meta[k] = meta[k]!.replace(/^(["'])(.*)\1$/, "$2");
  return { meta, body: text.slice(match[0].length) };
}

function parseMarkdown(fileName: string, bytes: Uint8Array, skipped: string[]): ParsedSkill {
  if (bytes.length > MAX_SKILL_BYTES) throw new SkillImportError("too_large");
  // TextDecoder drops a leading BOM.
  const { meta, body } = parseFrontmatter(new TextDecoder().decode(bytes));
  if (!body.trim()) throw new SkillImportError("empty");
  const stem = baseName(fileName).replace(/\.md$/i, "");
  return {
    name: meta.name ?? (stem.toLowerCase() === "skill" ? "" : stem),
    description: meta.description ?? "",
    body: body.trim(),
    skipped,
  };
}

function unzip(bytes: Uint8Array, filter: (file: UnzipFileInfo) => boolean) {
  try {
    return unzipSync(bytes, { filter });
  } catch {
    throw new SkillImportError("invalid_zip");
  }
}

function parseZip(bytes: Uint8Array): ParsedSkill {
  // First pass only reads the directory: the filter rejects everything.
  const entries: UnzipFileInfo[] = [];
  unzip(bytes, (file) => {
    if (!file.name.endsWith("/") && !file.name.startsWith("__MACOSX/")) entries.push(file);
    return false;
  });
  const named = entries.filter((e) => baseName(e.name).toLowerCase() === "skill.md");
  const candidates = named.length > 0 ? named : entries.filter((e) => /\.md$/i.test(e.name));
  if (candidates.length === 0) throw new SkillImportError("no_markdown");
  if (candidates.length > 1) throw new SkillImportError("ambiguous");

  const target = candidates[0]!;
  // The declared size caps what fflate allocates for the entry.
  if (target.originalSize > MAX_SKILL_BYTES) throw new SkillImportError("too_large");
  const content = unzip(bytes, (file) => file.name === target.name)[target.name]!;
  const skipped = entries.filter((e) => e.name !== target.name).map((e) => e.name);
  return parseMarkdown(target.name, content, skipped);
}

export function parseSkillFile(fileName: string, bytes: Uint8Array): ParsedSkill {
  if (/\.md$/i.test(fileName)) return parseMarkdown(fileName, bytes, []);
  if (!/\.zip$/i.test(fileName)) throw new SkillImportError("unsupported");
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new SkillImportError("too_large");
  return parseZip(bytes);
}
