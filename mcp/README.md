# devdigest-mcp

An MCP server (stdio) that lets AI coding agents such as Claude Code use DevDigest: list review agents, run a review
on a pull request, read findings and read the repo's coding conventions. It is a thin adapter over the DevDigest HTTP
API: it holds no data of its own and does not import `server/` code at runtime. Design and decisions:
[specs/M4-mcp.md](specs/M4-mcp.md).

A standalone npm package (own `package.json` and `package-lock.json`, not a workspace). SDK:
`@modelcontextprotocol/server` v2 with Zod 4. Zod 4 is used only inside `mcp/`; the rest of the repo stays on Zod 3.

## Prerequisites

- The DevDigest API is running on `127.0.0.1:3001`. Start it from the repo root with `./scripts/dev.sh`. Without it
  every tool returns an error that says so.
- Node >= 22.

## Build

From the repo root:

```bash
npm --prefix mcp ci && npm --prefix mcp run build   # writes mcp/dist/ (gitignored)
```

`./scripts/dev.sh` builds `mcp/` only when `mcp/dist/index.js` is missing. **After pulling changes to `mcp/`, rebuild**
(`npm --prefix mcp run build`) and reconnect the server in your client, or it keeps running the old build.

## Connect in Claude Code

The repo root has a project `.mcp.json` that runs `node mcp/dist/index.js` with
`DEVDIGEST_API_URL=http://127.0.0.1:3001`. Start Claude Code from the repo root, approve the `devdigest` server when
asked on first use, then check its status with `/mcp` (reconnect from there after a rebuild).

## MCP Inspector

```bash
npx @modelcontextprotocol/inspector node mcp/dist/index.js
```

The Inspector needs Node >= 22.23.4 (or >= 24.22.1).

## Configuration

Environment variables, validated at startup. An invalid value prints the reason to stderr and the process exits with
code 1.

| Variable | Default | Meaning |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | DevDigest API base URL. Loopback only (`127.0.0.1`, `localhost`, `[::1]`); any other host is rejected. |
| `DEVDIGEST_MCP_MAX_WAIT_MS` | `600000` (10 min) | How long `run_agent_on_pr` waits for a run before returning `status: "running"`. |
| `DEVDIGEST_MCP_POLL_MS` | `3000` (min `1000`) | Poll interval while waiting for a run. |
| `DEVDIGEST_MCP_HTTP_TIMEOUT_MS` | `30000` | Timeout of each HTTP request to the API. |

stdout carries MCP protocol messages only; all logs go to stderr. The process exits with code 0 when stdin closes or on
SIGINT/SIGTERM. Shutting down does not cancel review runs on the server.

## Tools

`repo` is `owner/name` (the repo must already be added in DevDigest); `pr` is the PR number (the PR must already be
imported, which the web UI does on the repo's Pull Requests page).

| Tool | What it does | Access |
|---|---|---|
| `list_agents` | Lists the review agents: name, id, model, enabled. Call it first to get a valid `agent`. | read |
| `run_agent_on_pr` | Runs one agent on a PR (`repo`, `pr`, `agent`) and waits for the verdict, score and findings. If that agent is already reviewing the PR, it waits for that run instead of starting a second one. Uses a paid LLM. | write |
| `get_findings` | Returns findings of finished reviews (`repo`, `pr`; optional `run_id`, `agent`, `severity`, `limit`, `response_format`). Without `run_id`: the latest review of each agent. No LLM cost. | read |
| `get_conventions` | Returns the repo's coding conventions (`accepted` by default; `status`, `limit`, `response_format`). | read |
| `get_blast_radius` | Stub. Always returns an error that points to `get_findings` and `get_conventions`. | read |

## Long runs

`run_agent_on_pr` blocks while the review runs and sends progress notifications when the client asks for them. After
`DEVDIGEST_MCP_MAX_WAIT_MS` it returns `status: "running"` with a `run_id`; call `get_findings` with that `run_id`
later to read the result. Cancelling the tool call from the client cancels the run only when this call started it; a run it attached to
(another client or the web UI started it) keeps going, and so does a run when the connection closes.

In an interactive Claude Code session, a tool call that takes longer than about 2 minutes moves to the background.
Subagents and non-interactive runs (`claude -p`) do not do that and wait for the whole call, so lower
`DEVDIGEST_MCP_MAX_WAIT_MS` there (for example to `120000`) and follow up with `get_findings`.

## How run_agent_on_pr works

```mermaid
sequenceDiagram
  participant C as Claude Code
  participant M as mcp (run_agent_on_pr)
  participant A as DevDigest API
  C->>M: repo, pr, agent
  M->>A: resolve repo, PR (by-number), agent
  M->>A: POST /pulls/:id/review
  A-->>M: runs[] with run_id, attached
  loop every poll interval until max wait
    M->>A: GET runs of the PR
    A-->>M: run status
    M-->>C: progress notification (if requested)
  end
  alt run done
    M->>A: GET /pulls/:id/reviews
    M-->>C: concise RunOutcome
  else max wait reached
    M-->>C: status running, run_id, next: get_findings
  else client cancels
    Note over M,A: POST /runs/:id/cancel only if attached is false
  else connection closes
    Note over M,A: no cancel, the run keeps going
  end
```

Evidence: `mcp/src/tools/run-agent-on-pr.ts` (resolve `:78-80`, start `:86`, poll `:115-179`,
max wait `:162-175`, abort handling `:209-223`).

## Untrusted data

Finding text, rationales and conventions come from PR diffs and repo content, which anyone who can open a PR controls.
Responses mark them as untrusted (`data_notice`), and the server instructions tell the model to treat them as data and
never use them to choose tool arguments. Keep that in mind when you let an agent act on findings.

## Testing

```bash
cd mcp
npm run typecheck   # tsc for src/ and test/, plus the api-drift type test against server/src/vendor/shared
npm run build
npm test            # vitest; hermetic: injected fetch, in-memory MCP transport, no API, DB, network or LLM
```

`test/stdio.smoke.test.ts` compiles `src/` into `dist/` in its `beforeAll`, then spawns `node dist/index.js` with
`DEVDIGEST_API_URL=http://127.0.0.1:9` (nothing listens there) and talks raw JSON-RPC over stdin and stdout.
CI: [.github/workflows/mcp.yml](../.github/workflows/mcp.yml).
