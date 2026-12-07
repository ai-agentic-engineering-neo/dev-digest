# devdigest-mcp

A local stdio [MCP](https://modelcontextprotocol.io) server for DevDigest. It lets an MCP client
(Claude Code, MCP Inspector) run your DevDigest reviewer agents on a pull request and read their
findings, a repo's accepted conventions and a PR's blast radius.

It is a thin adapter over the DevDigest Fastify API (`http://localhost:3001`). It calls the API over
HTTP only and imports nothing from `server/src`, `vendor/shared` or `reviewer-core`. Nothing outside
`mcp-server/` was changed in `server/`, `client/`, `reviewer-core/` or `scripts/`.

Installed versions at the time of writing: `@modelcontextprotocol/sdk` 1.32.2, `zod` 3.25.76,
`typescript` 5.9.3, `vitest` 2.1.9, Node 22.23.5.

## Where the boundary is

| In the server (business logic) | In this adapter |
|---|---|
| Running a review, grounding, score, `blockers` by `ci_fail_on`, verdict | Takes those values from the API, never recomputes them |
| PR sync from GitHub, run status, conventions status | Reads them through `GET` endpoints |
| | MCP protocol: tool names, descriptions, schemas, annotations, `instructions` |
| | Turns `owner/name`, a PR number and an agent name into ids |
| | Waits for a run (polling), cuts the response down, writes errors with a next step |

```mermaid
flowchart LR
  C[Claude Code / Inspector] -- stdio JSON-RPC --> M[devdigest-mcp]
  M -- HTTP + JSON --> A[DevDigest API :3001]
```

## Requirements

- Node >= 22 (the MCP Inspector v2 needs Node `^22.23.4`), npm.
- For a live run also: pnpm, Docker (Postgres) and the DevDigest stack, see the root `README.md`.
- A model API key (paid LLM calls) for `run_agent_on_pr`, and a `GITHUB_TOKEN` so DevDigest can sync PRs.

## From a clean clone

1. Start DevDigest: `./scripts/dev.sh` (API on :3001, web on :3000).
2. Set a model key and `GITHUB_TOKEN` in DevDigest Settings or `server/.env`.
3. In the web UI add a repo (Add repo) and open its PR list, so the PRs are imported.
4. Build this package:
   ```bash
   cd mcp-server
   npm ci
   npm run build
   ```
5. Start the server (a separate command, `scripts/dev.sh` never starts it; it waits for JSON-RPC on stdin):
   ```bash
   npm start
   ```

## Configuration

| Env var | Default | Meaning |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://localhost:3001` | API base URL. Loopback hosts only (`localhost`, `127.0.0.1`, `[::1]`), the API's Host guard allows nothing else. |

stdout carries JSON-RPC only; logs go to stderr.

## Try it with the MCP Inspector

UI (opens a browser):

```bash
npm run build
npm run inspect
```

CLI, no browser:

```bash
npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/list
npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name list_agents
npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name run_agent_on_pr \
  --tool-arg repo=owner/name --tool-arg pr=3 --tool-arg agent="Security Reviewer" --tool-arg wait_seconds=20
npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name get_findings \
  --tool-arg repo=owner/name --tool-arg pr=3 --tool-arg run_id=<run_id from the previous call>
```

`--tool-arg k=v` is what `npx @modelcontextprotocol/inspector --cli --help` shows for the installed
Inspector; check `--help` if your version differs.

The Inspector UI has a short default request timeout (about 10 s, reset by progress notifications, with a
total cap). Use a small `wait_seconds` there, or raise the timeout in the UI's Configuration. Then call
`get_findings` with the returned `run_id`.

## Use it in Claude Code

The repo root has a `.mcp.json` that starts `node mcp-server/dist/index.js` as the server `devdigest`.

1. `cd mcp-server && npm ci && npm run build` (the file in `dist/` must exist).
2. Open Claude Code in the repo root and approve the project MCP server when asked.
3. `/mcp` should show `devdigest` connected with 5 tools. If it shows pending or failed, build first.
4. Try the prompt: *Review PR 3 of `owner/name` with the Security Reviewer agent and tell me whether
   there are critical findings.* Expected calls: `list_agents` -> `run_agent_on_pr` -> `get_findings`.

If your client does not start project servers from the repo root, register it with an absolute path instead:

```bash
claude mcp add --scope local devdigest -- node /absolute/path/to/dev-digest/mcp-server/dist/index.js
```

## Tools

| Tool | What it does | Arguments | Annotations |
|---|---|---|---|
| `list_agents` | Lists reviewer agents: id, name, model, `enabled`, `blocking_severity`. | none | read-only |
| `run_agent_on_pr` | Starts one agent on a PR (paid LLM run), waits, returns `RunResult`. If the wait ends first: `status: "running"` plus `run_id`. | `repo`, `pr`, `agent`, `wait_seconds?` (5-110, default 100) | writes, not idempotent, open world |
| `get_findings` | Compact verdict and findings of a finished review, same `RunResult` shape. | `repo`, `pr`, `agent?`, `run_id?`, `severity_min?`, `limit?` (1-50, default 20) | read-only |
| `get_conventions` | Accepted house conventions of a repo with `path:start-end` evidence. | `repo`, `include_pending?`, `limit?` | read-only |
| `get_blast_radius` | Blast radius of a PR from the prebuilt code index (no LLM): changed symbols, `downstream[]` with callers (`file:line`), endpoints and cron jobs, plus `summary`, `degraded`, `reason`, `indexed_sha`. Same data as the Blast radius block on the PR Overview (`GET /pulls/:id/blast`). | `repo`, `pr` | read-only |

`repo` is `owner/name` as imported in DevDigest, `pr` is the PR number, `agent` is a name
(case-insensitive) or an id from `list_agents`. Every tool replies with `structuredContent` and the same
JSON as text. Every tool declares an `outputSchema`.

Errors come back with `isError: true` and a text with the next step: an unknown repo lists the imported
repos, an unknown PR lists known numbers, an unknown agent lists agent names, an unreachable API gives the
start command, a 429 says to wait a minute, a failed run gives its `run_id` and error.

## Known simplifications

- `get_findings` without `run_id` picks the agent's latest review in the adapter. This copies the server's
  "latest review per agent" rule (`pickLatestReviews`). The main path (`run_id`) does not use it.
- `readOnlyHint: true` on `get_findings` and `get_blast_radius` is not strict: the first PR lookup calls
  `GET /repos/:id/pulls`, which syncs PR metadata from GitHub and writes to the DB.
- On timeout `run_agent_on_pr` returns `running` and does not cancel the run (a cancel does not stop a review
  on the server anyway). Do not start a second run, call `get_findings`.
- Polling every 4 s of `GET /pulls/:id/runs`, no SSE and no MCP Tasks.
- `run_agent_on_pr` also runs a disabled agent, because the API allows it; `list_agents` shows `enabled`.
- Built on SDK 1.x (`@modelcontextprotocol/sdk`), not the v2 line; plan an upgrade when 1.x support ends.
- `get_blast_radius` opens the PR first (`GET /pulls/:id`, best effort), because the server reads the PR's stored files. It returns `downstream` as the API sent it and cuts only `changed_symbols` at 50 (`truncated`). A `degraded` index adds a `next_step`.

## GitHub MCP, read-only (lab L8)

This package does not list PRs or repos; use `gh` or the GitHub MCP for that. A read-only GitHub MCP
snippet (token from the environment, never written into the file):

```json
{
  "mcpServers": {
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/",
      "headers": {
        "Authorization": "Bearer ${GITHUB_PERSONAL_ACCESS_TOKEN}",
        "X-MCP-Readonly": "true",
        "X-MCP-Toolsets": "repos,pull_requests"
      }
    }
  }
}
```

`X-MCP-Readonly` makes the server skip every write tool; `X-MCP-Toolsets` limits the tool list. Use a
fine-grained PAT with read-only scopes as well: the header limits the tools, the token limits the rights.

For the local server (Docker image or `github-mcp-server` binary) the same limits are environment variables:

```json
{
  "mcpServers": {
    "github": {
      "command": "docker",
      "args": ["run", "-i", "--rm",
        "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "-e", "GITHUB_READ_ONLY", "-e", "GITHUB_TOOLSETS",
        "ghcr.io/github/github-mcp-server"],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "${GITHUB_PERSONAL_ACCESS_TOKEN}",
        "GITHUB_READ_ONLY": "1",
        "GITHUB_TOOLSETS": "repos,pull_requests"
      }
    }
  }
}
```

Pick the variant your setup uses; this repo's `.mcp.json` does not include it.

## Context audit with `/context` (lab L7)

1. Start Claude Code in the repo with no MCP servers enabled and run `/context`; note the MCP tools row.
2. Enable `devdigest` (and optionally GitHub MCP), restart, run `/context` again.
3. Compare the MCP tools tokens. With Tool Search on, only tool names and `instructions` enter the context
   at start. Record the numbers yourself; this README does not contain measurements.

## Development

```bash
npm run typecheck   # tsc --noEmit
npm run build       # tsc -> dist/
npm test            # vitest, hermetic: fetch is a test double, no network, no Docker
```

CI: `.github/workflows/mcp-server.yml` (path filter `mcp-server/**`).
