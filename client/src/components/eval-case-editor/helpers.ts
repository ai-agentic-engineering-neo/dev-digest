import { EvalExpectations, type EvalCase, type EvalCaseDraft, type EvalCaseKind, type EvalCaseStatus } from "@devdigest/shared";
import type { EvalCaseResult, EvalExpectation, EvalRunDetail } from "@devdigest/shared";
import { DIFF_ERROR_CODES, EXPECTED_ERROR_CODES, NEVER_RUN, SKELETON_SEVERITY, type EditorTab } from "./constants";

/** One file of a diff text with its added / removed line counts. */
export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  hasHunk: boolean;
  /** New-side line number the file's first hunk starts at (0 when it has none). */
  firstNewLine: number;
}

/** The new-side start of a `@@ -a,b +c,d @@` header; `null` when it does not parse. */
export function hunkNewStart(header: string): number | null {
  const token = header.split(" ").find((part) => part.startsWith("+"));
  if (!token) return null;
  const n = Number.parseInt(token.slice(1), 10);
  return Number.isFinite(n) ? n : null;
}

function stripSide(path: string): string {
  return path.startsWith("b/") ? path.slice(2) : path;
}

/** The files of a unified diff text, in order — read line by line, so it is cheap on a large diff. */
export function diffFiles(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  const start = (path: string) => files.push({ path, additions: 0, deletions: 0, hasHunk: false, firstNewLine: 0 });
  for (const line of text.split("\n")) {
    const current = files[files.length - 1];
    if (line.startsWith("diff --git ")) {
      const at = line.lastIndexOf(" b/");
      start(at >= 0 ? line.slice(at + 3).trim() : line.slice("diff --git ".length).trim());
    } else if (line.startsWith("+++ ")) {
      const path = line.slice(4).trim();
      if (!current || current.hasHunk) start(stripSide(path));
      else if (path !== "/dev/null") current.path = stripSide(path);
    } else if (line.startsWith("@@") && current) {
      if (!current.hasHunk) current.firstNewLine = hunkNewStart(line) ?? 1;
      current.hasHunk = true;
    } else if (current?.hasHunk) {
      if (line.startsWith("+")) current.additions++;
      else if (line.startsWith("-")) current.deletions++;
    }
  }
  return files;
}

/** A starting expectation on the first file with a hunk; `null` when no file has one. */
export function findingSkeleton(text: string): EvalExpectation | null {
  const file = diffFiles(text).find((f) => f.hasHunk);
  if (!file) return null;
  return { file: file.path, start_line: Math.max(1, file.firstNewLine), severity: SKELETON_SEVERITY, category: "", title: "" };
}

export type ParsedExpectations =
  | { ok: true; value: EvalExpectation[] }
  | { ok: false; kind: "json" | "schema"; message: string };

/** The expected-output text as `EvalExpectations`, or what is wrong with it. */
export function parseExpectationsJson(text: string): ParsedExpectations {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, kind: "json", message: e instanceof Error ? e.message : "" };
  }
  const parsed = EvalExpectations.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue && issue.path.length ? `${issue.path.join(".")}: ` : "";
  return { ok: false, kind: "schema", message: `${where}${issue?.message ?? ""}` };
}

/** Expectations as the editable JSON text. */
export function formatExpectations(expectations: readonly EvalExpectation[]): string {
  return JSON.stringify(expectations, null, 2);
}

/** Which editor field a server error code names; `null` for a general error. */
export function fieldForErrorCode(code: string | undefined): "diff" | "expected" | null {
  if (!code) return null;
  if (DIFF_ERROR_CODES.includes(code)) return "diff";
  if (EXPECTED_ERROR_CODES.includes(code)) return "expected";
  return null;
}

/** The editable fields of a case. */
export interface CaseForm {
  name: string;
  kind: EvalCaseKind;
  status: EvalCaseStatus;
  diff: string;
  title: string;
  body: string;
  notes: string;
  expected: string;
}

/** The form a case or draft opens with; `null` is a new manual case. */
export function initialForm(initial: EvalCase | EvalCaseDraft | null): CaseForm {
  if (!initial) {
    return { name: "", kind: "must_find", status: "active", diff: "", title: "", body: "", notes: "", expected: "[]" };
  }
  return {
    name: initial.name,
    kind: initial.kind,
    status: initial.status,
    diff: initial.input_diff,
    title: initial.input_meta.title,
    body: initial.input_meta.body,
    notes: initial.notes ?? "",
    expected: formatExpectations(initial.expected_output),
  };
}

/** Whether the form differs from the saved baseline. */
export function isDirty(baseline: CaseForm, current: CaseForm): boolean {
  return (Object.keys(baseline) as (keyof CaseForm)[]).some((k) => baseline[k] !== current[k]);
}

/** A must_not_flag case that is still a draft: not used in runs until confirmed. */
export function isUnconfirmedDraft(form: Pick<CaseForm, "kind" | "status">): boolean {
  return form.kind === "must_not_flag" && form.status === "draft";
}

/** What the last-run block shows. */
export interface RunView {
  status: "pass" | "fail" | "error" | "never";
  expected: number;
  predicted: number;
  durationMs: number | null;
  costUsd: number | null;
}

/** A saved case's stored last result as a block view. */
export function viewFromLastResult(last: EvalCase["last_result"] | undefined): RunView {
  if (!last) return NEVER_RUN;
  return {
    status: last.status,
    expected: last.expected_count,
    predicted: last.predicted_count,
    durationMs: last.duration_ms,
    costUsd: last.cost_usd,
  };
}

/** The part of a run detail a single-case run is read from. */
type RunLike = Pick<EvalRunDetail, "status"> & {
  cases: Pick<EvalCaseResult, "status" | "expected_count" | "predicted_count" | "duration_ms" | "cost_usd">[];
};

/** The one case result of a finished single-case run as a block view. */
export function viewFromRun(run: RunLike): RunView | null {
  if (run.status === "running") return null;
  const c = run.cases[0];
  if (run.status === "failed" || !c) return { ...NEVER_RUN, status: "error" };
  const status = c.status === "pass" || c.status === "fail" ? c.status : "error";
  return { status, expected: c.expected_count, predicted: c.predicted_count, durationMs: c.duration_ms, costUsd: c.cost_usd };
}

/** The expected-output text with `skeleton` appended; unchanged when it is not a JSON array. */
export function appendSkeleton(text: string, skeleton: EvalExpectation): string {
  try {
    const current: unknown = JSON.parse(text.trim() === "" ? "[]" : text);
    if (!Array.isArray(current)) return text;
    return JSON.stringify([...current, skeleton], null, 2);
  } catch {
    return text;
  }
}

/** The kind a select value names; anything else is `must_find`. */
export function toCaseKind(value: string): EvalCaseKind {
  return value === "must_not_flag" ? "must_not_flag" : "must_find";
}

/** The editor tab a tab key names; anything else is `diff`. */
export function toEditorTab(key: string): EditorTab {
  return key === "files" || key === "meta" ? key : "diff";
}

/** Milliseconds as seconds with one decimal: `1250` → `1.3`. */
export function durationSeconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}

export type DiffLineKind = "add" | "del" | "hunk" | "file" | "context";

/** How a diff line is tinted in the preview: added, removed, hunk header, file header or context. */
export function diffLineKind(line: string): DiffLineKind {
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ")) return "file";
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return "context";
}
