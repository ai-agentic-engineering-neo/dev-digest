# ADR 0001: devdigest-mcp is a thin HTTP client, bundled and registered on demand

**Status:** accepted · **Date:** 2026-12-02 · **Scope:** `mcp/`, `scripts/mcp.sh`

## Context

Coding agents need DevDigest (run a reviewer, read findings, fetch conventions) without the web UI. The MCP server could be built in several ways, and each choice has a trap:

- Run progress is published on `RunBus`, which lives in memory inside the API process (`server/src/platform/sse.ts`). A second process cannot subscribe to it.
- `@devdigest/shared` is vendored in `server/src/vendor/shared` and reached through a tsconfig path alias. Claude Code starts the server with an unknown cwd, and `tsx` looks for `tsconfig` from the cwd.
- The MCP client may pass `structuredContent` and text to the model. Untrusted text (findings, files from a clone) is only protected by a wrapper in text.
- `server/` depcruise and the `onion-check` hook cover only `server/src` and `reviewer-core/src`.
- A project `.mcp.json` makes Claude Code start the server in every session.

## Decision

- **Thin HTTP client.** `mcp/` calls the running API (`DEVDIGEST_API_URL`, default `http://127.0.0.1:3001`) and never imports `server/` code or the database. It has no secrets. Contracts come from `@devdigest/shared` (server copy) through the alias. Two read routes were added to the API for it: `GET /runs/:id` and `GET /repos/:id/conventions`.
- **tsup bundle instead of `tsx`.** `npm run build` writes `dist/index.js` with `@devdigest/shared` inlined (`noExternal`); `zod` and the SDK stay external, so one `zod` instance runs. The cost is a build step after every clone and after changes (`./scripts/mcp.sh build`).
- **Polling instead of SSE.** `run_agent_on_pr` polls `GET /runs/:id` every 3 s for up to 5 minutes. Run status in the database survives an API restart and is easy to fake in tests. The cost is that progress notifications carry elapsed time, not run events.
- **Text-only results.** No tool returns `structuredContent` or an `outputSchema`. Untrusted content is wrapped in `<devdigest-data>` with the closing tag escaped, and a wrapper does not apply inside `structuredContent`. Text only also avoids sending the same data twice. Every text passes `redact()` and a 30,000-character cap.
- **Own dependency-cruiser.** `mcp/.dependency-cruiser.cjs` (`npm run arch`) enforces `domain` ← `api` ← `tools` ← entry, keeps the SDK at the edge, and forbids imports of `server/`, `client/` and `reviewer-core/` other than the shared contracts.
- **On-demand registration.** There is no `.mcp.json`. `./scripts/mcp.sh connect` runs `claude mcp add devdigest --scope local` with the absolute path to `mcp/dist/index.js`; `disconnect`, `status`, `inspect` and `build` are the other subcommands. The script never starts the API and `./scripts/dev.sh` does not mention MCP.

## Consequences

- The API must be running for any tool to work; the error text says how to start it (`./scripts/dev.sh --no-client`).
- A stale `dist/` is the usual cause of odd behaviour. `connect` and `inspect` rebuild when `mcp/src` or `server/src/vendor/shared` is newer than `dist/`.
- A change to a shared contract can break the `mcp` typecheck and build, which is why the `mcp` CI workflow also watches `server/src/vendor/shared/**`.
- Polling shares the API's per-IP rate limit with the UI (about 20 requests a minute per waiting call). A 429 while polling is retried after 10 s.
- Each new layer rule must be proven by a temporary violating import, because an unresolved SDK import makes a rule pass silently (see `mcp/INSIGHTS.md`).

## Follow-up

- Streaming run events (SSE) would give live progress text. It needs an SSE parser in `api/` and a change to the wait loop.
- `get_blast_radius` is a placeholder until the blast-radius feature exists.
