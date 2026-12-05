# mcp insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Context] The stdio transport closes itself on stdin EOF, but an in-flight `fetch` can keep the process alive.** Replacing `transport.onclose` breaks the SDK's own handler → set `server.server.onclose` after `connect()` and exit explicitly there. (2026-12-05, src/index.ts)
- **[Mistake] In Zod 4 a `.refine` still runs after an earlier format check on the same schema failed.** `new URL()` in the loopback refine threw on `not a url` → add `abort: true` to the format check or guard inside the refine (`URL.canParse`). (2026-12-05, src/config.ts `ApiUrl`)
- **[Decision] The drift test has its own tsconfig.** The shared kernel needs `zod` → `zod/v3`, which would push mcp's Zod 4 code onto v3 types → paths live only in `tsconfig.drift.json`, and boundary schemas import `'zod/v4'` (same classes as `'zod'`). (2026-12-05, tsconfig.drift.json, src/api/schemas.ts)
- **[Mistake] `ctx.mcpReq.signal` also aborts when the connection closes.** It aborts with `SdkError` code `ConnectionClosed` on stdin close and with the client's raw reason on `notifications/cancelled` → check `reason.code` before cancelling a paid run; never cancel on close or for an attached run. (2026-12-05, src/tools/run-agent-on-pr.ts `isConnectionClosed`)
- **[Decision] MCP TS SDK v2 needs Zod ≥4.2.** Zod 3 schemas break `tools/list` (`-32603`), and the `zod/v4` subpath of zod 3.25 drops `.describe()` texts → mcp/ uses Zod 4 while the rest of the repo stays on 3.25 (no shared runtime code). (2026-12-05, package.json, specs/M4-mcp.md "Spike results")
