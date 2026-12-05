/** Constants for the skills module. */

export const INITIAL_SKILL_VERSION = 1;

/** Fallback description when the editor or the import frontmatter leaves it blank. */
export const DEFAULT_SKILL_DESCRIPTION = '';

/** Max import payload (markdown is small; a huge upload is almost certainly wrong). */
export const MAX_IMPORT_BYTES = 256 * 1024;

/** File extensions that are stripped from any imported archive without being read. */
export const EXECUTABLE_EXTS = [
  '.sh', '.bash', '.zsh', '.ps1', '.bat', '.cmd',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.py', '.rb', '.pl', '.php', '.lua',
  '.exe', '.dll', '.so', '.dylib',
] as const;
