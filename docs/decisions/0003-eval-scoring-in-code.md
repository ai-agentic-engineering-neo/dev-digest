# 0003 — Eval metrics are computed in code from line overlap, not judged by a model

- Status: accepted
- Date: 2026-12-13
- Evidence: [server spec SPEC-04](../../server/specs/M6-eval-pipeline.md) (commit 65703fa), [plan](../plans/m6-eval-pipeline.md) (commit d140bd2)

## Context
The eval pipeline re-runs a reviewer agent over saved cases and reports
whether it still finds what it should. A case labels one or a few findings in a
diff; the rest of the diff is unlabeled. The numbers must be repeatable, cost
nothing to compute, and be checkable without a network or a key
(`pnpm verify:l06`).

## Decision
We will score every case in code (`server/src/modules/eval/domain.ts`). A
prediction matches an expectation when the file path is equal and the line
ranges overlap. Recall, precision, grounding pass rate and invalid citations
come from those matches and from the grounding gate's counts. No model is
called to score. A run freezes its cases and agent config and writes only eval
tables, never `agent_runs`, `reviews` or `findings`.

## Consequences
- Scoring is deterministic and testable with hand-written fakes; the only model
  calls in an eval run are the reviews themselves.
- A match ignores severity, category and title, so a different issue on an
  overlapping line counts as found. Unlabeled predictions do not lower
  precision. Paths must match exactly. These limits are listed in
  [server architecture](../../server/docs/architecture.md#eval-pipeline-m6).
- Explanation quality is not measured.
- The model's own nondeterminism remains: one sample per case, so an unchanged
  config can move a metric between runs.

## Alternatives considered
- LLM as judge of each finding — adds cost, a second source of variance and a
  network dependency to verification; the spec lists it as a non-goal.
- Match on title or category text — brittle against rewording by the model.
- Count every unmatched prediction as a false positive — a case labels only part
  of its diff, so this would penalise correct extra findings.
