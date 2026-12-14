/* helpers.ts — pure logic of the eval case editor: expectations JSON parsing,
   draft construction and server-error mapping. */
import { EvalExpectations } from "@devdigest/shared";
import type {
  EvalCase,
  EvalCaseLastResult,
  EvalCasePreview,
  EvalExpectation,
  EvalPrMeta,
  EvalCaseStatus,
} from "@devdigest/shared";
import { ApiError } from "@/lib/api";

export type ParsedExpectations =
  | { ok: true; value: EvalExpectations }
  | { ok: false; kind: "json" }
  | { ok: false; kind: "schema"; path: string; message: string };

/** Dotted path with array indexes in brackets: [0, "start_line"] → "[0].start_line". */
export function formatPath(path: readonly (string | number)[]): string {
  return path.reduce<string>(
    (acc, seg) => (typeof seg === "number" ? `${acc}[${seg}]` : acc ? `${acc}.${seg}` : seg),
    "",
  );
}

type Issue = { path: (string | number)[]; message: string; code: string; unionErrors?: { issues: Issue[] }[] };

/** The first issue worth showing. For a failed union, look inside the first member (the range shape). */
function firstIssue(issues: Issue[]): Issue | undefined {
  const issue = issues[0];
  if (issue?.code === "invalid_union" && issue.unionErrors?.[0]?.issues.length) {
    return firstIssue(issue.unionErrors[0].issues);
  }
  return issue;
}

/** JSON.parse + EvalExpectations.safeParse. Never throws. */
export function parseExpectations(text: string): ParsedExpectations {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, kind: "json" };
  }
  const res = EvalExpectations.safeParse(raw);
  if (res.success) return { ok: true, value: res.data };
  const issue = firstIssue(res.error.issues as unknown as Issue[]);
  return {
    ok: false,
    kind: "schema",
    path: formatPath(issue?.path ?? []) || "(root)",
    message: issue?.message ?? "invalid",
  };
}

export const SKELETON: EvalExpectation = {
  kind: "must_find",
  file: "src/example.ts",
  start_line: 1,
  end_line: 1,
  severity: "WARNING",
  category: "bug",
  title: "",
};

export const WHOLE_DIFF: EvalExpectation = { kind: "must_not_flag", scope: "whole_diff" };

export function stringifyExpectations(list: readonly EvalExpectation[]): string {
  return JSON.stringify(list, null, 2);
}

/** Append `item` to the expectations in `text`; invalid or non-array text starts a fresh list. */
export function appendExpectation(text: string, item: EvalExpectation): string {
  let list: unknown[] = [];
  try {
    const raw: unknown = JSON.parse(text);
    if (Array.isArray(raw)) list = raw;
  } catch {
    /* start fresh */
  }
  return stringifyExpectations([...list, item] as EvalExpectation[]);
}

/** Editable starting point of the editor body. Everything the form does not edit is carried as-is. */
/** Who owns the case being edited; `name` is shown in the modal subtitle. */
export interface CaseOwner {
  kind: "agent" | "skill";
  id: string;
  name: string;
}

export interface CaseDraft {
  name: string;
  input_diff: string;
  input_files: string[];
  pr_meta: EvalPrMeta;
  expectationsText: string;
  status: EvalCaseStatus;
  notes: string | null;
  source_finding_id: string | null;
  last_result: EvalCaseLastResult | null;
  too_large: boolean;
  changed_lines: number | null;
  /** True only for a blank new case, where the diff / PR meta are typed in. */
  editableInput: boolean;
}

export function blankDraft(): CaseDraft {
  return {
    name: "",
    input_diff: "",
    input_files: [],
    pr_meta: { title: "", description: null },
    expectationsText: stringifyExpectations([SKELETON]),
    status: "confirmed",
    notes: null,
    source_finding_id: null,
    last_result: null,
    too_large: false,
    changed_lines: null,
    editableInput: true,
  };
}

export function draftFromPreview(p: EvalCasePreview): CaseDraft {
  return {
    name: p.suggested_name,
    input_diff: p.input_diff,
    input_files: p.input_files,
    pr_meta: p.pr_meta,
    expectationsText: stringifyExpectations(p.expectations),
    status: p.status,
    notes: null,
    source_finding_id: p.source_finding_id,
    last_result: null,
    too_large: p.too_large,
    changed_lines: p.changed_lines,
    editableInput: false,
  };
}

export function draftFromCase(c: EvalCase): CaseDraft {
  return {
    name: c.name,
    input_diff: c.input_diff,
    input_files: c.input_files,
    pr_meta: c.pr_meta,
    expectationsText: stringifyExpectations(c.expectations),
    status: c.status,
    notes: c.notes,
    source_finding_id: c.source_finding_id,
    last_result: c.last_result,
    too_large: false,
    changed_lines: null,
    editableInput: false,
  };
}

export interface InlineError {
  /** The form field the server named, or null for a general error. */
  field: string | null;
  message: string;
}

const NAME_CODES = new Set(["eval_case_name_taken"]);

/** Map a failed save to an inline message naming the field (409/422 from the server). */
export function toInlineError(err: unknown): InlineError {
  if (!(err instanceof ApiError)) return { field: null, message: err instanceof Error ? err.message : String(err) };
  const details = err.details as { field?: unknown } | undefined;
  if (err.code && NAME_CODES.has(err.code)) return { field: "name", message: err.message };
  if (typeof details?.field === "string") return { field: details.field, message: err.message };
  return { field: null, message: err.message };
}
