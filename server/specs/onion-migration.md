# Onion Architecture migration (`server/`)

**Status:** in progress — step 0 (Skeleton) done 2026-11-29 (gate green: typecheck, 219/219 tests, `arch:check` with 160 known violations); steps 1–7 pending · branch `refactor/onion-architecture`
**Skill:** `.claude/skills/onion-architecture/` (every step MUST invoke it).
**Decision record:** `docs/adr/0001-onion-architecture-for-server.md` (why rings, own domain types, full migration, code-only errors).

## Goal
Every module in `server/src/modules` follows the rings `domain → application → infrastructure → http`
with dependencies pointing inward only, enforced by `dependency-cruiser` in CI.
**No behaviour change:** HTTP routes, response shapes, error envelope, DB schema and job kinds stay
identical. The 219 server tests that pass today must pass after every step.

## Scope
In: all 9 modules, `_shared`, `platform/container.ts`, `app.ts` wiring, `platform/errors.ts`, tests that
import moved files, CI layer check, docs (`server/CLAUDE.md`, `server/README.md`, skill catalog).
Out: DB schema/migrations, `@devdigest/shared` contracts (both copies), `reviewer-core`, `client`,
fixing known bugs (cancel-run race stays as is, see `insights.md` Open Questions), new features.

## Target layout
```
src/
  kernel/                     # shared innermost ring, imports nothing
    errors.ts                 # ErrorCode union, AppError(code, message, details) — no HTTP status
    ids.ts                    # branded ids: WorkspaceId, RepoId, PullRequestId, AgentId, RunId …
    ports.ts                  # UnitOfWork, Clock, Logger, JobQueue, RunEvents (narrow, generic)
  modules/<name>/
    domain/  application/  infrastructure/  http/  index.ts   # empty rings are not created
  composition.ts              # app-level composition root: builds module facades, wires cross-module ports
  platform/                   # adapters-level runtime (config, JobRunner, runBus, db helpers); never imports modules/
  adapters/                   # external world (unchanged), may import kernel/ and @devdigest/shared ports
  http/error-status.ts        # ErrorCode → HTTP status map, used by setErrorHandler in app.ts
```

### Cross-cutting rules (on top of the skill's import table)
- `platform/container.ts` keeps only adapters + runtime (`db`, `config`, `secrets`, `auth`, `jobs`, `runBus`,
  `git`, `github`, `llm`, `codeIndex`, `embedder`, `depgraph`, `tokenizer`, `priceBook`). It loses
  `agentsRepo`, `reviewRepo`, `repoIntel` and every `modules/*` import.
