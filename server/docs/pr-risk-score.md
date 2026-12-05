# PR risk score

The Pull Requests list can show a risk score next to each PR, from 0 (low) to 100 (high).

## How it is computed

`prRiskScore` in `server/src/modules/pulls/risk.ts` weights the open findings of the latest review by severity
(CRITICAL weighs the most, then WARNING, then SUGGESTION) and divides by the size of the change
(added + deleted lines), so a few findings in a large PR weigh less than the same findings in a small one.
The result is always between 0 and 100.

| Score | Label |
|---|---|
| 0–30 | low |
| 31–70 | medium |
| 71–100 | high |

## Where it is used

`riskLabel` turns the score into the label. Both are exported from the `pulls` module (`modules/pulls/index.ts`).
