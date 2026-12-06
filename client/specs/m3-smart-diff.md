# M3 — Smart Diff (client)

**Status:** implemented in `feat/hw3-smart-diff` and `feat/hw4-mentor-feedback` · server side:
`server/specs/m3-smart-diff.md`

Flow 08 with its new steps passed in an 8/8 e2e run on a copy outside the checkout, without API
keys. The new blocks were not checked by hand in a browser.

How the tab works today, with code links:
[`../docs/pr-page-data-flow.md`](../docs/pr-page-data-flow.md#files-changed-smart-diff).

## Goal
On Files changed the reader sees the PR grouped by role, most important first, and sees the review
result on the diff itself.

## Scope
In: grouped and original order, group headers with a button that collapses or expands the group's
files, finding cards, markers and per-severity file badges inside the diff viewer, blocks for
findings that no diff line can carry, files and groups that open for open findings, one visibility
button for findings and GitHub comments, loading / error / no-review states, refresh after runs and
finding actions, strings, theme colours, tests, an e2e flow.

Out:
- Per-file summaries and a large-PR banner (they need a model call or a real split suggestion).
- Changes to the `SmartDiff` contract.
- Other elements of the course video, which were not added: icons on the code line, a findings
  overview, a "Hide findings" control, the banner and the summaries.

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
- Five groups: Core, Tests, Wiring, Docs, Boilerplate. Docs and Boilerplate start collapsed, unless
  one of their files has an open finding (one that is not dismissed; an accepted one is open). A
  group with no files is shown with "0 files".
- Header: chevron, coloured square, name, one-line explanation, then on the right a red "● N"
  (files with at least one finding that is not dismissed) before "N files", then the group files
  button (see below).
- The header is sticky right under the PR header, whatever that header's height is.
- Opened and collapsed groups survive an order switch.
- A file card starts open when the file has an open finding, whatever its size. Without one, a card
  with up to 200 changed lines starts open and a larger one collapsed. This holds in both orders.
- A group or file the reader has not set follows the current findings, also those that arrive after
  the tab was opened. What is set by a group header, a file header or the group files button wins: it
  is kept when findings arrive or change, and file states are also kept across an order switch and a
  group collapse.
- A file or group that was open only because of a finding closes again if a later review no longer
  has that finding, unless the reader or Accept/Dismiss pinned it.
- Accept or Dismiss on a card keeps its file and that file's group open from then on, unless the
  reader has already set them.
- The visibility button does not change what is open.
- All of this is reset when the tab is left.
- A PR file that the grouping response does not list goes to Core.

| Group | Explanation | Square |
|---|---|---|
| Core | The substance of the change — review closely | `--accent` |
| Tests | Test files and fixtures | `--role-tests` |
| Wiring | Hooks the core into the app | `--warn` |
| Docs | Documentation and licensing | `--role-docs` |
| Boilerplate | Generated / mechanical — skim | `--info` |

### Group files button
An icon button (chevrons up and down) in the group header, after "N files". The states of the
group's files decide what it does, whether the group is open or closed.

| Files of the group | Label | Click |
|---|---|---|
| At least one is open | Collapse all files | collapses all of them |
| All are collapsed | Expand all files | expands all of them, files over 200 lines included |
| No files | no button | |

- A click on a closed group also opens it. So a closed group whose small files were never touched
  (Docs and Boilerplate at the start) offers "Collapse all files", and one click opens it with its
  files collapsed.
- The button never closes a group, and it leaves other groups and their files alone.
- Original order has no groups, so no button.

### Findings in the diff
- A finding card appears under the line `RIGHT:start_line`; the line gets a coloured left bar and
  the label blocker, warning or suggestion.
- **Findings outside this diff (out-of-patch block).** In the open file card, after the diff lines,
  a block titled "Findings outside this diff" lists every finding of the file whose
  `RIGHT:start_line` is not drawn: the file has no patch, the line is outside the hunks, or the
  number exists only on the removed side. Dismissed findings are listed too.
- **Findings on files not in this diff.** Findings of the latest reviews whose file is not among the
  PR files are listed in a block of that title at the end of the tab, in both orders and whatever
  the state of the grouping. They have no file row, so no dot, badge or group counter.
- A file with a finding that is not dismissed has a red dot next to its path.
- The file row also has one badge (icon and number, in the severity's colour) for each severity with
  at least one finding that is not dismissed: critical, warning, suggestion, in this order. The
  badges sit on the right, before `+X −Y`, apart from the GitHub comment count. They stay when the
  file is collapsed, and the visibility button never hides them.
- Accept and Dismiss work from the card.

**Deviation from the assignment (file marker).** The assignment asks for a dot without a number on a
file with findings. The dot stays without a number, and separate per-severity badges with an icon
and a count were added next to it at the user's request, following the course video. The placement
of the dot also differs: in the course video it sits on the right and appears to follow the
severity, while here it stays red next to the path.

### Visibility button
| State | Cards | GitHub comments | Label |
|---|---|---|---|
| Not clicked, the PR has GitHub comments | shown | hidden | Show comments (N) |
| Not clicked, no GitHub comments | shown | hidden (none exist) | Hide comments (N) |
| After "Show comments" | shown | shown | Hide comments (N) |
| After "Hide comments" | hidden | hidden | Show comments (N) |

- N = all GitHub comments of the PR plus all findings of the latest reviews, those on files not in
  the PR included, and dismissed ones too, because their cards stay on the tab.
- With N = 0 there is no button.
- Line markers, file dots and severity badges stay when cards are hidden.
- Findings in the two blocks have no line marker, so when cards are hidden each block keeps its
  title and shows "1 finding hidden" or "N findings hidden" for its own findings.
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
`messages/en/prReview.json` → `smartDiff` holds the group names, explanations and tab controls,
including `collapseAll` and `expandAll`. The labels drawn by the diff viewer (severity, dot, the
badges' accessible names in `severityCount`, "Findings outside this diff", the hidden note in
`findingsOutsideDiffHidden`, and "Findings on files not in this diff" in `findingsOutsideFiles`) are
in `messages/en/shell.json` → `diffViewer`, as the rest of that component's strings.

Unused keys in `smartDiff`, kept on purpose: `largeTitle`, `largeBody` (large-PR banner),
`findingLines`, `groupedByRole`. `client/CLAUDE.md` treats strings for later features as not dead
code.

## Deferred
- Keeping a comment draft: it is still lost on an order switch, a group collapse or a file
  collapse (the group files button included), because the composer holds it inside the file card's
  body.
- A severity "pill" on the marked line, as in the mockup.

## Acceptance
Tests (vitest):
- `DiffTab/DiffTab.test.tsx`, `DiffTab/helpers.test.ts`, `DiffTab/_components/SmartGroup/SmartGroup.test.tsx`
  and `PrDetailHeader/PrDetailHeader.test.tsx` under
  `src/app/repos/[repoId]/pulls/[number]/_components/`;
- `src/app/repos/[repoId]/pulls/[number]/page.test.tsx` (refresh after a run);
- `src/lib/hooks/reviews.test.tsx` (run settling, invalidations);
- `src/components/diff-viewer/findings.test.tsx` (the out-of-patch block and its hidden note,
  `hasOpenFinding`);
- `src/components/diff-viewer/open-state.test.ts` (`opensByDefault`: size and findings);
- `src/components/diff-viewer/FileCard/FileCard.test.tsx` (default and controlled open state, a
  file over the limit with an open or a dismissed finding, severity badges: numbers, colours, order,
  dismissed findings, a file without a patch, the dot, hidden cards);
- `src/lib/severity.test.ts` (`countBySeverity`).

The group files button and the kept file state are covered in `DiffTab/DiffTab.test.tsx`
("collapse and expand the files of a group"): both directions, a file over the limit, closed and
empty groups, other groups untouched, order switches and group reopening.

Also in `DiffTab/DiffTab.test.tsx`: "files with findings open themselves" (open, accepted and
dismissed findings, a file over the limit, late findings, the reader's choice, Accept and Dismiss,
the visibility button, Original order) and "findings on files not in the PR" (both orders, hidden
note). `DiffTab/helpers.test.ts` covers `groupOpensByDefault` and `roleOfPath`.

Browser flow `e2e/specs/08-smart-diff.flow.json`, read-only on seeded PR #482 with no GitHub
token and no model keys:
1. Open the PR, then Files changed.
2. Core holds the four seeded files and shows its explanation; Boilerplate is listed.
3. Both findings of the seeded review (which has no agent) are visible, under "Findings outside
   this diff" because the seeded files have no patch.
4. All four files start open, and there is exactly one "Collapse all files" button (without
   `aria-expanded`) and no "Expand all files".
5. "Collapse all files" hides the file bodies and finding cards. Core stays open, the four paths
   stay listed, and the badges "Blocker findings: 1" and "Warning findings: 1" remain.
6. "Expand all files" opens the four files and both cards again.
7. "Hide comments (2)" hides the cards and becomes "Show comments (2)"; both out-of-patch blocks
   keep their title and show "1 finding hidden".
8. Original order removes the groups; Smart order brings them back, with the cards still hidden.
9. After "Collapse all files" once more, the files stay collapsed in Original order and back in
   Smart order.

The flow does not cover a Docs or Boilerplate file with a finding, a file over the line limit or the
block for findings on files not in the diff: the seed has none of these. Component tests cover them.

Sticky headers and the layout of the header button and the file badges are not testable in jsdom or
covered by the flow: check them in a browser.
