# M2 — Conventions Extractor (client)

**Status:** draft · branch `feat/m2-conventions-extractor` · server side: `server/specs/m2-conventions.md`

## Goal
A repo page where the user runs the extraction, reads each convention with its code evidence, accepts,
rejects or edits it, and creates a skill from the accepted ones.

## Scope
In: route `/repos/[repoId]/conventions`, nav item, hooks, card, skill modal, strings, tests.
Out: several skills from one selection (P3.1), «Deselect all» and a Type field in the modal (mockup only).

## Decisions
- Reference screenshots (`06`–`12`) win over the mockups (`01`–`02`). Open them before building UI.
- The Enabled switch in the modal is **off** by default.
- Re-scan replaces pending conventions, including edited ones.

## Contract
Types come from `@devdigest/shared` with `import type` only; the full definitions, routes and error codes are
in `server/specs/m2-conventions.md` (frozen before parallel work).

| Route | Response |
|---|---|
| `GET /repos/:id/conventions` | `ConventionList` |
| `POST /repos/:id/conventions/extract` | `ConventionExtractResult` |
| `PATCH /repos/:id/conventions/:conventionId` | `ConventionCandidate` |
| `GET /repos/:id/conventions/skill-preview` | `ConventionSkillDraft` |
| `POST /repos/:id/conventions/skill` (`CreateConventionSkillInput`) | 201 `CreatedConventionSkill` |

Error codes with their own text: `repo_not_cloned`, `conventions_no_samples`, `conventions_none_verified`,
`conventions_extraction_failed`, `conventions_none_accepted`, `convention_not_found`, `config_error`,
`skill_name_taken`.

## Design
- **Nav** (`vendor/ui/nav.ts`): `conventions` in SKILLS LAB, icon `ListChecks`, `/repos/:repoId/conventions`,
  `g c`, plus a `SHORTCUTS` row. `activeKeyFor` and `shell.json` are ready.
- **Hooks** `lib/hooks/conventions.ts` (imported from the file, not the barrel): list, extract, update
  (optimistic), skill preview (not cached between openings), create skill (invalidates `skillKeys.list`).
- **Route**: thin `page.tsx`; `_components/ConventionsView/`, `ConventionCard/`, `CreateSkillModal/`, each with
  a `*.test.tsx`; `helpers.ts` next to the route.
- **Breadcrumb**: Skills Lab › Conventions (`crumbLab`, `crumbConventions` exist).
- **States**: skeleton; load error with retry; `RepoNotFound`; empty with «Run extraction» (`06`);
  «Scanning…» with the button disabled; extraction error by `error.code`, the old list stays.
- **Header**: «Conventions in owner/name», «Detected from N sample files · last scan X ago»,
  «N of M accepted», Re-scan, Create skill (disabled when 0 accepted).
- **Card** (`07`, `08`): rule, category tag, `path:lines` linking to
  `githubBlobUrl(full_name, evidence_sha ?? default_branch, …)` with a copy button, snippet, blue
  «N% confidence» bar, Accept / Reject; clicking the active one returns to pending; accepted: green border and
  badge; rejected: dimmed and badge. Use `borderWidth` / `borderStyle` / `borderColor` only.
- **Edit rule** (not drawn): pencil icon → `Textarea` with Save / Cancel; Esc cancels with
  `preventDefault()`; an empty text is not saved.
- **Modal** (`09`): subtitle «Merged from N accepted conventions in owner/name. Everything below is editable
  before you save.»; Name* with the slug hint, Description*, Enabled (off) with its hint, skill body editor with
  token count, Cancel / Create skill; `skill_name_taken` inline under Name; on success a toast and
  `/skills/:id`.
- **Editor reuse**: routes may not import each other, so move `SkillBodyEditor` to
  `components/skill-body-editor/` and `skill-limits.ts` (with its test) to `lib/`, and update the importers
  in `app/skills/**`. The editor keeps its strings in the `skills` namespace. If time is short, use a plain
  `Textarea` with a character counter and move nothing.
- **Strings**: all in `messages/en/conventions.json`; replace the old unused keys.

## Acceptance
`pnpm typecheck` and `pnpm test` green, then in the browser on `pmndrs/zustand`:

| Criterion | Check |
|---|---|
| US1, US2, P1.1 | run extraction, every card shows evidence |
| US3, P1.2 | accept and reject |
| US4, P2.4 | edit a rule, accept it, reload: the text stays |
| US5, US6, R3 | modal opens with `repo-conventions`; name, description and body edits reach the skill |
| US7 | Cancel creates nothing |
| D1–D6 | match the screenshots |
| P2.1b | evidence link opens the file on GitHub |
| P3.4 | empty state; clear error on `acme/payments-api` |
| P3.5 | no UI strings inside components |
