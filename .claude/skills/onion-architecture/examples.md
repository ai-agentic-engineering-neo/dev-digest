# Examples: bad → good

"Bad" snippets are quoted from the current code (2026-11-25) unless marked as a pattern. "Good" is the target shape.

## 1. Drizzle in a route handler

Bad (`server/src/modules/pulls/routes.ts`, `GET /repos/:id/pulls`):
```ts
import { and, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import * as t from '../../db/schema.js';
// ...
app.get('/repos/:id/pulls', { schema: { params: IdParams } }, async (req): Promise<PrMeta[]> => {
  const { workspaceId } = await getContext(container, req);
  const [repo] = await container.db
    .select()
    .from(t.repos)
    .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, req.params.id)));
  if (!repo) throw new NotFoundError('Repo not found');
  // ...GitHub sync, upserts, aggregates, all inline
```
Why bad: the http ring knows the schema; the logic is only testable with Fastify + Postgres; no
`response` schema guards the output.

Good:
```ts
// http/routes.ts
app.get('/repos/:id/pulls',
  { schema: { params: IdParams, response: { 200: PrMetaListResponse } } },
  async (req) => {
    const { workspaceId } = await getContext(deps.auth, req);
    const pulls = await deps.listPulls.execute({ workspaceId, repoId: req.params.id });
    return pulls.map(toPrMetaDto);
  });

// application/list-pulls.ts
export class ListPulls {
  constructor(private readonly deps: { repos: RepoLookup; pulls: PrListReadModel; github: GitHubSource }) {}
  async execute(cmd: ListPullsCommand): Promise<PullListItem[]> {
    const repo = await this.deps.repos.findById(cmd.workspaceId, cmd.repoId);
    if (!repo) throw new NotFoundError('Repo not found');          // code 'not_found', no status
    await this.deps.github.syncOpenPulls(cmd.workspaceId, repo).catch(() => undefined); // offline ok
    return this.deps.pulls.listWithAggregates(cmd.workspaceId, repo.id);
  }
}
// infrastructure/: drizzle-pull.repository.ts (upserts), pr-list.read-model.ts (rollups), pull.mapper.ts.
```

## 2. Multi-write without a transaction boundary

Bad (`pulls/routes.ts`, `GET /pulls/:id`): delete + insert `prFiles`, delete + insert `prCommits`,
update `pullRequests`, five separate `container.db` calls in the handler, no transaction.

Good:
```ts
// application/refresh-pull-detail.ts
const detail = await this.deps.github.getPullDetail(repo.ref, pull.number); // I/O outside the tx
await this.deps.uow.run(async ({ pulls }) => {
  await pulls.replaceFiles(cmd.workspaceId, pull.id, detail.files);
  await pulls.replaceCommits(cmd.workspaceId, pull.id, detail.commits);
  await pulls.updateStats(cmd.workspaceId, pull.id, detail.stats);
});
```

## 3. Service locator

Bad (`server/src/modules/repos/service.ts`):
```ts
export class RepoService {
  private repo: RepoRepository;
  constructor(private container: Container) {
    this.repo = new RepoRepository(container.db);
  }
  registerCloneJobHandler(): void {
    this.container.jobs.register(CLONE_JOB_KIND, async (payload) => { /* ... */ });
  }
```
Why bad: hidden deps, the service builds its own repository, job registration is a route side effect.

Good:
```ts
export class CloneRepo {
  constructor(private readonly deps: { repos: RepoRepository; git: GitClient; secrets: SecretsProvider }) {}
  async execute(cmd: CloneRepoCommand): Promise<void> { /* ... */ }
}
// index.ts: createReposModule(d) -> { routes, facade, registerJobs }
const cloneRepo = new CloneRepo({ repos, git: d.git, secrets: d.secrets });
return {
  routes: reposRoutes({ auth: d.auth, addRepo }),
  registerJobs: (jobs) => jobs.register(CLONE_JOB_KIND, (p) => cloneRepo.execute(parseClonePayload(p))),
};
// src/composition.ts calls repos.registerJobs(container.jobs) once at boot
```

## 4. Row types in application

Bad (`server/src/modules/reviews/service.ts`):
```ts
import type { AgentRow } from '../../db/rows.js';
```
Good: the port returns a domain/read-model type declared on the inside.
```ts
// application/ports.ts
export interface AgentSnapshot { id: AgentId; provider: LlmProviderName; model: string; systemPrompt: string }
export interface AgentReader { getEnabled(workspaceId: string, ids: AgentId[]): Promise<AgentSnapshot[]> }
```

## 5. Domain importing contracts

Bad (`server/src/modules/pulls/status.ts`, `cost.ts`, `findings.ts`): pure logic, but types come from
`@devdigest/shared`.

Good:
```ts
// domain/review-status.ts — imports only domain/ and src/kernel/
import type { RunState } from './run.js';
export type ReviewStatus = 'none' | 'running' | 'reviewed' | 'failed';
export function deriveReviewStatus(runs: readonly RunState[]): ReviewStatus { /* ... */ }
```

## 6. platform importing a module

Bad (`server/src/platform/container.ts`):
```ts
import { AgentsRepository } from '../modules/agents/repository.js';
import { ReviewRepository } from '../modules/reviews/repository.js';
```
Good: `platform/container.ts` keeps adapters + runtime only. `src/composition.ts` builds the modules:
```ts
const agents = createAgentsModule({ db: c.db, auth: c.auth });
const reviews = createReviewsModule({ db: c.db, auth: c.auth, agents: agents.facade, runEvents: c.runBus /* ... */ });
app.decorate('modules', { agents, reviews /* ... */ });
```
Other modules see only `facade` (typed by the port in their own `application/ports.ts`).

## 7. Status codes in business code

Bad (`server/src/modules/reviews/service.ts`): a use case decides the HTTP status.
```ts
throw new AppError('invalid_run_request', 'Provide agentId or all:true', 400);
```
and `server/src/platform/errors.ts` bakes statuses into the classes:
```ts
export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) {
    super('not_found', message, 404, details);
  }
}
```
Good:
```ts
// src/kernel/errors.ts: code only
export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) { super('not_found', message, details); }
}
// domain or application
throw new AppError('invalid_repo_url', 'Not a GitHub repo URL');
// src/http/error-status.ts: ERROR_STATUS.not_found = 404, ERROR_STATUS.invalid_repo_url = 400
```

## 8. Read model across modules (allowed)

`pulls`' PR list rolls up `reviews`, `agent_runs`, `findings`. That query lives in
`pulls/infrastructure/pr-list.read-model.ts` and imports `db/schema` directly: allowed (read side).
NOT allowed: importing `reviews/infrastructure/*` or `reviews/repository.js` for it, or writing to
`reviews` tables from `pulls` (go through the reviews facade).
