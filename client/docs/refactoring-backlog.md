# Client refactoring backlog

Fixes the bugs found in the client and moves it to the structure in the `frontend-architecture` skill (`.claude/skills/frontend-architecture/SKILL.md`). Delete this file when everything is done.

How to use it:

- Work in order, in small PRs. Tick an item when its PR is merged.
- Keep bug fixes, moves and restyling in separate PRs. A move changes no behavior and no styling.
- Before moving code that has no test, cover what it does today.
- The bugs were found by reading the code on 2026-12-20, not by running the app. Start each fix with a failing test, and drop the item if it can't be reproduced.
- After a move, update the "Existing code" table in the skill, `client/AGENTS.md`, `client/README.md` and `docs/data-flow.md`.

Paths are relative to `client/src/`. `[number]/` means `app/repos/[repoId]/pulls/[number]/_components/`.

## 1. Bugs

- [ ] **Finding shortcuts fire too often** (`[number]/FindingsPanel`). Every open review run listens on `window`, so one `a` or `d` acts on a finding in each of them. `Cmd+A` also accepts a finding, and so does `g` then `a` (go to Agents). Ignore keys with modifiers and during a `g` sequence, and let only one panel react.
- [ ] **Saving an agent can undo its on/off switch** (`ConfigTab`). The switch in the left list doesn't update the open form, so saving sends the old value.
- [ ] **Deleting the open agent leaves an error page** (`AgentCard`, `app/agents/[id]/page.tsx`). Go back to `/agents`.
- [ ] **A deleted repo can stay selected** (`lib/repo-context.tsx`). The id in `localStorage` is never checked against the repo list.
- [ ] **Retry on the PR page can request `/pulls/null`** (`pulls/[number]/page.tsx`). If the PR list failed to load, retry the list.
- [ ] **The trace drawer never streams a live run** (`pulls/[number]/page.tsx`). The page doesn't pass `running` to `RunTraceDrawer`.
- [ ] **A failed comment shows two toasts** (`[number]/DiffTab`). The global mutation handler already shows one.
- [ ] **Failed requests are left uncaught** (`RunReviewDropdown`, `CreateAgentModal`). Both await `mutateAsync` without a `catch`.
- [ ] **`onDone` can run more than once per run** (`[number]/RunStatus`). Its effect runs again whenever the callback changes.
- [ ] **An agent search with no match says "No agents yet"** (`AgentsListView`).
- [ ] **The "comment" verdict has two colors**: `--warn` in `ReviewRunAccordion`, `--info` in `VerdictBanner`.

## 2. Safety net

- [ ] Add ESLint (none is installed; ask before adding packages):
  - import rules that match the skill's arrows
  - hook rules
  - no logic files in `app/`
- [ ] Add `error.tsx`, `global-error.tsx` and `not-found.tsx`. There are none.
- [ ] Add tests for what later steps move and nothing covers: the PR list and PR detail pages, `AddRepoView`, `CreateAgentModal`, `DiffTab`, the diff and comment helpers.
- [ ] Use `@testing-library/user-event` in new tests (ask before adding it). Eight test files use `fireEvent`; change them when you touch them.
- [ ] Pass the providers through the `wrapper` option in `test/render.tsx`, so `rerender` works (see `client/INSIGHTS.md`).

## 3. Structure

One domain per PR, in this order:

- [ ] **`settings`**: settings, secrets status and connection test from `lib/hooks/core.ts`; `feature-models.ts`.
- [ ] **`agents`**: `lib/hooks/agents.ts`, provider models included.
- [ ] **`repos`**: the repo hooks from `lib/hooks/core.ts`.
- [ ] **`pulls`**: the PR hooks from `lib/hooks/core.ts` and the PR comment hooks from `lib/hooks/reviews.ts`.
- [ ] **`reviews`**: the rest of `lib/hooks/reviews.ts` (runs, findings, live log) and `lib/hooks/trace.ts`.

For each domain:

- Split the hooks into `service.ts`, `queries.ts` and `mutations.ts`, with `queryOptions` and each key written once. `pulls/[number]/page.tsx` retypes two keys today.
- Move its `constants.ts` and `helpers.ts` files out of `app/` (14 and 6 in total).
- Move rules out of its components:
  - `pulls`: filtering and sorting, size, diff parsing, comment threads.
  - `reviews`: `outcomeOf`, the timeline merge, blocker counts, visible findings.

Three hooks need a callback, because a domain can't reach another domain or show toasts:

- `useRefreshRepo` refreshes the PR list.
- `useTestConnection` refreshes the agent models.
- `useRunEvents` shows error toasts. Its `EventSource` goes in `service.ts`, the hook in `queries.ts`.

Then the rest:

