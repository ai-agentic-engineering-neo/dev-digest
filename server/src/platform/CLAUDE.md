# server/src/platform/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Application infrastructure — DI container, config loading, error handling, and local-only security guard.

## Boundaries
- Depends on: all adapters (platform is the composition root), `@devdigest/shared`
- Consumed by: `server/src/server.ts` (bootstrap) and `server/src/app.ts` (plugin registration)
- Do NOT: add business logic here — platform is infrastructure only

## Entry points
- `container.ts` — `Container`: constructs and holds all adapter instances; swap adapters here for tests
- `config.ts` — `AppConfig`, `loadConfig()`: env → typed struct; all secrets are optional
- `errors.ts` — `AppError`: structured error class; shared error handler maps to HTTP status codes (validation → 422, AppError → status, unhandled → 500)
- `local-only.ts` — DNS-rebinding + `Origin` guard; rejects requests from non-localhost origins unless `API_ALLOWED_HOSTS` is set

## Documentation
- Server README DI flow: [`../../README.md#request--di-flow`](../../README.md#request--di-flow)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- **Adapters injected, never imported in modules.** `container.ts` is the single wiring point.
- **All secrets are optional in `AppConfig`.** Keys go through `SecretsProvider` → `~/.devdigest/secrets.json`; `process.env` is fallback.
- **`local-only.ts` is the security perimeter.** API_HOST defaults to `127.0.0.1` — only change it behind your own access control.

## Gotchas
- `local-only.ts` will reject cross-origin requests that don't match `API_ALLOWED_HOSTS` — if the client and API are on different origins, this guard fires before any route handler.
- `loadConfig()` marks secrets optional so the server boots without keys; missing keys surface at request time (when the adapter is used), not at startup.
