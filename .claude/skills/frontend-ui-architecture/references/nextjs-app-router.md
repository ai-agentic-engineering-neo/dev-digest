# Next.js App Router — architecture

Where code lives in an App Router app, and how the server/client split shapes the
layout. This file covers mechanics only where they affect structure. For the mechanics
themselves (special files, RSC error detection, caching) use `next-best-practices`.

Sources (numbers refer to [README.md](../README.md)): #1, #2, #57–#72.

## Contents
1. `app/` is the routing layer
2. Three ways to organize feature code
3. The server/client boundary
4. Choose one data-access model
5. Reads, mutations, Route Handlers
6. Talking to a separate backend
7. Auth placement
8. Providers and TanStack Query
9. Checklist

---

## 1. `app/` is the routing layer

- `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx` define **routes and their shells**.
  A page reads `params`/`searchParams`, composes feature views, and optionally starts
  data loading. It does not hold business logic or large JSX.
- Files in `app/` are private unless they are `page`/`route` files. Use `_folders` anyway
  (`_components/`, `_lib/`) so the intent is visible and future file conventions can't clash.
- `(group)` folders organize routes and share layouts without changing URLs. Use them for
  sections (`(marketing)`, `(dashboard)`), not as a substitute for feature folders.

```tsx
// app/agents/page.tsx — thin route entry
import { AgentsListView } from "./_components/AgentsListView";

export default function AgentsPage() {
  return <AgentsListView />;
}
```

## 2. Three ways to organize feature code

Next.js is unopinionated. All three are valid. **Pick one, write it in the project docs,
and stay consistent.**

| Strategy | Layout | Good for |
|---|---|---|
| **A. Colocate in `app/`** | `app/<route>/_components/<Name>/`, `app/<route>/_lib/`; cross-route code promoted to `src/features/<domain>/` or `src/components/` | Most apps. Code sits next to the route that uses it. |
| **B. Feature folders** | `app/` holds only thin pages; all UI and logic in `src/features/<domain>/{components,queries,actions,model}` | Many routes that share one domain |
| **C. Feature-Sliced Design** | Root `app/` only re-exports from `src/_pages/<x>`; layers `_app, _pages, widgets, features, entities, shared` in `src/` | Large teams that want lint-enforced layers (Steiger) |

Strategy A plus the promotion ladder from SKILL.md §1 is the default of this skill.
It starts colocated and promotes to `src/features/` only when a second route needs the code.

FSD specifics, if you choose C: rename the FSD `app`/`pages` layers to `_app`/`_pages`
to avoid clashing with Next.js. Re-export pages (`export { ExamplePage as default } from
'@/_pages/example'`). Give a slice that mixes server and client code an `index.server.ts`
public API, so server modules don't leak into the client graph.

## 3. The server/client boundary

- `'use client'` is a **module-graph boundary**: the marked module *and everything it
  imports* become client code. It is not a label for "this file runs in the browser"
  (Dan Abramov: "`'use client'` is a typed `<script>`", "`'use server'` is a typed `fetch()`").
- Put `'use client'` **at the entry of a client subtree**, not on every file inside it.
  Push it to the interactive leaf: a `LikeButton`, not the whole `PostPage`.
- **Pass server content as `children`/props** into client components instead of importing
  it. Components passed this way stay in the server graph.
- Wrap third-party client-only components in your own small `'use client'` file. Don't
  mark the shared parent.
- Only **serializable** data crosses from server to client. Send minimal props (an id and
  a title, not a full `User` row): it keeps the client interface small and avoids leaking fields.
- Compound statics (`Menu.Item`) don't survive the boundary. Use named exports
  (`MenuItem`) when a Server Component needs them.
- Use a Client Component only for state that changes in the browser. `<details>`,
  `<form action>` and `<video controls>` need no JavaScript of your own.

## 4. Choose one data-access model

From the Next.js security guide and Sebastian Markbåge's post. **Stick to one approach**,
because mixing them makes it unclear where authorization happens.

| Model | When | Shape |
|---|---|---|
| **HTTP APIs** | A separate backend exists (REST/GraphQL), or a large existing org | Server Components and/or client hooks call the backend over HTTP. The backend does auth; Next.js applies zero trust. |
| **Data Access Layer (DAL)** | New full-stack Next.js apps that own their database | `data/*.ts` modules with `import 'server-only'`; each function takes the current user, checks access, returns a minimal DTO. Only the DAL reads `process.env` and the DB. |
| **Component-level access** | Prototypes and learning only | Queries inside Server Components. Don't ship it. |

