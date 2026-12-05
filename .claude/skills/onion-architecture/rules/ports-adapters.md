# Ports & Adapters

Every external capability is accessed through a **port** — an interface declared in `@devdigest/shared`. An **adapter** is one concrete implementation of that port.

The point: the domain names what it needs; infrastructure chooses how. Swapping the how (mock, different vendor, different library) does not touch the domain.

## Shape of a port

Ports are small, verb-ish, and framework-free. They traffic in domain types, not SDK types.

```ts
// server/src/vendor/shared/ports/github.ts
import { z } from 'zod';
import type { PullMeta, PullDiff } from '../types/pull.js';

export interface GitHubClient {
  fetchPullMeta(owner: string, repo: string, number: number): Promise<PullMeta>;
  fetchPullDiff(owner: string, repo: string, number: number): Promise<PullDiff>;
}
```

- Return a **domain type** (`PullMeta`), never `Octokit.Response<...>`.
- No SDK-specific errors leak out; adapter wraps them in `AppError` or a domain-level error.
- No Fastify, no Drizzle in sight.

## Shape of an adapter

```ts
// server/src/adapters/github/octokit.ts
import { Octokit } from 'octokit';
import type { GitHubClient } from '@devdigest/shared';
import type { PullMeta, PullDiff } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';

export class OctokitGitHubClient implements GitHubClient {
  private readonly octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({ auth: token });
  }

  async fetchPullMeta(owner: string, repo: string, number: number): Promise<PullMeta> {
    try {
      const { data } = await this.octokit.rest.pulls.get({ owner, repo, pull_number: number });
      return toPullMeta(data);
    } catch (err) {
      throw AppError.fromOctokit(err);
    }
  }
  // …
}
```

- Imports the SDK (`octokit`). That is fine — this is the only layer allowed to.
- Implements the port verbatim (`implements GitHubClient`).
- Maps SDK types → domain types right at the boundary (`toPullMeta`). No SDK shapes escape.
- Swallows SDK-specific exception types; rethrows domain errors.

## Resolving a port

Domain services receive the **interface type**, not the class:

```ts
// modules/pulls/service.ts
import type { GitHubClient } from '@devdigest/shared';

export class PullsService {
  constructor(private github: GitHubClient, private repo: PullsRepository) {}

  async importPull(owner: string, repo: string, n: number) {
    const meta = await this.github.fetchPullMeta(owner, repo, n);
    return this.repo.upsert(meta);
  }
}
```

Composition happens in `container.ts`; see `rules/container-di.md`.

## Where each port lives today

| Port (`@devdigest/shared`) | Adapters (`server/src/adapters/*`) |
|---|---|
| `AuthProvider` | `auth/local.ts` (`LocalNoAuthProvider`) |
| `SecretsProvider` | `secrets/local.ts` (`LocalSecretsProvider`) |
| `GitHubClient` | `github/octokit.ts` (`OctokitGitHubClient`) |
| `GitClient` | `git/simple-git.ts` (`SimpleGitClient`) |
| `CodeIndex` | `codeindex/ripgrep.ts` (`RipgrepCodeIndex`) |
| `Embedder` | `embedder/openai.ts` (`OpenAIEmbedder`) |
| `LLMProvider` | `llm/openai.ts`, `llm/anthropic.ts`, and `OpenRouterProvider` from `reviewer-core` |
| `DepGraph` | `depgraph/index.ts` (`DepCruiseGraph`) |
| `Tokenizer` | `tokenizer/index.ts` (`TiktokenTokenizer`) |

When adding a new integration, add the port FIRST, then the adapter, then wire it.

## When to introduce a new port

Add a port when any of the following is true:
- A service needs a capability that currently requires an SDK import.
- A test needs a mock for an external call.
- A second implementation is plausible (different vendor, offline mode, stub).

Do NOT invent a port for every utility function. A port is a **capability**, not a wrapper. If `calculateTokenCount(text): number` is deterministic and dependency-free, it stays a plain function in `reviewer-core` — no port.

## Anti-corruption at the adapter boundary

When an SDK returns a sprawling, versioned, loosely-typed payload (e.g., GitHub's PR response, OpenAI's chat completions), map it to a narrow domain type **inside the adapter** — never pass the raw SDK shape upward. This is the anti-corruption layer. See `references.md` → *You May Need an Anti-Corruption Layer*.

```ts
// Good — adapter maps and narrows
function toPullMeta(data: GhPullsGetResponse['data']): PullMeta {
  return {
    title: data.title,
    author: data.user?.login ?? 'unknown',
    headSha: data.head.sha,
    baseSha: data.base.sha,
    additions: data.additions,
    deletions: data.deletions,
  };
}
```
