<!-- Report of the `plan-verifier` agent, final matrix run on 2026-12-06, saved as returned. Plan: [m5-pr-brief.md](m5-pr-brief.md). Specs: [server](../../server/specs/M5-pr-brief.md), [client](../../client/specs/M5-pr-brief.md). Cross-model review: [m5-pr-brief.cross-model-review.md](m5-pr-brief.cross-model-review.md). -->

# Plan verification: docs/plans/m5-pr-brief.md (matrix on the committed tree)

## Verdict: VERIFIED
No row is `not met`, `partial` or open. All 71 acceptance criteria have a step, a test and a commit. Two items stay with the main session, and the main session reports both as passing.

Base: `feat/m5-project-context` · Head: `7ae6a24` · Working tree clean · Run: full (matrix refresh)

## Whole-change run (committed tree)
| Command | Result |
|---|---|
| `scripts/check.sh contracts` | ok contracts in sync |
| `scripts/check.sh server` | ok typecheck · ok deps · ok test |
| `scripts/check.sh client` | ok typecheck · ok lint · ok deps · ok test |
| `scripts/check.sh reviewer-core` | ok typecheck · ok test |
| `git diff --stat feat/m5-project-context..HEAD -- server/src/db/migrations` | empty (no migration) |

Reported by the main session, not re-run by me:
- `scripts/check.sh server it -- brief.it brief-sources.it brief-seed.it` → `ok server it`
- `./scripts/e2e.sh` → `9/9 flows passed`
- `cd client && pnpm build` → exit 0
- the six frontend-architecture greps → no output

