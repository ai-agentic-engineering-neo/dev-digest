# Skill card: version badge and confirm modal

Status: implemented
Date: 2026-11-29

Client-only. `Skill.version` is already in `@devdigest/shared` and the list DTO; no server or contract change.

## Size & risk
Medium (new reusable component, i18n keys, ~3 files). No contract, hooks or routing change.

## Problem
- The skill card does not show which version of a skill an agent would get.
- Delete uses `window.confirm`, which is unstyled and untestable in the app's look; there is no confirm component (only the generic `Modal`).

## Design
- `SkillCard` metaRow: `Badge mono` with `v{version}` after the type badge, wrapped in a span with `title`/`aria-label` "Version {version}" (`card.version`, `card.versionLabel`).
- New `src/components/ConfirmDialog/` built on `@devdigest/ui` `Modal` (not edited): props `title`, `message`, `confirmLabel`, `cancelLabel`, `destructive`, `pending`, `onConfirm`, `onCancel`. Cancel and Confirm in the footer (Confirm uses the existing `danger`-kind Button when `destructive`), Esc and backdrop cancel, Cancel focused on mount, actions disabled while `pending`.
- `SkillCard` keeps local `confirmOpen`; body reuses `card.deleteConfirm` (agent count); new keys `card.deleteTitle`, `card.deleteAction`, `card.cancel`. The delete mutation runs on confirm; the dialog shows pending and closes on success.

## Out of scope
Other `window.confirm` sites (VersionsTab, AgentCard, pulls page, ReviewRunAccordion, useShellContext) can adopt `ConfirmDialog` later.

## Tests
`ConfirmDialog.test.tsx`; `SkillCard.test.tsx` updated (v5 badge; dialog with "3 agents"; Cancel does not delete; Confirm deletes).
