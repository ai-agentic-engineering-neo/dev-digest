# Pull request list

Rules for the values that `GET /repos/:id/pulls` calculates for each PR.

## Columns

| Column | Field | Rule |
|---|---|---|
| SCORE | `score` | The score of the newest review, from any agent |
| FINDINGS | `findings` | The findings of the latest round: each agent's newest review, combined |
| COST | `cost_usd` | The total of all completed runs. Full rules: [run cost tracking](../../docs/specs/run-cost-tracking.md) |
| STATUS | `status` | See below |

These columns cover different reviews on purpose:

- FINDINGS leaves out older re-runs, because they would count the same issue twice.
- COST includes re-runs, because each one was paid for.

## Status

The first rule that matches wins:

1. Merged or closed on GitHub → `merged` or `closed`.
2. Never reviewed, or new commits since the last review → `needs_review`.
3. Not updated on GitHub for more than 7 days → `stale`.
4. Otherwise → `reviewed`.

## Missing data

- `findings: null` means the PR has no reviews. An empty list means it was reviewed and nothing was found. The UI shows "—" for both.
- A missing score or cost is `null`, never 0.
- A failed or cancelled run doesn't change SCORE, FINDINGS or COST.
- Reviews of a deleted agent still count, as that agent's.

## GitHub sync

- Every request first syncs the PRs from GitHub.
- If there is no GitHub token, or GitHub can't be reached, the list still loads from the database.

## Code and tests

- `src/modules/pulls/routes.ts`; `deriveReviewStatus` and `pickLatestRoundReviewIds` in `helpers.ts`
- `test/pulls-helpers.test.ts`; the "PR-list" cases in `test/reviews.it.test.ts`
