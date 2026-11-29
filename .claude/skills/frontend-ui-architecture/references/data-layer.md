# Data layer: api → hooks → helpers → component

```
component (render + events)
   │ calls
lib/hooks/<domain>.ts   useQuery / useMutation / SSE, <domain>Keys, invalidation
   │ calls
lib/api.ts              apiFetch / api.get|post|put|delete, ApiError normalization
   │ HTTP
Fastify API (server/)   business rules, auth, persistence, LLM: the source of truth
```

Pure domain rules (sorting, filtering, counting, derived flags) live in `helpers.ts` and get called by both hooks and components.

## Query-key factory (D2)

One factory per domain file, exported next to the hooks that use it. Keep the existing string prefixes when migrating, so the cache stays compatible.

```ts
// lib/hooks/reviews.ts
export const reviewKeys = {
  all: ["reviews"] as const,
  byPr: (prId: string) => ["reviews", prId] as const,
  activeRuns: (prId: string) => ["pr-active-runs", prId] as const,
  runs: (prId: string) => ["pr-runs", prId] as const,
};

export function usePrActiveRuns(prId: string | null | undefined) {
  return useQuery({
    queryKey: reviewKeys.activeRuns(prId ?? ""),
    queryFn: () => api.get<ActiveRun[]>(`/pulls/${prId}/runs/active`),
    enabled: !!prId,
    refetchInterval: (q) => ((q.state.data?.length ?? 0) > 0 ? 4000 : false),
  });
}
```

```ts
// lib/hooks/agents.ts
export const agentKeys = {
  all: ["agents"] as const,
  detail: (id: string) => ["agent", id] as const,
  providerModels: (provider: string) => ["provider-models", provider] as const,
};
```

## Invalidation belongs to mutations (D3)

❌ Today: the page reaches into the cache with hand-written keys.

```tsx
const qc = useQueryClient();
const invalidateActiveRuns = () => qc.invalidateQueries({ queryKey: ["pr-active-runs", prId] });
```

✅ The hook owns it.

```ts
// lib/hooks/reviews.ts
export function useRunSettled(prId: string | null) {
  const qc = useQueryClient();
  return React.useCallback(() => {
    if (!prId) return;
    qc.invalidateQueries({ queryKey: reviewKeys.activeRuns(prId) });
    qc.invalidateQueries({ queryKey: reviewKeys.runs(prId) });
    qc.invalidateQueries({ queryKey: reviewKeys.byPr(prId) });
  }, [qc, prId]);
}

// Already the right shape today. Only the inline keys need to move to reviewKeys.
export function useDeleteRun(prId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => api.del<{ ok: boolean }>(`/runs/${runId}`),
    onSuccess: () => {
      if (!prId) return;
      qc.invalidateQueries({ queryKey: reviewKeys.runs(prId) });
      qc.invalidateQueries({ queryKey: reviewKeys.byPr(prId) });
    },
  });
}
```

The component then calls `const onRunDone = useRunSettled(prId)`, with no `useQueryClient` and no key strings.

## Business logic placement (D4, C2)

| Logic | Where |
|---|---|
| Must be enforced (permissions, validation, cost, scoring) | `server/`. The client never decides |
| Display rule over server data (sort by severity, hide low confidence, count) | `helpers.ts` pure function |
| Fetching, caching, polling, SSE, refetch-after-mutation | `lib/hooks/<domain>.ts` |
| Composing several hooks + URL state for one screen | `_components/<Route>View/use-<route>-state.ts` |
| Rendering, event wiring | component |

## State placement (D5)

| State | Home | DevDigest example |
|---|---|---|
| Server data | TanStack Query cache | reviews, runs, agents |
| Local UI | lowest owning component | FindingsPanel severity filter (see client INSIGHTS) |
| Navigable or shareable | URL search params | `?tab=findings`, `?trace=<runId>` |
| Cross-cutting | context provider in `lib/` | theme, toast, active repo |
| Global client store | none. Ask before adding one | — |

## Why no Server Actions / DAL (D6)

The Next.js data-security guide lists three approaches: external HTTP API, Data Access Layer, and component-level access. It recommends picking one and not mixing them. DevDigest's backend is the Fastify `server/` module, so `client/` uses the **HTTP API** approach only. A DAL or Server Actions here would duplicate server rules and spread secrets into the web module.
