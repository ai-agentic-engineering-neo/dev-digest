# DI and testing per ring

## Narrow dependencies, not `Container`

`Container` is a service locator: a class that receives it can reach anything (db, every adapter, every
repo), so its real dependencies are hidden and every test needs the full app. Today
`repos/service.ts`, `reviews/service.ts`, `agents/service.ts` and `repo-intel/service.ts` take
`constructor(private container: Container)`. That is the legacy shape.

Target: a use case declares a deps object of **ports** and gets nothing else.

```ts
// modules/repos/application/add-repo.ts
import type { GitHubClient } from '@devdigest/shared';
import type { JobQueue } from '../../../kernel/ports.js';
import { parseRepoRef, type Repo } from '../domain/repo.js';
import type { RepoRepository } from './ports.js';

export interface AddRepoDeps {
  repos: RepoRepository;
  jobs: JobQueue;
  github?: () => Promise<GitHubClient>;     // lazily resolved adapter port, when needed
}
export interface AddRepoCommand { workspaceId: string; userId: string; url: string }

export class AddRepo {
  constructor(private readonly deps: AddRepoDeps) {}

  async execute(cmd: AddRepoCommand): Promise<Repo> {
    const ref = parseRepoRef(cmd.url);                       // domain rule, throws kernel AppError('invalid_repo_url')
    const existing = await this.deps.repos.findByFullName(cmd.workspaceId, ref.fullName);
    if (existing) return existing;
    const repo = await this.deps.repos.create(cmd.workspaceId, ref, cmd.userId);
    await this.deps.jobs.enqueue(cmd.workspaceId, 'clone', { repoId: repo.id });
    return repo;
  }
}
```

Rules:
- Nothing under `modules/**` except a module `index.ts` may import `Container` (type or value); prefer
  passing adapters explicitly even there.
- Lazily-resolved adapters (GitHub client needs a token at call time) are passed as a factory
  (`github: () => Promise<GitHubClient>`), still a narrow port.
- Generic ports (`Clock`, `Logger`, `JobQueue`, `RunEvents`, `UnitOfWork`) come from `src/kernel/ports.ts`;
  module-specific ones from `application/ports.ts`.
- `Clock` / `IdGenerator` ports whenever the use case needs `now()` or new ids; domain receives the value.

## Module factory = local composition root

```ts
// modules/repos/index.ts
import type { Db } from '../../db/client.js';
import type { AuthProvider, GitClient, SecretsProvider } from '@devdigest/shared';
import type { JobQueue } from '../../kernel/ports.js';
import { DrizzleRepoRepository } from './infrastructure/drizzle-repo.repository.js';
import { parseClonePayload } from './infrastructure/clone-payload.js';
import { AddRepo } from './application/add-repo.js';
import { CloneRepo } from './application/clone-repo.js';
import type { RepoIntelJobs } from './application/ports.js';
import { reposRoutes } from './http/routes.js';
import { CLONE_JOB_KIND } from './domain/constants.js';

export interface ReposModuleDeps {
  db: Db; auth: AuthProvider; jobs: JobQueue; git: GitClient; secrets: SecretsProvider;
  repoIntelJobs: RepoIntelJobs;              // another module's facade, passed in by composition.ts
}
export interface JobRegistry { register(kind: string, handler: (payload: unknown) => Promise<void>): void }

export function createReposModule(d: ReposModuleDeps) {
  const repos = new DrizzleRepoRepository(d.db);
  const addRepo = new AddRepo({ repos, jobs: d.jobs });
  const cloneRepo = new CloneRepo({ repos, git: d.git, secrets: d.secrets, repoIntelJobs: d.repoIntelJobs });
  return {
    routes: reposRoutes({ auth: d.auth, addRepo /* , listRepos, ... */ }),
    facade: { /* only what other modules may call */ },
    registerJobs(jobs: JobRegistry) {
      jobs.register(CLONE_JOB_KIND, (p) => cloneRepo.execute(parseClonePayload(p)));
    },
  };
}
```

- `createXModule(deps)` → `{ routes, facade?, registerJobs? }`. No business logic in it.
- `src/composition.ts` is the only caller: it pulls adapters from `platform/container.ts`, passes one
  module's `facade` as another module's port, calls every `registerJobs` once, and exposes the result
  as `app.modules`. `platform/container.ts` never builds a module repository or facade.
- `ContainerOverrides.repoIntel` stays supported: composition uses the override instead of the real facade.

## Tests per ring

| Ring | Test kind | File | Needs |
|---|---|---|---|
| domain | pure unit, no mocks | `test/<module>-<topic>.test.ts` | nothing |
| application | unit with in-memory fakes of ports | `test/<module>-<use-case>.test.ts` | no `buildApp`, no Postgres |
| infrastructure | integration | `test/<module>-<repo>.it.test.ts` | Docker (testcontainers via `test/helpers/pg.ts`) |
| http | route test | `test/<module>-routes.test.ts` (or `.it.test.ts` if it hits Postgres) | `buildApp({ overrides })` + `app.inject` |
| kernel | pure unit | `test/kernel-*.test.ts` | nothing |

### In-memory fake (application test)

```ts
// test/repos-add-repo.test.ts
import { describe, it, expect } from 'vitest';
import { AddRepo } from '../src/modules/repos/application/add-repo.js';
import type { RepoRepository } from '../src/modules/repos/application/ports.js';
import type { JobQueue } from '../src/kernel/ports.js';
import type { Repo } from '../src/modules/repos/domain/repo.js';

class InMemoryRepoRepository implements RepoRepository {
  rows: Repo[] = [];
  async findByFullName(ws: string, fullName: string) {
    return this.rows.find((r) => r.workspaceId === ws && r.fullName === fullName) ?? null;
  }
  async create(ws: string, ref: { owner: string; name: string; fullName: string }) {
    const repo = { id: `r${this.rows.length}`, workspaceId: ws, ...ref } as Repo;
    this.rows.push(repo);
    return repo;
  }
  // ...remaining port methods
}

describe('AddRepo', () => {
  it('enqueues a clone once and dedupes by full name', async () => {
    const repos = new InMemoryRepoRepository();
    const enqueued: unknown[] = [];
    const jobs: JobQueue = { enqueue: async (_ws, kind, p) => { enqueued.push({ kind, p }); } };
    const addRepo = new AddRepo({ repos, jobs });

    await addRepo.execute({ workspaceId: 'w1', userId: 'u1', url: 'https://github.com/a/b' });
    await addRepo.execute({ workspaceId: 'w1', userId: 'u1', url: 'https://github.com/a/b' });

    expect(repos.rows).toHaveLength(1);
    expect(enqueued).toHaveLength(1);
  });
});
```

- Fakes implement the port interface (`implements RepoRepository`), so `tsc` catches port drift.
- Prefer hand-written fakes over `vi.mock` of module paths: they test behaviour, not wiring.
- Adapter doubles that already exist (`src/adapters/mocks.ts`, e.g. `MockGitHubClient`) are fine as ports.
- Unit tests stay hermetic: no real keys, no network (repo convention).
