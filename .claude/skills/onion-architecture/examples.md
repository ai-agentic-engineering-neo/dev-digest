# Examples — a vertical slice end-to-end

A single feature (import a pull request and persist it) sliced through every ring. Use this as the template when scaffolding a new module.

## File layout

```
server/src/vendor/shared/
  ports/github.ts                 # GitHubClient interface
  types/pull.ts                   # PullMeta, PullRow (domain types)
server/src/adapters/github/
  octokit.ts                      # OctokitGitHubClient
server/src/modules/pulls/
  repository.ts                   # PullsRepository (Drizzle)
  service.ts                      # PullsService (business rules)
  routes.ts                       # Fastify handlers (application)
server/src/platform/
  container.ts                    # wires everything
```

## 1. Domain core — the port and the types

```ts
// server/src/vendor/shared/types/pull.ts
import { z } from 'zod';

export const PullMetaSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  number: z.number().int().positive(),
  title: z.string(),
  author: z.string(),
  headSha: z.string(),
  baseSha: z.string(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
});
export type PullMeta = z.infer<typeof PullMetaSchema>;

export interface PullRow extends PullMeta { id: string; importedAt: Date; }
```

```ts
// server/src/vendor/shared/ports/github.ts
import type { PullMeta } from '../types/pull.js';

export interface GitHubClient {
  fetchPullMeta(owner: string, repo: string, number: number): Promise<PullMeta>;
}
```

Zero imports from `fastify`, `drizzle-orm`, `octokit`, or any adapter. The domain is dependency-free.

## 2. Infrastructure — the adapter

```ts
// server/src/adapters/github/octokit.ts
import { Octokit } from 'octokit';
import type { GitHubClient, PullMeta } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';

export class OctokitGitHubClient implements GitHubClient {
  private readonly octokit: Octokit;
  constructor(token: string) { this.octokit = new Octokit({ auth: token }); }

  async fetchPullMeta(owner: string, repo: string, number: number): Promise<PullMeta> {
    try {
      const { data } = await this.octokit.rest.pulls.get({ owner, repo, pull_number: number });
      return {
        owner, repo, number,
        title: data.title,
        author: data.user?.login ?? 'unknown',
        headSha: data.head.sha,
        baseSha: data.base.sha,
        additions: data.additions ?? 0,
        deletions: data.deletions ?? 0,
      };
    } catch (err) {
      throw AppError.fromOctokit(err);
    }
  }
}
```

SDK types never leak out — mapped at the boundary (anti-corruption).

## 3. Infrastructure — the repository

```ts
// server/src/modules/pulls/repository.ts
import { eq, and } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { pulls } from '../../db/schema.js';
import type { PullMeta, PullRow } from '@devdigest/shared';

export class PullsRepository {
  constructor(private readonly db: Db) {}

  async upsert(meta: PullMeta): Promise<PullRow> {
    const [row] = await this.db
      .insert(pulls)
      .values(meta)
      .onConflictDoUpdate({
        target: [pulls.owner, pulls.repo, pulls.number],
        set: meta,
      })
      .returning();
    return { ...row, importedAt: row.importedAt };
  }

  async byId(id: string): Promise<PullRow | null> {
    const [row] = await this.db.select().from(pulls).where(eq(pulls.id, id));
    return row ?? null;
  }
}
```

The only Drizzle in the module. Domain types in / domain types out.

## 4. Domain services — the service

```ts
// server/src/modules/pulls/service.ts
import type { GitHubClient, PullRow } from '@devdigest/shared';
import type { PullsRepository } from './repository.js';

export class PullsService {
  constructor(
    private readonly github: GitHubClient,
    private readonly pulls: PullsRepository,
  ) {}

  async importPull(owner: string, repo: string, number: number): Promise<PullRow> {
    const meta = await this.github.fetchPullMeta(owner, repo, number);
    return this.pulls.upsert(meta);
  }
}
```

