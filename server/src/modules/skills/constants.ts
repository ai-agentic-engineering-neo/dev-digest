/** skills — named literals. */

/** Version recorded for a newly created skill. */
export const INITIAL_SKILL_VERSION = 1;

/** Max upload size of an imported `.md` / `.zip` (decoded bytes). */
export const IMPORT_MAX_UPLOAD_BYTES = 1024 * 1024;

/** Max total uncompressed size read out of an archive. */
export const IMPORT_MAX_UNCOMPRESSED_BYTES = 2 * 1024 * 1024;

/** Max number of entries an archive may contain. */
export const IMPORT_MAX_ENTRIES = 200;

/** Route body limit for the import preview (base64 inflates by ~4/3). */
export const IMPORT_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

/** The file that marks a skill root inside an archive. */
export const SKILL_ENTRY_FILE = 'SKILL.md';

/** Folder (relative to the skill root) whose markdown is appended to the body. */
export const REFERENCES_DIR = 'references/';

/** Recent runs listed on the Stats tab. */
export const STATS_RECENT_RUNS = 20;
