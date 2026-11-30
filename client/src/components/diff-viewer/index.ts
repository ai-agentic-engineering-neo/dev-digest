/* diff-viewer — unified-diff viewer with optional inline GitHub comments.
   Public surface: the DiffViewer component + the DiffCommentApi contract. */
export { DiffViewer } from "./DiffViewer";
export type { DiffCommentApi } from "./comments";
export type { DiffFindingApi } from "./findings";
export { highestSeverity } from "./helpers";
export { SEVERITY_DOT_CLASS, NO_FINDINGS_DOT_CLASS } from "./constants";
