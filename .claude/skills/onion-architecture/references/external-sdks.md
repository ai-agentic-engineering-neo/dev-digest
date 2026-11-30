# External SDKs and tools = adapters behind ports

Every library that talks to the outside world is an adapter: `@anthropic-ai/sdk`, `openai`, `octokit`, `simple-git`, `@vscode/ripgrep`, `@ast-grep/napi`, `dependency-cruiser` (as depgraph), `js-tiktoken`, `p-queue`.

| Tool | Port (inner ring) | Adapter (`src/adapters/`) |
|---|---|---|
| OpenAI / Anthropic / OpenRouter | `LLMProvider`, `Embedder` (`@devdigest/shared`) | `llm/openai.ts`, `llm/anthropic.ts`, `embedder/openai.ts` |
| Octokit | `GitHubClient` | `github/octokit.ts` |
| simple-git | `GitClient` | `git/simple-git.ts` |
| ripgrep | `CodeIndex` | `codeindex/ripgrep.ts` |
| ast-grep, dependency-cruiser, tiktoken | module-local port (`DepGraph`, `Tokenizer`, …) | `astgrep/`, `depgraph/`, `tokenizer/` |
| env / secrets | `SecretsProvider` | `secrets/local.ts` |
| p-queue | job runner in `platform/jobs.ts` (infrastructure, used via `container.jobs`) | – |

## Adding a new external dependency

1. Define the port: interface + plain input/output types, no SDK types in the signature. Put it in `@devdigest/shared` if several modules use it, else in the module's `ports.ts`.
2. Implement in `adapters/<name>/` (SDK imports live only here). Translate SDK errors into `AppError` subclasses; apply timeouts/retries (`platform/resilience.ts`) here, not in services.
3. Add a mock to `adapters/mocks.ts`.
4. Register in `platform/container.ts` (lazy, secrets via `SecretsProvider`) and add an entry to `ContainerOverrides`.
5. Services receive it from `container`. Never `new` it in a service.

## Rules

- An adapter contains no business logic (no review rules, no workspace policy). It translates and transports.
- An adapter never imports `modules/**`. Constants shared with a module move to `adapters/` or `@devdigest/shared`.
- Prefer re-exporting types from the port, not from the SDK, so replacing a provider does not touch services.
- Do not add `platform/*` re-export shims for `reviewer-core`; import `@devdigest/reviewer-core` directly.
