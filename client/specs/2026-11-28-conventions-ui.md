# Conventions UI: review candidates, create skill from accepted set

Status: implemented
Date: 2026-11-28

Contracts, routes (`GET/POST /repos/:id/conventions`, `PATCH`, bulk update),
migration and the `ConventionCandidate` shape live in the owner spec:
[server/specs/2026-11-28-conventions-extractor.md](../../server/specs/2026-11-28-conventions-extractor.md).
This spec covers only the client.

## Size & risk
Medium+ (rules in [../CLAUDE.md](../CLAUDE.md)).
- **Size:** new route/screen (`/repos/:repoId/conventions`), several new components, new hooks module.
- **Risk:** shared Zod contract consumed from `@devdigest/shared` (`ConventionCandidate`, and `CreateSkillBody`'s `source`/`evidence_files` fields); new data hooks and TanStack Query keys; routing/layout (app-shell nav); i18n message structure.
- **Explicit exception:** edits the vendored `src/vendor/ui/nav.ts`, which `client/CLAUDE.md` marks "do not touch". This is an **approved, explicit exception** for this feature, scoped to adding the one `conventions` nav entry and its `SHORTCUTS` row (see Design → Navigation). A future reader should not flag this edit as a rule violation — it was agreed with the user before this spec was written. Record it in `client/INSIGHTS.md` when the implementation lands.

## Context & problem
A team's rules (naming, error handling, module layout) usually live only in the code. The Conventions Extractor (server) drafts candidate conventions, each grounded in a real code fragment (`path:a-b` + snippet), from a repo scan. There is currently no client surface for this: no route, no hooks, and the `ConventionCandidate` contract that already exists in `@devdigest/shared` is unused. The user needs to review each candidate (accept/reject, edit the wording), then save the accepted set as one skill (`type=convention`, `source=extracted`) via a modal that reuses the existing skill form, so it shows up in Skills Lab like any other skill.

**Groundwork already in place (verified against current code):**
- `client/messages/en/conventions.json` exists, with `page.{crumbLab, crumbConventions, headingPrefix, repoFallback, subtitle, scanning, rescan, runExtraction, extractionFailed, loadError, empty.{title,body,cta}, candidateCount}` and `card.{confidence, accepted, accepting, acceptAsSkill}`. None of these collide with the new keys this spec adds (see i18n below); `crumbLab`/`crumbConventions` are reused as-is for the breadcrumb.
- `activeKeyFor` / sidebar active-item detection already matches `/conventions` style paths generically (it derives the key from the path segment, same as it does for `/skills`); no changes needed there.
- `ConventionCandidate` is already defined in `src/vendor/shared/contracts/knowledge.ts`: `{ id, rule, evidence_path, evidence_snippet, confidence, accepted }` — note `accepted` is a **boolean**, not the tri-state (accepted / rejected / pending) this UI needs, and there's no line-range field (`evidence_path` is a bare path, no `a-b` line span). This contract will need to grow a status enum and a line-range field; that change is owned by the server spec linked above — this spec assumes the client vendor copy is updated to match before/alongside implementation (see `client/CLAUDE.md`: "edit the copy the package imports and check the other").
- `feature-models.ts` / `platform.ts` already list a `conventions` feature-model entry (model used by the *server's* extraction call) — unrelated to this UI beyond confirming the feature exists.
- No existing route, hooks, or components reference `/conventions` anywhere in `src/app` or `src/lib` today.

## Goals & non-goals

Goals
- `/repos/:repoId/conventions`: run/re-run extraction, review each candidate (accept/reject/edit), see grounding evidence, and create one skill from the accepted set.
- `src/lib/hooks/conventions.ts` with query key `['conventions', repoId]` and mutations for extract/update/bulk-update.
- `CreateSkillFromConventionsModal` reusing `SkillFormFields`, submitting via the existing `useCreateSkill()`.
- Sidebar entry + `g c` shortcut under SKILLS LAB.
- i18n keys for all new card/page/modal strings.

Non-goals
- Editing a candidate's evidence (snippet/path/line-range are read-only; only the rule text is editable).
- Keeping the user on `/conventions` when they switch the active repo — the app shell always redirects to Pull Requests on repo switch today; this is existing, unchanged behaviour and is not touched here.
- Auto-linking the created skill to an agent — that stays a Skills tab action, not part of this flow.

## Design

### Navigation (`src/vendor/ui/nav.ts`, narrow exception)
Current state (verified): `NAV` has `WORKSPACE` (`pulls`) and `SKILLS LAB` (`skills`, `agents` — keys `skills`/`agents`, gKeys `s`/`a`). No `conventions` key and no `c` gKey exist anywhere in `NAV` or `SHORTCUTS` today, so neither collides.
- Add to `SKILLS LAB`'s `items`, after `agents`: `{ key: 'conventions', label: 'Conventions', icon: 'ListChecks', href: '/repos/:repoId/conventions', gKey: 'c' }`.
- Add to `SHORTCUTS`: `{ keys: "g c", label: "Go to Conventions", group: "Navigation" }`.
- `ListChecks` must exist in the vendored `IconName` union (`src/vendor/ui/icons.ts`) — verify at implementation time; if missing, that's a separate narrow addition to the same vendored file, under the same exception.
- `src/components/app-shell/nav-skills.test.ts` currently asserts `SKILLS LAB` items are exactly `["skills", "agents"]` (`toEqual`) — it **will** need updating to `["skills", "agents", "conventions"]`, and its "every g-key is unique" test will cover `c` automatically. This update is left to the implementation task per the plan, not done here.

### Route
`src/app/repos/[repoId]/conventions/page.tsx` — a thin page following the exact pattern of `repos/[repoId]/pulls/page.tsx`:
- `"use client"`, `useParams<{ repoId: string }>()` for `repoId`.
- `useActiveRepo()` for `activeRepo` (repo name for the header/breadcrumb; falls back to `t('page.repoFallback')` if unresolved, matching the existing `repoFallback` key).
- `useRepoNotFound(repoId)` → when true, render `<AppShell crumb={...}><RepoNotFound /></AppShell>` exactly like `pulls/page.tsx` does, instead of the real content.
- `AppShell` crumb: `[{ label: repoName, mono: true }, { label: t('page.crumbLab') }, { label: t('page.crumbConventions') }]` — i.e. repo name, then "Skills Lab", then "Conventions" (two trailing crumb segments vs. pulls' one, since this route sits a level deeper conceptually under Skills Lab; both existing i18n keys are reused verbatim).
- Delegates all content to `_components/ConventionsView`.

### `_components/ConventionsView/`
- **Header**: `t('page.headingPrefix') + repoName` → "Conventions in `<repo>`" (repo name in mono, matching the `pulls` header style), subtitle `t('page.scanMeta', { count: sampleFileCount, relative: lastScanRelative })` → "Detected from N sample files · last scan {relative}" (new key `page.scanMeta`; relative-time formatting reuses whatever helper the codebase already has for relative timestamps — if none exists, a small local helper is added here, not a new dependency).
- **Run extraction / Re-scan**: single `Button` whose label switches between `t('page.runExtraction')` (no candidates yet) and `t('page.rescan')` (candidates exist) — both keys already exist in `conventions.json`. Uses `Button loading={extract.isPending}` (confirmed `Button` supports a `loading` prop that swaps the icon for a spinning `RefreshCw` and disables the button).
- **Toolbar**: "Deselect all" (`page.deselectAll`, new key) — clears every `accepted=true` candidate back to pending; "X of Y accepted" (`page.acceptedCount`, new key, ICU plural/interpolation `{accepted}`/{total}`); "Create skill" button (`page.createSkill`, new key) — `disabled` while the accepted count is 0, opens `CreateSkillFromConventionsModal`.
- **Empty / error**: `EmptyState` (icon, `page.empty.title`/`page.empty.body`/`page.empty.cta` — all already exist) when there are zero candidates; `ErrorState` with `onRetry={() => refetch()}` on a load failure (`page.loadError`, already exists), matching the `pulls/page.tsx` `isError` branch.
- **List**: one `ConventionCard` per candidate.
- `helpers.ts` (+ `helpers.test.ts`):
  - Counts: `acceptedCount(candidates)`, `totalCount(candidates)`.
  - Sorting: a stable sort (e.g. pending → accepted → rejected, or by confidence desc within a status — implementation detail, not contract) so the list doesn't reshuffle on every accept/reject.
  - `buildSkillDraft(repoName: string, accepted: ConventionCandidate[]): SkillFormValues` (plus `evidence_files: string[]`):
    - `name`: `<repo>-conventions`, slugified to satisfy `SKILL_NAME_RE` (`/^[a-z0-9][a-z0-9-]{1,63}$/`, same regex already in `client/src/app/skills/constants.ts`).
    - `description`: `"N house conventions extracted from <repo>"`.
    - `body` (markdown): a header line, then an instruction to cite `file:line` when the skill is applied, then per accepted rule a `## <slug-of-rule>` section with the rule text, a `"Detected in \`path:a-b\`:"` line, and a fenced snippet of `evidence_snippet`.
    - Returned alongside `evidence_files: string[]` — one `"path:a-b"` string per accepted candidate — for the modal's submit payload (not part of `SkillFormValues`, which only models the four skill form fields).

### `ConventionCard/`
- Left border colour encodes status: accepted → `var(--ok)`, rejected → dimmed/muted border + reduced opacity on the whole card, pending → `var(--border)` (neutral). No existing `ConventionCard` to diff against; this is a new component styled consistently with `SkillCard`'s left-border-by-type pattern.
- Rule text rendered in italic by default. A pencil (edit) icon button swaps the static text for a `TextInput` with `Save`/`Cancel` buttons; Save calls the `useUpdateConvention` mutation with `{ rule: <new text> }` via `PATCH`, Cancel reverts the local draft without saving.
- Evidence block: a `path:a-b` mono header (`evidence_path` + the line range once the contract carries one — see Context note above), a copy button using the exact clipboard pattern from `PromptBlock.tsx` (`navigator.clipboard?.writeText(text)`, `copied` state flips a `Copy`/`Check` icon, auto-resets via `setTimeout(…, 1200)`), and a `<pre className="mono">{evidence_snippet}</pre>` block. Copy button: `card.copy` label/title, flips to `card.copied` while `copied` is true (new keys).
- Confidence: `ProgressBar` (`src/vendor/ui/primitives/ProgressBar.tsx`, prop `value` 0–100, `color`) plus a percentage label, using the **same thresholds as `ConfidenceNum`** (`src/vendor/ui/primitives/ConfidenceNum.tsx`): `pct >= 85` → `var(--ok)` (green), `pct >= 65` → `var(--warn)` (amber), else `var(--text-muted)`. Note: there is **no separate named constant** to import — `ConfidenceNum` has these two thresholds (`85`, `65`) inline in its own component body, not exported. `ConventionCard` either duplicates the same two literals locally (simplest, matches how `ConfidenceNum` itself is written) or renders `<ConfidenceNum value={candidate.confidence} />` directly next to the `ProgressBar` instead of reimplementing the colour logic — implementation's choice; either satisfies "same thresholds as `ConfidenceNum`".
- Accept / Reject: two toggle buttons; the active one shows "Accepted" (`card.accept` label when inactive/actionable, becomes the accepted-state label per `card.accepted` — reusing the existing `card.accepted` string already in the file) or rejected-state equivalent (`card.reject`/`card.rejected`, new keys). Toggling calls `useUpdateConvention` with `{ status: 'accepted' }` or `{ status: 'rejected' }` (per the server spec's `status` enum); "Deselect all" sets `{ status: 'pending' }` in bulk.

### `CreateSkillFromConventionsModal/`
- `Modal` (same vendored primitive used by `CreateSkillModal`), `title={t('modal.title')}` → "Create skill from conventions", `subtitle` = the generated skill name (live, updates as the name field is edited), and an info banner: `t('modal.banner', { count, repo })` → "Merged from N accepted conventions in `<repo>`. Everything below is editable before you save." (new `modal.banner` key).
- Body: `SkillFormFields` (`src/app/skills/_components/SkillFormFields/SkillFormFields.tsx`) prefilled from `buildSkillDraft(...)`, `type` defaulting to `'convention'` (already a valid `SkillType` and already in `SKILL_TYPES`); `unsaved` prop wired the same way `ConfigTab` does (`true` whenever local values differ from the generated draft). The body field already shows the live token count (`estimateTokens`) and an `unsaved` badge for free, since those are built into `SkillFormFields` itself — no new work needed there.
- Adds an **Enabled** `Toggle`, following the exact pattern in `ConfigTab.tsx`: a `<label>` wrapping `t('modal.enabled')` text next to `<Toggle on={enabled} onChange={setEnabled} size={16} />`, with a hint line below using `modal.enabledHint` (new key) — `ConfigTab` doesn't currently show a hint under its toggle, so this is a small addition to the pattern, not a literal copy.
- Footer: a left-aligned note `t('modal.footerNote')` → "Saved as v1 · added to Skills Lab" (new key), plus `Cancel` (`modal.cancel`) and `Create skill` (`modal.create`, pending label `modal.creating`) buttons — same `Button kind="secondary"` / `Button kind="primary" icon="Check"` footer layout as `CreateSkillModal`. `valid = SKILL_NAME_RE.test(values.name) && values.body.trim() !== ''`.
- Submit calls `useCreateSkill()` with `{ ...values, enabled, source: 'extracted', evidence_files }` (the `evidence_files` array returned alongside the draft from `buildSkillDraft`). `CreateSkillBody` (client vendor copy) does not currently accept `source`/`evidence_files` — those live on the `Skill` read model today (`source: SkillSource`, `evidence_files: z.array(z.string()).nullish()`), not on `CreateSkillBody`. This is a shared-contract gap: `CreateSkillBody` needs `source` and `evidence_files` added (optional, since manual/import/community creation paths don't send them), owned by the server spec's contract section — flagged here as a dependency, not solved in this client-only spec.
- On success: `t('modal.created')` toast with a link to `/skills/<id>`, then close. **Toast gap found**: `src/lib/toast.tsx`'s `ToastApi`/`Toast` currently only accepts a plain `message: string` — there is no support today for a clickable link inside a toast. This spec treats that as a small, self-contained addition to `src/lib/toast.tsx` (widen `message` to `string | React.ReactNode`, or add an optional `action: {label, href}`), not a `src/vendor/ui` exception (toast.tsx is ordinary first-party `src/lib` code). Listed under Affected files.
- On a `409` (name collision): keep the modal open, surface the error inline (same place `ImportSkillDrawer`/`ConfigTab` show inline errors), so the user can rename and resubmit.

### i18n (`client/messages/en/conventions.json`)
Existing keys (verified, kept as-is):
`page.{crumbLab, crumbConventions, headingPrefix, repoFallback, subtitle, scanning, rescan, runExtraction, extractionFailed, loadError, empty.{title,body,cta}, candidateCount}`, `card.{confidence, accepted, accepting, acceptAsSkill}`.

New keys to add:
- `card.{accept, reject, edit, save, cancel, copy, copied, rejected}` — note `card.accepted` already exists (reused for the active-accept-toggle label); `card.acceptAsSkill`/`card.accepting` were written for an older single-candidate "accept as skill" flow this spec replaces with the bulk create-skill modal — left in place (unused) rather than deleted, since removing keys isn't in scope and nothing currently reads them either.
- `page.{deselectAll, acceptedCount, createSkill, scanMeta}`.
- `modal.{title, banner, enabled, enabledHint, footerNote, cancel, create, creating, created}` — this whole `modal` namespace is new; the file has no `modal` section today.

### Hooks (`src/lib/hooks/conventions.ts`, re-exported from `hooks/index.ts`)
| Hook | Key | Behaviour |
|---|---|---|
| `useConventions(repoId)` | `['conventions', repoId]` | `useQuery`, `enabled: !!repoId`, `GET /repos/:id/conventions` (route owned by server spec). |
| `useExtractConventions(repoId)` | mutation | `POST /repos/:id/conventions/extract` (or equivalent — server spec's route). On success, `qc.setQueryData(['conventions', repoId], result)` directly (not just invalidate), so the freshly scanned list renders immediately without a refetch round-trip. |
| `useUpdateConvention(repoId)` | mutation | `PATCH` one candidate (`{ rule? , accepted?/status? }`). Optimistic: `onMutate` snapshots `['conventions', repoId]`, applies the patch locally; `onError` rolls back to the snapshot — same shape as `useSetAgentSkills` in `hooks/skills.ts`. |
| `useBulkUpdateConventions(repoId)` | mutation | Bulk PATCH/PUT for actions like "Deselect all" across many candidates in one round trip; invalidates/`setQueryData`s `['conventions', repoId]` on settle. |

No new hook is added for skill creation — `CreateSkillFromConventionsModal` calls the existing `useCreateSkill()` from `src/lib/hooks/skills.ts` directly, per the plan.

## Affected packages & files
- `client`: new `src/app/repos/[repoId]/conventions/page.tsx`; new `_components/ConventionsView/**` and `_components/ConventionCard/**` (and `_components/CreateSkillFromConventionsModal/**`, likely nested under `ConventionsView/_components/` to match the `pulls` route's nesting convention — e.g. `FilterBar` sits under `pulls/_components/`); new `src/lib/hooks/conventions.ts`; edit `src/lib/hooks/index.ts` (barrel export); edit `src/vendor/shared/contracts/knowledge.ts` (client copy — status enum / line-range on `ConventionCandidate`, `source`/`evidence_files` on `CreateSkillBody`; diff against the server's copy per `client/CLAUDE.md`); edit `src/vendor/ui/nav.ts` (**exception**, see above); edit `messages/en/conventions.json`; edit `src/lib/toast.tsx` (link-capable toast, see modal section); edit `src/components/app-shell/nav-skills.test.ts` (left to the implementation task, noted here for visibility); edit `client/specs/README.md` (this entry); edit `client/INSIGHTS.md` (record the nav exception once implemented).
- Depends on the server module in the owner spec for routes, the finalized `ConventionCandidate` shape, and the `CreateSkillBody` contract extension; no other `src/lib/api.ts` changes needed (JSON only, same `api.get/post/patch` helpers already in use elsewhere).

## Risks & rollback
- **Editing vendored `nav.ts`** (and possibly `icons.ts` for `ListChecks`) could diverge from upstream vendor updates. Mitigation: nav-data-only change, documented here and in `client/INSIGHTS.md`; same accepted pattern as the Skills UI spec's own nav exception.
- **Shared contract drift**: the client's `ConventionCandidate`/`CreateSkillBody` vendor copies must track the server spec's final shape; if the server spec lands with different field names (e.g. a different status enum), this client spec's field names are illustrative, not binding — the owner spec wins on conflict.
- **Toast link support** is new, small, shared code (`src/lib/toast.tsx`) — low risk, but touches a cross-cutting file used by every other toast in the app; keep the change additive (new optional field/overload) so existing `toast.success("plain string")` call sites are unaffected.
- **Optimistic PATCH races**: rapid accept/reject/edit clicks on the same candidate could race if dispatched in parallel; follow the `useSetAgentSkills` pattern (a per-candidate or per-repo mutation `scope.id`) if this proves necessary during implementation.
- Rollback: revert the client changes; the nav edit is a few lines; the shared-contract edit only adds fields (additive, non-breaking for other consumers of `Skill`/`ConventionCandidate`).

## Test plan
New tests (RTL + jsdom, fetch mocked, matching existing component-test conventions):
- `ConventionCard.test.tsx`: accept/reject toggle flips state and calls the mutation; edit → Save calls `PATCH` with the new rule text, Cancel reverts without a call; copy button copies `evidence_snippet`-derived text and flips to the copied/check state.
- `ConventionsView.test.tsx`: empty state renders when there are no candidates; clicking "Run extraction" calls `useExtractConventions`; accepted count updates as cards are toggled; "Deselect all" clears every accepted card back to pending; "Create skill" is disabled at 0 accepted and enabled once ≥1 is accepted.
- `CreateSkillFromConventionsModal.test.tsx`: prefills name/description/body from `buildSkillDraft`; editing a field marks `unsaved`; submit payload includes `source: 'extracted'` and the expected `evidence_files`; Cancel closes without submitting; a `409` response keeps the modal open and shows an inline error.
- `helpers.test.ts`: `acceptedCount`/`totalCount`, the sort order, and `buildSkillDraft` (name slug matches `SKILL_NAME_RE`, description interpolates N/repo, body contains one `## <slug>` section per accepted rule with its `path:a-b` line and fenced snippet).
- `nav-skills.test.ts` update: `SKILLS LAB` now lists `["skills", "agents", "conventions"]`; `g c` shortcut present; g-key uniqueness still holds (covered by the existing generic assertion).

Not covered here: the server's extraction quality/grounding logic (owner spec); e2e flows for this page (separate e2e spec in this same batch).

## Open questions (resolved before approval)
1. **Status representation**: the server spec settles this — `status: 'pending'|'accepted'|'rejected'` on `ConventionCandidate`, replacing `accepted: boolean`. `ConventionCard`'s accept/reject toggles call `useUpdateConvention` with `{ status: 'accepted'|'rejected'|'pending' }`.
2. **Toast link support**: add a generic `action: {label, href}` to `ToastApi` (not a narrower one-off) — more reusable for future flows, and the addition is equally small either way.
3. **`last scan {relative}` timestamp source**: `ConventionScan.created_at` (part of the `ConventionsList.scan` object in the server spec's contract) — the client computes the relative-time string locally from that field, no separate endpoint.
