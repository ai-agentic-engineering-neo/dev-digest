# frontend-ui-architecture: examples

Templates for the rules in [SKILL.md](SKILL.md). Paths are relative to `client/src`.

## 1. New screen: thin page + view

```
app/repos/[repoId]/insights/
├── page.tsx
└── _components/
    └── InsightsView/
        ├── InsightsView.tsx
        ├── InsightsView.test.tsx
        ├── index.ts
        ├── helpers.ts
        └── styles.ts
```

```tsx
// app/repos/[repoId]/insights/page.tsx — no "use client", no logic
import { InsightsView } from "./_components/InsightsView";

export default function InsightsPage() {
  return <InsightsView />;
}
```

```tsx
// app/repos/[repoId]/insights/_components/InsightsView/InsightsView.tsx
"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Skeleton, ErrorState } from "@devdigest/ui";
import { useRepoInsights } from "@/lib/hooks/insights";
import { topFiles } from "./helpers";
import { s } from "./styles";

export function InsightsView() {
  const t = useTranslations("insights");
  const { repoId } = useParams<{ repoId: string }>();
  const { data, isLoading, isError, refetch } = useRepoInsights(repoId);

  if (isLoading) return <Skeleton />;
  if (isError) return <ErrorState onRetry={refetch} />;

  return (
    <section style={s.root}>
      <h2>{t("title")}</h2>
      {topFiles(data ?? [], 5).map((f) => (
        <div key={f.path}>{f.path}</div>
      ))}
    </section>
  );
}
```

```ts
// .../InsightsView/index.ts
export { InsightsView, InsightsView as default } from "./InsightsView";
```

Bad: `page.tsx` with `"use client"`, `useEffect(() => fetch(...))`, inline `"Top files"` text and
`style={{ color: "#f00" }}`.

## 2. Data hook with a query key factory

```ts
// lib/hooks/insights.ts
"use client";

import { useQuery } from "@tanstack/react-query";
import type { RepoInsight } from "@devdigest/shared";
import { api } from "../api";

/** One factory per domain: generic → specific, so a prefix invalidates a branch. */
export const insightKeys = {
  all: ["insights"] as const,
  byRepo: (repoId: string) => [...insightKeys.all, "repo", repoId] as const,
};

export function useRepoInsights(repoId: string | null | undefined) {
  return useQuery({
    queryKey: insightKeys.byRepo(repoId ?? ""),
    queryFn: () => api.get<RepoInsight[]>(`/repos/${repoId}/insights`),
    enabled: !!repoId,
  });
}

// In a mutation of this domain:
// qc.invalidateQueries({ queryKey: insightKeys.byRepo(repoId) });
```

If the contract type does not exist yet, add it to both `server/src/vendor/shared` and
`client/src/vendor/shared` (the root CLAUDE.md requires both copies).

## 3. Logic out of the component

Bad: filtering, sorting and label building inline in JSX.

```tsx
{runs.filter((r) => r.status !== "cancelled").sort((a, b) => b.ran_at.localeCompare(a.ran_at)).map(...)}
```

Good: a named pure function in `helpers.ts`, tested in `helpers.test.ts`.

```ts
// RunHistory/helpers.ts
import type { RunSummary } from "@devdigest/shared";

/** Visible runs, newest first. */
export function visibleRuns(runs: RunSummary[]): RunSummary[] {
  return runs
    .filter((r) => r.status !== "cancelled")
    .sort((a, b) => (b.ran_at ?? "").localeCompare(a.ran_at ?? ""));
}
```

When the component also owns state transitions (expanded rows, selection, keyboard focus), move them into
`RunHistory/useRunHistoryState.ts` and keep the component to `const state = useRunHistoryState(runs)` + JSX.

## 4. Promoting a component to shared

`SeverityFilter` lives in `app/repos/[repoId]/pulls/[number]/_components/` and the agents page now needs it.

1. Move the folder to `src/components/severity-filter/` (kebab-case folder, PascalCase file):
   `severity-filter/SeverityFilter.tsx`, `SeverityFilter.test.tsx`, `styles.ts`, `index.ts`.
2. Remove route knowledge: route-specific strings and callbacks become props.
3. Replace every import with `import { SeverityFilter } from "@/components/severity-filter";`.
4. Do not import the old path from the agents route in the meantime: cross-route imports are not allowed.

## 5. Where does this constant go?

| Constant | Home |
|---|---|
| `SKELETON_ROWS = 6` used by the PR list page only | `app/repos/[repoId]/pulls/constants.ts` |
| Tab ids used by `AgentEditor` and its `ConfigTab` | `AgentEditor/constants.ts` |
| Severity display order used on two routes | `lib/severity.ts` (`SEVERITY_LEVELS`) |
| Severity colour | `@devdigest/ui` `SEV` token, not a new map |
| API base URL | `lib/api.ts` (`API_BASE`) |
