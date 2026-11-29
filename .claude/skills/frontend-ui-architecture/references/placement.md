# Placement: folders, promotion, thin pages

## Component folder anatomy (P4)

Reference implementation: `src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/`.

```
FindingsPanel/
  FindingsPanel.tsx        # the component (one public export)
  FindingsPanel.test.tsx   # user-flow tests (react-testing-library skill)
  index.ts                 # export { FindingsPanel, FindingsPanel as default } from "./FindingsPanel";
  constants.ts             # SEVERITY_ORDER, LOW_CONFIDENCE_THRESHOLD, KEY_TO_ACTION
  helpers.ts               # visibleFindings(), countBySeverity(): pure, no React
  types.ts                 # (optional) view-model types shared inside this folder
  use-finding-shortcuts.ts # (optional) behaviour hook owned by this component
  _components/             # (optional) children used only by FindingsPanel
```

Legacy `styles.ts` files are migrated to Tailwind when touched (see styling-i18n.md).

## Naming

| Thing | Convention | Example |
|---|---|---|
| Route component folder + file | PascalCase | `_components/RunTraceDrawer/RunTraceDrawer.tsx` |
| Shared component folder | kebab-case, PascalCase file | `components/run-cost-badge/RunCostBadge.tsx` |
| `lib` files | kebab-case by topic | `lib/github-urls.ts`, `lib/model-label.ts` |
| Data hook domain files | kebab-case API domain | `lib/hooks/repo-intel.ts` |
| Behaviour hooks | `use-<thing>.ts` exporting `use<Thing>` | `use-finding-shortcuts.ts` |
| Constants | UPPER_SNAKE + JSDoc | `LOW_CONFIDENCE_THRESHOLD` |

## Promotion rule (P3)

```
used by 1 component            → inside that component (file or helpers.ts)
used by several in one route   → app/<route>/_components/<Name>/ (or the route's nearest common parent)
used by 2+ routes              → components/<kebab-name>/   (UI)
                                 lib/<topic>.ts             (functions, config, hooks)
used by client AND server      → @devdigest/shared (both vendored copies)
```

Promote when the second consumer appears, not before. Moving code means updating every import to `@/…`. Don't leave a re-export behind in the old place.

## Thin page (P1, N1)

Today (`app/repos/[repoId]/pulls/[number]/page.tsx`, about 185 lines) the page:
- is a Client Component;
- resolves the PR id from the pulls list;
- runs 6 queries and mutations;
- calls `useQueryClient().invalidateQueries` with inline keys;
- keeps tab state in the URL;
- renders skeleton and error markup with inline styles.

Target:

```tsx
// app/repos/[repoId]/pulls/[number]/page.tsx: Server Component
import { PrDetailView } from "./_components/PrDetailView";

export default async function PRDetailPage({
  params,
}: {
  params: Promise<{ repoId: string; number: string }>;
}) {
  const { repoId, number } = await params;
  return <PrDetailView repoId={repoId} prNumber={Number(number)} />;
}
```

```
_components/PrDetailView/
  PrDetailView.tsx        # "use client"; AppShell + crumbs + loading/error/not-found states + tabs
  use-pr-detail-state.ts  # composes lib/hooks/reviews + core hooks, URL tab/trace params
  helpers.ts              # lethalTrifecta(findings), buildCrumbs(...)
  PrDetailView.test.tsx
```

The page shrinks to a few lines, orchestration gets a testable home, and `"use client"` begins at the View.

## What goes in `lib/` (flat, by role)

| Role | Files today | Rule |
|---|---|---|
| Transport | `api.ts` | only fetch caller (D1) |
| Data hooks | `hooks/<domain>.ts` | one file per API domain + `<domain>Keys` (D2) |
| Generic utils | `format.ts` | no domain knowledge, unit-tested |
| App-wide domain helpers | `github-urls.ts`, `model-label.ts` | pure functions |
| Config | `feature-models.ts` | UPPER_SNAKE exports |
| Providers / context | `providers.tsx`, `theme.tsx`, `toast.tsx`, `repo-context.tsx` | cross-cutting only (D5) |
| Type re-exports | `types.ts` | re-exports `@devdigest/shared` only (C5) |

Keep `lib/` flat. Only introduce a subfolder (for example `lib/providers/`) once one role has three or more files and navigation actually suffers. Record that decision as an ADR in `client/docs/adr/`.
