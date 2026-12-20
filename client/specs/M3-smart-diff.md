# M3 — Smart Diff (client)

Status: built

## Problem

The PR page's **Files changed** tab is a flat list in GitHub's order: the core
change sits among lock files, tests and config, and the agents' findings are
visible only on the Agent runs tab, never next to the code they cite.

## Goals

- Files changed groups files by role in the order core → tests → wiring → docs →
  boilerplate, with a "Smart order / Original order" toggle.
- The findings of each agent's latest review are shown inside the diff: a counter
  per group, a dot per file, a coloured bar and severity label on the line, and
  the existing `FindingCard` under it with working Accept / Dismiss.
- No model call: the page reads `GET /pulls/:id/smart-diff` (roles) and the
  already-cached `GET /pulls/:id/reviews` (findings).

## Non-goals

- Any change to the Agent runs tab (`FindingsTab`, `FindingsPanel`,
  `FindingCard`, `ReviewRunAccordion`) or the Intent card
  (`IntentCard/**`, `lib/hooks/intent.ts`); any change to `src/vendor/ui/**`.
- `pseudocode_summary`, a split suggestion banner, a launch id.
- Placing findings correctly after a push (see Open questions).

## Behaviour

**Data.** `DiffTab` owns the data: `usePrReviews(prId)` (already cached by the
page), `useSmartDiff(prId, headSha)` and `useFindingAction()`. Every indicator
and every card is derived from the reviews query through
`latestFindingsPerAgent` (each agent's latest `review`-kind review, most severe
first), filtered to findings whose `file` is one of the PR's files — so a counter
always equals what is shown (`INSIGHTS.md` Key Fact 2026-11-22). Accepted and
dismissed findings count and mark their line, as on the server. The smart-diff
response supplies only each file's role and the group order.

*Decision (user, 2026-11-29):* "findings of the last run" = each agent's latest
review of kind `review`; the data model has no launch entity (one "Run review"
with N agents = N `agent_runs` + N `reviews` rows). Same rule as the server's
`pickLatestReviewPerAgent` and the smart-diff module's own selector.

**Smart order** (default). Groups come in the order of the response's `groups`
(core, tests, wiring, docs, boilerplate). Files are bucketed by walking the PR
detail's `files` in their given (GitHub) order and looking up each file's role
in the response; a file missing from the response falls back to `core`. All
five group headers always render. An empty group shows "0 files", is inert and
mounts no `DiffViewer` (which would print "No changed files.").

**Original order.** Today's flat list. The toggle is local state and sends no
request. Findings appear in both orders.

**Group header.** Chevron, role label, then on the right a dot with the number
of files in the group that have at least one finding (hidden when zero), then
"N files". Default open: core, tests, wiring; docs and boilerplate open only
when they contain a finding. A user click overrides the default. A collapsed
group does not mount its files. Inside a group each file keeps the existing
`AUTO_EXPAND_MAX_LINES` rule (a large file with findings stays collapsed; its
dot is the signal).

**File header.** A dot without a number next to the path when the file has a
finding (placed on a line or not), separate from the GitHub comment counter.
Colour = the severity of the file's first finding (findings arrive most severe
first) from `SEV`; accessible label from messages.

**Code line.** A finding is anchored, in this order: to `RIGHT:start_line` when
that new-side line is rendered; otherwise to the first rendered new-side line in
`start_line..end_line` (grounding keeps a finding whose range merely intersects
a hunk, `reviewer-core/src/grounding.ts:55`); otherwise it goes to the
end-of-file block. An anchored line gets a coloured left bar (inset shadow or
per-side longhands — never `borderColor` next to `borderLeftColor`,
`INSIGHTS.md` 2026-11-22) and a right-side label with the `SEV` icon and a word:
CRITICAL → "blocker", WARNING → "warning", SUGGESTION → "suggestion". With
several findings the first (most severe) drives bar and label. Under the row,
one `FindingCard` per finding, most severe first, expanded (severity, title,
rationale visible), with Accept / Dismiss calling
`useFindingAction().mutate({ findingId, action, prId })`, plus `repoFullName`
and `headSha` for the file link.

**End-of-file block.** Findings that could not be anchored — including every
finding of a file with `patch: null` — are listed after the file's lines under a
title from messages ("N findings outside the diff").

**Visibility toggle.** One toggle for GitHub comments and findings:
shown = `userChoice ?? (PR has findings)`. A PR with findings shows them by
default; a PR without findings keeps today's default (hidden). Posting a comment
still reveals. Hidden hides comment threads, finding cards and the end-of-file
block; bars, labels and dots stay. The button appears when there are comments or
findings; label and count from messages (comments only / findings only / both).

**States.** While the smart-diff query loads: a placeholder in place of the
groups. On its error: the flat list, with the order toggle disabled. Before the
first review: groups and "N files" render, no dots or counters.

