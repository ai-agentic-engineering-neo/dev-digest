# Agent runs tab

What the "Agent runs" tab on the PR page must do. In code it's `FindingsTab`, with `?tab=findings`.

## Severity filter

Each open review run shows one pill per severity above its findings, such as "3 WARNING".

- Clicking a pill shows only that severity. Clicking it again shows everything.
- Only one pill can be active, and it's filled with its severity color.
- Each run has its own filter.
- The number is the run's total. Other filters don't change it, and dismissed findings count, because their cards stay in the list.
- A severity with no findings has no pill.
- Filtering never sends a request.

"Hide low confidence" hides findings below 65% confidence. It works together with the severity filter. If nothing is left, the list says "No findings match" and the pills stay visible.

Findings are sorted by severity, the most severe first.

## Timeline

Runs and commits in one list, newest first. The badge shows the result of a run:

| Badge | When |
|---|---|
| running, error, cancelled | the run is active, failed or was cancelled |
| rejected | finished with at least one blocker |
| reviewed | finished with findings but no blockers |
| approved | finished with no findings |

- A finished run shows its number of findings per severity. Clicking them opens a list of the findings.
- If the run found nothing, or its review was deleted, it shows plain text instead, such as "3 finding(s)".
- Clicking the agent's name opens that run's review below and scrolls to it.

## Findings popover

The same popover is used on the PR list.

- It opens on click, and closes on a second click, a click outside, Escape, scrolling or resizing.
- Opening it never sends a request, and never opens the PR behind it.

## Two blocker numbers

They can differ, and that's correct:

- **Review run header:** CRITICAL findings that haven't been dismissed. It changes when you dismiss one.
- **Timeline:** findings at or above the agent's `ci_fail_on` level, counted when the run finished. It never changes.

## Deleting

- The trash icon in the Timeline deletes the run and its review.
- The trash icon on a review deletes only the review. The run stays in the Timeline.

## Keyboard

`j` and `k` move between findings, `a` accepts and `d` dismisses. Changing a filter moves the focus back to the first finding.

## Known problems

- **Shortcuts act on every open review run at once.** With two runs open, `a` accepts a finding in each.
- **The trace panel isn't live.** For an active run it shows "completed" and "No trace available yet", because `page.tsx` doesn't pass `running` to `RunTraceDrawer`.

## Code and tests

- In `src/app/repos/[repoId]/pulls/[number]/_components/`: `FindingsTab`, `FindingsPanel` (with `SeverityFilter`), `RunHistory`, `ReviewRunAccordion`
- The popover: `src/components/findings-summary/`
- Tests are next to the components
