/** Constants for the skills module. */

/** First version recorded for a new skill. */
export const INITIAL_SKILL_VERSION = 1;

/** Import limits. The route bodyLimit must fit a base64 archive of MAX_IMPORT_BYTES. */
export const MAX_IMPORT_BYTES = 1_000_000;
export const IMPORT_BODY_LIMIT = 2 * 1024 * 1024;
export const MAX_ARCHIVE_ENTRIES = 200;
/** SKILL.md and each reference file, after decompression. */
export const MAX_SKILL_FILE_BYTES = 64_000;
/** Everything we decompress from one archive, together. */
export const MAX_ARCHIVE_TEXT_BYTES = 1_000_000;

/** The file that holds a skill's core in the Claude skill format. */
export const SKILL_FILE = 'SKILL.md';
/** Markdown in this folder is shown in the preview, never merged into the body. */
export const REFERENCES_DIR = 'references/';
