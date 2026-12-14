import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCaseFiles } from "../../src/review/case-file.js";
import { buildReviewPrompt } from "../../src/review/prompt.js";
import { expectationChecks, parseableGate } from "../../src/review/checks.js";
import type { SkillCase } from "../../src/index.js";

// The same JSON files the app imports (single source). The prompt carries only the PR and the
// diff; expectations become deterministic checks, `practices` (when present) go to the judge.
const dir = join(dirname(fileURLToPath(import.meta.url)), "cases");

export const cases: SkillCase[] = loadCaseFiles(dir).map((c) => ({
  name: c.name,
  kind: "quality",
  prompt: buildReviewPrompt(c),
  checks: expectationChecks(c.expectations),
  gate: parseableGate,
  practices: c.practices,
  threshold: c.threshold,
  maxTurns: 2,
}));
