# Cross-model review: PR Brief plan (M5, SPEC-03)

- Reviewed: [m5-pr-brief.md](m5-pr-brief.md) against the [server](../../server/specs/M5-pr-brief.md) and
  [client](../../client/specs/M5-pr-brief.md) specs, before any feature code.
- Reviewer: **GPT-5.6 Sol** (`openai/gpt-5.6-sol`, through OpenRouter), 2026-12-06. The plan and specs were written by
  Claude agents (`spec-creator`, `implementation-planner`), so the reviewer is a model of another family.
- Input: one bundle with the review task (10 checks), a repo primer, both specs and the plan — 36,634 input tokens,
  7,741 output tokens, $0.46. The reviewer had no access to the repository.
- Verdict of the reviewer: **replan** — keep the decomposition, fix the findings below first.

## Findings and what was done

| ID | Severity | Finding | Decision |
|---|---|---|---|
| F1 | blocker | The plan lets the P3 lane (S13, T5, C6) be skipped while claiming 70/70 ACs covered. | Accepted in part. S13 and T5 run by default. Skipping them is the user's explicit decision only, and then the verification report lists client AC-5, 19, 25, 26, 27 as open instead of covered. |
| F2 | major | "No hunk bodies" (server AC-11) is tested only in the pure domain, which never sees `PrFile.patch`. | Accepted. A service test passes a real patch with a sentinel body line, captures the `completeStructured` messages and asserts the sentinel is absent and the `@@` range present. |
| F3 | major | Source selection is not tested end to end: latest review per agent (AC-17), document ranking with an unreadable document and a skill-only document (AC-18). | Accepted. One service test per rule, with the exact AC-18 fixture. |
| F4 | major | AC-36 names three failure paths (provider error, timeout, schema failure); the plan has one test. | Accepted. Three cases, each asserting 502 `brief_failed`, `maxRetries: 0`, nothing saved, the previous brief kept. |
| F5 | major | The budget is not measured on the final rendered messages, and tests may use an approximate counter with no boundary case. | Accepted. One counting function over the exact messages sent, used for every fit decision and the final assertion; real-tokenizer tests at the boundary, for the full cut order and for AC-40. |
| F6 | major | Path identity cases (case, `a/` `b/` prefixes, `./`, renamed or deleted files, malformed `path:N-M`) are not tested. | Accepted as one table-driven test. The grammar itself is fixed in the spec (SI-2). |
| F7 | major | A row in the old `PrBrief` shape silently becomes "no brief", untested. | Accepted. An integration test seeds the old shape and asserts GET → 200, `brief: null`, `stale: false`, no LLM or GitHub call. |
| F8 | major | The seed test proves idempotency, not "leaves an existing brief untouched" (AC-39). | Accepted. The test inserts a different valid brief first and asserts it is unchanged after the seed. |
| F9 | major | The "File not in this PR's diff" behaviour (client AC-19) lives in `OverviewTab`/page but is tested in `PrBriefCard`. | Accepted. The test moves to the level that owns the navigation: toast shown, router not called. |
| F10 | major | Nothing proves the diff scrolls to the line (client AC-16). | Accepted. A `FileCard` test asserts `scrollIntoView` on the target line; the e2e flow asserts the marker is visible. |
| F11 | major | T4 and T5 run in parallel and both edit `helpers.test.ts`. | Accepted. P3 helper tests go to their own file. |
| F12 | major | Plain-text rendering (client AC-28) is tested for the summary only. | Accepted. Hostile strings in summary, risk title, explanation, focus reason and path, with the risk expanded. |
| F13 | major | No test fails if the container wires the wrong feature id or a hardcoded model (AC-7). | Accepted. Two integration cases through POST: a `risk_brief` override, and the registry default. |
| F14 | minor | Not every `missing` value has a test. | Accepted in part. `specs:none_attached` and `specs:no_clone` get separate cases; one unavailable and one partial blast reason stay as the typological pair (repo rule: tests are typological, not exhaustive). |
| SI-1 | blocker (spec) | "Prompt always ≤ 8,000 tokens", "title and intent never cut" and "never refuse for size" cannot all hold: the title and intent have no input cap. | Accepted. The spec gains server AC-41: fixed input caps on the title and the intent fields, applied before budgeting. |
| SI-2 | minor (spec) | The `path:N-M` grammar is ambiguous (colons in paths, malformed suffixes). | Accepted. Server AC-29 now states the grammar: split at the last colon only for a valid `N` or `N-M` suffix; the path must match a known file exactly. |

## Follow-up to SI-1

Closing SI-1 showed the same contradiction in two more places, found by the `spec-creator` while writing AC-41, not by
the reviewer:

- The blast radius' changed symbols had no cap and no cut. Server AC-40 now ends with a cut to at most 50 symbols
  (`trimmed: blast_symbols`), and AC-41 caps the remaining unbounded lists and strings.
- The caps were in characters while the budget is in tokens, so dense text (for example CJK) could still go over.
  AC-41 now holds each value of the capped core to a token cap as well; the worst-case core is 7,000 tokens.

The plan was synced with both (steps S2, S3 and tests T2).

## Checks with no finding

The review task also asked about a second model call per generation (retries, a call on read, a call for a missing
intent), about other code depending on the old `PrBrief` shape, and about step ordering. The reviewer raised nothing
under the first two and only F11 under the third. It gave no explicit "checked, fine" statement for them.
