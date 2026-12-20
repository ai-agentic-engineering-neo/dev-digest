# Homework L03 — Smart Diff: pipeline notes

Working notes for the pull request description: which subagent did what, what
the reviewers found, and the decisions taken on the way. The feature specs are
[server/specs/M3-smart-diff.md](../../server/specs/M3-smart-diff.md) and
[client/specs/M3-smart-diff.md](../../client/specs/M3-smart-diff.md); the
Development Plan is [docs/plans/m3-smart-diff.md](../plans/m3-smart-diff.md).

## Pipeline

`planner → implementer → (architecture-reviewer ∥ plan-verifier)`, driven by
the main session. Agents are defined in
[`.claude/agents/`](../../.claude/agents/README.md).

| # | Stage | Agent | Input | Output | Result |
|---|-------|-------|-------|--------|--------|
| 0 | Research | main session + 2 × `Explore` (server, client) | the homework text | what exists in the fork, with paths | see "What the fork already had" |
| 0b | Design check | `Plan` (read-only) | the design + the dependency-cruiser configs | 10 flaws, 8 risks | see "What the design check changed" |
| 1 | Plan | `planner` | the approved design + the design-check amendments | `server/specs/M3-smart-diff.md`, `client/specs/M3-smart-diff.md`, `docs/plans/m3-smart-diff.md` | 16 required steps (S1–S16) + 3 optional (S17–S19); no open question blocks the build |
| 2 | Build, red | `implementer` (S1–S2) | plan path | `SmartDiffRole` with five values in both `brief.ts` copies; `server/test/smart-diff-domain.test.ts` with the 47-row table | contract test 9/9; table test **fails** as planned (see "TDD evidence") |
| 3 | Build, green | 2 × `implementer` in parallel: server (S3–S6), client (S7–S14, S17, S18) | plan path | server module `smart-diff/` + 3 test files; client hook, viewer changes, `DiffTab`, `SmartDiffGroup`, `DiffOrderToggle`, strings, e2e waits | both DONE; table green without an edit; S19 (sticky header) skipped on the plan's own condition |
| 4 | Verify | `plan-verifier` ∥ `architecture-reviewer`, in parallel | plan path, base `main`, both Implementation Reports | Plan verification, Architecture review | GAPS (1 small gap) · WARNINGS (0 critical, 1 warning) — see "What the reviewers found" |
| 5 | Fix | `implementer` | the 4 items below + 2 render tests | `findingsForFile` helper, the missing selector test, the dot next to the path, `bucketByRole` keeps every file, 2 new `DiffTab` render tests | DONE; the dot needed a second pass (see the lesson below) |
| 6 | Re-verify | `plan-verifier`, `architecture-reviewer` (same agents, resumed) | the delta | updated verdicts | plan-verifier: **no gaps** (verdict INCOMPLETE only because it may not run Docker tests or a browser — the main session ran those); architecture-reviewer: **CLEAN** |

## What the fork already had

- Intent Layer (lab): `server/src/modules/intent/`, the Intent card on the
  Overview tab, `usePrIntent`. Not changed by this work.
- Smart Diff: only the `SmartDiff` contract with a three-value role enum
  (both `brief.ts` copies identical), the `SmartDiffResponse` alias and unused
  `smartDiff` message keys. No classifier, route, hook or UI.
- Reused as is: `parsePatch`, `keysForLine`, `lineKey`, the
  `partitionThreads` algorithm, `AUTO_EXPAND_MAX_LINES`, `FindingCard`,
  `usePrReviews`, `useFindingAction`, `latestFindingsPerAgent`, the `SEV`
  tokens.

## Decisions

### Runs and reviews: which findings Smart Diff shows

One "Run review" with N agents creates N `agent_runs` rows and, as each agent
finishes, one `reviews` row each (`reviews.run_id → agent_runs.id`). Nothing
groups the rows of one launch: there is no launch id, and `multi_agent_runs`
is never written.

**Decision (user, 2026-11-29):** Smart Diff shows the findings of **each
agent's latest review** of kind `review`. This is the rule the PR list's
FINDINGS column already uses (`pickLatestReviewPerAgent`,
`server/src/modules/pulls/domain.ts`), so the numbers in the diff match the
list; a re-run of an agent replaces its earlier findings, and a "run all"
launch is exactly "all agents of the last launch".

Rejected: grouping runs by a time window (a heuristic, and an agent missing
from the last launch would vanish from the diff); storing a launch id (a
migration and a change to the review run flow — out of scope).

### Other decisions

- The server code is its own module, `server/src/modules/smart-diff/`
  (`server/AGENTS.md`: a milestone feature is a new module and does not edit
  others). `classifyFile` is exported from the module's `index.ts` for the
  L08 prompt filter.
