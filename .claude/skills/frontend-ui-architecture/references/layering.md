# Layering: UI, logic, state, data

Load when deciding where business logic, state or data access belongs.

## The layers

```
Component (markup + composition)
   ↓ calls
Feature hook (React-aware: queries, state, effects)
   ↓ calls
Pure functions (domain logic, mapping, formatting — no React, no I/O)
   ↓ data via
API layer (src/lib/api.ts → apiFetch; the only fetch)
```

| Layer | Allowed | Forbidden |
|---|---|---|
| Component | JSX, event wiring, calling hooks | `fetch`, business rules inline, data mapping |
| Hook | `useQuery`/`useMutation`, `useState`, effects, composing helpers | JSX, raw `fetch` |
| Pure function | Calculations, validation rules, formatting, DTO→view-model | React imports, I/O, globals |
| API layer | Request/response, `ApiError`, schema parsing | UI concerns |

Business logic is **not** inside component bodies. Extract it to a pure function; the hook only wires it to state/queries.

## State by kind (one tool per kind)

| Kind | Tool | Notes |
|---|---|---|
| Server data | TanStack Query | Never copy into `useState`/stores; forms may seed from it in a child component |
| Local UI | `useState` / `useReducer` | Keep close to use; lift only when needed |
| Shared client | Context → Zustand | Composition and several small providers before one global store |
| Form | form lib + Zod schema | Validate at the form boundary |
| URL | search params / route segments | Filters, tabs, selected ids |

Derive instead of store: compute filtered/derived values in render or `select`; store ids, not copied objects; no props mirrored into state.

## TanStack Query conventions

- Wrap queries in domain hooks in `src/lib/hooks/<domain>.ts`; components import hooks, not `useQuery`.
- **Query keys: plain inline arrays, no `queryOptions`, no key factory (decided).** Keep `useQuery({ queryKey, queryFn })` in the domain hook file, as `lib/hooks/*` does today — nothing to migrate. Rules: keys ordered generic→specific (`["agents"]`, `["agents", id]`) so one `invalidateQueries({ queryKey: ["agents"] })` hits the whole family; one key shape per domain; a key used in more than one place in a file (hook + invalidation) becomes a local `const` to avoid silent typos. Revisit `queryOptions` only if a feature starts prefetching on the Next server or using `setQueryData` widely.
- **DTO → view-model (decided):** the API boundary returns the contract shape from `@devdigest/shared` untouched (`queryFn` stays dumb, cache holds the raw shape). Per-screen shaping goes in `select` calling a pure function from `helpers.ts`. Do not map inside `queryFn`, and do not `useMemo` over `data` in the component.
- Errors: `apiFetch` throws on non-2xx; handle expected errors in the component (`isError`), unexpected ones via error boundaries; toasts from the global `QueryCache` handler, not per-query `onError` (removed in v5).

## Hooks vs helpers

- Extract a hook when logic needs state/effects/queries or encapsulates an Effect. Do not wrap a lone `useState`.
- Pure function when it is a calculation — testable without React. A hook that only calls pure functions stays thin.
- No `use` prefix on functions that call no hooks.

## Errors and loading

- Expected failures (validation, failed request) are values the UI handles; unexpected ones reach an error boundary (`error.tsx` per segment in Next).
- Error boundaries do not catch event-handler errors: use `try/catch` and state there.
- Handle loading / error / empty in the component that owns the data, not in the leaf.

## Forms

- Local form state in the form library; schema from `@devdigest/shared` or a local Zod 3 schema (no v4 API).
- Seed from server data in a child component; disable submit while pending; await invalidation, then reset.
