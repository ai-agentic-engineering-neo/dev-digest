# server/src/modules/settings/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Non-secret user preferences (settings CRUD) and LLM provider discovery — enumerates which providers have keys configured.

## Boundaries
- Depends on: `adapters/secrets` (key presence check), `db/`
- Consumed by: `client/` (Settings UI — API keys section, models section)
- Do NOT: store API keys or secrets in the settings table — keys go through `SecretsProvider` → `~/.devdigest/secrets.json`

## Entry points
- `routes.ts` — `GET /settings`, `PUT /settings`, `GET /providers`

## Documentation
- Server README environment: [`../../../../server/README.md#environment`](../../../../server/README.md#environment)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- **`GET /providers`** enumerates which LLM providers have keys configured — used by the client to show available models without exposing key values.
- Settings are non-secret preferences (e.g. default model, UI prefs); secrets (API keys) are write-only via `SecretsProvider`.

## Gotchas
- Writing a key via Settings UI stores it to `~/.devdigest/secrets.json` (mode 0600), not the DB. Portability issue across machines — a vault adapter would be needed for CI/CD.
- `GET /providers` returns presence flags only (never the key values themselves).