- The patterns are the homework's starting list, unchanged, with `.gitignore`
  semantics: no slash = basename at any depth, `dir/**` = anchored at the repo
  root, `**/dir/**` = a directory segment anywhere. `package.json` is therefore
  `core`.
- Counters, dots and cards all derive from the loaded reviews, so a counter
  always equals what is shown under it; the route's response supplies only
  each file's role.
- `FindingCard` reaches the shared diff viewer as a render slot from
  `DiffTab`: `src/components` may not import `src/app`
  (`pnpm deps:validate`), and moving the card would change the Agent runs tab.
- Five group headers are always shown; an empty group reads "0 files".
- One toggle hides GitHub comments and finding cards; it starts shown when the
  PR has findings, otherwise hidden as before.

## TDD evidence for the classifier

The table "path → role" was written first, by the `implementer` in a run
limited to S1–S2, with no `server/src/modules/smart-diff/` directory in the
tree. The main session then ran it (2026-11-29 15:27):

```
$ cd server && pnpm exec vitest run smart-diff-domain
 FAIL  test/smart-diff-domain.test.ts [ test/smart-diff-domain.test.ts ]
Error: Failed to load url ../src/modules/smart-diff/domain.js … Does the file exist?
 Test Files  1 failed (1)
      Tests  no tests
```

The implementation (S3) was written in a second run and may not edit the
table. The three disputed rows from the homework are in it:
`__tests__/__snapshots__/x.snap` → boilerplate,
`.claude/skills/security/SKILL.md` → wiring, `e2e/README.md` → tests.

## What the design check changed

Before the planner's plan was final, a read-only design check compared the
design with `server/.dependency-cruiser.cjs`, `client/.dependency-cruiser.cjs`
and the code. What it changed:

- **Anchor rule.** Grounding keeps a finding whose `start_line..end_line`
  range merely intersects a hunk (`reviewer-core/src/grounding.ts`,
  `rangeIntersects`), so anchoring on `start_line` alone would have sent many
  grounded findings to the end-of-file block. A finding now attaches to
  `RIGHT:start_line` when that line is rendered, otherwise to the first
  rendered new-side line of its range, otherwise to the end-of-file block.
- **Translations stay out of the shared viewer.** `DiffViewer` has a second
  consumer (the skill version diff modal), so `DiffTab` passes translated
  text in the findings prop instead of the viewer reading `prReview`.
- **No severity rank in the viewer.** It would have copied a constant that
  `src/components` may not import; findings arrive most severe first instead.
- **The "latest review per agent" selector is the module's own function.**
  `domain-is-pure` forbids a domain file from importing another module.