- `src/composition.ts` is the only file (besides each module's `index.ts`) allowed to import other
  modules' `index.ts`. It builds `{ agents, repos, pulls, reviews, repoIntel, settings, workspace, polling }`
  facades and is decorated on Fastify as `app.modules`. `ContainerOverrides.repoIntel` keeps working
  (composition uses it instead of the real facade) so existing tests stay green.
- Module `index.ts` exports a factory `createXModule(deps)` → `{ routes, facade?, registerJobs? }`.
  Job handlers are registered from `registerJobs`, called once by `composition.ts` — not from routes.
- Cross-module access only through another module's facade/port type exported from its `index.ts`.
  Exception (read side): an `infrastructure/` read model MAY query any table from `db/schema`
  (e.g. pulls' PR-list rollups read `reviews`, `agent_runs`, `findings`). Domain/application never do.
- Use cases receive narrow ports via constructor, never `Container`.
- Errors: the classes *move* into `kernel/errors.ts` (kernel imports nothing, so `platform/errors.ts` becomes a
  re-export of kernel, never the reverse) — `AppError(code, message, details?)`; subclasses `NotFoundError`,
  `ValidationError`, `ExternalServiceError`, `ConfigError` keep their codes. Status comes from
  `http/error-status.ts` (`not_found→404`, `validation_error→422`, `external_service_error→502`,
  `config_error→500`, `invalid_repo_url|invalid_run_request|invalid_action|github_comment_failed→400`,
  unknown → 400 for AppError, 500 otherwise). Response envelope unchanged.
- Domain types are our own (no `@devdigest/shared`, no `zod` in `domain/`); `http/` maps to contracts
  with `toDto` typed against the contract type.

## Feature work during the migration
Until a module is migrated, feature tasks follow the skill's *Transition period*: new code goes into ring
folders inside the still-flat module, wired by a `modules/<m>/index.ts` factory and called from the legacy
`routes.ts` with one line; no new Drizzle calls or `Container`-taking services in legacy files.

## Fixes outside the move-only rule
Security fixes from the step-0 PR self-review, landed with step 0 (each is a deliberate behaviour change):
- `GET /repos/:id/index-state` and `POST /repos/:id/resync` return 404 for a repo outside the caller's
  workspace (`repo-intel/application/get-index-state.ts` and `request-resync.ts`, ownership via the repos facade).
- An unexpected 5xx error answers `{ code: 'internal_error', message: 'Internal error' }`; the raw
  message is only logged. 4xx errors without an `AppError` keep their message
  and carry a client code: `payload_too_large` (413), `rate_limited` (429), otherwise `bad_request`.

## Steps
Each step = one subagent, sequential (they all touch `composition.ts` / `app.ts`).

| # | Step | Content | Tests touched |
|---|---|---|---|
| 0 | Skeleton | `.dependency-cruiser.cjs` = copy of the skill's canonical `assets/dependency-cruiser.cjs` (never exclude `src/vendor` or `.d.ts`: excluded targets vanish from the graph; use `doNotFollow`), `pnpm arch:check`, known-violations baseline, CI step in `server-unit.yml`; `kernel/` (errors, ids, ports); `http/error-status.ts` + `app.ts` handler; `platform/errors.ts` → re-export shim deleted at step 7; `composition.ts` + `app.modules`; remove `container.agentsRepo/reviewRepo/repoIntel` (facades built in composition, consumers updated minimally); move repo-intel constants used by `adapters/astgrep` to the adapter or `kernel`; `ReviewService.reapStaleRuns` boot call goes through composition | `routes-smoke`, all route tests |
| 1 | pulls (pilot) | `domain/` (cost, findings, status rewritten on own types), `application/` (ListPulls, GetPullDetail, ListComments, PostComment, SyncPullsFromGitHub), `infrastructure/` (PullsRepository, PrListReadModel), `http/` (routes + `toDto`); facade exposes `syncFromGitHub` for polling | `pulls-cost`, `pulls-status`, `pulls-findings` paths; new use-case unit tests |
| 2 | workspace, polling, settings | workspace: use case + repo; polling: use case calling pulls facade (removes the duplicated upsert); settings: `SettingsRepository`, use cases for get/put/secrets-status/test-connection, `feature-models` split | `settings-models.it` path; new unit tests |
| 3 | repos, agents | repos: helpers split (domain url parsing / http `toRepoDto`), `RepoService` → use cases with ports (`RepoRepository`, `GitClient`, `JobQueue`, `RepoIntelJobs`), clone job via `registerJobs`; agents: domain `isConfigChange`, repository port, `AgentsFacade` consumed by reviews — **must stop returning `AgentRow`** (step 0 left the facade as a plain object over `AgentsRepository`, still row-typed) | `repos-url`, `agents-versions.it` paths |
| 4 | reviews | delete `reviews/runtime.ts` (`ReviewsRuntime = Pick<Container, 'db' \| 'runBus' \| 'git' \| 'llm'>`, the step-0 stand-in for ports); domain (`RunCancelledError`, `taskLine`, severity rules), application (RunReview, CancelRun, ActOnFinding, ReapStaleRuns, executor on ports: `RunEvents` (runBus), `LlmResolver`, `RepoIntelContext`, `AgentsFacade`, `DiffSource`), infrastructure (3 repos, diff-loader), http (routes + SSE, `toDto`) | `reviews-helpers` path; new unit tests for executor with fakes |
| 5 | repo-intel | `types.ts` → domain + `application/ports.ts`; `rank`, `repo-map` → domain; pipelines → application on ports (`FileWalker`, `SymbolExtractor`, `ContainedReader`, `DepGraph`, `Tokenizer`, `GitClient`); `walk.ts` + repository → infrastructure; job registration via `registerJobs` | 7 test files' import paths |
| 6 | Finish | delete baseline (zero known violations), `severity: error` everywhere, delete `platform/errors.ts` shim, update `server/CLAUDE.md` (Where things live, conventions), `server/README.md` (ring diagram), `server/docs/*` paths, `TESTING.md` if needed | — |
| 7 | Verify | full run: server typecheck + unit + integration, `pnpm arch:check`, reviewer-core tests, client typecheck + tests, compare with baseline counts | — |

## Gate after every step (run by the orchestrator, not trusted from the report)
1. `pnpm typecheck` (server) green.
2. `pnpm exec vitest run` (unit + integration, Docker) — same or more tests, 0 failures.
3. `pnpm arch:check` and `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base <step start>`
   — no new violations (the skill checker also flags new `db.*` / `container.db` / `new XService(container)`
   calls added to legacy flat files, which import rules can't see); known-violation count strictly decreases from step 1 on; the
   migrated module has **zero** violations.
4. Diff review: no route path / response shape / error code change (`git diff -- src/**/http/` + grep), no
   edits under `src/db/migrations`, `src/vendor/shared`, `client/`, `reviewer-core/`.
5. Subagent report confirms it invoked the `onion-architecture` skill and walked its pre-finish checklist.
Fail → the same subagent gets the concrete findings and redoes the step.

## Acceptance
- `pnpm arch:check` passes with no baseline file.
- No `drizzle-orm` / `db/` import outside `infrastructure/`, `db/`, `platform/`, `composition.ts`.
- No `Container` type import under `modules/**` except `index.ts` factories.
- `platform/**` imports nothing from `modules/**`.
- Test counts ≥ baseline: server 219, reviewer-core 23, client 75; all green.
