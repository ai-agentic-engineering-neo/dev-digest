# server/src/adapters/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Pluggable I/O backends — all external side effects go through these adapter interfaces so modules stay testable and backends are swappable.

## Boundaries
- Depends on: `openai`, `@anthropic-ai/sdk`, `octokit`, `simple-git`, `@ast-grep/napi`, `dependency-cruiser`
- Consumed by: `server/src/platform/container.ts` (wires prod adapters); `server/src/adapters/mocks.ts` (wires test doubles)
- Do NOT: import adapters directly in modules — always inject via the DI container

## Entry points
- `llm/` — `OpenAIProvider`, `AnthropicProvider`, `OpenRouterProvider` (implements `LLMProvider`)
- `github/` — `OctokitGitHubClient` (implements `GitHubClient`)
- `git/` — `SimpleGitClient` (implements `GitClient`); handles clone auth, diff parsing
- `secrets/` — `LocalSecretsProvider`: reads `~/.devdigest/secrets.json` (mode 0600); `process.env` fallback
- `codeindex/` — ripgrep + `@ast-grep/napi` symbol search
- `depgraph/` — `dependency-cruiser` import graph
- `mocks.ts` — `MockLLMProvider`, `MockGitClient`, `MockGitHubClient` for hermetic tests

## Documentation
- Server README: [`../../README.md`](../../README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- Each adapter implements an interface defined in `src/vendor/shared` — the interface is the contract, not the implementation.
- `mocks.ts` is the canonical test double source — do not create ad-hoc mocks in test files.
- `GITHUB_TOKEN` is canonical; `GITHUB_PAT` is accepted as a fallback by `LocalSecretsProvider`.

## Gotchas
- `@ast-grep/napi` requires a prebuilt native binary — the `typecheck` CI job also runs on Windows as a gate for the win32 prebuilt.
- `LocalSecretsProvider` writes mode 0600 files — portability issue across machines; CI/CD would need a vault adapter.
- `EMBEDDINGS_ENABLED=false` by default → zero OpenAI calls unless explicitly enabled.
