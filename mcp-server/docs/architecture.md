# mcp-server — architecture

`devdigest-mcp` is a thin HTTP client of the local DevDigest API exposed as an
MCP server over stdio (decision A in the
[design](../../docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md)). It
holds no keys and no database access; every result comes from the API.

```mermaid
flowchart LR
  CC["Claude Code / MCP client"] -->|"stdio JSON-RPC"| MCP["devdigest-mcp"]
  MCP -->|"HTTP 127.0.0.1:3001"| API["server/ API"]
  MCP -.->|"tsconfig alias (types + Zod parse)"| SH["server/src/vendor/shared"]
```

## Module roles

| Module | Role |
|--------|------|
| `bin/devdigest-mcp.mjs` | registers tsx with this package's tsconfig, imports `src/index.ts`; prints nothing |
| `src/index.ts` | composition: `loadConfig`, API client, real `sleep`/`now`, `StdioServerTransport` |
| `src/server.ts` | `createServer(deps)`: `McpServer` with instructions and the five tools |
| `src/tools/*` | one tool each: schemas, annotations, handler (`try` → `toToolResult`) |
| `src/api-client.ts` | HTTP adapter; parses every response with a shared contract; maps network, 4xx/5xx and 429 to `ToolError` |
| `src/resolve.ts` | the model's terms (`owner/name`, PR number, agent name) → API UUIDs; enforces "agent must be enabled" for runs |
| `src/select.ts` | pure: compact findings, sort/filter/page, latest review per agent, summary lines |
| `src/schemas.ts` | MCP-facing input/output schemas (this package's `zod`; enum values from contracts) |
| `src/config.ts`, `constants.ts`, `errors.ts`, `log.ts` | env (loopback only), limits, `ToolError` messages, stderr log |

## `devdigest_run_agent_on_pr`

```mermaid
sequenceDiagram
  participant C as MCP client
  participant M as devdigest-mcp
  participant A as DevDigest API
  C->>M: tools/call {repo, pr, agent}
  M->>A: GET /repos, GET /repos/:id/pulls, GET /agents
  M->>A: POST /pulls/:prId/review {agentId}
  A-->>M: {runs:[{run_id}]} (run continues in background)
  loop every 2 s until done/failed/cancelled or timeout
    M->>A: GET /pulls/:prId/runs
    M-->>C: notifications/progress (if progressToken)
  end
  M->>A: GET /pulls/:prId/reviews
  M-->>C: {run_id, status, verdict, score, counts, findings}
```

On timeout the result is not an error: `status: "running"` and a pointer to
`devdigest_get_findings` with the `run_id`. A cancelled call stops waiting but
never cancels the run.

## Boundary notes

- "A disabled agent is not run" is enforced here, not in the API (the API
  accepts any `agentId`).
- `latestReviewPerAgent` in `select.ts` repeats
  `server/src/modules/pulls/domain.ts` `pickLatestReviewPerAgent`; keep them in step.
