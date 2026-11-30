# Ports and adapters: external systems

A **port** is an interface owned by the inner ring, named for the conversation it represents.
An **adapter** is the outer-ring class that implements it with a specific technology. Cockburn's
advice is to design ports "by purpose rather than by technology": `GitClient.diff(...)`, not `runGitCommand(...)`.

## Existing ports

They live in `server/src/vendor/shared/adapters.ts`, mirrored in `client/src/vendor/shared/adapters.ts`.

| Port | Adapter(s) | Mock (`adapters/mocks.ts`) |
|---|---|---|
| `LLMProvider` | `adapters/llm/openai.ts`, `anthropic.ts`, reviewer-core `OpenRouterProvider` | `MockLLMProvider` |
| `GitHubClient` | `adapters/github/octokit.ts` | `MockGitHubClient` |
| `GitClient` | `adapters/git/simple-git.ts` | `MockGitClient` |
| `CodeIndex` | `adapters/codeindex/ripgrep.ts` | `MockCodeIndex` |
| `Embedder` | `adapters/embedder/openai.ts` | `MockEmbedder` |
| `SecretsProvider` / `AuthProvider` | `adapters/secrets/local.ts` / `adapters/auth/local.ts` | `MockSecretsProvider` / `MockAuthProvider` |

## Adding an integration

1. **Port.** Add the interface to `vendor/shared/adapters.ts`, in **both** copies. Inputs and outputs are domain
   types from `contracts/`, never SDK types (no `Octokit.RestEndpointMethodTypes`, no `OpenAI.ChatCompletion`).
   The SDK can then change without touching the core.
2. **Adapter.** Put the implementation in `adapters/<name>/<tech>.ts`. Parse the SDK's response into the domain type
   here (with Zod if the shape is untrusted). Map SDK failures to `ExternalServiceError` or `ConfigError`.
3. **Wire it.** Add a lazy getter in `platform/container.ts`, plus an entry in `ContainerOverrides` so tests can inject a
   fake. Secrets come from `this.secrets.get(...)`, never from `process.env`.
4. **Mock.** Add a deterministic fake to `adapters/mocks.ts`.
5. **Consume.** Services call `this.container.<port>` and never import the adapter class.

## When not to add a port

Ports are for things with real I/O or a real second implementation (including the test fake). A pure helper
that happens to live in `adapters/`, such as `adapters/git/diff-parser.ts` (a text parser), is not an
adapter but domain logic in the wrong folder. Move it inward (ring 1) rather than wrapping it in an interface.

## Must not

- An adapter importing from `modules/**` (enforced: `adapters-point-inward`). Move the shared constant
  into the adapter or ring 1.
- A service doing `new SomeAdapter(...)`. Only the container constructs adapters.
- Leaking SDK errors or types through the port.
