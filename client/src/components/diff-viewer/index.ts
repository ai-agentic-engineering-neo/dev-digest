/* diff-viewer — unified-diff viewer with optional inline GitHub comments.
   Public surface: the DiffViewer component + the DiffCommentApi contract. */
export { DiffViewer } from "./DiffViewer";
export type { DiffCommentApi } from "./comments";
export type { DiffFindingsApi } from "./findings";
export { opensByDefault } from "./open-state";
export type { DiffOpenApi } from "./open-state";