DAL sketch:

```ts
// data/agents.ts
import "server-only";
import { getCurrentUser } from "./auth";

export async function getAgentDTO(id: string) {
  const user = await getCurrentUser();
  const row = await db.agent.findUnique({ where: { id } });
  if (!row || !canView(user, row)) return null;
  return { id: row.id, name: row.name, model: row.model }; // only what the UI needs
}
```

## 5. Reads, mutations, Route Handlers

| Need | Use | Avoid |
|---|---|---|
| Read data for a page | Server Component (direct call to DAL/backend), or a client query hook | A Server Component calling your own `/api` Route Handler (extra hop; breaks prerender) |
| Mutate | Server Action (thin: validate input → call DAL → revalidate), or `useMutation` against the backend | Mutations during render; cookie writes in Server Components |
| Fetch from the client | Query library (TanStack Query/SWR) | Server Actions as a `queryFn`: they run one after another, not in parallel |
| Public HTTP endpoint, webhook, OAuth callback, proxy | Route Handler (`app/api/.../route.ts`) | Using Route Handlers as an internal layer between your own server code |

Where Server Actions go: route-specific ones live beside the route (`app/<route>/actions.ts`).
Ones shared by several routes live in the feature (`src/features/<domain>/actions.ts`).
Each file starts with `'use server'`. Treat every argument as hostile input: validate it
(e.g. with Zod) and re-check authorization.

## 6. Talking to a separate backend

- Keep **one API client module** (base URL, headers, error normalization) and build every
  query/mutation on it. Components never see URLs.
- Read the base URL from one config module. `NEXT_PUBLIC_*` values are inlined into the
  client bundle: never put secrets there.
- Same-origin proxy options:
  - `rewrites` in `next.config` for plain pass-through (simplest; avoids CORS);
  - a catch-all Route Handler `app/api/[...slug]/route.ts` with an **allow-list** of
    endpoints, when you must add a server-side token, validate, or transform. Don't forward
    every incoming header (it leaks `Cookie`/`Authorization`).
- If the app is client-heavy (SPA-style), that is a valid choice: Next.js supports strict
  SPAs and lets you adopt server features step by step.

## 7. Auth placement

- `proxy.ts` (formerly `middleware.ts`) is for **optimistic** redirects and early rejects
  only. It is not an authorization layer.
- A check in a layout or page does **not** protect Server Actions or Route Handlers. They
  are separate public entry points.
- Authorize where the data is read or written: in the DAL function or the backend, and
  again inside every Server Action and Route Handler.

## 8. Providers and TanStack Query

- Providers live in a `'use client'` `providers.tsx` and are rendered from the **narrowest
  layout** that needs them, not the root by default. A narrower provider means less client
  code and fewer re-renders.
- `getQueryClient()`: a new client per request on the server, one shared client in the browser.
- To share a query between a server prefetch and a client hook, put its key and options in
  one module per feature (`agents-queries.ts` exporting `agentQueryOptions(id)`). That
  module must import neither `server-only` nor client-only code.
- Prefetch in a Server Component + `<HydrationBoundary>` only when it pays off (first paint
  matters, SEO). TanStack's own advice for new RSC apps: don't add React Query until you need it;
  for client-heavy apps that already use it, client-only fetching is fine.
- Pass a **promise** from a layout to a client context and unwrap it with `use()` under
  `<Suspense>` when a client subtree needs server-started data without a query library.

## 9. Checklist

- [ ] Pages are thin; feature UI lives in `_components/` or `src/features/`.
- [ ] The project docs name its feature-code strategy (A/B/C) and its data-access model.
- [ ] `'use client'` sits at subtree entries, as low as possible; no page/layout is client "just because".
- [ ] Server-only modules start with `import 'server-only'` and return DTOs; env is read in one config/DAL module.
- [ ] No Server Component calls its own Route Handler; no Server Action is used as a fetcher.
- [ ] Every Server Action and Route Handler validates input and checks auth itself.
- [ ] Providers sit on the narrowest subtree; query options shared by server and client live in one neutral module.
