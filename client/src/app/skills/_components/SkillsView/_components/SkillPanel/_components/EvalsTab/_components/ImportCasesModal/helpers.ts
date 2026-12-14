import type { SkillEvalImportBodyInput, SkillEvalImportItem } from "@devdigest/shared";
import { ApiError } from "@/lib/api";

export type ImportFile = { name: string; content: string };

export const PASTED_FILE_NAME = "pasted.json";

/** Uploaded files plus the pasted text (as one file) when it is not blank. */
export function collectFiles(uploaded: readonly ImportFile[], pasted: string): ImportFile[] {
  return pasted.trim() ? [...uploaded, { name: PASTED_FILE_NAME, content: pasted }] : [...uploaded];
}

export function buildBody(files: readonly ImportFile[], replace: readonly string[]): SkillEvalImportBodyInput {
  return { files: [...files], replace: [...replace] };
}

/** Case names the user may replace: only `changed` items. */
export function replaceableNames(items: readonly SkillEvalImportItem[]): string[] {
  return items.filter((i) => i.status === "changed" && i.name).map((i) => i.name as string);
}

/** Items that would write something given the chosen replacements. */
export function hasWork(items: readonly SkillEvalImportItem[], replace: ReadonlySet<string>): boolean {
  return items.some((i) => i.status === "new" || (i.status === "changed" && !!i.name && replace.has(i.name)));
}

/** `{reason, file}` of a 422 `invalid_import`, or null for any other error. */
export function importRejection(err: unknown): { reason: string; file: string } | null {
  if (!(err instanceof ApiError) || err.code !== "invalid_import") return null;
  const d = (err.details ?? {}) as { reason?: unknown; file?: unknown };
  return { reason: typeof d.reason === "string" ? d.reason : "generic", file: typeof d.file === "string" ? d.file : "" };
}
