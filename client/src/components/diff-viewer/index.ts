/* diff-viewer — unified-diff viewer with optional inline GitHub comments.
   Public surface: DiffViewer, FileCard (for callers that group files themselves),
   the patch / auto-expand helpers and the DiffCommentApi contract. */
export { DiffViewer } from "./DiffViewer";
export { FileCard } from "./FileCard";
export { isAutoExpanded, parsePatch } from "./helpers";
export type { DiffCommentApi } from "./comments";
export type { FileAnnotations, LineTone } from "./types";
export type { Line } from "./helpers";