**Strings.** All new text under `prReview.smartDiff.*` (reusing `coreLabel`,
`wiringLabel`, `boilerplateLabel`, `filesCount`, `groupedByRole`); the
hardcoded "Hide comments" / "Show comments" and "Files changed · N files" in
`DiffTab` move to messages. The shared viewer (`src/components/diff-viewer/`)
gets no `prReview` text: `DiffTab` passes already-translated strings in the
findings prop, so `VersionDiffModal` and `smoke.test.tsx` (only `shell`) are
unaffected.

## Changes

- Routes: `src/app/repos/[repoId]/pulls/[number]/page.tsx` passes `repoFullName`
  and `headSha` to `DiffTab`.
- Components:
  - `_components/DiffTab/` — owner; new `constants.ts`, `helpers.ts`
    (+ `helpers.test.ts`), `styles.ts`, `DiffTab.test.tsx`.
  - `_components/SmartDiffGroup/` (new) — one collapsible role group.
  - `_components/DiffOrderToggle/` (new) — "Smart order / Original order"
    button group (`<button aria-pressed>`, precedent `SeverityFilter`).
  - `src/components/diff-viewer/` — optional `findings` prop on `DiffViewer` →
    `FileCard` → `CodeLine`; new `findings.ts` (types only, re-exported by
    `index.ts`); `helpers.ts` gains `lineKey` (moved from `comments.ts`),
    `partitionByKey`, `findingAnchorKey`; `partitionThreads` delegates to
    `partitionByKey`; generic `itemsForLine` in `comments.ts` replaces
    `FileCard`'s inline `threadsForLine`.
  - No `@devdigest/ui` additions.
- Hooks: `src/lib/hooks/smart-diff.ts` — `useSmartDiff(prId, headSha)` →
  `GET /pulls/:id/smart-diff`; key `queryKeys.smartDiff(prId, headSha)`; barrel.
- Strings: `messages/en/prReview.json` → `smartDiff.*`.
- Contracts: `SmartDiff`, `SmartDiffRole` (extended enum, mirrored from the
  server copy), `ReviewRecord`, `FindingRecord`, `PrFile`, `Severity`.

## Acceptance criteria

P1
- [ ] Five groups in the order core → tests → wiring → docs → boilerplate, each with its label and file count.
- [ ] A lock file is in boilerplate; docs and boilerplate are collapsed on open (when they hold no finding).
- [ ] After Run review the group header shows the number of files with findings.
- [ ] A file with findings shows the dot.
- [ ] In an expanded file the finding (severity, title, rationale) is under the right line.
- [ ] Original order restores GitHub's order.

P2
- [ ] Viewing Smart Diff makes no model call; grouping works before the first review.
- [ ] The finding line has the coloured bar and the severity label.
- [ ] Accept / Dismiss work and change the finding's state.
- [ ] A finding outside the patch is shown at the end of its file.
- [ ] Finding cards hide with the same toggle as GitHub comments.

P3
- [ ] The finding card collapses to one line (existing `FindingCard`).
- [ ] All new labels come from `prReview.json` key `smartDiff`.
- [ ] (optional) Sticky group header; empty state instead of zero counters; counters update after Run review without a reload.

## Tests

- `src/components/diff-viewer/helpers.test.ts` — `partitionByKey`,
  `findingAnchorKey` (start line rendered / first rendered line in range / none,
  incl. `patch: null`).
- `_components/DiffTab/helpers.test.ts` — bucketing (GitHub order kept, missing
  → core, empty groups, group order from the response), files-with-findings
  count, default open state, toggle label choice, findings filtered to PR files.
- `_components/DiffTab/DiffTab.test.tsx` (`renderWithProviders` + `mockApi`,
  answering comments, reviews and smart-diff explicitly) — groups and counters,
  card under the line, Original order, Accept posts, hide toggle, smart-diff
  error fallback, an accepted finding still counts.
- `src/test/smoke.test.tsx` — unchanged and still passing.
- e2e: `e2e/specs/05-pr-diff.flow.json` gains two waits ("Smart order" and the
  seeded finding title "Hardcoded Stripe secret key in commit"). No e2e spec
  file: this adds assertions to an existing flow, not a new journey (precedent:
  M1 assertions in flows 02 and 04; the e2e spec index is empty).

See [`TESTING.md`](../../TESTING.md).

## Related specs

- [server/specs/M3-smart-diff.md](../../server/specs/M3-smart-diff.md)
- [M3-intent-layer.md](M3-intent-layer.md) (not changed)

## Open questions

- After a push the latest reviews describe the old head (`ReviewRecord` has no
  sha): a card can sit on a shifted line, and a finding on a file no longer in
  the PR is not shown on this tab. Out of scope.
- Toggling the order or collapsing a group unmounts its file cards: their open
  state and an unsent comment draft are lost. Accepted for now.
