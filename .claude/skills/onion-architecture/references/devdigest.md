# DevDigest server: current shape, gaps, refactor order

Snapshot from 2026-12-02. The code moves. For the live list run, in `server/`:
`pnpm exec depcruise src --config .dependency-cruiser.cjs --no-ignore-known --output-type err`.

## What is already onion-shaped

- **Ports for every external tool** in `@devdigest/shared/adapters.ts`, adapters in
  `src/adapters/`, doubles in `src/adapters/mocks.ts`.
- **Composition root**: `platform/container.ts` with lazy getters and `ContainerOverrides`.
- **Pure core library**: `reviewer-core` (prompt assembly, grounding gate, structured output,
  reduce/score). No DB, fs, GitHub or env.
- **Pure domain functions** already exist, just not named as domain: `pulls/status.ts`
  (`deriveReviewStatus`, `rollupSeverities`, `latestReviewPerAgent`), `repos/helpers.ts`
  (`parseRepoUrl`, `isValidRepoRef`), `agents/helpers.ts` (`isConfigChange`).
- **Facades**: `repo-intel/index.ts` + `RepoIntel` interface; `pulls/index.ts`, `pulls/ports.ts`
  (`PullStore`) and `pulls/service.ts` (in progress, 2026-12-02).
- **Central error mapping** in `app.ts` (`setErrorHandler`) over the `platform/errors.ts` taxonomy.

## Known violations by module (35 at the time of writing)

| Module | Violations | What to do |
|---|---|---|
| `pulls` | `routes.ts` still imports `drizzle-orm` / `db/schema`; imports `../reviews/helpers` (`findingRowToDto`) | Finish moving queries into `repository.ts` behind `PullStore`. Get review/finding DTOs through a `reviews/index.ts` facade or a read-model query in the pulls repository |
| `settings` | `routes.ts` and `feature-models.ts` query Drizzle | Add `ports.ts` + `repository.ts` + `service.ts` (flat layout). `feature-models.ts` becomes service or domain + repository |
| `workspace` | `routes.ts` queries Drizzle | Flat layout: `repository.ts` + a thin `service.ts` (read model is fine) |
| `reviews` | `service.ts` takes `Container`, `new ReviewRepository`, imports `db/rows`; `run-executor.ts` and `diff-loader.ts` import `db/schema`/`db/rows` | Move to folder layout. `application/ports.ts` gets `ReviewsRepository`, `UnitOfWork`, `RunEvents`, `Clock`. Rows → mappers in `infrastructure/`. The executor gets ports via its constructor |
| `agents` | `service.ts` takes `Container`, imports `AgentsRepository` | Folder layout. `AgentsStore` port in `application/ports.ts`; `AgentRow` stays in infrastructure, and the service sees the `Agent` contract type |
| `repos` | `service.ts` takes `Container`, imports `RepoRepository`, imports `repo-intel/constants`; `helpers.ts` imports `db/schema` (`toRepoDto(row)`) | Flat layout: `ports.ts` + rename the pure parts of `helpers.ts` to `domain.ts`, move `toRepoDto` into `repository.ts`. Get repo-intel constants via `repo-intel/index.ts` |
| `repo-intel` | `service.ts` takes `Container`, imports `contained-read`, `adapters/astgrep`, `adapters/codeindex/extract`, its repository | Largest module; build on its facade and change internals only in a dedicated task. Ports: `FileReader`, `SymbolExtractor`, `RepoIntelStore` |
| adapters | `depgraph` and `astgrep` import `modules/repo-intel/constants.ts` | Move the shared constants (ignore globs, limits) into the adapters or pass them as constructor config from `container.ts` |

## Refactor order (smallest risk first)

1. **Routes with Drizzle** (`workspace`, `settings`, `pulls`): extract `repository.ts` → add
   `ports.ts` → add `service.ts` → slim `routes.ts`. Each is behaviour-identical, covered by the
   existing `routes-smoke.test.ts` and `*.it.test.ts`.
2. **Cross-module and adapter imports**: introduce `index.ts` facades and move constants.
3. **Service constructors**: replace `constructor(container: Container)` with a deps object of
   ports, and compose in each module's plugin. Do one module per PR.
4. **Row types out of the core**: repositories return domain or contract types, and the
   mappers move into infrastructure.
5. **Transactions**: introduce `UnitOfWork` where the review run writes review + findings + run
   rows. Check `server/INSIGHTS.md` (jobs, reviews) first.
6. Shrink the baseline (`pnpm lint:arch:baseline`) in the same commit as each fix.

## Worked example: `actOnFinding` (accept/dismiss)

**Before** (`reviews/findings.ts`): the use case depends on the concrete repository class and
its row types, decides the transition inline, and picks an HTTP status in the core:

```ts
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { ReviewRepository } from './repository.js';          // concrete Drizzle class
import { findingRowToDto } from './helpers.js';                     // row → DTO in the core

export async function actOnFinding(repo: ReviewRepository, workspaceId: string, findingId: string, action: FindingActionKind) {
  const ctx = await repo.findingContext(findingId);
  if (!ctx || ctx.pull.workspaceId !== workspaceId) throw new NotFoundError('Finding not found');
  switch (action) {
    case 'accept':  return { finding: findingRowToDto((await repo.setFindingAccepted(findingId, new Date()))!) };
    case 'dismiss': return { finding: findingRowToDto((await repo.setFindingDismissed(findingId, new Date()))!) };
    default: throw new AppError('invalid_action', `Action '${action}' is not available in the starter`, 400);
  }
}
```

**After** (sketch):

```ts
// reviews/domain/finding.ts: pure rules
export class InvalidFindingAction extends AppError {
  constructor(action: string) { super('invalid_action', `Action '${action}' is not available`, 400); }
}
export function nextStatus(action: FindingActionKind): 'accepted' | 'dismissed' {
  switch (action) {
    case 'accept': return 'accepted';
    case 'dismiss': return 'dismissed';
    default: throw new InvalidFindingAction(action);
  }
}

// reviews/application/ports.ts
export interface FindingsRepository {
  findOwner(findingId: string): Promise<{ workspaceId: string } | undefined>;
  setStatus(findingId: string, status: 'accepted' | 'dismissed', at: Date): Promise<Finding>;
}

// reviews/application/reviews.service.ts: orchestration only
export class ReviewsService {
  constructor(private readonly deps: { findings: FindingsRepository; clock: () => Date }) {}
  async actOnFinding(workspaceId: string, findingId: string, action: FindingActionKind): Promise<Finding> {
    const owner = await this.deps.findings.findOwner(findingId);
    if (!owner || owner.workspaceId !== workspaceId) throw new NotFoundError('Finding not found');
    return this.deps.findings.setStatus(findingId, nextStatus(action), this.deps.clock());
  }
}

// reviews/infrastructure/reviews.repository.ts: Drizzle + row → Finding mapping (existing queries move here)
// reviews/http/routes.ts: composes ReviewsService from container, maps Finding → ReviewDtoFinding
```

What changed:
- The transition rule is a pure function (unit test: 3 lines).
- The use case is testable with a 10-line fake.
- The row type and the DTO mapping left the core.
- The route stays 3 lines.
- The HTTP status is now owned by a named error class mapped in `app.ts`.
