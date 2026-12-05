# mcp-server — insights

What the code of this module does not show: lasting facts about it, and the
lessons of past work sessions. Read it before working here. It is the one place
for this knowledge: the `engineering-insights` skill appends to it, and people
edit it.

- **Key Facts** is curated. Edit or remove an entry when it stops being true.
  Format: `### YYYY-MM-DD — short title`, then **What happened**, **Why** and
  **Rule**.
- Every other section is append-only. Add entries, never rewrite or delete
  them; correct one by appending a new dated entry that names it. Format:
  `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`


## Key Facts

## What Works

- 2026-12-05 — To check CI behaviour (no `server/node_modules`) locally, copy `server/src/vendor/shared` and `git archive HEAD mcp-server` into a scratch dir with the same layout, `npm ci`, then typecheck and test: the vitest `zod` alias must carry the contract files there, and the stdio test must report skipped. Evidence: mcp-server/vitest.config.ts:11
- 2026-12-05 — The stdio smoke test passes on code that already exists, so prove it can fail by planting `process.stdout.write('hello\n')` in the bin: the test must fail with `"hello" is not valid JSON`; then revert. Evidence: mcp-server/test/stdio.test.ts:48
- 2026-12-05 — Correction to the CI-simulation entry above: also copy `server/package.json` into the scratch layout (CI has it); without it the bin fails to load the contracts and the result does not reflect CI. Evidence: mcp-server/test/stdio.test.ts:13

## What Doesn't Work
- 2026-12-05 — Throwing a give-up error inside the polling `try` in `waitForRun` gets swallowed by the poll-failure `catch` and the loop runs to the timeout; raise loop-ending errors (missing run, cancel) after the `try/catch`. Evidence: mcp-server/src/tools/run-agent-on-pr.ts:127

## Codebase Patterns

## Tool & Library Notes

- 2026-12-05 — `McpServer.registerTool` (SDK 1.32.2) fails typecheck with TS2589 "type instantiation is excessively deep" when called generically over our Zod 3 raw shapes; call it through a loose function type and keep the handler typed by `ToolDefinition`. The server test's real `callTool` proves SDK validation still works. Evidence: mcp-server/src/server.ts:25
- 2026-12-05 — tsx `register({ tsconfig })` in the bin applies this package's `paths` (`zod` → `./node_modules/zod`) to files outside the project too, so the shared contracts need no `server/node_modules`; they do need `server/package.json` beside them (`"type": "module"`), or they load as CJS and fail. Gate anything that runs the bin on `server/package.json`, not on server deps. Evidence: mcp-server/test/stdio.test.ts:13
- 2026-12-05 — A structuredContent that does not match a tool's outputSchema does not throw in the handler or in `client.callTool`: the client gets `isError: true` with `MCP error -32602: Output validation error: …` as text. Direct handler calls in tests never run that check, so assert `isError` falsy through an `InMemoryTransport` client for every non-error branch (`test/server-output.test.ts`). Evidence: mcp-server/test/server-output.test.ts:50
- 2026-12-05 — The `devdigest` MCP server Claude Code is connected to keeps running the code from session start, so after changing a tool its deferred schema and behaviour are stale. Exercise the new code with `npm run call -- <tool> '<json args>'` (spawns a fresh stdio server against the live API), or restart the session. Evidence: mcp-server/package.json:19

## Decisions

## Recurring Errors & Fixes

## Session Notes

- 2026-12-05 — Built devdigest-mcp (plan docs/plans/devdigest-mcp.md, S0–S13, M1, M2); added the CI-simulation, stdio-RED and registerTool TS2589 notes.
- 2026-12-05 — Final review fixes: stdio test now runs in CI; corrected the server/node_modules belief.
- 2026-12-05 — Closed the deferred minors from the final review (URL query/hash, wording, crash exit, vanished run, SDK output validation and abort/progress/failed tests).
- 2026-12-05 — `devdigest_get_blast_radius` implemented over `GET /pulls/:id/blast`; `npm run call` output matched the route JSON field for field on DanZhul/dev-digest #17.

## Open Questions
