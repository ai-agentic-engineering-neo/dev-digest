# Architecture — how the packages fit together

The system overview diagram and the day-1 feature list are in the
[main README](../README.md#architecture). This document covers what spans
packages: who may depend on whom, how one review crosses them, who owns what,
and how the documentation is organised. Internals are in each package's own
architecture doc:

[server](../server/docs/architecture.md) ·
[client](../client/docs/architecture.md) ·
[reviewer-core](../reviewer-core/docs/architecture.md) ·
[mcp](../mcp-server/docs/architecture.md) ·
[e2e](../e2e/docs/architecture.md)

## Package dependencies

Six independent packages, no workspace. They share TypeScript source through
tsconfig path aliases; nothing is published or built in between.

```mermaid
flowchart LR
  CLIENT["client/"] -->|"REST + SSE only"| SERVER["server/"]
  CLIENT -.->|"alias"| CSHARED["client/src/vendor/shared"]
  SERVER -.->|"alias"| SSHARED["server/src/vendor/shared"]
  SERVER -.->|"alias to ../reviewer-core/src"| CORE["reviewer-core/"]
  CORE -.->|"alias to ../server/src/vendor/shared"| SSHARED
  E2E["e2e/"] -->|"drives a browser against"| CLIENT
  MCP["mcp-server/"] -->|"REST only, 127.0.0.1"| SERVER
  MCP -.->|"alias to ../server/src/vendor/shared"| SSHARED
  RUNNER["agent-runner/"] -.->|"alias to ../reviewer-core/src"| CORE
  RUNNER -.->|"alias to ../server/src/vendor/shared"| SSHARED
  SERVER -.->|"reads the built dist/index.js<br/>(DEVDIGEST_RUNNER_BUNDLE)"| RUNNER
```

Rules that follow from this:

- `client` talks to `server` over HTTP only and never imports server code.
- `reviewer-core` imports nothing from `server` except the shared contracts.
- `mcp` talks to `server` over HTTP only and imports nothing from `server`
  except the shared contracts; it holds no keys and no DB access.
- `agent-runner` runs in a target repository's GitHub Actions, never in the
  server. It imports `reviewer-core` and the shared contracts as source and is
  bundled with `ncc`; the server only reads the built file and embeds it in the
  export PR. It has no connection to the server at run time: the studio pulls
  its results ([ci-export.md](ci-export.md)).
- `e2e` imports no code from any package; it depends on the server's seed data
  and on the client's visible text and routes.
- `@devdigest/shared` has two physical copies. The server copy is the one the
  API validates against; the client copy is kept in step by hand, and the two
  have already drifted (see [`server/INSIGHTS.md`](../server/INSIGHTS.md)).
- Because the server runs `reviewer-core` from source, that package's
  dependencies must be installed for the API to boot.
- A new alias dependency must be added to the `paths:` filter of the affected
  workflow in `.github/workflows/`, or CI will not run for it.

## One review across the packages

```mermaid
flowchart LR
  UI["client<br/>Review button"] -->|"POST /pulls/:id/review"| API["server<br/>reviews module"]
  API -->|"repo map, callers, file rank"| RI["server<br/>repo-intel facade"]
  API -->|"reviewPullRequest(input)"| CORE["reviewer-core"]
  CORE -->|"fenced prompt"| LLM["LLM"]
  CORE -->|"grounded findings + score"| API
  API --> DB[("Postgres")]
  API -->|"SSE run events"| UI
```

The server gathers context and persists results; `reviewer-core` assembles the
prompt, calls the model, grounds the findings and recomputes the score; the
client triggers the run and renders its events. The step-by-step sequence,
failure handling and run reaping are in
[`server/docs/architecture.md`](../server/docs/architecture.md#one-review-run).

## PR intent in a review

Before the first agent of a review runs, the server derives why the PR exists
and gives it to every agent. The step never blocks the review: if it fails, the
agents run without an intent section.

```mermaid
sequenceDiagram
  participant EX as server run-executor.ts
  participant IN as server modules/intent
  participant GH as GitHub (same repo)
  participant LLM as review_intent model
  participant CORE as reviewer-core prompt.ts
  participant DB as Postgres pr_intent

  EX->>IN: forReview(prId) as step "Deriving PR intent"
  IN->>GH: closing issues, linked issues, linked docs at head SHA
  IN->>IN: fence sources, hash the input
  alt same hash already stored as ready
    IN->>DB: read stored record (no LLM call)
  else new input
    IN->>LLM: classify (one structured call: intent, scope, risk areas)
    IN->>IN: keep risk areas that cite changed paths, derive confidence
    IN->>DB: upsert record
  end
  IN-->>EX: record, cached flag, note
  loop each agent
    EX->>CORE: reviewPullRequest(intent slot)
    CORE->>CORE: formatIntent: framing + fenced pr-intent section (with risk areas)
  end
  EX->>DB: trace with prompt_assembly.intent and intent step outcome
```

- **Sources.** Title, body, branch name, commit messages and changed paths;
  issues GitHub links as closed by the PR plus `#N` references, read from the
  PR's own repository only; same-repo `.md`, `.mdx` and `.txt` files linked
  from the body. Other links and issues in other repositories are recorded and
  never fetched ([ADR 0002](decisions/0002-intent-docs-fetched-from-same-repo-only.md)).
- **Classification.** One call to the `review_intent` feature model per input
  hash. Confidence is derived from the sources, not reported by the model
  ([ADR 0001](decisions/0001-intent-confidence-derived-from-sources.md)).
  The same call returns up to five **risk areas**: a closed `kind`, a short
  label and the changed paths it cites. The server keeps only areas that cite a
  path the PR really changes, so a PR with no stored file list has none.
- **Prompt.** `reviewer-core` renders the intent as a fenced, capped section
  that is marked derived and unverified. Risk areas appear in it as
  `kind: label` lines (no paths) between the intent and the scope lists, with
  one trusted line saying they are hints about where to look. Neither the
  intent nor a risk area is evidence: findings still need a diff line
  (grounding), and the score is unchanged by them.
- **Trace and UI.** Each run's trace records the step (`used`, `absent` or
  `failed`, tokens, cost); the PR Overview tab shows the stored intent in an
  Intent card with the quoted intent, scope, risk areas, sources, confidence
  and a Recompute button.

Module internals are in
[`server/docs/architecture.md`](../server/docs/architecture.md#pr-intent-m3);
the routes are in the [server README](../server/README.md#pr-intent-m3).

## Where each concern is owned

| Concern | Owner | Details |
|---------|-------|---------|
| HTTP, persistence, GitHub, git, secrets | `server/` | [server architecture](../server/docs/architecture.md) |
| Indexing and repo facts | `server/src/modules/repo-intel` | [repo-intel README](../server/src/modules/repo-intel/README.md) |
| Prompt assembly, injection guard, structured output, grounding, scoring | `reviewer-core/` | [reviewer-core architecture](../reviewer-core/docs/architecture.md) |
| Request and response shapes | `@devdigest/shared` | both vendored copies |
| Rendering, data hooks, error states | `client/` | [client architecture](../client/docs/architecture.md) |
| Whole-journey regression checks | `e2e/` | [e2e architecture](../e2e/docs/architecture.md) |
| MCP tools for coding agents | `mcp-server/` | [mcp architecture](../mcp-server/docs/architecture.md) |

## How a milestone feature lands

A typical feature touches several packages in this order:

1. Contracts in `@devdigest/shared` (both copies).
2. A `server/src/modules/<name>/` plugin using tables that already exist.
3. Optionally a new prompt slot or gate in `reviewer-core`.
4. A screen, hooks and message keys in `client`.
5. An `e2e` flow, if a main journey changes.

Each touched package gets its own spec, with the same file name, in its
`specs/` folder, and the specs link to each other.

## Documentation layout

```
dev-digest/
├── AGENTS.md            agent map: rules and "read when" pointers
├── CLAUDE.md            symlink to AGENTS.md, for Claude Code
├── README.md            project overview, quick start, roadmap
├── TESTING.md           test and CI strategy
├── docs/
│   ├── README.md        index of every doc in the repo
│   ├── architecture.md  this file: what spans packages
│   ├── decisions/       architecture decision records (ADRs)
│   └── agent-prompts/   reviewer system prompts
└── <package>/           server, client, reviewer-core, mcp-server, e2e
    ├── AGENTS.md        package rules, loaded when work happens there
    ├── CLAUDE.md        symlink to AGENTS.md, for Claude Code
    ├── README.md        what the package is and how to run it
    ├── INSIGHTS.md      lasting facts and session lessons (engineering-insights skill)
    ├── docs/            README.md (index) + architecture.md
    └── specs/           README.md (index) + _template.md + feature specs
```

Each fact has one home. `AGENTS.md` files hold only short rules and pointers;
READMEs and `docs/` hold the explanations, and are linked rather than copied.

`AGENTS.md` is the name most coding agents read. Claude Code reads `CLAUDE.md`,
so each folder has a `CLAUDE.md` symlink to its `AGENTS.md`; the text exists
once. On Windows, git creates the links only with Developer Mode on and
`git config core.symlinks true` set before the checkout. Without them
`CLAUDE.md` is a text file that holds the word `AGENTS.md`.