No Fastify, no Drizzle, no Octokit in sight. Testable with two fakes.

## 5. Application — the routes

```ts
// server/src/modules/pulls/routes.ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Container } from '../../platform/container.js';
import { PullsService } from './service.js';
import { PullsRepository } from './repository.js';

const ImportPullBody = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  number: z.number().int().positive(),
});

export const pullsRoutes =
  (container: Container): FastifyPluginAsyncZod =>
  async (app) => {
    const service = new PullsService(
      await container.github(),
      new PullsRepository(container.db),
    );

    app.post('/pulls/import', { schema: { body: ImportPullBody } }, async (req) => {
      const row = await service.importPull(req.body.owner, req.body.repo, req.body.number);
      return { id: row.id, title: row.title };
    });
  };
```

Zod parses the body. Handler is three lines. Service does the work.

## 6. Composition root — wiring

```ts
// server/src/platform/container.ts  (excerpt)
async github(): Promise<GitHubClient> {
  if (this.overrides.github) return this.overrides.github;
  if (this._github) return this._github;
  const token = await this.secrets.get('GITHUB_TOKEN');
  if (!token) throw new ConfigError('GITHUB_TOKEN is not configured');
  this._github = new OctokitGitHubClient(token);
  return this._github;
}
```

Only place in the package where `new OctokitGitHubClient(...)` is called.

## 7. Test — swap adapters without touching the service

```ts
// server/test/pulls.test.ts
import { describe, it, expect } from 'vitest';
import { PullsService } from '../src/modules/pulls/service.js';

const fakeGitHub = {
  async fetchPullMeta() {
    return { owner: 'o', repo: 'r', number: 1, title: 't', author: 'a', headSha: 'h', baseSha: 'b', additions: 0, deletions: 0 };
  },
};
const fakeRepo = { upsert: async (meta: unknown) => ({ id: 'x', importedAt: new Date(), ...(meta as object) }) };

describe('PullsService', () => {
  it('imports and persists a pull', async () => {
    const svc = new PullsService(fakeGitHub as any, fakeRepo as any);
    const row = await svc.importPull('o', 'r', 1);
    expect(row.id).toBe('x');
  });
});
```

Zero container, zero Fastify, zero Postgres. That is the dividend of the architecture.

---

## Bad examples (DO NOT DO)

### ❌ Service imports an adapter directly

```ts
// modules/pulls/service.ts — WRONG
import { OctokitGitHubClient } from '../../adapters/github/octokit.js';

export class PullsService {
  private gh = new OctokitGitHubClient(process.env.GITHUB_TOKEN!);
  // …
}
```

- Hard to test (no seam).
- Service now knows about Octokit and `process.env`.
- Violates the dependency rule — outer ring reached inward.

### ❌ Route does Drizzle directly

```ts
// modules/pulls/routes.ts — WRONG
app.get('/pulls/:id', async (req) => {
  const [row] = await container.db.select().from(pulls).where(eq(pulls.id, req.params.id));
  return row;
});
```

- Business/data access leaks into the HTTP layer.
- Hard to reuse (e.g., from a background job).
- Any future rule ("hide soft-deleted pulls") must be duplicated in every route.

### ❌ Adapter imports another adapter concrete

```ts
// adapters/embedder/openai.ts — WRONG
import { OpenAIProvider } from '../llm/openai.js';   // concrete!

export class OpenAIEmbedder {
  constructor() { this.llm = new OpenAIProvider(process.env.OPENAI_API_KEY!); }
}
```

Correct version: constructor takes `LLMProvider` (the port). The container composes them.

### ❌ Zod schema for a route defined in an adapter

```ts
// adapters/github/octokit.ts — WRONG
export const GitHubWebhookSchema = z.object({ /* … */ });
```

Shared schemas live in `@devdigest/shared`. Route-local schemas live in the route file. Adapters don't define domain contracts.
