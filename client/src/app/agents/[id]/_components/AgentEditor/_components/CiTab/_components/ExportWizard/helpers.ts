import type { CiExportInputBody, CiFile, CiPostAs, CiTrigger } from "@devdigest/shared";
import { ERROR_OTHER_AGENT, ERROR_SECRET, TRIGGERS } from "./constants";

export type EditMap = Record<string, string>;

/** Toggle `trigger`; the last active trigger cannot be turned off. Order follows `TRIGGERS`. */
export function toggleTrigger(active: readonly CiTrigger[], trigger: CiTrigger): CiTrigger[] {
  if (active.includes(trigger)) {
    return active.length === 1 ? [...active] : active.filter((t) => t !== trigger);
  }
  return TRIGGERS.filter((t) => t === trigger || active.includes(t));
}

/** Record an edit; typing the generated text back removes the edit. */
export function applyEdit(edits: EditMap, path: string, value: string, original: string): EditMap {
  const rest = { ...edits };
  delete rest[path];
  return value === original ? rest : { ...rest, [path]: value };
}

/** The `files` of an export or zip request: only what the user edited. */
export function editedFiles(edits: EditMap): { path: string; contents: string }[] {
  return Object.entries(edits).map(([path, contents]) => ({ path, contents }));
}

/** Identity of the generated bundle: the options a preview was requested with. */
export function optionsKey(repo: string, postAs: CiPostAs, triggers: readonly CiTrigger[]): string {
  return JSON.stringify([repo, postAs, triggers]);
}

/** Edited files exist and the options changed since the last edit: ask keep or regenerate. */
export function needsRegeneratePrompt(edits: EditMap, editedAtKey: string | null, currentKey: string): boolean {
  return Object.keys(edits).length > 0 && editedAtKey !== null && editedAtKey !== currentKey;
}

export function fileCount(files: readonly CiFile[] | undefined): number {
  return files?.length ?? 0;
}

/** The file shown first: the workflow, else the first editable file, else the first. */
export function defaultSelectedPath(files: readonly CiFile[]): string | null {
  const pick = files.find((f) => f.path.includes(".github/workflows/")) ?? files.find((f) => f.editable) ?? files[0];
  return pick?.path ?? null;
}

/** The request body shared by the preview, export and zip calls. */
export function exportBody(
  repo: string,
  postAs: CiPostAs,
  triggers: readonly CiTrigger[],
  edits: EditMap | null,
): CiExportInputBody {
  return {
    repo,
    target: "gha",
    post_as: postAs,
    triggers: [...triggers],
    ...(edits ? { files: editedFiles(edits) } : {}),
  };
}

export type ErrorView =
  | { kind: "otherAgent"; agent: string }
  | { kind: "secret"; path: string }
  | { kind: "failed"; message: string };

function str(details: unknown, key: string): string {
  const v = details && typeof details === "object" ? (details as Record<string, unknown>)[key] : undefined;
  return typeof v === "string" ? v : "";
}

/** Classify a server error into what the Install step shows. */
export function errorView(code: string | undefined, details: unknown, message: string): ErrorView {
  if (code === ERROR_OTHER_AGENT) return { kind: "otherAgent", agent: str(details, "agent_name") };
  if (code === ERROR_SECRET) return { kind: "secret", path: str(details, "path") };
  return { kind: "failed", message };
}
