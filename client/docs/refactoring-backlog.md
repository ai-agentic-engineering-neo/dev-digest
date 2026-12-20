# Client refactoring backlog

Moves the existing client code to the structure in the `frontend-architecture` skill (`.claude/skills/frontend-architecture/SKILL.md`). Nothing here is started.

- Do the items in order, in small PRs. Moving code and changing it go in separate PRs.
- Counts were taken on 2026-12-20.
- When an item is done, update `client/AGENTS.md`, and the "Existing code" table and check in the skill.

## 1. Safety net

- Add ESLint (none is installed) with import-boundary rules that match the skill's import arrows, and a check that `app/` holds no logic files.
- Add `error.tsx`, `global-error.tsx` and `not-found.tsx`. There are none today.

## 2. Structure

- Move logic to `src/domains/`, one domain per PR, with no behavior or style changes. `app/` has 14 `constants.ts` and 6 `helpers.ts` files.
- Sort `src/lib/`:
  - `api.ts` → `lib/api-client.ts`
  - `format-cost.ts`, `severity.ts`, `github-urls.ts`, `model-label.ts` → `domains/shared/`
  - `feature-models.ts` → `domains/settings/`
  - `providers.tsx`, `theme.tsx`, `toast.tsx`, `repo-context.tsx` → `providers/`
  - The `QueryClient` settings in `providers.tsx` → `lib/query-client.ts`. They show error toasts, and `lib/` can't import `providers/`, so pass the error handler in.
  - `types.ts` only re-exports contract types: import them from `@devdigest/shared` directly. Its `PrRowView` isn't used anywhere: ask before deleting it, it may be scaffolding.
- Move `findings-summary`, `run-cost-badge`, `repo-not-found` and `diff-viewer` from `src/components/` to the `pulls` route. On 2026-12-20 nothing else used them: check again first, and keep what other routes use by then at their common parent. `mermaid-diagram` isn't used anywhere: ask before removing it, it may be scaffolding.
- Move `app-shell` and `page-shell` to `components/layout/`.
- Move the UI kit from `src/vendor/ui` to `src/components/ui`, and `showcase` with it. The kit's README describes a `/showcase` route that doesn't exist: add the route or correct the README.
- Make `page.tsx` files thin server pages. Today the PR detail page has 185 lines, the PR list 135 and the agent page 124.

## 3. Data

- Split `src/lib/hooks/*` into each domain's `service.ts`, `queries.ts` and `mutations.ts`, with `queryOptions`.
- `useRunEvents` (live run log): open the `EventSource` in `service.ts` and keep the hook in `queries.ts`. It shows error toasts today, which a domain can't do, so pass that in as a callback.
- Remove the query keys retyped in `app/repos/[repoId]/pulls/[number]/page.tsx`.

## 4. Tailwind setup

- Add the tokens missing from `@theme`: `stale`, `pending`, `failed`, the code diff colors and the shadows.
- Agree on how to write conditional classes (`cn()` in `lib/utils.ts`).

## 5. Tailwind migration

- UI kit first (207 `style={}` uses), then the app (332 uses in 50 files), one route per PR. Compare the pages before and after, in both themes.
- Delete the 25 `styles.ts` files as they empty.

## 6. Validation

- Make runtime imports from `@devdigest/shared` work in the Next.js build (see `client/INSIGHTS.md`).
- Then parse responses with the shared schemas, starting with run events in `src/lib/hooks/reviews.ts`.

## 7. Types and state

- Type the severity and status maps with the contract (`Record<PrStatus, ...>`), and use `SEV` instead of the two `SEV_COLOR` copies.
- Replace the UI kit's own `Severity` and `Category` with the contract types. The kit adds `INFO`, so decide what happens to it.
- Rename interfaces and types to the skill's naming rules, then enforce them with the typescript-eslint `naming-convention` rule.
- Remove the effects that reset state: `ConfigTab` (use `key={agent.id}`) and `FindingsPanel`.

## 8. Forms

- Give `FormField` an `error` prop and a label linked to its input.
- Add schemas for the agent, repository and comment forms. Start with "Edit agent": it marks the name as required but lets an empty one through.

## 9. Large components

- Review `RunHistory` (241 lines), `FindingsTab` (13 props) and the PR detail page.

## 10. Cleanup

- Move hard-coded UI text to the message files (at least nine files).
- Use `@/` imports instead of `../../../` (38 imports), named exports, the skill's file names, and stable keys in lists that can change.
