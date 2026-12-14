/**
 * Pure helpers for shared `*.case.json` files (import / export). No DB, clock
 * or network: the service passes the diff checker in as `validate`.
 */
import {
  EVAL_CASE_FILE_SCHEMA_VERSION,
  EVAL_IMPORT_MAX_BYTES,
  EVAL_IMPORT_MAX_CASES,
  EvalCaseFile,
  type EvalExpectation,
  type EvalPrMeta,
  type SkillEvalImportItem,
  type SkillEvalImportRejectReason,
} from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';

export interface ImportFile {
  name: string;
  content: string;
}

/** One raw case object found in an uploaded file. */
export interface ImportEntry {
  file: string;
  index: number;
  raw: unknown;
}

/** What `validate` returns for a case's diff + expectations. */
export type CaseCheck = { ok: true; files: string[] } | { ok: false; field: string; message: string };

export interface ExistingCase {
  prMeta: EvalPrMeta;
  inputDiff: string;
  expectations: EvalExpectation[];
}

/** One classified entry: the item to show, plus the parsed case when it is not invalid. */
export interface ClassifiedEntry {
  item: SkillEvalImportItem;
  parsed?: EvalCaseFile;
  inputFiles?: string[];
}

function reject(reason: SkillEvalImportRejectReason, file: string, message: string): never {
  throw new AppError('invalid_import', message, 422, { reason, file });
}

/** Size, JSON, schema-version and case-count gates. Throws a 422 `invalid_import`. */
export function parseImportFiles(files: ImportFile[]): { entries: ImportEntry[] } {
  let bytes = 0;
  for (const f of files) {
    bytes += Buffer.byteLength(f.content, 'utf8');
    if (bytes > EVAL_IMPORT_MAX_BYTES) {
      reject('too_large', f.name, `The import is larger than ${EVAL_IMPORT_MAX_BYTES} bytes`);
    }
  }
  const entries: ImportEntry[] = [];
  for (const f of files) {
    let json: unknown;
    try {
      json = JSON.parse(f.content);
    } catch {
      reject('invalid_json', f.name, `"${f.name}" is not valid JSON`);
    }
    const list = Array.isArray(json) ? json : [json];
    list.forEach((raw, index) => {
      const v = raw && typeof raw === 'object' ? (raw as { schema_version?: unknown }).schema_version : undefined;
      if (raw && typeof raw === 'object' && v !== EVAL_CASE_FILE_SCHEMA_VERSION) {
        reject('unknown_schema_version', f.name, `"${f.name}" has an unknown schema_version`);
      }
      entries.push({ file: f.name, index, raw });
    });
  }
  if (entries.length > EVAL_IMPORT_MAX_CASES) {
    reject('too_many_cases', files[0]!.name, `The import holds more than ${EVAL_IMPORT_MAX_CASES} cases`);
  }
  return { entries };
}

/** Stable form used to decide `same` vs `changed`: optional expectation fields become null. */
export function canonicalCase(c: { pr_meta: EvalPrMeta; diff: string; expectations: EvalExpectation[] }): string {
  return JSON.stringify({
    pr_meta: { title: c.pr_meta.title, description: c.pr_meta.description ?? null },
    diff: c.diff,
    expectations: c.expectations.map((e) =>
      'scope' in e
        ? { kind: e.kind, scope: e.scope }
        : {
            kind: e.kind,
            file: e.file,
            start_line: e.start_line,
            end_line: e.end_line,
            severity: e.severity ?? null,
            category: e.category ?? null,
            title: e.title ?? null,
          },
    ),
  });
}

/** Classify every entry as new / same / changed / invalid, collecting the first problem of each. */
export function classifyImport(
  entries: ImportEntry[],
  existingByName: Map<string, ExistingCase>,
  validate: (diff: string, expectations: EvalExpectation[]) => CaseCheck,
): ClassifiedEntry[] {
  const seen = new Set<string>();
  return entries.map((e): ClassifiedEntry => {
    const base = { file: e.file, index: e.index };
    const parsed = EvalCaseFile.safeParse(e.raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const rawName = (e.raw as { name?: unknown } | null)?.name;
      return {
        item: {
          ...base,
          name: typeof rawName === 'string' ? rawName : null,
          status: 'invalid',
          field: issue?.path.join('.') || null,
          reason: issue?.message ?? 'invalid case',
        },
      };
    }
    const c = parsed.data;
    const invalid = (field: string, reason: string): ClassifiedEntry => ({
      item: { ...base, name: c.name, status: 'invalid', field, reason },
    });
    if (seen.has(c.name)) return invalid('name', 'duplicate name in import');
    seen.add(c.name);
    const check = validate(c.diff, c.expectations as EvalExpectation[]);
    if (!check.ok) return invalid(check.field === 'input_diff' ? 'diff' : check.field, check.message);
    const existing = existingByName.get(c.name);
    const status: SkillEvalImportItem['status'] = !existing
      ? 'new'
      : canonicalCase({
            pr_meta: existing.prMeta,
            diff: existing.inputDiff,
            expectations: existing.expectations,
          }) === canonicalCase({ pr_meta: c.pr_meta, diff: c.diff, expectations: c.expectations as EvalExpectation[] })
        ? 'same'
        : 'changed';
    return { item: { ...base, name: c.name, status, field: null, reason: null }, parsed: c, inputFiles: check.files };
  });
}

/** Export form of a stored case: never carries the evals-only `practices` / `threshold`. */
export function toCaseFile(c: {
  name: string;
  prMeta: EvalPrMeta;
  inputDiff: string;
  expectations: EvalExpectation[];
  notes: string | null;
}): EvalCaseFile {
  return {
    schema_version: 1,
    name: c.name,
    pr_meta: c.prMeta,
    diff: c.inputDiff,
    expectations: c.expectations as EvalCaseFile['expectations'],
    notes: c.notes,
  };
}
