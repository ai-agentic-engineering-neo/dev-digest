# PR Risk Brief — final verification report

- Verified state: `91c9efb` on `homework-05-sdd` (date 2026-12-09)
- Spec: `specs/pr-risk-brief/spec.md` · Plan: `specs/pr-risk-brief/plan.md` (both match their approval hash, `specs.py verify` OK)
- Verifier: `plan-verifier` agent (Sonnet). Status: **GAPS_FOUND, 0 critical**

## Evidence (direct runs; no central runner state)
| Check | Result |
|---|---|
| server typecheck | clean |
| server vitest | 127 files / 1335 tests pass |
| client typecheck | clean |
| client vitest | 120 files / 771 tests pass |
| lock_tests verify | 16 locked files intact |
| check-contracts.sh | server and client copies identical |

## PASS
T1–T13, T15–T21, T22.A1–A7; AC-1..64, 66, 67; locked tests; contract copies; global constraints.

## Not closed
| Item | Status | Note |
|---|---|---|
| AC-65 (browser Back e2e) | FAIL | e2e flow not written; plan lists it under Follow-ups; client proxy tests pass |
| NFR-1 latency benchmark (`brief-latency.it.test.ts`) | FAIL | not written |
| T14.F `brief-service-internal.test.ts` | FAIL | not written; T14.A2–A15 are covered by `brief-lifecycle.it.test.ts` |
| T14.A9, T22.A8 (browser runtime: skeleton, risk expand, click-scroll) | UNVERIFIED | agent-browser not installed |
| Real-provider quality check | UNVERIFIED | one live run on a real PR succeeded (3.9 s, $0.000425, 631 output tokens); no quality review |
| Cross-model review | UNVERIFIED | no second model family available; all reviews ran on the Claude family |

## Clarifications
- Earlier gap "AC-14 tag missing in llm-transport-retries" is obsolete: all tests carry the tag.
- Labels live in `client/messages/en/prReview.json` (`prReview.overview.brief.*`) as the spec requires (Phase B / NFR-6); the legacy `brief.json` stays untouched (Q-9).
- "File not in diff" text is `This file is not part of the diff.`; the spec prescribes only the key `brief.nav.fileNotInDiff` (AC-56).
- Unowned by any plan task: `server/src/modules/brief/fingerprint.ts`, `server/test/brief-llm-failure.test.ts`, `PrBriefCard.sources.test.tsx` (from the fix commits).
