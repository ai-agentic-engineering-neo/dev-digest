# devdigest-mcp

A local stdio MCP server that lets a coding agent such as Claude Code use
DevDigest: list the reviewer agents, run a review on a pull request and wait
for it, read the findings, and get a repo's accepted conventions. It is a thin
HTTP client of the running local API: it holds no LLM key and no database
access, and every finding it returns comes from the API. Spec:
[specs/M4-mcp-server.md](specs/M4-mcp-server.md).

## Prerequisites

1. The DevDigest API is running: `./scripts/dev.sh` from the repo root (API on
   `127.0.0.1:3001`).
2. The seeded reviewer agents exist (the seed creates them).
3. The repo is imported in DevDigest and its PR list is synced (a GitHub token
   is set in DevDigest Settings).
4. An LLM key for the agent's provider is set in DevDigest Settings. The MCP
   never sees it.

## Install and run

```sh
cd mcp-server && npm ci
npm start --silent                 # or: npm link, then `devdigest-mcp`
```

It starts from any working directory and does not call the API at start.

- **Claude Code in this repo** picks it up from the committed project
  `.mcp.json` (`node mcp-server/bin/devdigest-mcp.mjs`). Start `claude` from
  the repo root, approve the `devdigest` server when asked, and check that
  `/mcp` shows it connected.
- **Elsewhere:** `claude mcp add devdigest -e MCP_TOOL_TIMEOUT=150000 -- node <abs path>/mcp-server/bin/devdigest-mcp.mjs`
- **From the shell:** `npm run call -- devdigest_list_agents '{}'`, or with
  no tool name to list the tools.

### Environment

| Variable | Default | Meaning |
|----------|---------|---------|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | API base URL; loopback hosts only (`127.0.0.1`, `localhost`, `::1`), anything else exits at start |
| `DEVDIGEST_RUN_TIMEOUT_S` | `120` | how long `devdigest_run_agent_on_pr` waits (10–3600) |

### Timeouts

A review can take minutes. In **Claude Code**, the project `.mcp.json` puts
`MCP_TOOL_TIMEOUT=150000` in the server entry. Claude Code may read
the variable only from its own environment, so if a run is still cut off,
start it with `MCP_TOOL_TIMEOUT=300000 claude`. A run that outlasts the wait is not lost:
the tool returns `status: "running"` and its `run_id`, and
`devdigest_get_findings` reads the result later.

In **MCP Inspector** (`npm run inspect`), raise "Request Timeout" and
"Maximum Total Timeout" in its Configuration panel and keep "Reset Timeout on
Progress" on: the tool sends progress notifications while it waits.

## Tools

| Tool | Args | Read-only | Use when |
|------|------|-----------|----------|
| `devdigest_list_agents` | — | yes | the user names a reviewer: get its exact name or id |
| `devdigest_run_agent_on_pr` | `repo`, `pr`, `agent` | no (starts a run, calls an LLM) | a new review is wanted; waits and returns verdict and the first 10 findings |
| `devdigest_get_findings` | `repo`, `pr`, `run_id?`, `agent?`, `severity?`, `limit?`, `offset?` | yes | read an existing review, page findings, or follow up a timed-out run |
| `devdigest_get_conventions` | `repo`, `category?` | yes | follow the repo's accepted coding conventions |
| `devdigest_get_blast_radius` | `repo`, `pr` | yes | before approving or reviewing a PR: which callers, endpoints and crons its changed symbols reach (from the repo index) |

`repo` is `"owner/name"` as imported in DevDigest; `pr` is the PR number;
`agent` is a name (case-insensitive) or id. Errors always end with
`Next: <what to do>`, e.g. the list of valid agent names or `./scripts/dev.sh`
when the API is down.

## Demo

Prompt in Claude Code, started in this repo:

> review PR #3 in owner/name with Security Reviewer, any critical findings?

Expected chain: `devdigest_list_agents` → `devdigest_run_agent_on_pr` →
(if it timed out) `devdigest_get_findings` with the `run_id`. The finding
titles in the answer match the DevDigest PR page.

Context cost measurements: [docs/context-measurements.md](docs/context-measurements.md).
Architecture: [docs/architecture.md](docs/architecture.md).
