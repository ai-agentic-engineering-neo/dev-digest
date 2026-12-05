# server/src/modules/ — module registry
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Purpose
Feature plugin registry — each sub-folder is a self-contained Fastify plugin (routes + service + DB queries). Registered statically in `index.ts`.

## Boundaries
- Consumed by: `server/src/app.ts` (registers all modules via `src/modules/index.ts`)
- Do NOT: let modules import each other directly — shared logic goes in `_shared/`; cross-module data access goes through the DB or DI container

## Module index
| Module | Routes | Purpose |
|--------|--------|---------|
| [`repos/`](./repos/CLAUDE.md) | `/repos` | Repository CRUD + clone |
| [`pulls/`](./pulls/CLAUDE.md) | `/pulls/:id`, `/pulls/:id/comments` | PR import + storage |
| [`reviews/`](./reviews/CLAUDE.md) | `/pulls/:id/review`, `/reviews`, `/runs/:id/events` | Review runs + findings |
| [`agents/`](./agents/CLAUDE.md) | `/agents`, `/agents/:id` | Agent CRUD |
| [`polling/`](./polling/CLAUDE.md) | `/repos/:id/poll` | Manual PR poll trigger |
| [`repo-intel/`](./repo-intel/CLAUDE.md) | `/repos/:id/index-state`, `/repos/:id/resync` | Codebase indexer |
| [`settings/`](./settings/CLAUDE.md) | `/settings`, `/providers` | Settings + provider discovery |
| [`workspace/`](./workspace/CLAUDE.md) | `/workspace` | Workspace metadata |

## Documentation
- Server README API map: [`../../README.md#api-map-starter`](../../README.md#api-map-starter)
- Engineering insights research: [`../../../engineering-insights-research.md`](../../../engineering-insights-research.md)

## Conventions
- Each module is a Fastify plugin registered with `app.register(modulePlugin, { prefix: '/...' })` in `index.ts`.
- Shared types and helpers live in `_shared/` — not in individual module folders.
- Later milestones add their own module folder here; the DB schema already has the tables.
