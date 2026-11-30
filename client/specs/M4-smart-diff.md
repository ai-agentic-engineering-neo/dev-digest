# M4 — Smart Diff

Status: draft

## Goal

On the PR page, the **Files changed** tab lists files in GitHub order and agent
findings are only visible on the Agent runs tab. Smart Diff groups the files by
role so the change itself comes first, and shows review results inside the
diff: which groups and files have findings, and each finding right under the
line it is about.

## Scope

- `DiffTab` (`src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`):
  Smart order / Original order toggle, role groups (`_components/SmartDiffGroup`),
  the "review not run yet" empty state, finding comments wired to the route's
  `FindingCard` and `useFindingAction()`.
- `src/components/diff-viewer/`: an optional `findings` API next to `commenting`
  (file severity dot, finding comments under lines, severity stripe and label,
  off-patch block). Without it the viewer behaves exactly as before.
- Data: `src/lib/hooks/smart-diff.ts` (`useSmartDiff`, `smartDiffKeys`); the
  reviews hooks invalidate smart-diff together with `["reviews", prId]`.
- Server side: [server/specs/M4-smart-diff.md](../../server/specs/M4-smart-diff.md).

## Contracts

- API: `GET /pulls/:id/smart-diff` → `SmartDiffResponse`; `GET /pulls/:id/reviews`
  → `ReviewRecord[]` (findings of all reviews, all runs of all agents).
- Types (type-only imports): `SmartDiff`, `SmartDiffRole`, `FindingRecord`,
  `Severity`, `PrDetail`, `PrFile` from `@devdigest/shared`. The role order is
  mirrored at runtime in `src/lib/smart-diff.ts`.
- UI route: `/repos/:repoId/pulls/:number?tab=diff` (unchanged).
- i18n: `prReview.smartDiff.*`, `prReview.diffTab.*`, `shell.diffViewer.*`.

## Behaviour

- **Smart order** (default): five group headers in the order Core → Tests →
  Wiring → Docs → Boilerplate. Each shows the role label and "N files"; when the
  PR has reviews, a dot and a number before "N files" (the number of files in
  the group with at least one non-dismissed finding; the dot has the group's
  highest severity, muted at 0). Docs and Boilerplate start collapsed; files in
  open groups follow `AUTO_EXPAND_MAX_LINES`. Group headers are sticky below the
  PR header. A file the smart-diff response doesn't list goes into Core.
- **Original order**: the flat GitHub-ordered list, as before Smart Diff, with
  no group headers. Finding markers and comments still apply.
- **File card**: a dot (no number) before the path, coloured by the file's
  highest non-dismissed severity, separate from the GitHub comment counter.
- **Finding comment**: under the code line `RIGHT:${start_line}`, the Agent-runs
  `FindingCard` (severity, title, rationale, suggestion, Accept/Dismiss), expanded
  by default; clicking its header collapses it to one line. The line gets a left
  stripe and a right-hand label: CRITICAL → "blocker", WARNING → "warning",
  SUGGESTION → "suggestion", with colours from the `SEV` tokens (`crit`, `warn`,
  `sugg`). Findings whose start line is not in the patch go in a block at the end
  of the file. Dismissed findings render muted and don't count.
- **Show/Hide comments** (existing toggle, starts hidden) hides GitHub threads
  and finding comments alike; dots, counters, stripes and labels stay visible.
- **No reviews**: "Review not run yet" replaces the counters.
- **Live update**: after a run finishes, counters, dots and comments update
  without a page reload.

## Acceptance criteria

P1
- [ ] Five group headers render in order, each with its label and file count.
- [ ] A lock file is listed in the Boilerplate group.
- [ ] Docs and Boilerplate are collapsed when the tab opens; the other groups are open.
- [ ] After Run review, each group header shows the number of files with findings (files, not findings).
- [ ] A file with findings shows a severity dot next to its path.
- [ ] A finding comment (severity, title, rationale) renders under the line `RIGHT:${start_line}`.
- [ ] The Original order toggle restores the flat GitHub order.

P2
- [ ] The classifier patterns and order live in one server constants file with a table test (see the server spec).
- [ ] The route is contract-valid and the role enum is extended in both shared copies.
- [ ] Viewing Smart Diff triggers no model call.
- [ ] A line with a finding has a severity stripe and the blocker/warning/suggestion label.
- [ ] Accept/Dismiss on a finding comment work and update its state and the counters.
- [ ] Findings outside the patch render in an end-of-file block.
- [ ] The Show/Hide comments toggle hides finding comments too.

P3
- [ ] Group headers stay visible (sticky) while scrolling their files.
- [ ] A finding comment collapses to one line.
- [ ] "Review not run yet" replaces the counters when the PR has no reviews.
- [ ] Counters and dots update after a review run without a page reload.

## Out of scope

- Real split suggestions and `pseudocode_summary`.
- Any change to the Agent runs tab, `FindingCard`, `FindingsPanel` or `reviewer-core`.
- Persisting the order toggle in the URL.
