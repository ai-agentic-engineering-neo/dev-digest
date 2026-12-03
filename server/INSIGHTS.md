# server — insights

Gotchas and lessons learned. Imported into CLAUDE.md, so keep it lean (~80 lines).
**Append-only**, written by the `engineering-insights` skill (`.claude/skills/engineering-insights`).
Format: `- **YYYY-MM-DD · title** → why → ALWAYS/NEVER do X. _(evidence: path + symbol)_` (one line, no line numbers).
Never edit or delete entries in a session; supersede with a new dated entry. Pruning is a human task.

## What Works

## What Doesn't Work
- **2026-11-29 · Building a service + repository inside routes.ts** → fails depcruise oa-routes-thin (routes may not import a repository) → ALWAYS wire services as a Container getter (container.pulls); Container takes app.log as its 4th constructor arg for that. _(evidence: src/platform/container.ts `get pulls`, src/app.ts)_
- **2026-12-03 · Refresh does not heal a partial repo-intel index; only Resync does** → incremental keeps 'full' only if the prior state was full and a same-SHA run just touches updated_at, so partial was sticky; runIncremental now rebuilds a non-full index only with opts.healIncomplete, which only resyncRepo passes (Refresh already runs clone→full index and must stay cheap) → ALWAYS use POST /repos/:id/resync to repair a partial/degraded index, NEVER pass healIncomplete from refresh/poll paths. _(evidence: src/modules/repo-intel/pipeline/incremental.ts `runIncremental`, src/modules/repo-intel/service.ts `resyncRepo`)_

