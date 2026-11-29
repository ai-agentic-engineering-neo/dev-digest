/** Constants for ImportSkillModal. */

/** File types the server can read: a markdown skill, or a zip / Claude `.skill` archive. */
export const ACCEPTED_EXTENSIONS = [".md", ".zip", ".skill"] as const;

/** Upload limit, checked before sending (the server enforces the same 1 MB). */
export const MAX_UPLOAD_BYTES = 1024 * 1024;

/** Skip reasons the server sends in `files[].reason`; each has a string under `import.reasons`. */
export const SKIP_REASONS = [
  "executable",
  "unsafe_path",
  "symlink",
  "encrypted",
  "system_file",
  "not_imported",
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

/** Modal width (px). */
export const MODAL_WIDTH = 760;