- **An empty group does not mount the viewer** (it would print "No changed
  files."), and the group order comes from the route's response.
- Five more rows in the classifier table for root-level and look-alike paths
  (`test/a.ts`, `src/test`, `src/latest/a.ts`, `packages/x/dist/a.js`,
  `a.test.ts`).

## What the reviewers found

### plan-verifier — verdict GAPS

48 rows checked against the plan and both specs; it re-ran every command it
is allowed to run and reproduced the implementers' numbers.

- **Met:** all six P1 criteria; the P2 criteria it could check; every step
  S1–S18; the table in the test equals the plan's S2 list row for row
  (47 rows); no out-of-scope file changed (Agent runs tab, Intent Layer,
  `vendor/ui`, the `pulls` / `reviews` / `intent` modules, migrations).
- **Gap #26:** the plan's S4 asks for a selector test "accepted/dismissed
  findings are not filtered"; the behaviour was right but no test asserted it.
  → fixed in stage 5.
- **Could not verify (not allowed to that agent):** the Docker-backed
  `smart-diff.it` test, the manual check in the browser, the red run of S2
  (the module exists by then). The main session did all three: `smart-diff.it`
  3/3, the browser checks below, and the red run recorded above.
- **Not a defect:** S19 (sticky group header) is not built; the plan allows
  skipping it when the offset needs measuring, which it does.

### architecture-reviewer — verdict WARNINGS (0 critical, 1 warning)

Both `deps:validate` runs, the contract `diff -r`, the migration checks and
the "what the checker cannot see" greps of both architecture skills were clean.

- **Warning:** `FileCard.tsx` filtered the findings of a file in the component
  body; a filter over API data belongs in `helpers.ts` with a test case.
  → fixed in stage 5 (`findingsForFile`).
- **Dismissed by the reviewer, with reasons:** the copied "latest review per
  agent" rule (nothing importable exists and the shapes differ); the service
  construction at the top of `routes.ts` (wiring, not a query); the import of
  `latestFindingsPerAgent` from the parent route folder (allowed).

### main session — browser check and code reading

- The file-header dot rendered at the far right, after the `+N −M` stat, not
  next to the path as the task asks. → fixed in stage 5.
- `bucketByRole` dropped a file when the response had no group for its role.
  The server always returns five groups, so it could not happen today, but a
  file must never vanish. → fixed in stage 5.

## Deviations from the plan

- The server README has no route table, so the route is documented in a
  "Smart Diff (M3)" section and in the mermaid module map instead.
- `findingsInFiles` takes `FindingRecord[]` only; `DiffTab` unwraps
  `latestFindingsPerAgent` itself.
- The group button carries its hint as a `title`, so its accessible name stays
  the visible "Core … N files".
- `useRefreshOnRunsSettle(running, refresh)` takes the flag the page already
  has, not a `prId`.
- Component tests use `fireEvent` (`@testing-library/user-event` is not a
  dependency of the client).
- S19, sticky group header: skipped. The PR header above it is sticky with a
  height that changes when the title wraps, so a correct `top` needs measuring.

### A lesson from stage 5

The first pass of the "dot next to the path" fix added the right flex styles
but left the dot element after the `+N −M` stat. Every test passed — jsdom has
no layout — and only a measurement in the browser showed it (path ends at
x=689, dot at x=1323). After the second pass: dot at x=699, stat right-aligned.
Recorded in `client/INSIGHTS.md`.

## Verification

Run by the main session on the final tree (2026-11-29 15:41), not copied from
the agents' reports.

| Where | Command | Result | Baseline on `main` |
|---|---|---|---|
| repo | `diff -r server/src/vendor/shared client/src/vendor/shared` | identical | identical |
| server | `pnpm typecheck` | clean | clean |
| server | `pnpm deps:validate` | no violations (196 modules, 582 dependencies) | no violations (190 / 566) |
| server | `pnpm exec vitest run --exclude '**/*.it.test.ts'` | 45 files, 365 tests pass | 43 files, 307 tests |
| server | `pnpm exec vitest run smart-diff.it` | 1 file, 3 tests pass (own Postgres container) | — |
| reviewer-core | `npm test` · `npm run typecheck` | 5 files, 44 tests pass · clean | — |
| client | `pnpm typecheck` | clean | clean |
| client | `pnpm deps:validate` | no violations (462 modules, 1392 dependencies) | no violations (447 / 1340) |
| client | `pnpm lint` | 0 errors, 46 warnings | 0 errors, 46 warnings |
| client | `pnpm test` | 58 files, 257 tests pass | 56 files, 232 tests |

The whole server integration lane (`pnpm exec vitest run .it.test`) was run
by the server implementer: 15 files, 70 tests pass.

**The route on the running dev API.** `GET /pulls/:id/smart-diff` answered
200 with five groups and `finding_lines` `[24]` and `[20]` for a reviewed PR,
404 `not_found` for an unknown id, 422 `validation_error` for a malformed id,
in 34 ms. It cannot call a model: the service has two read ports and nothing
else, and the integration test asserts zero LLM calls.

**In the browser, on the dev stack, four real PRs.**

- Five group headers in the order Core, Tests, Wiring, Docs, Boilerplate, each
  with its file count; an empty group reads "0 files" and is inert.
- Docs and Boilerplate start collapsed; both `pnpm-lock.yaml` files of a
  233-file PR are in Boilerplate.
- The group header shows the number of files with findings, the file header a
  dot right after the path, the line a coloured bar and the word (blocker,
  warning, suggestion), and under it the finding card with Accept / Dismiss.
- A finding with a line range (14–22) is anchored on line 14; three findings
  on one line render as three cards.
- "Hide findings" removes the cards and keeps bars, labels and dots.
- "Original order" shows the flat GitHub order, findings included, and sends
  no request; "Smart order" brings the groups back.
- No console errors.

**Not done locally.**

- `pnpm build` in `client/` and `./scripts/e2e.sh`: the dev server was
  running and shares `client/.next` with both. CI runs them; the edited flow
  `05-pr-diff` parses and its two new waits are in place.
- Accept / Dismiss were not clicked on real findings: the action cannot be
  undone in the UI. A component test covers the `POST /findings/:id/accept`.
- The end-of-file block has no real example in the dev database (every stored
  file with a finding has a patch), so it is covered by a render test and by
  the e2e wait on the seeded PR.

**Known limits.** After a push, the findings of the previous head can sit on
shifted lines (a review stores no head sha). Switching the order or collapsing
a group resets which files are open and drops an unsent comment draft. On a
long-lived dev database the seeded PR #482 shows no findings here, because
later runs of the same agents found nothing and replaced the seeded ones.