- [ ] Sort `lib/`:
  - `api.ts` → `lib/api-client.ts`
  - `format-cost.ts`, `severity.ts`, `github-urls.ts`, `model-label.ts` → `domains/shared/`
  - `providers.tsx`, `theme.tsx`, `toast.tsx`, `repo-context.tsx` → `providers/`
  - `QueryClient` settings → `lib/query-client.ts`. They show toasts, so pass the error handler in.
  - `types.ts` → delete, and import contract types from `@devdigest/shared`. Its `PrRowView` isn't used: ask first, it may be scaffolding.
- [ ] Move `findings-summary`, `run-cost-badge`, `repo-not-found` and `diff-viewer` to the `pulls` route. Check first that no other route uses them by then.
- [ ] Move `app-shell` and `page-shell` to `components/layout/`.
- [ ] Make all seven `page.tsx` files thin server pages, each with its own `metadata` title. The home, agent, PR list and PR detail pages hold their whole view today.
- [ ] Replace the single `<Suspense fallback={null}>` in `app/layout.tsx` with one around each view that reads search params, so pages aren't blank until JavaScript loads.

## 4. Components and state

- [ ] Merge duplicates:
  - `PROVIDER_OPTIONS` (2 copies)
  - `formatWhen` (2), and the line range format (3)
  - event to log line mapping (2)
  - severity colors (2 `SEV_COLOR` copies; use `SEV`)
  - verdict and PR status colors
  - the "copied" state (3) and the delete button (2)
- [ ] Type the maps with the contract: `STATUS_META` as `Record<PrStatus, ...>`, `VERDICT_COLOR` as `Record<Verdict, ...>`.
- [ ] Replace the effects that reset state: `ConfigTab` (use `key={agent.id}`) and `FindingsPanel`.
- [ ] Remove `useCallback` wrappers that only pass a call through (`FindingsTab`, `PrDetailHeader`). Nothing uses `React.memo`.
- [ ] Split `RunHistory` (241 lines) into a run row and a commit row.
- [ ] Reduce the 13 props of `FindingsTab`, and type its `cancelMutation` without `any`.
- [ ] Small fixes: make `highlightLine` in `PromptModalBody` a component, and use the `ref` prop instead of `forwardRef` in `FindingsPopover`.

## 5. Forms and accessibility

- [ ] `FormField`: link the label to its input, and add an `error` prop.
- [ ] Set `type="button"` on the kit's buttons before using real `<form>` elements.
- [ ] Add Zod schemas and field errors. Start with "Edit agent", which marks the name as required but lets an empty one through. Then create agent, add repository and comments.
- [ ] Make clickable `div`s work with the keyboard, and use links for navigation: `PRRow`, `AgentCard`, `FindingCard`, `FileCard`, `TraceSection`, `PromptBlock`, `ToolCallRow`, the delete icon in `RunHistory`, the reveal icon in `SettingsApiKeys`.
- [ ] `ReviewRunAccordion`: take the delete button out of the clickable header. Pressing Enter on it also toggles the accordion.
- [ ] `Modal` and `Drawer`: close on Escape, keep focus inside, and give the dialog a name.

## 6. Tailwind and the UI kit

- [ ] Add the tokens missing from `@theme`: `stale`, `pending`, `failed`, the code diff colors and the shadows.
- [ ] Add `cn()` to `lib/utils.ts` and agree on how to write conditional classes.
- [ ] Migrate the kit (207 inline styles). Replace the hover state in 9 components with `hover:` classes.
- [ ] Migrate the app (332 inline styles in 50 files), one route per PR. Delete the 25 `styles.ts` files as they empty. Compare each page before and after, in both themes.
- [ ] Move the kit to `components/ui/`, and `showcase` with it. These parts know about the product and go elsewhere:
  - app shell parts and `nav.ts` → `components/layout/`
  - severity and category tokens and badges → `app/_components/` or `domains/shared/`
- [ ] The kit's README describes a `/showcase` route that doesn't exist: add the route or correct the README.

## 7. Contracts, text and names

- [ ] Make runtime imports from `@devdigest/shared` work in the Next.js build (see `client/INSIGHTS.md`). Then:
  - parse responses with the shared schemas, starting with run events
  - delete the copied `feature-models.ts`
- [ ] Replace the kit's own `Severity` and `Category` with the contract types. The kit adds `INFO`, so decide what happens to it.
- [ ] Move hard-coded text to the message files (at least nine files, plus the sidebar labels in `nav.ts`).
- [ ] Apply the skill's naming rules, then enforce them with the typescript-eslint `naming-convention` rule.
- [ ] Use `@/` instead of `../../../` (38 imports), named exports, no `export *`, and stable keys in lists that can change.

## Not planned

- Unused scaffolding stays until a milestone uses it or you decide to remove it: the context and repo-intel hooks, `MermaidDiagram`, the charts, `FeaturePlaceholder`.
- No server-side data loading, state library or Next.js 16 upgrade.
