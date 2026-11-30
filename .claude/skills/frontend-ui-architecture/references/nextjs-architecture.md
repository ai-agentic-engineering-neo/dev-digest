# Next.js App Router — architecture

Load when deciding Server vs Client placement, where data access and mutations live, or how routes are structured. File conventions, metadata and optimization are in `next-best-practices`. Repo runs **Next 15**: Next 16 docs describe `proxy` (was `middleware`), Cache Components, `updateTag`, `catchError` — do not apply those to this repo without checking.

## Which data model does this repo use?

`client/` reads and writes through a **separate Fastify API** (`src/lib/api.ts` + TanStack hooks) — the *HTTP API model*. Do not introduce a Data Access Layer or Server Actions unless a feature genuinely moves fetching/mutation to the Next server; if it does, adopt the model below consistently for that feature and do not mix it with component-level access.

## Server vs Client Components

- Layouts and pages are Server Components. Put `'use client'` on small interactive leaves, not whole subtrees.
- Pass Server Components as `children`/props into Client Components (they stay server-rendered). A Client Component cannot import a Server Component.
- Providers live in a `'use client'` component that takes `children`; mount as deep as possible, not around `<html>`.
- Only serializable props cross the boundary. Functions cannot, except Server Functions passed as `action`/`*Action` props.
- Compound components with static members (`Menu.Item`) break across the boundary — use named exports.
- Wrap third-party client-only components in a thin `'use client'` file. Use `server-only`/`client-only` to fail the build on misuse.

## Thin routes

- `page.tsx` composes feature components and passes params; no business logic.
- Route-specific UI in `app/<route>/_components/`; `_folders` are private, `(groups)` organize without changing the URL.
- Hierarchy: layout > template > error > loading > not-found > page. Scope `loading.tsx`/`error.tsx` per segment for granular recovery.
- Parallel (`@slot`) + intercepting routes for URL-addressable modals; provide `default.js`; each slot has its own loading/error UI.

## If fetching/mutating on the Next server

- **Data Access Layer:** a `server-only` module that does authn/authz and returns minimal DTOs; the only place reading secrets. Pages call DAL functions; never `fetch` your own Route Handlers from Server Components.
- **Server Actions = mutations only** (they are queued and are public POST endpoints). Each one: validate input (Zod 3), authenticate, authorize/ownership from the session, mutate via the DAL, `revalidate*` before `redirect`, return minimal data or error values. Define in a `'use server'` file; Client Components only import them.
- **Route Handlers** only for external consumers: webhooks, OAuth callbacks, non-HTML responses, BFF proxying.
- **Middleware** is an optimistic pre-filter, never the security boundary; matcher exclusions also skip Server Action POSTs. **No auth gates in layouts** (they do not re-render on navigation).
- **TanStack Query hydration:** new `QueryClient` per server request; prefetch in a Server Component, `dehydrate` into `<HydrationBoundary>`, consume with `useSuspenseQuery` in a client component. Server prefetches, client owns later updates.

## Errors

Expected errors are return values (`useActionState` or query state); unexpected ones go to the segment's `error.tsx`; missing resources use `notFound()`/`not-found.tsx`; `global-error.tsx` must render `html`/`body`.

## Environment

Server-only by default; `NEXT_PUBLIC_*` is inlined at build time (frozen per build); dynamic `process.env[x]` is not inlined. One validated config module; secrets only on the server.

## i18n (next-intl)

`i18n/request.ts` with `getRequestConfig`; `NextIntlClientProvider` in the root layout for client components; `getTranslations`/`useTranslations` in server/client code; strings in `messages/en/<namespace>.json`.

## Testing

Vitest cannot render async Server Components: keep logic in pure functions/DAL, keep async server components thin, cover them with e2e.
