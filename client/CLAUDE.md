# client/ — `@devdigest/web`

- Next.js 15 (App Router) + React 19 studio UI.
- Server state via TanStack Query 5.
- Styling: Tailwind 4. i18n: next-intl.
- Read `./INSIGHTS.md` before working here.

## Commands

```sh
pnpm dev          # :3000, expects the API at NEXT_PUBLIC_API_BASE (default http://localhost:3001)
pnpm test         # vitest + jsdom, fetch mocked — no API needed
pnpm typecheck
pnpm build
```

## Where things live

- `src/app/**/page.tsx`: routes, kept thin.
- `src/app/**/_components/<Name>/`: feature components, colocated.
- `src/lib/api.ts` (`apiFetch`, `ApiError`) + `src/lib/hooks/*`: the only data layer.
- `src/components/`: cross-page chrome (app-shell, diff-viewer, page-shell).
- `src/vendor/ui` (`@devdigest/ui`): design system. `src/vendor/shared` (`@devdigest/shared`): contracts.
- `messages/en/*.json`: UI strings, one file per feature namespace.

## Conventions

- Component folder shape: `<Name>.tsx`, `index.ts`, `<Name>.test.tsx`, plus `helpers.ts`, `constants.ts`, `styles.ts` as needed. Copy a sibling (e.g. `app/agents/_components/AgentCard/`).
- Never call `fetch` from components. Add or extend a hook in `src/lib/hooks/*` that uses `api.*`.
- Import UI only from the `@devdigest/ui` barrel, never from its internal files.
- User-facing text goes through `useTranslations` + `messages/en/<namespace>.json`.
- Live run logs use `EventSource` on `/runs/:id/events` (`src/lib/hooks/reviews.ts`); refetch on stream end.

## Gotchas

- `apiFetch` sets `content-type: application/json` only when a body is sent — keep it that way (Fastify rejects empty JSON bodies).

## Use when

- Adding a route/page or a data hook (route map + API surface) → read `README.md`
- Query keys, polling, what to refresh after an action, live log → read `docs/data-flow.md`
- Changing the Agent runs tab or the findings popover → read `specs/agent-runs-tab.md`
- Building a component — check what the kit already provides → read `src/vendor/ui/README.md`
- Need an endpoint's request/response shape → read `../server/README.md`
