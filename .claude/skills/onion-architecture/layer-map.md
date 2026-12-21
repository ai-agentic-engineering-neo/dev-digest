# Onion Architecture: tools and known exceptions

- [Tools, ports and adapters](#tools-ports-and-adapters)
- [Platform services](#platform-services)
- [Known exceptions](#known-exceptions)

Paths are relative to `server/src/`.

## Tools, ports and adapters

Ports are in `vendor/shared/adapters.ts` unless noted. `wiring.ts` gets them from the container.

| Tool | Port | Adapter | In `wiring.ts` |
|---|---|---|---|
| Octokit | `GitHubClient` | `adapters/github/octokit.ts` | `() => container.github()` |
| OpenAI, Anthropic | `LLMProvider` | `adapters/llm/openai.ts`, `adapters/llm/anthropic.ts` | `() => container.llm(id)` |
| OpenRouter | `LLMProvider` | `reviewer-core/src/llm/openrouter.ts` | `() => container.llm('openrouter')` |
| OpenAI embeddings | `Embedder` | `adapters/embedder/openai.ts` | `() => container.embedder()` |
| simple-git | `GitClient` | `adapters/git/simple-git.ts` | `container.git` |
| ripgrep | `CodeIndex` | `adapters/codeindex/ripgrep.ts` | `container.codeIndex` |
| Secrets file | `SecretsProvider` | `adapters/secrets/local.ts` | `container.secrets` |
| Local user and workspace | `AuthProvider` | `adapters/auth/local.ts` | through `getContext` |
| js-tiktoken | `Tokenizer`, declared in the adapter file | `adapters/tokenizer/index.ts` | `container.tokenizer` |
| dependency-cruiser | `DepGraph`, declared in the adapter file | `adapters/depgraph/index.ts` | `container.depgraph` |
| ast-grep | none, used only by `repo-intel` | `adapters/astgrep/index.ts` | - |

- The ones in `() => ...` are async and depend on a key, so inject the function, not the client. They throw `ConfigError` when the key is missing or embeddings are turned off.
- `adapters/git/diff-parser.ts` and `adapters/codeindex/extract.ts` are pure parsers without a port. They do no I/O, so they could move to the domain ring.

## Platform services

These are classes without a shared port. Declare the methods you need in your own `ports.ts`:

- `container.jobs`: background jobs ([example](examples.md#job-payloads-and-runtime-keys))
- `container.runBus`: live run events ([example](examples.md#streaming-live-events))
- `container.repoIntel`: the code index ([example](examples.md#using-another-module))

## Known exceptions

The full list is in `server/dependency-cruiser/known-layer-violations.json`. Don't copy these patterns into new code.

| Where | Why it exists | Clean fix |
|---|---|---|
| `modules/repo-intel` | It is an indexer, so its service and pipeline read files and call parsers directly. Other modules use it through `container.repoIntel`. | Put file reading and parsing behind ports. Low priority while that boundary holds. |
| `modules/reviews` | The service, executor and diff loader take the whole `Container` and pass database rows around. | Own types, ports and `wiring.ts`. |
| `routes.ts` in `pulls`, `polling`, `settings`, `workspace` | They query the database in the handler and have no service. | Follow the refactoring steps in `SKILL.md`. |
| Services in `agents` and `repos` | They take `Container` and create their own repository, from before `wiring.ts`. | A `deps` object built in `wiring.ts`. |
| `settings/feature-models.ts` | It takes `Container` and queries the database. | A repository behind a port. |
| `helpers.ts` in `agents`, `pulls`, `repos`, `reviews` | They map database rows to API types. | Own types in `types.ts`, and the row mapping in the repository. |
| `repos/service.ts` | It imports job names from `repo-intel`. | Move them to `modules/_shared/constants.ts`. |
| `adapters/astgrep`, `adapters/depgraph` | They import constants from `repo-intel`. | Move the constants to `platform/`. |
| Circular imports | Mostly `container.ts` and `repo-intel` importing each other, plus `agents/helpers.ts` and `agents/repository.ts`. | They go away when `repo-intel` stops importing `Container`, and `agents` gets its own types in `types.ts`. |

When you fix a group, remove it from this table and run `pnpm check:layers:update`.
