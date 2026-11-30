# Business logic, server state and client state

## Layers, smallest that works

Juntao Qiu (martinfowler.com) and Johannes Kettmann describe the same layers, which grow only as
needed:

| Layer | Knows about React? | In client/ |
|---|---|---|
| **View**: renders, handles events | yes | `*.tsx` components |
| **Hooks**: wire state, effects, queries to logic | yes | `use-*.ts` colocated, `lib/hooks/<domain>.ts` |
| **Domain**: rules and derived values as pure functions | **no** | colocated `<domain>.ts` → `lib/<domain>.ts` |
| **Data access**: HTTP, (de)serialization, error mapping | no | `lib/api.ts` (`apiFetch`, `ApiError`) and the `queryFn`s |

- Always extract the domain functions and keep them out of components. They're the part you test
  without rendering anything, and they survive a UI rewrite.
- Don't add DI containers, use-case classes, repositories or "services" wrapping `apiFetch` until a
  real need appears (a second data source, offline mode). Bespoyasov and Kettmann both call full
  Clean Architecture overkill for a CRUD-style client, and Kettmann puts the cost in plain terms:
  more code and many more files.
- The backend (Fastify, `server/`) owns the business invariants. The client's domain functions
  cover presentation logic: sorting, grouping, counting, labels, visibility rules. Don't duplicate a
  server rule in the client. If the UI needs a value the server can compute, ask for it in the
  contract.

## Server state: TanStack Query

Data path: **component → `queryOptions` / mutation hook in `lib/hooks/<domain>.ts` → `apiFetch` in
`lib/api.ts`.** Never call raw `fetch` in a component.

Since TanStack Query v5, TkDodo (its maintainer) no longer builds query abstractions as custom
hooks. He uses `queryOptions` instead (his "Creating Query Abstractions" post, Feb 2026, supersedes
his 2020 advice). One `queryOptions` object works with `useQuery`, `useSuspenseQuery`, `useQueries`,
`prefetchQuery`, `setQueryData` and `invalidateQueries` alike, while a custom hook works only inside
components.

```ts
// lib/hooks/reviews.ts  (the folder is called "hooks" for history: it is the server-state layer)
export const reviewKeys = {
  all: ["reviews"] as const,
  runs: (prId: string) => [...reviewKeys.all, "runs", prId] as const,
  activeRuns: (prId: string) => [...reviewKeys.all, "active-runs", prId] as const,
};

export const prRunsQueryOptions = (prId: string) =>
  queryOptions({
    queryKey: reviewKeys.runs(prId),
    queryFn: () => api.get<RunSummary[]>(`/pulls/${prId}/runs`),
  });

// component
const { data: runs } = useQuery(prRunsQueryOptions(prId));
// invalidation anywhere, no hook needed
queryClient.invalidateQueries({ queryKey: reviewKeys.runs(prId) });
```

- **One query-key factory per domain file**, ordered from general to specific. Don't put every key
  in one global `queryKeys.ts` (TkDodo "Effective React Query Keys").
- Write a custom hook only when it adds behavior that `queryOptions` can't express: combining
  several queries, an SSE subscription (`useRunEvents`), or derived UI state. The hook then uses the
  `queryOptions`; it doesn't replace them.
- **Mutations** stay hooks (`useCancelRun`). Each mutation owns its cache consequences: which keys
  it invalidates or updates optimistically, and which toast it shows. Components call `mutate` and
  don't know about keys.
- Type the fetch function (`api.get<T>`), not the hook generics. Parse with Zod in the `queryFn` when
  the response must be trusted (see `constants-utils-types.md`).
- Live run logs stream over SSE (`/runs/:id/events`, `useRunEvents` in `lib/hooks/reviews.ts`). An
  `EventSource` is an external system, so an effect inside a dedicated hook is the right tool. Keep
  any new streaming endpoint in its domain file next to that hook, and don't model it as polling.
  When the stream ends, invalidate the affected query keys instead of patching state in components.
- **Never copy server data into `useState`, context or a store.** That creates two sources of truth.
  Read it from the cache, and derive everything else during render.

## Client state ladder

Choose the first step that works (react.dev "Thinking in React", "Passing Data Deeply with Context").
TkDodo also points out that most app state is either server state or URL state:

1. **Derived value.** Compute it during render. It isn't state.
2. **URL.** Tab, filter, selected item, pagination, anything that should survive reload or be
   shareable: `useSearchParams` / route params (the PR detail `?tab=` pattern).
3. **Local `useState` / `useReducer`** in the component that uses it.
4. **Lift up** to the closest common parent.
5. **Context** for a value many distant components read that changes rarely. Use a dedicated
   provider with a `useX()` accessor that throws outside its provider. The current repo is resolved
   only in `RepoProvider` / `useActiveRepo()` (`src/lib/repo-context.tsx`); don't re-derive it from
   `useRepos().data[0]`.
6. **External store** (Zustand or similar). There isn't one today. Add one only for frequently
   changing client state shared across distant trees. Keep actions modeled as events inside the
   store, and export only custom hooks.

- `localStorage` is an external system. Wrap each key in one module (as `repo-context.tsx` does for
  `dd-repo`), not in scattered `localStorage.getItem` calls.

## i18n strings are not logic

User-facing text goes through `useTranslations(ns)` with keys in `messages/en/<ns>.json`. Don't
build sentences with string concatenation in domain functions. Return data, and let the component
format it with the translator.
