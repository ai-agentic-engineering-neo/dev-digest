# M2 — Conventions extractor (client)

API side: [`server/specs/M2-conventions.md`](../../server/specs/M2-conventions.md).

## Goal
A Skills Lab page where the user runs an extraction on the active repo, reviews the
conventions found (each with its evidence), accepts / rejects / edits them, and turns the
accepted ones into a skill.

## Scope / Non-goals
**In scope**
- Route `/repos/[repoId]/conventions` (sidebar: Skills Lab › Conventions) →
  `_components/ConventionsView/` with `ConventionCard` and `CreateSkillModal`.
- Hooks `src/lib/hooks/conventions.ts` (list, extract, optimistic edit / accept / accept-all).
- Card: rule (editable inline), evidence path (a link to the file on GitHub at the repo's
  default branch, new tab; plain text while the repo is unknown) + verbatim snippet (copy), confidence bar
  (green ≥ 80 %, amber below), an Accept toggle (click again to unaccept) and Reject,
  which discards the candidate (a Re-scan may propose it again).
- Toolbar: Accept all / Deselect all, "N of M accepted", Create skill (disabled at 0).
- Modal "Create skill from conventions": prefilled from the accepted candidates
  (`<repo>-conventions`, type `convention`, one `##` section per rule with its evidence),
  every field editable; saves with `useCreateSkill` (`source: 'extracted'`).
- `BodyEditor` moved to `src/components/skill-body-editor/` (now shared with the Config tab);
  `validateForm` / `SkillFormState` moved to `src/lib/skills.ts`.

**Non-goals**
- Line ranges in the evidence path and a "last scan" time (not stored server-side).
- Linking the new skill to an agent from this page: that stays in the agent's Skills tab.

## Acceptance criteria
- Empty state offers Run extraction; Re-scan shows "Scanning…" while pending; failures toast.
- The modal only contains accepted candidates; a taken name shows an inline error (409).
- Tests: `ConventionsView`, `ConventionCard`, `CreateSkillModal` (+ `helpers.test.ts`);
  e2e `e2e/specs/09-conventions.flow.json` covers the sidebar route and the empty state.
