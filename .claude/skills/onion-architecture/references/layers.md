# The rings, with examples from this repo

> "All code can depend on layers more central, but code cannot depend on layers further out from the core." — Jeffrey Palermo, *The Onion Architecture, part 1*

> "The database is not the center. It is external." — same post

## 1. Domain (innermost)

**What:** contracts and the rules of the business. Pure TypeScript and `zod`.

| Lives in | Examples |
|---|---|
| `server/src/vendor/shared` (`@devdigest/shared`) | Zod contracts (`RepoInput`, `PrMeta`), adapter **interfaces** (ports, see §2) |
| `modules/<m>/helpers.ts` | `deriveReviewStatus`, `totalCostByPr` (`pulls/status.ts`), `parseRepoUrl`, `isConfigChange` |
| `modules/<m>/constants.ts` | `CLONE_JOB_KIND`, `STALE_DAYS`, `INITIAL_AGENT_VERSION` |
| `reviewer-core/src` | prompt assembly, grounding, reduce, `reviewPullRequest`: the whole engine |

**Good** (pure, `now` injected):

```ts
// modules/pulls/status.ts
export function deriveReviewStatus(args: {
  ghStatus: string; lastReviewedSha: string | null; headSha: string;
  updatedAt: Date | null; now: number; staleDays?: number;
}): PrStatus { … }
```

**Bad** (domain helper knows the table):

```ts
// modules/repos/helpers.ts  (legacy, see migration.md)
import * as t from '../../db/schema.js';
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo { … }
```

Fix: move `toRepoDto` next to `RepoRepository` (it is a persistence mapper), or type its input with a plain domain interface instead of the table type.

## 2. Ports

**What:** interfaces that the core *needs*, shaped by the core rather than by the tool.

> "A port is nothing more than a specification of how the tool can use the application core, or how it is used by the application core." — Herberto Graça, *Explicit Architecture*

| Port | Implemented by (driven adapter) | Fake |
|---|---|---|
| `LLMProvider` | `adapters/llm/openai.ts`, `adapters/llm/anthropic.ts`, `OpenRouterProvider` (reviewer-core) | `MockLLMProvider` |
| `GitHubClient` | `adapters/github/octokit.ts` | `MockGitHubClient` |
| `GitClient` | `adapters/git/simple-git.ts` | `MockGitClient` |
| `CodeIndex` | `adapters/codeindex/ripgrep.ts` | `MockCodeIndex` |
| `Embedder` | `adapters/embedder/openai.ts` | `MockEmbedder` |
| `SecretsProvider` / `AuthProvider` | `adapters/secrets/local.ts`, `adapters/auth/local.ts` | `MockSecretsProvider`, `MockAuthProvider` |
| `RepoIntel` (module facade, `container.repoIntel`) | `modules/repo-intel/service.ts` | injected via `ContainerOverrides.repoIntel` |

Repository **classes** are not interfaces by default. That is a deliberate trade-off (see README "Decisions"). Add a `modules/<m>/ports.ts` interface when a hermetic unit test needs a fake store, as `pulls/ports.ts` (`PullsStore`) does. `UnitOfWork` (`platform/unit-of-work.ts`) is the transaction port.

## 3. Application

**What:** use cases. They orchestrate ports and domain functions and own the transaction.

> Typical application service: "use a repository to find one or several entities, tell those entities to do some domain logic, and use the repository to persist the entities again." — Graça

**Good** (`modules/repos/service.ts`):

```ts
async add(workspaceId, userId, url) {
  const { owner, name, cloneUrl } = parseRepoUrl(url);              // domain
  const existing = await this.repo.findByFullName(workspaceId, `${owner}/${name}`);
  if (existing) return { repo: toRepoDto(existing), created: false };
  const row = await this.repo.insert({ workspaceId, owner, name, … }); // driven adapter
  await this.container.jobs.enqueue(workspaceId, CLONE_JOB_KIND, { repoId: row.id, … });
  return { repo: toRepoDto(row), created: true };                    // DTO out
}
```

Still legacy in two spots: it reaches `this.container.jobs` (OA-A2) and `toRepoDto` takes a row type (OA-D2).

**Reference:** `modules/pulls/service.ts`. `PullsService` gets `{ repo: PullsStore, github, uow, log, now }` injected, so `test/pulls-service.test.ts` runs it with an in-memory store and `MockUnitOfWork`.

**Bad (before 2026-11-29):** the same use cases lived inside `pulls/routes.ts` handlers (GitHub sync + row-by-row upserts + rollups in `app.get`), and the sync was copied into a `polling` module that had already drifted (it dropped `opened_at`).

## 4. Infrastructure (outermost)

| Kind | Files | Direction |
|---|---|---|
| Driving / primary (calls the core) | `routes.ts`, JobRunner handlers, SSE | translates HTTP/job → a service call |
| Driven / secondary (called by the core) | `repository.ts`, `src/db/*`, `src/adapters/*`, `platform/jobs.ts` | implements a port or a repository |
| Composition root | `app.ts`, `server.ts`, `platform/container.ts` | the only place that knows every concrete class |

`platform/*` is mixed by history. `grounding.ts`, `prompt.ts`, `price-book.ts` and `structured.ts` are inner, application-level helpers. `jobs.ts` and `sse.ts` are infrastructure. Don't import `container.ts` from anything that is meant to be pure.

## Is it pure? A 10-second test

A file is domain if you can unit-test it with **no** mocks, no Docker, no keys and no fake clock library, just by calling the function. Otherwise it belongs further out.
