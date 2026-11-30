/** Max tickets (issues) fetched for one PR, all strengths combined. */
export const MAX_TICKETS = 3;
/** Max linked plan/spec documents fetched for one PR. */
export const MAX_DOCS = 3;
/** Max Jira/Linear keys recorded as referenced (never fetched). */
export const MAX_EXTERNAL_TICKETS = 3;
/** Max skipped doc links reported in `sources` (keeps the list readable). */
export const MAX_SKIPPED_LINKS_REPORTED = 5;
/** Byte cap when reading a linked document through the Contents API. */
export const MAX_DOC_BYTES = 100_000;
/** Max leading URL segments tried as a git ref (branch names may contain `/`). */
export const MAX_BLOB_REF_SEGMENTS = 3;
/** Max path length (characters) accepted for a linked document. */
export const MAX_DOC_PATH_CHARS = 300;
/** Max changed symbols passed to the intent model. */
export const MAX_CHANGED_SYMBOLS = 40;
/** Max changed files whose symbols are looked up in repo-intel. */
export const MAX_SYMBOL_LOOKUP_FILES = 100;
/** Text file extensions a linked document may have. */
export const DOC_EXTENSIONS = ['.md', '.mdx', '.markdown', '.txt', '.rst', '.adoc'] as const;
/** Upper-case prefixes that look like ticket keys but are not (UTF-8, SHA-256, …). */
export const TICKET_KEY_DENYLIST = ['UTF', 'SHA', 'ISO', 'RFC', 'HTTP', 'TLS', 'AES', 'RSA', 'GPT'] as const;
/** Timeout of the intent model call. */
export const INTENT_TIMEOUT_MS = 30_000;
/** Structured-output reprompt retries of the intent model call. */
export const INTENT_MAX_RETRIES = 1;
/** The only host whose `/blob/` URLs may be fetched as documents. */
export const GITHUB_HOST = 'github.com';
/** The only raw-content host whose URLs may be fetched as documents. */
export const RAW_HOST = 'raw.githubusercontent.com';
