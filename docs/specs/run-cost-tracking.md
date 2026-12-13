# Run cost tracking

Show the cost and tokens of each agent run in the UI, using usage data the model response already includes.

## Rules

- **Run cost** = OpenRouter's billed cost (`usage.cost`), otherwise a price-table estimate (tokens × price). The UI shows both the same way.
- **Only completed runs (`status = done`) show a cost.** Failed, cancelled and running runs show "—" and aren't counted in totals.
- **Missing data shows "—", never "$0.00".** This covers runs from before this feature and models with no known price. A real 0 (free model) shows "$0.00".
- **PR cost = the latest review round:** each agent's newest completed run on the PR, added up. Unknown costs are skipped. If none of those runs has a cost, show "—".
- **No backfill.** Runs from before this feature stay "—".
- **No extra model calls.** Cost comes only from usage data already in the LLM response.

## Where it's shown

| Screen | Content | Variant |
|---|---|---|
| Pull Requests list: COST column between Status and Updated | PR latest-round cost, e.g. `$0.014` | compact |
| PR detail → Agent runs timeline: run row, under the time | `$0.0013 • 8.2K→1.3K` | detailed |
| PR detail → Review runs: verdict banner "RUN COST" row | cost and tokens of the run that produced the review | detailed |
| Agent run drawer → Stats | COST tile between TOKENS and FINDINGS | tile value |

## Format

- Cost: under $0.01 → 4 decimals (`$0.0013`); under $1 → 3 decimals (`$0.014`); otherwise 2 decimals (`$1.27`).
- Decimals are chosen after rounding: $0.00999 → `$0.010`, $0.9999 → `$1.00`.
- A non-zero cost too small to show (below $0.00005) → `<$0.0001`, never `$0.0000`.
- Tokens roll over to the next unit after rounding: 999,950 → `1.0M`.
- Tokens: below 1000 → the plain number; otherwise `8.2K` or `1.3M`. Shown as `{in}→{out}`.

## Data

- `agent_runs.cost_usd`: nullable double precision, saved when the run completes.
- `RunSummary.cost_usd` (`GET /pulls/:id/runs`)
- `RunStats.cost_usd` (`GET /runs/:id/trace`; absent in traces saved before this feature)
- `PrMeta.cost_usd` (`GET /repos/:id/pulls` only)

## Implementation pointers

- Persist: `server/src/modules/reviews/run-executor.ts`, using `costUsd` from reviewer-core's `ReviewOutcome`.
- PR rollup: `calculateLatestRoundCost` in `server/src/modules/pulls/helpers.ts`.
- UI: `RunCostBadge` in `client/src/components/run-cost-badge/`; `formatUsd` and `formatTokenCount` in `client/src/lib/format-cost.ts`.
