# M3 — Smart Diff (client)

**Status:** implemented in branch `feat/hw3-smart-diff`, not merged. Checked in a browser on an
isolated stack without keys; GitHub comments together with findings, and the refresh after a real
Run review, were not checked in a browser (covered by tests) · server side:
`server/specs/m3-smart-diff.md`

How the tab works today, with code links:
[`../docs/pr-page-data-flow.md`](../docs/pr-page-data-flow.md#files-changed-smart-diff).

## Goal
On Files changed the reader sees the PR grouped by role, most important first, and sees the review
result on the diff itself.

## Scope
In: grouped and original order, group headers, finding cards and markers inside the diff viewer,
one visibility button for findings and GitHub comments, loading / error / no-review states, refresh
after runs and finding actions, strings, theme colours, tests, an e2e flow.

Out:
- Per-file summaries and a large-PR banner (they need a model call or a real split suggestion).
- Changes to the `SmartDiff` contract.

## Contract
| Route | Response | Client use |
|---|---|---|
| `GET /pulls/:id/smart-diff` | `SmartDiff` | group membership and order only |
| `GET /pulls/:id/reviews` | `ReviewRecord[]` | finding cards, markers, dots, counters |

The client reads neither `finding_lines` nor `split_suggestion`. It applies the server's
"latest review" rule to the review records (see the server spec).

## Design

### Order and groups
- Smart order is the default; Original order lists the files as `GET /pulls/:id` returns them,
  without groups. The switch sits on the right, neutral style.
- Five groups: Core, Tests, Wiring, Docs, Boilerplate. Docs and Boilerplate start collapsed. A
  group with no files is shown with "0 files".
- Header: chevron, coloured square, name, one-line explanation, then on the right a red "● N"
  (files with at least one finding that is not dismissed) before "N files".
- The header is sticky right under the PR header, whatever that header's height is.
- Opened and collapsed groups survive an order switch.
- A PR file that the grouping response does not list goes to Core.

| Group | Explanation | Square |
|---|---|---|
| Core | The substance of the change — review closely | `--accent` |
| Tests | Test files and fixtures | `--role-tests` |
| Wiring | Hooks the core into the app | `--warn` |
| Docs | Documentation and licensing | `--role-docs` |
| Boilerplate | Generated / mechanical — skim | `--info` |

### Findings in the diff
- A finding card appears under the line `RIGHT:start_line`; the line gets a coloured left bar and
  the label blocker, warning or suggestion.
- Findings whose line is not in the patch, or whose file has no patch, go under "Findings outside
  this diff" at the end of the file.
- A file with a finding that is not dismissed has a red dot next to its path.
- Accept and Dismiss work from the card.

### Visibility button
| State | Cards | GitHub comments | Label |
|---|---|---|---|
| Not clicked, the PR has GitHub comments | shown | hidden | Show comments (N) |
| Not clicked, no GitHub comments | shown | hidden (none exist) | Hide comments (N) |
| After "Show comments" | shown | shown | Hide comments (N) |
| After "Hide comments" | hidden | hidden | Show comments (N) |

- N = all GitHub comments of the PR plus the findings of the latest reviews on files of the PR,
  dismissed ones included, because their cards stay in the diff. Findings on files outside the PR
  are drawn nowhere and are not counted.
- With N = 0 there is no button.
- Line markers and file dots stay when cards are hidden.
- Posting a comment shows everything.

### States
| State | What is shown |
|---|---|
| Smart order, grouping not read yet (also while Retry runs after a failed first read) | skeleton, no file list |
| Grouping failed and there are no groups to show | "Couldn't group the files — showing the original order.", Retry, flat list |
| A later re-read of the same file set fails | the groups already on screen stay |
| The file set changed | the previous groups stay while the new grouping is read (Retry included); if the read fails, they are dropped and the error note shows |
| Reviews loaded, none of `kind = 'review'` | "No review has been run yet." (no zero counters) |

### Refresh
The grouping is read again when the set of file paths changes, after a run finishes (on any tab of
the PR page) and after Accept or Dismiss.

### Strings
`messages/en/prReview.json` → `smartDiff` holds the group names, explanations and tab controls.
The labels drawn by the diff viewer (severity, dot, "Findings outside this diff") are in
`messages/en/shell.json` → `diffViewer`, as the rest of that component's strings.

Unused keys in `smartDiff`, kept on purpose: `largeTitle`, `largeBody` (large-PR banner),
`findingLines`, `groupedByRole`. `client/CLAUDE.md` treats strings for later features as not dead
code.

## Deferred
- Keeping the open state of file cards and a comment draft across an order switch or a group
  collapse: it needs a controlled `FileCard` in the shared diff viewer. Only the groups keep
  their state.
- A severity "pill" on the marked line, as in the mockup.

## Acceptance
Tests (vitest):
- `DiffTab/DiffTab.test.tsx`, `DiffTab/helpers.test.ts`, `DiffTab/_components/SmartGroup/SmartGroup.test.tsx`
  and `PrDetailHeader/PrDetailHeader.test.tsx` under
  `src/app/repos/[repoId]/pulls/[number]/_components/`;
- `src/app/repos/[repoId]/pulls/[number]/page.test.tsx` (refresh after a run);
- `src/lib/hooks/reviews.test.tsx` (run settling, invalidations);
- `src/components/diff-viewer/findings.test.tsx`.

Browser flow `e2e/specs/08-smart-diff.flow.json`, read-only on seeded PR #482 with no GitHub
token and no model keys:
1. Open the PR, then Files changed.
2. Core holds the four seeded files and shows its explanation; Boilerplate is listed.
3. Both findings of the seeded review (which has no agent) are visible, under "Findings outside
   this diff" because the seeded files have no patch.
4. "Hide comments (2)" hides them and becomes "Show comments (2)".
5. Original order removes the groups; Smart order brings them back, with the cards still hidden.

Sticky headers are not testable in jsdom or covered by the flow: check them in a browser.
