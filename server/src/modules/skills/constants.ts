/** Constants for the skills module. */

/** Largest uploaded file the import accepts, after base64 decoding. */
export const IMPORT_MAX_FILE_BYTES = 1_048_576;

/** Request body cap for the import route: a 1 MB file grows by a third in base64, plus the JSON around it. */
export const IMPORT_ROUTE_BODY_LIMIT = 1_572_864;

/** An archive with more entries than this is refused before anything is inflated. */
export const ARCHIVE_MAX_ENTRIES = 200;

/** Total declared uncompressed size of an archive's entries; more is refused as a likely zip bomb. */
export const ARCHIVE_MAX_UNCOMPRESSED_BYTES = 5 * 1_048_576;

/** Front matter keys the import understands. Any other key is reported as a warning. */
export const KNOWN_FRONT_MATTER_KEYS = ['name', 'description', 'type'] as const;

/** Name used when an import gives no name, heading or usable filename. */
export const FALLBACK_SKILL_NAME = 'imported-skill';

/** The file an archive is expected to hold its skill in (matched case-insensitively). */
export const SKILL_FILE_NAME = 'skill.md';

/** Version a new skill starts at. */
export const INITIAL_SKILL_VERSION = 1;
