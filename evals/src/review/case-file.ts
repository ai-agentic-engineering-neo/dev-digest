/**
 * Shared review case files (`*.case.json`). Same fields as the app's `EvalCaseFile`, so one file
 * is both an importable app case and an eval case.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const RangeExpectation = z
  .object({
    kind: z.enum(["must_find", "must_not_flag"]),
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1),
    severity: z.enum(["CRITICAL", "WARNING", "SUGGESTION"]).nullish(),
    category: z.string().nullish(),
    title: z.string().nullish(),
  })
  .refine((v) => v.start_line <= v.end_line, { message: "start_line must be <= end_line", path: ["start_line"] });

const WholeDiffExpectation = z.object({
  kind: z.literal("must_not_flag"),
  scope: z.literal("whole_diff"),
});

export const ReviewCaseFile = z.object({
  schema_version: z.literal(1),
  name: z.string().trim().min(1).max(120),
  pr_meta: z.object({ title: z.string(), description: z.string().nullable() }),
  diff: z.string().min(1),
  expectations: z.array(z.union([RangeExpectation, WholeDiffExpectation])).min(1),
  notes: z.string().nullish(),
  practices: z.array(z.string().min(1)).optional(),
  threshold: z.number().min(0).max(1).optional(),
});
export type ReviewCaseFile = z.infer<typeof ReviewCaseFile>;

/** Every `*.case.json` in `dir` (sorted by file name); a file holds one case or an array. */
export function loadCaseFiles(dir: string): ReviewCaseFile[] {
  const out: ReviewCaseFile[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".case.json")).sort()) {
    const raw: unknown = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const item of Array.isArray(raw) ? raw : [raw]) {
      const parsed = ReviewCaseFile.safeParse(item);
      if (!parsed.success) throw new Error(`invalid case file ${f}: ${parsed.error.message}`);
      out.push(parsed.data);
    }
  }
  return out;
}
