/** File types the importer accepts (mirrors the server's parser). */
export const IMPORT_ACCEPT = ".md,.markdown,.zip";

/** Client-side pre-check; the server enforces the same 1 MB limit. */
export const IMPORT_MAX_BYTES = 1024 * 1024;

/** Bytes per String.fromCharCode call when base64-encoding (stays under arg limits). */
export const BASE64_CHUNK_BYTES = 0x8000;