## Commits
| Hash | Subject | Plan commit |
|---|---|---|
| `08e89e3` | docs(pr-brief): spec and plan | C0 |
| `f2aeafe` | feat(shared): PrBrief with summary and review_focus | C1 |
| `6fec33e` | feat(brief): input caps, prompt facts, token budget and output validation | C2 (includes S2's `errors.ts`, agents repository and index exports) |
| `84f6dbe` | feat(brief): brief service, store and routes | C3 |
| `e940d31` | feat(seed): stored brief on demo PR #483 | C4 |
| `d629227` | feat(pr-brief): PR Brief block and Files changed deep link | C5 and C6 merged. S13 edits the same files as S9, S10 and S12, so the two commits could not be split by file. |
| `c1ece56` | test(e2e): PR brief flow on #483 | C7 |
| `7ae6a24` | docs(pr-brief): brief routes, module and flow; plan amendments | docs |

## Matrix: AC → step → test → commit
Server tests are in `server/test/`. Client paths are shortened: `PBC` = `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard`, `OT` = `.../_components/OverviewTab`.

| AC | Step(s) | Test (file › name) | Commit | Row |
|---|---|---|---|---|
| server AC-1 | S6 | `brief.it.test.ts › server AC-1` (empty table; old-shape row) | `84f6dbe` | closed |
| server AC-2 | S5, S6 | `brief-service.test.ts › server AC-2`; `brief.it.test.ts › server AC-2 and AC-34` | `84f6dbe` | closed |
| server AC-3 | S3, S5 | `brief-service.test.ts › server AC-3`; `brief-domain.test.ts › server AC-3` | `6fec33e`, `84f6dbe` | closed |
| server AC-4 | S5, S6 | `brief.it.test.ts › server AC-4`; `brief-service.test.ts › server AC-4` | `84f6dbe` | closed |
| server AC-5 | S5 | `brief-service.test.ts › server AC-5` | `84f6dbe` | closed |
| server AC-6 | S5 | `brief-service.test.ts › server AC-6`; `brief-domain.test.ts › server AC-6` | `84f6dbe`, `6fec33e` | closed |
| server AC-7 | S5, S6 | `brief-service.test.ts › server AC-7`; `brief.it.test.ts › server AC-7` (default and override) | `84f6dbe` | closed |
| server AC-8 | S1, S4, S5 | `brief-contract.test.ts › server AC-8` (x3); `brief-service.test.ts › server AC-8`; `brief-domain.test.ts › server AC-8` | `f2aeafe`, `6fec33e`, `84f6dbe` | closed |
| server AC-9 | S5 | `brief-service.test.ts › server AC-9` | `84f6dbe` | closed |
| server AC-10 | S2, S5 | `brief-service.test.ts › server AC-10` | `6fec33e`, `84f6dbe` | closed |
| server AC-11 | S3, S5 | `brief-domain.test.ts › server AC-11` (x2); `brief-service.test.ts › server AC-11` | `6fec33e`, `84f6dbe` | closed |
| server AC-12 | S3 | `brief-domain.test.ts › server AC-12` (x3) | `6fec33e` | closed |
| server AC-13 | S3 | `brief-domain.test.ts › server AC-13` | `6fec33e` | closed |
| server AC-14 | S3, S6 | `brief-domain.test.ts › server AC-14` | `6fec33e`, `84f6dbe` | closed |
| server AC-15 | S3 | `brief-domain.test.ts › server AC-15` | `6fec33e` | closed |
| server AC-16 | S3, S5 | `brief-domain.test.ts › server AC-16`; `brief-service.test.ts › server AC-16` | `6fec33e`, `84f6dbe` | closed |
| server AC-17 | S2, S3, S5 | `brief-domain.test.ts › server AC-17`; `brief-service.test.ts › server AC-17` | `6fec33e`, `84f6dbe` | closed |
| server AC-18 | S2, S3, S5 | `brief-domain.test.ts › server AC-18`; `brief-service.test.ts › server AC-18` (x2); `brief-sources.it.test.ts › server AC-18` (x2) | `6fec33e`, `84f6dbe` | closed |
| server AC-19 | S3 | `brief-domain.test.ts › server AC-19` | `6fec33e` | closed |
| server AC-20 | S3 | `brief-domain.test.ts › server AC-20` (x4) | `6fec33e` | closed |
| server AC-21 | S3 | `brief-domain.test.ts › server AC-21` | `6fec33e` | closed (fixture-dependent proxy; the system prompt, 300-char title and 600-char intent assertions hold under any render format) |
| server AC-22 | S3, S5 | `brief-domain.test.ts › server AC-22`; `brief-service.test.ts › server AC-22` | `6fec33e`, `84f6dbe` | closed |
| server AC-23 | S3 | `brief-domain.test.ts › server AC-23` (extended for the fenced downstream symbol name) | `6fec33e` | closed |
| server AC-24 | S3, S5 | `brief-service.test.ts › server AC-24`; `brief-domain.test.ts › server AC-24` | `6fec33e`, `84f6dbe` | closed |
| server AC-25 | S3, S5 | `brief-service.test.ts › server AC-25`; `brief-domain.test.ts › server AC-25` | `6fec33e`, `84f6dbe` | closed |
| server AC-26 | S2, S3, S5 | `brief-service.test.ts › server AC-26`; `brief-domain.test.ts › server AC-26` | `6fec33e`, `84f6dbe` | closed |
| server AC-27 | S4 | `brief-domain.test.ts › server AC-27` (x2); `brief-service.test.ts › server AC-27` | `6fec33e`, `84f6dbe` | closed |
| server AC-28 | S4 | `brief-domain.test.ts › server AC-28` | `6fec33e` | closed |
| server AC-29 | S4 | `brief-domain.test.ts › server AC-29` (x2) | `6fec33e` | closed |
| server AC-30 | S4 | `brief-domain.test.ts › server AC-30` | `6fec33e` | closed |
| server AC-31 | S3, S4 | `brief-domain.test.ts › server AC-31` | `6fec33e` | closed |
| server AC-32 | S4 | `brief-domain.test.ts › server AC-32` | `6fec33e` | closed |
| server AC-33 | S4 | `brief-domain.test.ts › server AC-33` | `6fec33e` | closed |
| server AC-34 | S1, S6 | `brief-contract.test.ts › server AC-34` (x3); `brief.it.test.ts › server AC-34` | `f2aeafe`, `84f6dbe` | closed |
| server AC-35 | S5 | `brief-service.test.ts › server AC-35` | `84f6dbe` | closed |
| server AC-36 | S2, S5 | `brief-service.test.ts › server AC-36` (`it.each`: provider error, timeout, schema failure) | `6fec33e`, `84f6dbe` | closed |
| server AC-37 | S5 | `brief-service.test.ts › server AC-37` | `84f6dbe` | closed |
| server AC-38 | S5 | `brief-service.test.ts › server AC-38` | `84f6dbe` | closed |
| server AC-39 | S7 | `brief-seed.it.test.ts › server AC-39` (x3) | `e940d31` | closed (it lane `ok`, main session) |
| server AC-40 | S3, S4, S5 | `brief-domain.test.ts › server AC-40` (x2); `brief-service.test.ts › server AC-40` | `6fec33e`, `84f6dbe` | closed |
| server AC-41 | S2, S3, S5 | `brief-domain.test.ts › server AC-41` (x4); `brief-service.test.ts › server AC-41`; `brief-caps.test.ts › server AC-41` | `6fec33e`, `84f6dbe` | closed |
| client AC-1 | S10 | `OT/OverviewTab.test.tsx › client AC-1` | `d629227` | closed |
| client AC-2 | S9 | `PBC/PrBriefCard.test.tsx › client AC-2` | `d629227` | closed |
| client AC-3 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-3` | `d629227` | closed |
| client AC-4 | S9 | `PBC/PrBriefCard.test.tsx › client AC-4` | `d629227` | closed |
| client AC-5 | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-5` | `d629227` | closed |
| client AC-6 | S9 | `PBC/PrBriefCard.test.tsx › client AC-6` | `d629227` | closed |
| client AC-7 | S9 | `PBC/PrBriefCard.test.tsx › client AC-7, AC-8, AC-9` | `d629227` | closed |
| client AC-8 | S9 | `PBC/PrBriefCard.test.tsx › client AC-7, AC-8, AC-9` | `d629227` | closed |
| client AC-9 | S9 | `PBC/PrBriefCard.test.tsx › client AC-7, AC-8, AC-9` | `d629227` | closed |
| client AC-10 | S9 | `PBC/PrBriefCard.test.tsx › client AC-10` | `d629227` | closed |
| client AC-11 | S9 | `PBC/PrBriefCard.test.tsx › client AC-11` | `d629227` | closed |
| client AC-12 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-12`; `PBC/helpers.test.ts › client AC-12` (x3) | `d629227` | closed |
| client AC-13 | S10 | `IntentCard.test.tsx › client AC-13`; `OT/OverviewTab.test.tsx › client AC-13` | `d629227` | closed |
| client AC-14 | S10, S12 | `OT/OverviewTab.test.tsx › client AC-14`; `[number]/helpers.test.ts › client AC-14` (x5) | `d629227` | closed |
| client AC-15 | S11, S12 | `DiffTab.test.tsx › client AC-15`; `FileCard.test.tsx › client AC-15, AC-16`; `09-pr-brief.flow.json` | `d629227`, `c1ece56` | closed (e2e 9/9, main session) |
| client AC-16 | S11 | `FileCard.test.tsx › client AC-15, AC-16`; `diff-viewer/helpers.test.ts › client AC-16`; `09-pr-brief.flow.json` | `d629227`, `c1ece56` | closed (e2e 9/9, main session) |
| client AC-17 | S11, S12 | `FileCard.test.tsx › client AC-17`; `diff-viewer/helpers.test.ts › client AC-17` | `d629227` | closed |
| client AC-18 | S9 | `PBC/PrBriefCard.test.tsx › client AC-18, AC-14`; `PBC/helpers.test.ts › client AC-18` (x2) | `d629227` | closed |
| client AC-19 | S13 | `OT/OverviewTab.p3.test.tsx › client AC-19` | `d629227` | closed |
| client AC-20 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-20`; `09-pr-brief.flow.json` | `d629227`, `c1ece56` | closed (e2e 9/9, main session) |
| client AC-21 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-21` | `d629227` | closed |
| client AC-22 | S9 | `PBC/PrBriefCard.test.tsx › client AC-22` | `d629227` | closed |
| client AC-23 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-23` | `d629227` | closed |
| client AC-24 | S9 | `PBC/PrBriefCard.test.tsx › client AC-24`; `PBC/helpers.test.ts › client AC-24` | `d629227` | closed |
| client AC-25 | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-25` (x2); `PBC/helpers.p3.test.ts › client AC-25` (x3) | `d629227` | closed |
| client AC-26 | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-26` | `d629227` | closed |
| client AC-27 | S13 | `PBC/PrBriefCard.p3.test.tsx › client AC-27` | `d629227` | closed |
| client AC-28 | S9, S13 | `PBC/PrBriefCard.test.tsx › client AC-28`; `PBC/PrBriefCard.p3.test.tsx › client AC-28` | `d629227` | closed |
| client AC-29 | S8, S9 | `PBC/PrBriefCard.test.tsx › client AC-29: the card's labels are the strings of messages/en/brief.json` | `d629227` | closed |
| client AC-30 | S9 | `PBC/PrBriefCard.test.tsx › client AC-30` | `d629227` | closed |

Open rows: 0

## Gaps
- None.

## Main session runs
Reported as passing by the main session; I did not run them:
- `scripts/check.sh server it -- test/brief.it.test.ts test/brief-sources.it.test.ts test/brief-seed.it.test.ts` → ok
- `./scripts/e2e.sh` → 9/9 flows
- `cd client && pnpm build` → exit 0
- the six frontend-architecture greps → no output

## Unplanned changes
- None.

## Notes on judged deviations
- `server/src/modules/brief/constants.ts` mirrors the ten M3 and repo-intel caps. The plan was amended to accept this. `.dependency-cruiser.cjs:19` classes `constants.ts` as domain, which forbids the import. `brief-caps.test.ts` guards against drift and passes.
- The prompt renders each file, finding, caller and symbol in its own fence. This follows the plan's "path (fenced)" and server AC-23. I found no padding. The budget and instruction-size tests (AC-19, AC-40, AC-41) measure the final messages with the real tokenizer.
- The AC-21 assertion `trimmed.length > 3` depends on the size of the test fixture. It is a weak proxy, but it is not a gap.
- The two plan commits C5 and C6 landed as one commit, `d629227`. This is a fact about the history, not a gap.