## Codebase Patterns
- **`@devdigest/shared` exists twice** (`server/src/vendor/shared` and `client/src/vendor/shared`) and the copies have drifted → reviewer-core reads the **server** copy → when you change a contract used by both sides, update both and diff them.
- **Unindexed repo = diff-only review** → repo map and blast-radius sections only populate after indexing → check the Indexed badge before debugging "missing context".
- **2026-11-29 · PR sync from GitHub is implemented twice** → pulls/routes.ts (GET /repos/:id/pulls) and polling/routes.ts each upsert pull_requests row-by-row and have already diverged (polling omits openedAt) → ALWAYS change both or extract one sync service before touching PR import. _(evidence: src/modules/pulls/routes.ts `pullsRoutes`, src/modules/polling/routes.ts)_
- **2026-11-29 · No db.transaction anywhere in the server** → multi-write ops (AgentsRepository.setSkills delete+insert, update+snapshotVersion, insertReview+insertFindings in run-executor) can half-apply on failure → NEVER assume a repository method is atomic; wrap new multi-table writes in db.transaction. _(evidence: src/modules/agents/repository.ts `setSkills`, src/modules/reviews/run-executor.ts)_
- **2026-11-29 · Supersedes: "No db.transaction anywhere in the server"** → a UnitOfWork port now exists (container.uow, platform/unit-of-work.ts + db/tx.ts) and agents create/update/setSkills use it; run-executor review+findings is still non-atomic → ALWAYS wrap new multi-writes in uow.run and thread tx through every call in it, reads included. _(evidence: src/modules/agents/service.ts `setSkills`, test/agents-atomic.it.test.ts)_
- **2026-11-29 · Supersedes: "PR sync from GitHub is implemented twice"** → the polling module was folded into pulls (POST /repos/:id/poll → PullsService.syncFromGitHub), so there is one sync → change PR import only in modules/pulls. _(evidence: src/modules/pulls/service.ts `syncFromGitHub`)_
- **2026-11-29 · Skills are trusted instructions, not untrusted data** → linked skill bodies go to assemblePrompt as the plain `## Skills / rules` block (wrapping them in <untrusted> would make the model ignore them), so trust is enforced in UX: imports save with enabled=false and run-executor drops globally disabled skills → NEVER wrap skills as untrusted or let an import auto-enable. _(evidence: src/modules/reviews/domain/skills-prompt.ts `renderSkills`, src/modules/skills/service.ts `create`)_
- **2026-12-03 · Blast radius endpoints come only from files that import the symbol** → routes.ts files reach services via container.* without importing them, so the import graph has no route→service edge and a service-level helper (e.g. reviews/helpers.ts) shows callers but 0 endpoints even at BFS depth 2 → ALWAYS demo/test blast endpoints with a symbol imported directly by routes.ts (e.g. _shared/context.ts getContext). _(evidence: src/modules/*/routes.ts imports, src/modules/blast/helpers.ts `toBlastRadius`)_

## Tool & Library Notes
- **`server/package.json` is `skip-worktree`** → a local variant differs from the committed file → CI calls `pnpm exec vitest run …` directly. Don't rely on `test:unit` / `test:integration` scripts.
- **Rate limit is off under `NODE_ENV=test`** → a limit bug won't show up in tests → cover per-route caps explicitly.
- **2026-11-29 · depcruise CLI refuses Node 23** → dependency-cruiser 17 supports ^20.12||^22||>=24 and exits before cruising on 23.x (the in-process `cruise()` used by the DepGraph adapter is unaffected) → ALWAYS run the architecture check with Node 22 locally (`PATH=~/.nvm/versions/node/v22.*/bin:$PATH`), as CI does. _(evidence: .github/workflows/server-unit.yml job `architecture`)_
- **2026-11-29 · depcruise baseline breaks on dependency bumps without preserveSymlinks** → under pnpm, resolved paths carry versions (`.pnpm/drizzle-orm@0.45.4…`), so known-violation entries stop matching after an upgrade → NEVER drop `preserveSymlinks: true` from the config; regenerate the baseline only to remove fixed entries. _(evidence: server/.dependency-cruiser.cjs `options`)_
- **2026-11-29 · MockUnitOfWork passes a dummy {} TxHandle** → executor() treats any truthy handle as a Drizzle tx, so a real repository called with it crashes → NEVER combine MockUnitOfWork with a real repository; pair it with an in-memory store (see pulls-service.test.ts) or use DrizzleUnitOfWork in *.it.test.ts. _(evidence: src/adapters/mocks.ts `MockUnitOfWork`, src/db/tx.ts `executor`)_
- **2026-11-29 · pnpm add fails with ERR_PNPM_UNEXPECTED_STORE** → server/node_modules was linked from the pnpm v11 store but the local CLI is pnpm 10 (CI pins version 10) → ALWAYS install with `npx pnpm@11 add <pkg>`, then restore the lockfile and regenerate it with `pnpm install --lockfile-only` (pnpm 10) so CI's frozen install matches. _(evidence: server/node_modules/.modules.yaml `storeDir`, .github/workflows/server-unit.yml `pnpm/action-setup`)_
- **2026-11-29 · Run depcruise via nvm exec + root .nvmrc** → Supersedes: "depcruise CLI refuses Node 23". The repo root now has `.nvmrc` (22, as CI) and the agent-guard `reviewer` mode only allows the `nvm exec --silent pnpm …` form, not a PATH override; pnpm is installed per Node version under nvm, so v22 needs its own global pnpm or `nvm exec` fails with `exec: pnpm: not found` (exit 127) → ALWAYS run `nvm exec --silent pnpm exec depcruise …` / `pnpm arch`, and install pnpm for v22 once. _(evidence: .nvmrc, .claude/hooks/agent-guard.py `reviewer_bash`)_
- **2026-12-02 · buildApp reaps 'running' agent_runs on boot** → a run seeded as running BEFORE buildApp() is flipped to failed (reapStaleRunningRuns) → ALWAYS build the app first, then insert a running run row in *.it tests. _(evidence: server/src/modules/reviews/repository/run.repo.ts `reapStaleRunningRuns`)_

## Recurring Errors & Fixes
- **API errors on first run (`relation ... does not exist`)** → migrations don't run on boot → run `pnpm db:migrate`.

## Session Notes
- **2026-11-29** · Whole-repo analysis with skills → docs/improvement-plan.md (phased plan: shared drift, transactions, route→service→repo, FK indexes, client architecture).
- **2026-11-29** · Added onion-architecture skill + dependency-cruiser guard (19 legacy violations baselined), ADR 0001, CI job `architecture`.
- **2026-11-29** · onion-architecture v1.1: UnitOfWork + atomic agents (fixed lost-skills bug), pulls reference module (polling folded in), new-module.mjs generator, baseline ratchet, PostToolUse hook, Architecture Reviewer agent (seeded disabled). Baseline 19 → 15.
- **2026-11-29** · M2 Skills: skills module (CRUD, versions, .md/.zip import preview via fflate), skills in run prompt + trace (skill_names, skills_tokens), Test Quality Reviewer + 3 seeded skills, import fixture in docs/skill-examples.
- **2026-11-29** · Agent dry-runs (plan review-test-doc-agents step 11): added root .nvmrc + nvm exec path for depcruise.
- **2026-12-03** · M4 Blast Radius: blast module (GET /pulls/:id/blast, /history), repo-intel BFS to BFS_DEPTH with per-symbol cap, no clone fallback, incremental indexer fixes (deleted files, Resync-only healing); full planner→implementer(A/B/14)→test-writer→reviewers pipeline.

## Open Questions
