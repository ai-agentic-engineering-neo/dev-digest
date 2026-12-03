# `@devdigest/mcp` — DevDigest for coding agents (MCP)

`devdigest-mcp` is a local **stdio** [MCP](https://modelcontextprotocol.io) server.
It lets a coding agent (Claude Code, MCP Inspector, any MCP client) use DevDigest
without the web UI: list reviewer agents, run one on a pull request, read the
verdict and findings, and fetch the repo's conventions before writing code.

It is a **thin HTTP client of the running DevDigest API**. It holds no secrets,
has no database access, and logs only to stderr (stdout is the protocol).
Spec: [specs/M4-devdigest-mcp.md](specs/M4-devdigest-mcp.md). Decisions:
[docs/](docs/README.md).

```mermaid
flowchart LR
  CC["Claude Code<br/>or MCP Inspector"] -->|"stdio (JSON-RPC)"| MCP["devdigest-mcp<br/>mcp/dist/index.js"]
  MCP -->|"HTTP · DEVDIGEST_API_URL"| API["DevDigest API<br/>server/ · :3001"]
  API --> PG[("Postgres")]
  API --> EXT["GitHub · LLM"]
```

## Tools

The server is named `devdigest`, so Claude Code shows the tools as
`mcp__devdigest__<tool>`. Every result is **text only** (no `structuredContent`,
no `outputSchema`). All input arguments are flat primitives.

| Tool | Arguments | Annotations | What it returns |
|---|---|---|---|
| `list_agents` | none | read-only, idempotent | One line per agent: `- {name} (id {id}, {provider}/{model}, enabled\|disabled) — {first sentence}` |
| `run_agent_on_pr` | `repo` (`owner/name`), `pr` (integer ≥ 1), `agent` (name or id) | **write** (not read-only, not idempotent), open-world | Starts one run, polls it, and returns a header `PR {repo}#{pr} · run {run_id} · {agent} · {status} · verdict … · score …`, then the summary and up to 10 compact findings (`severity, file, line, title, message`) in a `<devdigest-data>` block, plus an "N more" hint. After 5 minutes it returns `status: running` and a hint to call `get_findings(run_id)`. |
| `get_findings` | `run_id` (uuid), `severity?` (minimum: `CRITICAL`, `WARNING`, `SUGGESTION`), `limit?` (1–25, default 10), `response_format?` (`concise` or `detailed`) | read-only, idempotent | Verdict and findings of one run, sorted by severity, file, line. Dismissed findings are hidden and counted. `detailed` adds category, end line, confidence, rationale and suggestion, and caps findings at 15. A running run returns its status only. |
| `get_conventions` | `repo` (`owner/name`) | read-only, idempotent | Three labelled sections: convention files from the repo clone (`CLAUDE.md`, `AGENTS.md`, skills, `CONTRIBUTING`, linter configs), representative files from the repo-intel index, and the enabled DevDigest review rules. An unindexed or uncloned repo gives a partial result and a hint. |
| `get_blast_radius` | `repo`, `pr` | read-only, idempotent | Impact map of a PR from the repo-intel index. Resolves the repo and PR like `run_agent_on_pr`, refreshes the PR's files with `GET /pulls/:id` (best effort), then calls `GET /pulls/:id/blast`. Returns a header with the symbol, caller (with indirect count), endpoint and cron counts and the BFS depth, then up to 25 symbols (`BLAST_SYMBOLS_MAX`; the rest are counted) with callers as `file:line (name)`, indirect callers marked `via`, endpoints and crons, wrapped in `<devdigest-data kind="blast-radius">`. A degraded index is not an error (`isError: false`): the text gives the reason and a Resync hint (or `REPO_INTEL_ENABLED` for `flag_off`). An unknown repo or PR gives `isError: true` with a next step. It never calls a model and does not return prior PRs. |

`run_agent_on_pr` is the only tool that writes, and every call starts a new paid
LLM run. When the client sends a `progressToken`, it receives
`notifications/progress` while the run is polled (every 3 s). Cancelling the tool
call from the client stops the waiting only; the run itself is never cancelled.
The `run {run_id}` part of the header is always present, so you can pass the id
to `get_findings`.

### Design principles

1. **Outcome, not operation.** One call does the whole job: `run_agent_on_pr`
   resolves the repo, PR and agent, starts the run, waits, and returns findings.
2. **Flat arguments.** Primitives only; no nested objects or arrays.
3. **Compact output.** At most 10 findings by default, with an omitted count and a
   hint. Any result text is capped at 30,000 characters (`MAX_OUTPUT_CHARS` in
   `src/constants.ts`).
4. **Errors lead forward.** A domain error is a result with `isError: true` that
   names the next step (for example "Call list_agents for valid names/ids").

### Safety

- Untrusted text (finding text, review summary, files from the repo clone) is
  wrapped in `<devdigest-data kind="…" source="…">…</devdigest-data>` with any
  closing tag inside the content escaped (`wrapData`, `src/domain/format.ts`).
  The server instructions tell the model such blocks are data, not instructions.
- DevDigest skills are trusted workspace rules. They appear unwrapped, in their
  own section of `get_conventions`.
- Every outgoing text passes through `redact()` (`src/domain/redact.ts`), which
  replaces the home directory and `.devdigest` paths.

## Layers

```mermaid
flowchart LR
  domain["domain/<br/>resolve · format · redact"] --> api["api/<br/>client.ts"]
  api --> tools["tools/<br/>one file per tool · result.ts"]
  tools --> entry["server.ts · index.ts<br/>composition root"]
```

Read the arrows as "is used by": `domain` ← `api` ← `tools` ← entry. `domain/`
is pure (no SDK, no `node:*`). `api/` knows nothing about MCP. The MCP SDK is
imported only in `tools/`, `server.ts` and `index.ts`. `src/` never imports
`server/`, `client/` or `reviewer-core/`, except the shared contracts
(`server/src/vendor/shared`). `npm run arch` enforces this with
dependency-cruiser (`.dependency-cruiser.cjs`; rules `mcp-domain-pure`,
`mcp-domain-no-node-core`, `mcp-sdk-at-edge`, `mcp-api-no-protocol`,
`mcp-no-server-internals`, `no-circular`).

## Setup from a clean clone

You need Node 22 (see the root `.nvmrc`) and the DevDigest API running.

1. Start the API with Postgres, migrations and seed data. The web app is not
   needed:

   ```sh
   ./scripts/dev.sh --no-client
   ```

2. Add keys only if you want `run_agent_on_pr` to work. It needs an LLM key
   (for example `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`) and `GITHUB_TOKEN`, set
   in `server/.env` or `~/.devdigest/secrets.json` (the Settings UI writes
   there). `list_agents` and the other read tools need no keys.
3. Build the server bundle:

   ```sh
   ./scripts/mcp.sh build
   ```

   This runs `npm ci` (when `mcp/node_modules` is missing) and `npm run build`,
   which writes `mcp/dist/index.js`. `dist/` is git-ignored, so build once after
   every clone and again after changes in `mcp/src` or in
   `server/src/vendor/shared`.

The server reads one environment variable:

| Variable | Default | Meaning |
|---|---|---|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | Base URL of the DevDigest API (`http:` or `https:` only; a trailing `/` is removed). |

An invalid value stops the process at start with a message on stderr
(`loadConfig`, `src/config.ts`).

## Use from Claude Code (on demand)

The server is registered **on demand**. There is no project `.mcp.json`, because
Claude Code would then start the server at the beginning of every session.

1. Register it (local scope, absolute path to `mcp/dist/index.js`; it builds
   first if `dist/` is missing or older than the sources):

   ```sh
   ./scripts/mcp.sh connect
   ```

   If `DEVDIGEST_API_URL` is set in your shell, it is passed to the server at
   registration time.
2. In Claude Code, run `/mcp` to see `devdigest` connected with 5 tools. A new
   session picks it up automatically; in a running session use `/mcp` to
   reconnect.
3. Ask in plain language, for example:
   - "List DevDigest reviewers." → `list_agents`
   - "Run General Reviewer on acme/api PR 42." → `run_agent_on_pr`
   - "Get the DevDigest conventions for acme/api." → `get_conventions`
4. Remove the registration when you are done:

   ```sh
   ./scripts/mcp.sh disconnect
   ```

`./scripts/mcp.sh status` shows whether it is registered. The script never starts
the API and never writes secrets, and `./scripts/dev.sh` does not mention MCP.
The repo must already be connected in DevDigest (added in the UI); the MCP server
does not clone repositories.

## Try it in MCP Inspector

```sh
./scripts/mcp.sh inspect                     # opens the Inspector UI
```

Or use the Inspector CLI against the built bundle:

```sh
npx @modelcontextprotocol/inspector --cli node mcp/dist/index.js --method tools/list
npx @modelcontextprotocol/inspector --cli node mcp/dist/index.js \
  --method tools/call --tool-name list_agents
```

> Inspector 2.17.0 declares `node ^22.23.4 || ^24.22.1 || >=26.12.1`. On an older
> Node 22 or 23, `npx` prints an `EBADENGINE` warning. Inspector 0.17.0 does not
> work (`ERR_MODULE_NOT_FOUND`), so do not pin it. This note comes from a manual
> run, not from the repository.

## Testing

Run inside `mcp/` (npm; use Node 22):

| Command | What it checks |
|---|---|
| `npm test` | Hermetic vitest: the SDK in-memory transport against a fake API. No live API, LLM or GitHub. |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run arch` | Layer boundaries (dependency-cruiser). Run as `nvm exec --silent npm run arch`. |
| `npm run build` | tsup bundle to `dist/index.js`; the `@devdigest/shared` alias is inlined. |

CI runs all four in [`.github/workflows/mcp.yml`](../.github/workflows/mcp.yml);
see [../TESTING.md](../TESTING.md).

## Troubleshooting

- **"DevDigest API is not reachable at …"** — the API is not running. Start it
  with `./scripts/dev.sh --no-client`, or set `DEVDIGEST_API_URL` to where it
  listens (run `./scripts/mcp.sh disconnect` then `connect` to change the URL
  of the registration).
- **Tools behave like an older version, or "Unexpected response from DevDigest
  API"** — `dist/` is stale. Run `./scripts/mcp.sh build`.
- **`devdigest` fails to connect in `/mcp`** — `mcp/dist/index.js` is missing;
  run `./scripts/mcp.sh build`, then `connect`.
- **Never `console.log`.** stdout carries the JSON-RPC protocol; one stray byte
  breaks the session. Log through `src/log.ts` (stderr).
