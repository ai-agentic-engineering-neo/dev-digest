# Migrating a flat module into rings

Decision: **every module is migrated** (no flat module remains). The dependency-cruiser baseline only
shrinks and is deleted at the end.

## Order (authoritative plan: `server/specs/onion-migration.md`)

0. **Skeleton**: `.dependency-cruiser.cjs`, `pnpm arch:check`, known-violations baseline, CI step;
   `src/kernel/` (errors, ids, ports); `src/http/error-status.ts` + `app.ts` handler; `platform/errors.ts`
   becomes a re-export shim of `kernel/errors.ts`; `src/composition.ts` + `app.modules`; remove
   `container.agentsRepo/reviewRepo/repoIntel` (facades built in composition); move repo-intel constants
   used by `adapters/astgrep` to the adapter or `kernel`; boot-time `reapStaleRuns` goes through composition.
1. **`pulls`** (pilot): `domain/` (cost, findings, status on own types), use cases, `PullsRepository` +
   `PrListReadModel` (read-side exception), facade `syncFromGitHub` for polling.
2. **`workspace`, `polling`, `settings`**: polling calls the pulls facade (drops its duplicated upsert).
3. **`repos`, `agents`**: replace `constructor(private container: Container)`; split `helpers.ts`; clone job
   via `registerJobs`; `AgentsFacade` consumed by reviews.
4. **`reviews`**: drop `AgentRow` (`db/rows.ts`) from application; executor on ports (`RunEvents`,
   `LlmResolver`, `RepoIntelContext`, `AgentsFacade`, `DiffSource`); keep fire-and-forget behaviour.
5. **`repo-intel`**: pipelines → application on ports; `rank`, `repo-map` → domain; jobs via `registerJobs`.
6. **Finish**: delete baseline and the `platform/errors.ts` shim; update `server/CLAUDE.md`, `server/README.md`, docs.

## PR rule: move-only

A migration PR **moves and rewires code; behaviour does not change**. No new features, no bug fixes,
no response shape changes in the same PR (fix found → separate PR). Existing route tests and
`*.it.test.ts` must pass unchanged; that is the proof. Keep one module per PR.

## Steps for one module (strangler)

1. **Inventory.** List every function in `routes.ts`, `service.ts`, `repository.ts`, `helpers.ts`,
   `constants.ts`; tag each with a ring using the decision tree in `SKILL.md`.
2. **Domain.** Move pure rules into `domain/`. Replace `@devdigest/shared` types with local domain
   types (branded ids, unions). Keep a test per rule (existing `test/pulls-*.test.ts` move along).
3. **Ports.** Write `application/ports.ts` from what the handlers/services actually query.
   Every method takes `workspaceId`.
4. **Infrastructure.** Move Drizzle code from `routes.ts`/`repository.ts` into
   `infrastructure/drizzle-*.repository.ts` implementing the port; add `*.mapper.ts`.
5. **Use cases.** One per route action / job. Constructor takes narrow deps. Errors come from
   `kernel/errors` (code only); imports of `platform/errors` are rewritten to `kernel/errors`.
6. **http.** Rewrite `routes.ts` into `http/routes.ts`: schema → command → one use case → `toDto`.
   Add `response` schemas (match the existing JSON exactly; the client depends on it).
7. **Factory.** `index.ts` exports `createXModule(deps)` → `{ routes, facade?, registerJobs? }`.
   Wire it in `src/composition.ts` (facades as other modules' ports, `registerJobs` call). Never in
   `platform/container.ts`.
8. **Delete** the old flat files; other modules reach this one only through its facade (port types from its `index.ts`).
9. **Shrink the baseline**: regenerate it; the module's entries must disappear. Run
   `scripts/check-layers.mjs`, `pnpm typecheck`, unit and `.it.test` suites.
10. **Docs**: update `server/CLAUDE.md` "Where things live" once the first module lands; record lessons
    via `engineering-insights`.

## Baseline handling

```bash
cd server
pnpm exec depcruise src --config .dependency-cruiser.cjs --output-type baseline > .dependency-cruiser-known-violations.json
pnpm exec depcruise src --config .dependency-cruiser.cjs --ignore-known
```

- Regenerate the baseline only to **remove** entries after a migration. Adding a new violation to the
  baseline to make CI green is forbidden.
- When the last module is migrated, delete the baseline file and `--ignore-known`.

## Touching a legacy module without migrating it

Small fix in an unmigrated module (e.g. a bug in `reviews/service.ts`): do not half-migrate. Fix it in
place, but any **new** file you add follows the rings (e.g. a new pure rule goes into
`reviews/domain/`), and you do not add new `Container` parameters or new Drizzle calls in `routes.ts`.

## Known violations at the start (2026-11-25)

| Violation | Where |
|---|---|
| Drizzle queries in the http layer | `pulls/routes.ts`, `settings/routes.ts`, `workspace/routes.ts`, `polling/routes.ts` |
| Services take the whole `Container` | `repos/service.ts`, `reviews/service.ts`, `agents/service.ts`, `repo-intel/service.ts` |
| DB row types in application | `reviews/service.ts` (`AgentRow` from `db/rows.ts`) |
| helpers mixing domain and schema | `repos/helpers.ts` (imports `db/schema`) |
| `platform/` imports modules | `platform/container.ts` → `modules/agents/repository.ts`, `modules/reviews/repository.ts`, `modules/repo-intel/*` |
| Errors carry HTTP status | `platform/errors.ts` (`AppError(code, message, statusCode)`) |
| Job handlers registered from routes | `repos/routes.ts`, `repo-intel/routes.ts` |
