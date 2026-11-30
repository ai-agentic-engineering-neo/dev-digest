# Examples from this codebase

Each one is a real baseline violation (2026-11-25) with the fix the rules point to.

## 1. SQL in a route → repository (CRUD lane)

`modules/workspace/routes.ts`, before:

```ts
import { eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';
…
app.get('/workspace', async (req) => {
  const { workspaceId } = await getContext(container, req);
  const repos = await container.db.select().from(t.repos).where(eq(t.repos.workspaceId, workspaceId));
  return { workspaceId, cloneDir: container.config.cloneDir, repos: repos.map((r) => ({ id: r.id, … })) };
});
```

After: the query moves into the repository, and the route keeps parsing, calling and returning. No service is
needed, because there is no rule here.

```ts
// modules/workspace/repository.ts
export class WorkspaceRepository {
  constructor(private db: Db) {}
  listRepos(workspaceId: string): Promise<RepoRow[]> {
    return this.db.select().from(t.repos).where(eq(t.repos.workspaceId, workspaceId));
  }
}

// modules/workspace/routes.ts
const repo = new WorkspaceRepository(container.db);
app.get('/workspace', async (req) => {
  const { workspaceId } = await getContext(container, req);
  const repos = await repo.listRepos(workspaceId);
  return { workspaceId, cloneDir: container.config.cloneDir, repos: repos.map(toWorkspaceRepoDto) };
});
```

Do the same for `pulls`, `polling` and `settings` routes. `pulls/routes.ts` has rules in it (sync,
latest-review-per-agent, cost sum), so it belongs in the logic lane: route → `PullsService` → `PullsRepository`,
with `summarizeFindings` staying a pure domain function.

## 2. Schema type in a helper → row type from `db/rows.ts`

`modules/repos/helpers.ts`, before:

```ts
import * as t from '../../db/schema.js';
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo { … }
```

After:

```ts
// db/rows.ts
export type RepoRow = typeof t.repos.$inferSelect;

// modules/repos/helpers.ts
import type { RepoRow } from '../../db/rows.js';
export function toRepoDto(row: RepoRow): Repo { … }
```

The same fix applies to `reviews/run-executor.ts` and `reviews/diff-loader.ts` (`typeof schema.repos.$inferSelect`).

## 3. Query inside application logic → repository method

`modules/settings/feature-models.ts` `getFeatureModelOverride` resolves a feature's model (a rule: a valid
workspace override, else the registry default), but runs `container.db.select().from(t.settings)` itself. Split it:

```ts
// modules/settings/repository.ts: data only
async listSettings(workspaceId: string): Promise<{ key: string; value: unknown }[]> {
  return this.db.select({ key: t.settings.key, value: t.settings.value })
    .from(t.settings).where(eq(t.settings.workspaceId, workspaceId));
}

// feature-models.ts: the rule stays here, and the I/O goes through the repository
export async function getFeatureModelOverride(container: Container, workspaceId: string, id: FeatureModelId) {
  const rows = await new SettingsRepository(container.db).listSettings(workspaceId);
  const fm = (rowsToSettings(rows) as { feature_models?: Record<string, unknown> }).feature_models;
  const parsed = FeatureModelChoice.safeParse(fm?.[id]);   // stored JSON is untrusted → parse here
  return parsed.success ? parsed.data : undefined;
}
```

`settings/routes.ts` then reuses the same `SettingsRepository.listSettings` instead of its own query.

## 4. Adapter depends on a module → move the constant inward

`adapters/astgrep/index.ts` and `adapters/depgraph/index.ts` import `modules/repo-intel/constants.ts`.
An adapter is a plug-in for a port, so it can't know about features. Move the constants they need into the
adapter (or into `vendor/shared` if the module needs them too), and have repo-intel import them from there.
(repo-intel is "do not touch": this needs the user's OK before you edit it.)

## 5. Pure code in the adapters folder → move it into the core

`reviews/diff-loader.ts` imports `adapters/git/diff-parser.ts`. Parsing a unified diff string is pure
domain logic, not I/O. Move `diff-parser.ts` inward (reviewer-core or `vendor/shared`, wherever `UnifiedDiff` is
defined) instead of inventing a port for it.

## 6. A new use case (logic lane), done right

"Accept all findings above a confidence threshold":

1. **Domain:** `selectAcceptable(findings, threshold)`, a pure function with a unit test.
2. **Repository:** `ReviewRepository.findingsFor(reviewId)` and `markAccepted(ids, tx?)`.
3. **Service:** `ReviewService.acceptAbove(workspaceId, reviewId, threshold)` loads the findings, calls the domain function,
   and persists the result. If several tables must change, it opens `container.db.transaction`.
4. **Route:** `POST /reviews/:id/accept-above` with a Zod body `{ threshold: z.number().min(0).max(1) }`,
   which calls the service and returns the DTO.
5. **Check:** run `pnpm arch:check`.
