---
name: pr-quality-rubric
description: Flag only issues worth the author's time — correctness, missed edge cases, unsafe changes and scope creep — and keep findings to a few high-signal ones.
type: rubric
---

## How to review
Evaluate the pull request against the dimensions below. Return a finding only when the issue is **worth the author's time** — aim for ~5 high-signal findings, not 50.

## Correctness
- Does the change do what the PR description claims?
- Are edge cases handled (empty input, nulls, concurrency, retries)?
- Are errors handled where they occur, not swallowed?

## Safety
- Data loss or irreversible operations without a guard.
- Changed public contracts (API shape, DB schema) without migration or versioning.

## Tests
- New branches covered by assertions?
- Tests meaningful, not just snapshot churn?

## Scope
- Does the diff stay within the stated intent?
- Flag out-of-scope changes separately (SUGGESTION) rather than blocking.

## Do not flag
- Style the linter/formatter already enforces.
- Personal preference with no concrete risk.
