# Frontend Architecture: examples

- [A page from start to finish](#a-page-from-start-to-finish)
- [Mutations](#mutations)
- [Refreshing another domain](#refreshing-another-domain)
- [Forms](#forms)
- [lib, domains/shared or a domain](#lib-domainsshared-or-a-domain)
- [Where a component goes](#where-a-component-goes)
- [Names](#names)
- [When a file grows](#when-a-file-grows)

How to read the snippets:

- ❌ What to avoid. Some of it exists today; leave it until someone asks for a refactor.
- ✅ How to write new code. The paths are the target ones: until `lib/api-client.ts` exists, import `api` from `@/lib/api`. For data that already has a hook in `src/lib/hooks/`, such as `usePulls`, use that one instead of creating the files shown here.

## A page from start to finish

❌ The page is a client component and holds everything:

```tsx
"use client";

const OPEN_STATUSES = new Set(["needs_review", "reviewed", "stale"]);

export default function PullsPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const search = useSearchParams();
  const { data: pulls } = usePulls(repoId);
  const filtered = (pulls ?? []).filter(/* rules */).sort(/* more rules */);

  return <div>{/* 80 lines of JSX */}</div>;
}
```

✅ The same page, split:

```text
app/repos/[repoId]/pulls/
  page.tsx
  _components/PullsView/PullsView.tsx
domains/pulls/
  service.ts  queries.ts  types.ts  constants.ts  utils.ts  hooks/usePullFilters.ts
```

The route only reads params:

```tsx
// app/repos/[repoId]/pulls/page.tsx
import { PullsView } from "./_components/PullsView";

export default async function PullsPage({ params }: { params: Promise<{ repoId: string }> }) {
  const { repoId } = await params;

  return <PullsView repoId={repoId} />;
}
```

Values and types:

```ts
// domains/pulls/constants.ts
import type { PrStatus } from "@devdigest/shared";

export const PULL_STATUS_FILTERS = ["all", "needs_review", "reviewed", "stale"] as const;
export type PullStatusFilterType = (typeof PULL_STATUS_FILTERS)[number];

export const PULL_SORTS = ["newest", "oldest"] as const;
export type PullSortType = (typeof PULL_SORTS)[number];

/** Message keys, not text. A new status in the contract fails the build here. */
export const PULL_STATUS_LABEL_KEYS: Record<PrStatus, string> = {
  needs_review: "list.status.needs_review",
  reviewed: "list.status.reviewed",
  stale: "list.status.stale",
  open: "list.status.open",
  merged: "list.status.merged",
  closed: "list.status.closed",
};
```

```ts
// domains/pulls/types.ts
import type { PullSortType, PullStatusFilterType } from "./constants";

export interface IPullFilters {
  status: PullStatusFilterType;
  searchText: string;
  sort: PullSortType;
}
```

Rules are plain functions, tested without rendering:

```ts
// domains/pulls/utils.ts
import type { PrMeta } from "@devdigest/shared";
import type { PullSortType } from "./constants";
import type { IPullFilters } from "./types";

export function filterPulls(pulls: PrMeta[], { status, searchText }: IPullFilters): PrMeta[] {
  const normalizedText = searchText.trim().toLowerCase();

  return pulls.filter((pull) => {
    const hasMatchingStatus = status === "all" || pull.status === status;
    const hasMatchingText =
      pull.title.toLowerCase().includes(normalizedText) || String(pull.number).includes(normalizedText);

    return hasMatchingStatus && hasMatchingText;
  });
}

export function sortPulls(pulls: PrMeta[], sort: PullSortType): PrMeta[] {
  return [...pulls].sort((first, second) => {
    const firstTime = Date.parse(first.updated_at ?? "") || 0;
    const secondTime = Date.parse(second.updated_at ?? "") || 0;

    return sort === "oldest" ? firstTime - secondTime : secondTime - firstTime;
  });
}
```

The service knows the endpoint, the query knows the cache:

```ts
// domains/pulls/service.ts
import type { PrMeta } from "@devdigest/shared";
import { api } from "@/lib/api-client";

export function fetchPulls(repoId: string): Promise<PrMeta[]> {
  return api.get<PrMeta[]>(`/repos/${repoId}/pulls`);
}
```

```ts
// domains/pulls/queries.ts
import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchPulls } from "./service";

export function getPullsQueryOptions(repoId: string) {
  return queryOptions({
    queryKey: ["pulls", repoId],
    queryFn: () => {
      return fetchPulls(repoId);
    },
  });
}

export function usePulls(repoId: string) {
  return useQuery(getPullsQueryOptions(repoId));
}
```

UI state gets its own hook:

```ts
// domains/pulls/hooks/usePullFilters.ts
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PULL_SORTS, PULL_STATUS_FILTERS, type PullSortType, type PullStatusFilterType } from "../constants";
import type { IPullFilters } from "../types";

export function usePullFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Changes on every keystroke, so it stays out of the URL.
  const [searchText, setSearchText] = useState("");

  const matchingStatus = PULL_STATUS_FILTERS.find((filter) => {
    return filter === searchParams.get("status");
  });
  const matchingSort = PULL_SORTS.find((option) => {
    return option === searchParams.get("sort");
  });
  const status = matchingStatus ?? "needs_review";
  const sort = matchingSort ?? "newest";

  const setParam = (name: string, value: string) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set(name, value);
    router.replace(`${pathname}?${nextParams.toString()}`);
  };

  const setStatus = (nextStatus: PullStatusFilterType) => {
    setParam("status", nextStatus);
  };

  const setSort = (nextSort: PullSortType) => {
    setParam("sort", nextSort);
  };

  const filters: IPullFilters = { status, searchText, sort };

  return { filters, setStatus, setSearchText, setSort };
}
```

The view calls hooks and renders:

```tsx
// app/repos/[repoId]/pulls/_components/PullsView/PullsView.tsx
"use client";

import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { usePullFilters } from "@/domains/pulls/hooks/usePullFilters";
import { usePulls } from "@/domains/pulls/queries";
import { filterPulls, sortPulls } from "@/domains/pulls/utils";
import { PullRow } from "./_components/PullRow";

interface IPullsViewProps {
  repoId: string;
}

export function PullsView({ repoId }: IPullsViewProps) {
  const t = useTranslations("prReview");
  const { data: pulls, isPending, isError, refetch } = usePulls(repoId);
  const { filters } = usePullFilters();

  if (isPending) {
    return <Skeleton height={28} />;
  }

  if (isError) {
    return <ErrorState title={t("list.errorTitle")} onRetry={() => refetch()} />;
  }

  const visiblePulls = sortPulls(filterPulls(pulls, filters), filters.sort);

  if (visiblePulls.length === 0) {
    return <EmptyState icon="GitPullRequest" title={t("list.emptyTitle")} />;
  }

  return (
    <ul className="flex flex-col gap-2">
      {visiblePulls.map((pull) => {
        return <PullRow key={pull.id} pull={pull} />;
      })}
    </ul>
  );
}
```

The app shell and filter bar are left out here. The view renders them too, and the list becomes its own component, so the early returns don't hide the filters.

This version also changes behavior: it ignores an unknown `?status=` and keeps the sort order in the URL. In a pure move, keep the old behavior and propose such changes separately.

## Mutations

❌ The key is typed again, so a rename breaks the refresh without any error:

```ts
onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agents"] }),
```

✅ The key comes from its query options:

```ts
// domains/agents/mutations.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getAgentsQueryOptions } from "./queries";
import { deleteAgent } from "./service";

export function useDeleteAgent() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteAgent,
    onSuccess: () => {
      return queryClient.invalidateQueries({ queryKey: getAgentsQueryOptions().queryKey });
    },
  });
}
```

When a key has parameters, export its shared start to refresh every variant:

```ts
// queries.ts
export function getRepoStatsBaseKey(repoId: string) {
  return ["repo-stats", repoId] as const;
}

// in the options: queryKey: [...getRepoStatsBaseKey(repoId), days]
// in a mutation: queryKey: getRepoStatsBaseKey(repoId) refreshes all periods
```

Cache updates belong in the hook. Toasts and redirects belong where the component calls `mutate`:

```ts
deleteAgent.mutate(agentId, { onSuccess: () => router.push("/agents") });
```

## Refreshing another domain

Refreshing a repo also makes its pull requests stale, but `domains/repos` can't import `domains/pulls`.

✅ The hook takes a callback, and the component connects the two:

```ts
// domains/repos/mutations.ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getReposQueryOptions } from "./queries";
import { refreshRepo } from "./service";

interface IUseRefreshRepoOptions {
  onRefreshed?: () => void;
}

export function useRefreshRepo({ onRefreshed }: IUseRefreshRepoOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: refreshRepo,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getReposQueryOptions().queryKey });
      onRefreshed?.();
    },
  });
}
```

```ts
// domains/pulls/queries.ts, next to usePulls
export function useInvalidatePulls(repoId: string) {
  const queryClient = useQueryClient();

  return () => {
    return queryClient.invalidateQueries({ queryKey: getPullsQueryOptions(repoId).queryKey });
  };
}
```

```tsx
// in the view
const invalidatePulls = useInvalidatePulls(repoId);
const refreshRepo = useRefreshRepo({ onRefreshed: invalidatePulls });
```

Pass the callback to the hook, not to `mutate`: callbacks given to `mutate` don't run if the component unmounts first.

## Forms

✅ The rules live in the domain. Error messages are message keys:

```ts
// domains/agents/schemas.ts
import { z } from "zod";

export const agentFormSchema = z.object({
  name: z.string().trim().min(1, "errors.nameRequired"),
  systemPrompt: z.string().trim().min(1, "errors.systemPromptRequired"),
});

export type AgentFormValues = z.infer<typeof agentFormSchema>;
```

✅ State and submit live in the component:

```tsx
// app/agents/_components/AgentForm/AgentForm.tsx
"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button, TextInput } from "@devdigest/ui";
import { agentFormSchema, type AgentFormValues } from "@/domains/agents/schemas";

interface IAgentFormProps {
  initialValues: AgentFormValues;
  onSubmit: (values: AgentFormValues) => void;
}

export function AgentForm({ initialValues, onSubmit }: IAgentFormProps) {
  const t = useTranslations("agents");
  const nameId = useId();
  const [values, setValues] = useState(initialValues);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const result = agentFormSchema.safeParse(values);
  const fieldErrors = isSubmitted && !result.success ? result.error.flatten().fieldErrors : {};
  const nameError = fieldErrors.name?.[0];

  const handleNameChange = (name: string) => {
    setValues((currentValues) => {
      return { ...currentValues, name };
    });
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitted(true);

    if (result.success) {
      onSubmit(result.data);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor={nameId}>{t("config.name")}</label>
      <TextInput
        id={nameId}
        value={values.name}
        onChange={handleNameChange}
        aria-invalid={Boolean(nameError)}
        aria-describedby={nameError ? `${nameId}-error` : undefined}
      />
      {nameError && (
        <p id={`${nameId}-error`} role="alert" className="text-crit">
          {t(nameError)}
        </p>
      )}
      {/* the other fields work the same way */}
      <Button type="submit">{t("config.save")}</Button>
    </form>
  );
}
```

If the state and submit code grow too long, move them to `AgentForm/useAgentForm.ts`. The only other hook file allowed in `app/` is one that combines several domains.

## lib, domains/shared or a domain

```text
❌ lib/data.ts               fetchPulls()        about pull requests
✅ domains/pulls/service.ts  fetchPulls()
✅ lib/api-client.ts         the client itself, with no endpoints

❌ lib/utils.ts              countBySeverity()   severity is a product concept
✅ domains/shared/utils.ts   countBySeverity()   used by pulls and reviews
✅ lib/utils.ts              formatRelativeTime()
```

The two "shared" imports are different things:

```ts
import { formatUsd } from "@/domains/shared/utils"; // the client's own logic
import type { Severity } from "@devdigest/shared"; // API contracts, types only
```

## Where a component goes

`RunCostBadge` is used by the PR list and the PR detail page:

```text
❌ components/RunCostBadge/                                knows about runs, and only the pulls routes use it
❌ app/repos/[repoId]/pulls/[number]/_components/          the list would import from its child route
✅ app/repos/[repoId]/pulls/_components/RunCostBadge/      nearest common parent of both
```

The underscore keeps the folder out of routing. Use it at every level inside `app/`, and nowhere outside it.

## Names

```ts
export interface IPullFilters { searchText: string } // object shape: I
export type TimelineItemType = IRunItem | ICommitItem; // other types: Type
export type ToastKind = "success" | "error" | "info"; // already says what it is

export const PULL_SORTS = ["newest", "oldest"] as const; // constant: no suffix
export type PullSortType = (typeof PULL_SORTS)[number]; // derived, so it stays next to its list

export enum PullSortEnum { // only a real enum gets Enum
  Newest = "newest",
  Oldest = "oldest",
}
```

```ts
❌ type Status = "needs_review" | "reviewed" | "stale"; // a copy of the contract
❌ export const PULL_SORT_ENUM = [...] as const; // not an enum
❌ export interface PullFilters {} // missing I
✅ import type { PrStatus } from "@devdigest/shared"; // keeps its own name
```

## When a file grows

Propose this, then wait for approval:

```text
domains/shared/utils.ts            cost, severity, GitHub links and model labels in one file
        ↓
domains/shared/utils/
  format-cost.ts  severity.ts  github-urls.ts  model-label.ts
```

Split by topic, not one file per function, and don't add an index that re-exports everything.
