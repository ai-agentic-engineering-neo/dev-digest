# Onion Architecture: examples

- [A small module from start to finish](#a-small-module-from-start-to-finish)
- [Service dependencies](#service-dependencies)
- [Row types](#row-types)
- [Transactions](#transactions)
- [Job payloads and runtime keys](#job-payloads-and-runtime-keys)
- [Streaming live events](#streaming-live-events)
- [Using another module](#using-another-module)
- [Service test](#service-test)
- [Route test without Docker](#route-test-without-docker)

How to read the snippets:

- ❌ Existing code, shortened. Leave it as it is until someone asks for a refactor.
- ✅ How to write new code. Most imports are left out.

## A small module from start to finish

Use this shape for a new endpoint, not for a small change to an old one.

❌ `workspace/routes.ts` queries the database inside the handler:

```ts
const repos = await container.db.select().from(t.repos).where(eq(t.repos.workspaceId, workspaceId));
```

✅ The same endpoint in rings:

```ts
// types.ts (domain)
export interface WorkspaceRepo {
  id: string;
  fullName: string;
  clonePath: string | null;
  lastPolledAt: Date | null;
}
```

```ts
// helpers.ts (domain)
import type { WorkspaceRepo } from './types.js';

export function toRepoSummary(repo: WorkspaceRepo) {
  return {
    id: repo.id,
    full_name: repo.fullName,
    clone_path: repo.clonePath,
    last_polled_at: repo.lastPolledAt?.toISOString() ?? null,
    cloned: Boolean(repo.clonePath),
  };
}
```

```ts
// ports.ts (application)
import type { WorkspaceRepo } from './types.js';

export interface WorkspaceRepoReader {
  listRepos(workspaceId: string): Promise<WorkspaceRepo[]>;
}
```

```ts
// service.ts (application)
import { toRepoSummary } from './helpers.js';
import type { WorkspaceRepoReader } from './ports.js';

export interface WorkspaceServiceDeps {
  repoReader: WorkspaceRepoReader;
  cloneDir: string;
}

export class WorkspaceService {
  constructor(private deps: WorkspaceServiceDeps) {}

  async getOverview(workspaceId: string) {
    const repos = await this.deps.repoReader.listRepos(workspaceId);

    return { workspaceId, cloneDir: this.deps.cloneDir, repos: repos.map(toRepoSummary) };
  }
}
```

```ts
// repository.ts (infrastructure)
export class WorkspaceRepository implements WorkspaceRepoReader {
  constructor(private db: Db) {}

  async listRepos(workspaceId: string): Promise<WorkspaceRepo[]> {
    return this.db
      .select({
        id: t.repos.id,
        fullName: t.repos.fullName,
        clonePath: t.repos.clonePath,
        lastPolledAt: t.repos.lastPolledAt,
      })
      .from(t.repos)
      .where(eq(t.repos.workspaceId, workspaceId));
  }
}
```

```ts
// wiring.ts (composition root)
export function createWorkspaceService(container: Container): WorkspaceService {
  return new WorkspaceService({
    repoReader: new WorkspaceRepository(container.db),
    cloneDir: container.config.cloneDir,
  });
}
```

```ts
// routes.ts (infrastructure)
export default async function workspaceRoutes(app: FastifyInstance) {
  const service = createWorkspaceService(app.container);

  app.get('/workspace', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.getOverview(workspaceId);
  });
}
```

A route with input also needs `appBase.withTypeProvider<ZodTypeProvider>()` and zod schemas, as in `repos/routes.ts`. If a row is missing, the service throws `NotFoundError`.

## Service dependencies

❌ `repos/service.ts` takes everything and builds its own repository:

```ts
constructor(private container: Container) {
  this.repo = new RepoRepository(container.db);
}
```

✅ Take only what the service uses, and let `wiring.ts` build it:

```ts
constructor(private deps: WorkspaceServiceDeps) {}
```

## Row types

❌ `repos/helpers.ts` ties a pure function to a table:

```ts
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo
```

✅ Use a type from `types.ts`, so a column change stops at the repository:

```ts
export function toRepoSummary(repo: WorkspaceRepo)
```

## Transactions

❌ `pulls/routes.ts` deletes and re-inserts without a transaction, so a failed insert loses the files:

```ts
await container.db.delete(t.prFiles).where(eq(t.prFiles.prId, pr.id));
await container.db.insert(t.prFiles).values(rows);
```

✅ One repository: a PR's files and commits change together, so one method owns the transaction.

```ts
async replaceContents(pullId: string, files: PrFile[], commits: PrCommit[]): Promise<void> {
  const fileRows = files.map((file) => {
    return { ...file, prId: pullId };
  });
  const commitRows = commits.map(({ committed_at, ...commit }) => {
    return { ...commit, prId: pullId, committedAt: committed_at ? new Date(committed_at) : null };
  });

  await this.db.transaction(async (transaction) => {
    await transaction.delete(t.prFiles).where(eq(t.prFiles.prId, pullId));
    await transaction.delete(t.prCommits).where(eq(t.prCommits.prId, pullId));

    if (fileRows.length > 0) {
      await transaction.insert(t.prFiles).values(fileRows);
    }

    if (commitRows.length > 0) {
      await transaction.insert(t.prCommits).values(commitRows);
    }
  });
}
```

✅ Several repositories: a port gives the service stores that share one transaction. Here, the PR contents are saved and the repo is marked as synced, or neither happens. Both repositories belong to this module, because it can't import the one in `modules/repos`.

```ts
// ports.ts
export interface SyncTransactions {
  run<Result>(work: (stores: { pulls: PullStore; repos: RepoStore }) => Promise<Result>): Promise<Result>;
}
```

```ts
// repository.ts
export function createSyncTransactions(db: Db): SyncTransactions {
  return {
    run: (work) => {
      return db.transaction((transaction) => {
        return work({ pulls: new PullRepository(transaction), repos: new RepoSyncRepository(transaction) });
      });
    },
  };
}
```

```ts
// service.ts
await this.deps.transactions.run(async ({ pulls, repos }) => {
  await pulls.replaceContents(pullId, detail.files, detail.commits);
  await repos.markSynced(repoId);
});
```

A repository method that opens its own transaction still works here: Drizzle turns the nested one into a savepoint.

## Job payloads and runtime keys

❌ `repos/service.ts` trusts a payload read from the database:

```ts
await this.runCloneJob(payload as CloneJobPayload);
```

✅ Parse first, call the network next, save last:

```ts
export interface PullImportServiceDeps {
  pullStore: PullStore;
  // A function, because the token can be added or changed while the API runs.
  getGitHub: () => Promise<GitHubClient>;
}

export class PullImportService {
  constructor(private deps: PullImportServiceDeps) {}

  // The pull was checked against the workspace before this job was enqueued.
  async runImportJob(payload: unknown): Promise<void> {
    const { pullId, owner, name, number } = ImportJobPayload.parse(payload);

    const github = await this.deps.getGitHub();
    const detail = await github.getPullRequest({ owner, name }, number);

    await this.deps.pullStore.replaceContents(pullId, detail.files, detail.commits);
  }
}
```

`wiring.ts` builds the service and registers the handler. `routes.ts` calls this once when the module loads:

```ts
export function registerPullImportJob(container: Container): void {
  const service = new PullImportService({
    pullStore: new PullRepository(container.db),
    getGitHub: () => {
      return container.github();
    },
  });

  container.jobs.register(PULL_IMPORT_JOB_KIND, (payload) => {
    return service.runImportJob(payload);
  });
}
```

To queue a job, the service uses a port, and `wiring.ts` passes `jobQueue: container.jobs`:

```ts
// ports.ts
export interface JobQueue {
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<{ id: string }>;
}
```

```ts
// service.ts
const job = await this.deps.jobQueue.enqueue(workspaceId, PULL_IMPORT_JOB_KIND, payload);

return { jobId: job.id };
```

The route and the job can use the same service class. Each function in `wiring.ts` builds its own instance.

## Streaming live events

❌ `reviews/routes.ts` reads the run bus in the handler. It calls `getContext` but never checks that the run belongs to that workspace:

```ts
await getContext(container, req);
const unsubscribe = container.runBus.subscribe(runId, (e) => { /* ... */ });
```

✅ The service checks access and returns the events. The route only formats them:

```ts
// ports.ts
export interface RunReader {
  hasRun(workspaceId: string, runId: string): Promise<boolean>;
}

export interface RunEventSource {
  subscribe(runId: string, listener: (event: RunEvent) => void): () => void;
  onDone(runId: string, listener: () => void): () => void;
}
```

```ts
// service.ts
async openRunStream(workspaceId: string, runId: string): Promise<AsyncIterable<RunEvent>> {
  const runExists = await this.deps.runReader.hasRun(workspaceId, runId);
  if (!runExists) {
    throw new NotFoundError('Run not found');
  }

  return streamRunEvents(this.deps.runEvents, runId);
}
```

```ts
// run-stream.ts (application)
export async function* streamRunEvents(source: RunEventSource, runId: string): AsyncGenerator<RunEvent> {
  const queue: RunEvent[] = [];
  let isDone = false;
  let wakeUp = () => {};

  const unsubscribe = source.subscribe(runId, (event) => {
    queue.push(event);
    wakeUp();
  });
  const removeDoneListener = source.onDone(runId, () => {
    isDone = true;
    wakeUp();
  });

  try {
    while (true) {
      const event = queue.shift();

      if (event) {
        yield event;
      } else if (isDone) {
        return;
      } else {
        await new Promise<void>((resolve) => {
          wakeUp = resolve;
        });
      }
    }
  } finally {
    unsubscribe();
    removeDoneListener();
  }
}
```

```ts
// routes.ts
async function* toSseMessages(events: AsyncIterable<RunEvent>) {
  for await (const event of events) {
    yield { id: String(event.seq), event: event.kind, data: JSON.stringify(event) };
  }
}

const events = await service.openRunStream(workspaceId, req.params.id);
reply.sse(toSseMessages(events));
```

In `wiring.ts`: `runEvents: container.runBus`.

## Using another module

❌ `repos/service.ts` imports a constant from `repo-intel`:

```ts
import { INDEX_JOB_KIND } from '../repo-intel/constants.js';
```

✅ A value both modules need goes in `modules/_shared/constants.ts` (create it when the first one appears):

```ts
import { INDEX_JOB_KIND } from '../_shared/constants.js';
```

The old file keeps working with a re-export: `export { INDEX_JOB_KIND } from '../_shared/constants.js';`

✅ For another module's feature, declare only what you need, and let `wiring.ts` pass the container's implementation:

```ts
// ports.ts
export interface RepoMapReader {
  getRepoMap(repoId: string): Promise<{ text: string }>;
}
```

```ts
// wiring.ts
repoMapReader: container.repoIntel,
```

## Service test

No database, container or mocking library:

```ts
it('marks a repo without a clone path as not cloned', async () => {
  const repoReader: WorkspaceRepoReader = {
    listRepos: async () => {
      return [{ id: 'repo-1', fullName: 'acme/widgets', clonePath: null, lastPolledAt: null }];
    },
  };
  const service = new WorkspaceService({ repoReader, cloneDir: '/clones' });

  const overview = await service.getOverview('workspace-1');

  expect(overview.repos[0]?.cloned).toBe(false);
});
```

## Route test without Docker

Replace only the wiring, with every function the routes import from it (also `register...Job`). The route, its schemas and the error handler stay real:

```ts
vi.mock('../src/modules/workspace/wiring.js', () => {
  return {
    createWorkspaceService: () => {
      return new WorkspaceService({ repoReader: createFakeReader(), cloneDir: '/clones' });
    },
  };
});
```

Then build the app with `buildApp` and `MockAuthProvider`, and call `app.inject({ method: 'GET', url: '/workspace' })`. `test/routes-smoke.test.ts` shows the setup. SQL rules still need a `*.it.test.ts`.
