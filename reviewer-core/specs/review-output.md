# Review output

Rules for turning the model's answer into a review. For advice on writing prompts, see [`../../docs/agent-prompts/README.md`](../../docs/agent-prompts/README.md).

## Steps

1. **Merge.** If the diff was reviewed file by file, the parts become one review: all findings, the worst verdict, and the summaries joined together.
2. **Check lines.** Findings that don't point to the diff are dropped.
3. **Score.** The score is calculated from the findings that are left.

## Line check

- A finding is kept only if its file is in the diff and its line range touches a changed section of that file. The unchanged lines that the diff shows around a change count too.
- For the kinds `secret_leak`, `lethal_trifecta`, `phantom` and `hook`, the file being in the diff is enough.
- Dropped findings are never silent: each one is written to the run's log with the reason.

## Score

The score starts at 100. Each finding lowers it, and it never goes below 0:

| Severity | Points |
|---|---|
| CRITICAL | -35 |
| WARNING | -12 |
| SUGGESTION | -3 |

The model also returns a score. It is always ignored.

## Who decides what

| Value | Decided by |
|---|---|
| Findings, severity, summary | the model |
| Verdict | the model, unchanged |
| Score | the findings |
| Blocker count | the findings and the agent's `ci_fail_on` |
| GitHub review event | the findings and the agent's `ci_fail_on` |

The verdict isn't updated when findings are dropped, so it can disagree with the rest, for example "request changes" with no findings. Nothing should be blocked because of the verdict.

## Blockers

`ci_fail_on` sets which findings count as blockers:

| Setting | Blockers |
|---|---|
| `never` | none |
| `critical` (default) | CRITICAL |
| `warning` | CRITICAL and WARNING |
| `any` | all |

The GitHub review event follows from it: no findings → approve, at least one blocker → request changes, otherwise → comment. `toReviewPayload` implements this, but nothing in the app calls it yet.

## Code and tests

- `src/review/run.ts`, `src/review/reduce.ts`, `src/grounding.ts`, `src/output/to-review.ts`
- `test/run.test.ts`, `test/to-review.test.ts`; the line check also in `../server/test/grounding.test.ts`
