# Context cost of MCP tools in Claude Code

How many tokens MCP tool definitions take in Claude Code's context, with and
without the GitHub MCP server, its limited toolsets, Tool Search, and
devdigest. Numbers are filled in during the demo from `/context`.

## Results

| Row | Config | MCP tools tokens | Total context | Date | Notes |
|-----|--------|------------------|---------------|------|-------|
| 1 | baseline (no MCP server) | — | — | — | |
| 2 | + full GitHub MCP (read-only) | — | — | — | |
| 3 | + GitHub MCP limited toolsets (`repos,pull_requests`) | — | — | — | |
| 4 | + Tool Search on | — | — | — | |
| 5 | + devdigest | — | — | — | |

## Exact config per row

Never write a token value into this file or into the committed `.mcp.json`;
pass it through the environment (`GITHUB_PERSONAL_ACCESS_TOKEN`).

- **Row 1** — start Claude Code with no MCP servers configured for the
  project (`claude mcp list` shows none), `ENABLE_TOOL_SEARCH=false claude`.
- **Row 2** — GitHub MCP, all toolsets, read-only. Local server:

  ```sh
  claude mcp add-json github-ro '{"command":"docker","args":["run","-i","--rm","-e","GITHUB_PERSONAL_ACCESS_TOKEN","-e","GITHUB_READ_ONLY=1","ghcr.io/github/github-mcp-server"],"env":{"GITHUB_PERSONAL_ACCESS_TOKEN":"${GITHUB_PERSONAL_ACCESS_TOKEN}"}}'
  ```

  or remote:

  ```sh
  claude mcp add --transport http github https://api.githubcopilot.com/mcp/ \
    -H "Authorization: Bearer <token from your env>" -H "X-MCP-Readonly: true"
  ```

  Launch with `ENABLE_TOOL_SEARCH=false claude`.
- **Row 3** — as row 2 plus `-e GITHUB_TOOLSETS=repos,pull_requests` (local)
  or `-H "X-MCP-Toolsets: repos,pull_requests"` (remote).
- **Row 4** — as row 3, launched with Tool Search on (`ENABLE_TOOL_SEARCH=true`
  in `.claude/settings.json` `env`, or `ENABLE_TOOL_SEARCH=true claude`).
- **Row 5** — as row 4 plus `devdigest` from the committed project `.mcp.json`
  (approve it on start). For rows 1–4, start `claude` outside the repo, or
  disable `devdigest` in `/mcp`, so it is not counted.

### If GitHub MCP comes from the `github` Claude Code plugin

The plugin connects to the remote server with
`Authorization: Bearer ${GITHUB_PERSONAL_ACCESS_TOKEN}` and **no** read-only
header, so it exposes write tools. For the demo, disable it in `/mcp` and add
a read-only entry in user scope (single quotes keep the variable unexpanded;
the token stays in your shell profile, e.g. `~/.zshrc`):

```sh
claude mcp add --transport http github-ro https://api.githubcopilot.com/mcp/ -s user \
  -H 'Authorization: Bearer ${GITHUB_PERSONAL_ACCESS_TOKEN}' -H 'X-MCP-Readonly: true'
```

Add `-H 'X-MCP-Toolsets: repos,pull_requests'` for row 3.

## How to read `/context`

Run `/context` right after start, before any prompt. Record the "MCP tools"
line and the total. With Tool Search on, deferred tools show only their names
until loaded; note that in the Notes column.

## Read-only during the demo

- [ ] GitHub MCP runs with `GITHUB_READ_ONLY=1` or `X-MCP-Readonly: true`;
  check that `/mcp` lists no write tools (`create_*`, `merge_*`, `update_*`).
