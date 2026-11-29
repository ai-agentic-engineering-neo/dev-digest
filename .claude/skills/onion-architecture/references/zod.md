# Zod: parse at the boundary, plain types inside

Schema syntax, `safeParse`, refinements → `zod`. This file fixes *where* Zod may run.

## Parse, don't validate

Zod runs only where untrusted data enters:
| Boundary | Where |
|---|---|
| HTTP request/response | `http/` via route `schema` + `ZodTypeProvider` |
| LLM / GitHub / git payloads | `src/adapters/**` or the module's `infrastructure/` |
| Job payloads read back from the `jobs` table | the job handler in `index.ts` / `infrastructure/` before calling the use case |
| Env / config | `src/platform/config.ts` |

Inside `domain/` and `application/` data is already typed. NEVER call `.parse` / `safeParse` there and
NEVER import `zod` into `domain/` or `src/kernel/`.

## Contracts are not the domain

`@devdigest/shared` holds **transport contracts** (and exists as two copies, server + client, which have
drifted). The domain model is separate:

- `domain/` MUST NOT import `@devdigest/shared`, not even `import type`. It MAY import `src/kernel/**`
  (shared branded ids, errors).
- `application/` uses its own command/result types (`AddRepoCommand`), not contract types. Exception:
  `import type` of adapter port interfaces from `@devdigest/shared/adapters`.
- Modules without domain logic (`settings`, `workspace`) have no `domain/`; their application types are
  declared in `application/ports.ts` and mapped to DTOs in `http/`.

## Domain types: plain TypeScript

```ts
// src/kernel/ids.ts holds the shared brands: WorkspaceId, RepoId, PullRequestId, AgentId, RunId
// modules/pulls/domain/pull.ts
import type { PullRequestId, RepoId } from '../../../kernel/ids.js';

export const asPullRequestId = (s: string) => s as PullRequestId; // only mappers and http call these

export type PullStatus = 'open' | 'merged' | 'closed';

export interface PullRequest {
  readonly id: PullRequestId;
  readonly repoId: RepoId;
  readonly number: number;
  readonly title: string;
  readonly status: PullStatus;
  readonly openedAt: Date | null;
}
```

```ts
// value object with behaviour
export class Money {
  private constructor(readonly microUsd: number) {}
  static ofUsd(usd: number) { return new Money(Math.round(usd * 1_000_000)); }
  add(o: Money) { return new Money(this.microUsd + o.microUsd); }
  toUsd() { return this.microUsd / 1_000_000; }
}

// discriminated union for state
export type RunState =
  | { kind: 'queued' }
  | { kind: 'running'; startedAt: Date }
  | { kind: 'done'; finishedAt: Date; cost: Money }
  | { kind: 'failed'; error: string };
```

Module-only brands (`Brand<string, 'FindingKey'>`) use `Brand` from `kernel/ids`.
Domain uses `Date`, `Money`, unions; DTOs use ISO strings and numbers. Converting is the mapper's job.

## `toDto`: typed against the contract

```ts
// modules/pulls/http/pull.dto.ts
import type { z } from 'zod';
import type { PrDetailResponse } from './schemas.js';
import type { PullDetail } from '../application/get-pull-detail.js';

export function toPrDetailDto(d: PullDetail): z.infer<typeof PrDetailResponse> {
  return {
    id: d.pull.id,
    number: d.pull.number,
    title: d.pull.title,
    status: d.pull.status,
    opened_at: d.pull.openedAt?.toISOString() ?? null,
    // ...
  };
}
```

Because the return type is the contract type (`z.infer` of the response schema), any drift between contract and domain
breaks `tsc`, not production. The response schema itself is usually re-exported from
`@devdigest/shared` (`PrDetail`) in `http/schemas.ts`.

## Body → command

```ts
// in the route handler (http)
const { workspaceId, userId } = await getContext(deps.auth, req);
const cmd: AddRepoCommand = { workspaceId, userId, url: req.body.url };
const repo = await deps.addRepo.execute(cmd);
```

The use case never receives `req.body` or a contract type directly.
