# 0001. PR intent confidence is derived from the sources found

- Status: Accepted
- Date: 2026-11-29
- Evidence: [plan](../plans/m3-intent-layer.md) (risk "Wrong intent biasing
  the review"), [server spec](../../server/specs/M3-intent-layer.md),
  [reviewer-core spec](../../reviewer-core/specs/M3-intent-layer.md)

## Context

The M3 intent step asks a cheap model to summarise why a pull request exists.
That summary is fed to every reviewer agent, so a wrong intent can bias the
review. The system needs a trust signal next to the summary: the prompt tells
the agent how much weight to give it, and the Intent card shows it to the user.

## Decision

Confidence is a three-value enum (`explicit`, `inferred`, `weak`) computed by
the server from which sources were actually found, in `deriveConfidence`
(`server/src/modules/intent/domain.ts`):

- `explicit` — a linked doc or issue was fetched and has text.
- `inferred` — no such source, but the PR body has at least `MIN_BODY_CHARS`
  (80) characters.
- `weak` — otherwise.

The model returns only a boolean `unclear`; when it is true, the confidence
drops to `weak`. The model can lower the confidence, never raise it. The
`IntentClassification` schema has no confidence field.

## Consequences

- Confidence is reproducible: the same sources give the same value, and it is
  covered by a pure unit test.
- The value is coarse. A fetched but irrelevant issue still yields `explicit`.
- The review prompt adds a "give it little weight" line only for `weak`
  (`formatIntent` in `reviewer-core/src/prompt.ts`).
- Changing the thresholds changes stored confidence only on the next
  classification; stored records are not recomputed.

## Alternatives considered

- **A number the model reports (0–1).** Rejected: verbalized confidence from
  language models is overconfident
  ([Xiong et al.](https://arxiv.org/abs/2306.13063)).
- **A model-chosen enum.** Rejected for the same reason, and it would let text
  in the PR influence its own trust level.
- **No confidence.** Rejected: the agent could not tell a motivation taken from
  a linked spec from a guess made from file names. Context from issues is what
  makes intent useful in review
  ([arXiv 2511.07017](https://arxiv.org/abs/2511.07017)).
