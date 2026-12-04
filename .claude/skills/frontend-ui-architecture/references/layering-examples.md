# Layering examples (before → after)

Concrete refactors for SKILL.md §4. Each example shows the smell, the fixed code and
where each piece ends up. Paths use the default layout: component folder → route
`_lib/` → `src/features/<domain>/` → shared.

## Contents
1. Fetching inside a component → query hook
2. Query keys and options in one place per feature
3. Mapping the API shape at the edge
4. Business rules out of JSX → pure domain functions
5. Fat component → colocated `useThing()` hook
6. Multi-step workflow → use case + wiring hook
7. Derived state in an Effect → compute during render
8. Promotion in practice

---

## 1. Fetching inside a component → query hook

**Before**: the component owns the URL, loading, errors and caching.

```tsx
function AgentsList() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_BASE}/agents`)
      .then((r) => r.json())
      .then((data) => { setAgents(data); setLoading(false); });
  }, []);
  if (loading) return <Spinner />;
  return <ul>{agents.map((a) => <li key={a.id}>{a.name}</li>)}</ul>;
}
```

**After**: the component renders; the data layer fetches.

```ts
// src/lib/api.ts (infra, one per app): base URL + error normalization
export const api = { get: <T,>(path: string) => apiFetch<T>(path) /* … */ };

// src/features/agents/queries.ts (or src/lib/hooks/agents.ts): data layer
export function useAgents() {
  return useQuery(agentsQueryOptions());
}
```

```tsx
// AgentsList.tsx: view
function AgentsList() {
  const { data: agents, isPending } = useAgents();
  if (isPending) return <Spinner />;
  return <ul>{agents?.map((a) => <li key={a.id}>{a.name}</li>)}</ul>;
}
```

## 2. Query keys and options in one place per feature

Inline keys drift apart (`["agent", id]` in one file, `["agents", id]` in another), and then
invalidation silently misses. Keep the keys and options together and export only what
callers need.

```ts
// src/features/agents/queries.ts
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const agentKeys = {
  all: ["agents"] as const,
  detail: (id: string) => [...agentKeys.all, id] as const,
};

export const agentsQueryOptions = () =>
  queryOptions({ queryKey: agentKeys.all, queryFn: () => api.get<Agent[]>("/agents") });

export const agentQueryOptions = (id: string) =>
  queryOptions({ queryKey: agentKeys.detail(id), queryFn: () => api.get<Agent>(`/agents/${id}`) });

export const useAgent = (id: string) => useQuery(agentQueryOptions(id));

export function useDeleteAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/agents/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: agentKeys.all }), // hits list + details
  });
}
```

## 3. Mapping the API shape at the edge

**Before**: every component repeats fallbacks and renames.

```tsx
<span>{run.cost_usd != null ? `$${run.cost_usd.toFixed(2)}` : "—"}</span>
```

**After**: one mapper (or `select`) next to the fetcher; components get the UI shape.

```ts
// src/features/runs/mappers.ts
export function toRunView(dto: RunDTO): RunView {
  return { id: dto.id, costLabel: dto.cost_usd == null ? "—" : formatUsd(dto.cost_usd) };
}

// queries.ts
useQuery({ ...runQueryOptions(id), select: toRunView });
```

`formatUsd` is generic, so it lives in `src/utils/format-usd.ts`. `toRunView` is domain
code, so it stays in the runs feature.

## 4. Business rules out of JSX → pure domain functions

**Before**: the rule is buried in render, so nobody can test it alone.

```tsx
{findings.filter((f) => f.severity === "critical" || (f.severity === "high" && !f.dismissed)).length > 0 &&
  <Banner>Blocking issues</Banner>}
```

**After**: a named, testable rule with no React import.

```ts
// src/features/reviews/model/blocking.ts  (or FindingsPanel/helpers.ts if only one component uses it)
export function isBlocking(f: Finding): boolean {
  return f.severity === "critical" || (f.severity === "high" && !f.dismissed);
}
export const hasBlockingFindings = (fs: Finding[]) => fs.some(isBlocking);
```

```tsx
{hasBlockingFindings(findings) && <Banner>Blocking issues</Banner>}
```

Scope check: start in the component's `helpers.ts`. Move to the feature's `model/` when a
second component (or the server) needs the same rule.

## 5. Fat component → colocated `useThing()` hook

When state, handlers and effects take up most of a component, move them into a hook
beside it. The component then reads as "call the hook, render the JSX". The hook stays
private to the folder until something else needs it.

```
AgentEditor/
├── AgentEditor.tsx       # const ed = useAgentEditor(agentId); return <form …/>
├── useAgentEditor.ts     # draft state, validation, save mutation, dirty tracking
└── helpers.ts            # pure: diffAgent(draft, saved), validateDraft(draft)
```

Keep the pure parts (`validateDraft`) in `helpers.ts`, not inside the hook. That way they
can be tested without rendering anything.

## 6. Multi-step workflow → use case + wiring hook

Only when an action has real branching and error paths. A single `POST` doesn't qualify.

```ts
// src/features/reviews/application/start-review.ts — no React
export async function startReview(
  input: { repoId: string; prNumber: number; agentIds: string[] },
  deps: { getPull: GetPull; createRun: CreateRun; notify: Notify },
): Promise<{ error?: "no-agents" | "pr-closed"; runId?: string }> {
  if (input.agentIds.length === 0) return { error: "no-agents" };
  const pr = await deps.getPull(input.repoId, input.prNumber);
  if (pr.state === "closed") return { error: "pr-closed" };
  const run = await deps.createRun(input);
  deps.notify(run.id);
  return { runId: run.id };
}

// src/features/reviews/useStartReview.ts — wiring only
export function useStartReview() {
  const notify = useToast();
  return useCallback(
    (input: StartReviewInput) =>
      startReview(input, { getPull: api.getPull, createRun: api.createRun, notify }),
    [notify],
  );
}
```

Unit tests call `startReview` with fake dependencies and cover each branch. No rendering is needed.

## 7. Derived state in an Effect → compute during render

```tsx
// Before: two sources of truth, an extra render, and a stale frame
const [visible, setVisible] = useState<Finding[]>([]);
useEffect(() => { setVisible(findings.filter((f) => !f.dismissed)); }, [findings]);

// After
const visible = findings.filter((f) => !f.dismissed); // useMemo only if measurably expensive
```

## 8. Promotion in practice

1. `modelColor()` starts in `AgentCard/helpers.ts`.
2. `AgentEditor` (same route) needs it too → move it to `app/agents/_lib/model-color.ts`.
3. The reviews route needs it as well → move it to `src/features/agents/model/model-color.ts`.
   (If it had nothing agent-specific, it would go to `src/utils/` instead.)
4. At each step: move the file, update every import, run typecheck and tests. Never leave a
   re-export at the old path "for compatibility": inside an app it only hides the dependency.
