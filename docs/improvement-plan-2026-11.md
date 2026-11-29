# DevDigest improvement plan (audit 2026-11-29)

Read-only audit of all four packages against the repo's skills. Nothing was changed in code.

| Area | Skills applied |
|---|---|
| client/ structure, Next.js | frontend-ui-architecture, next-best-practices |
| client/ React, tests | react-best-practices, react-testing-library, typescript-expert |
| server/ API and layering | onion-architecture (WIP, uncommitted), fastify-best-practices, zod, typescript-expert |
| server/ database | postgresql-table-design, drizzle-orm-patterns |
| cross-cutting | security, zod; reviewer-core, CI, docs, skills tooling |

**Baseline at audit time:** all typechecks clean · client 84/84 tests · server unit 178 tests pass ·
reviewer-core 25/25 · `pnpm lint:arch` 0 new / 50 known violations.

Effort: **S** < ½ day · **M** 1–3 days · **L** > 3 days. Estimates are the auditors' tags, not measured;
treat phase totals as ranges. Items marked *(guess)* were inferred from code, not reproduced.

---

## Phase 0 — Fix now (high impact, small effort) · ~2–3 days total

| # | Problem | Where | Fix | Effort |
|---|---|---|---|---|
| 0.1 | **Any failed background job kills the API process.** `enqueue` returns `done` from `queue.add`; no caller handles it and there is no `unhandledRejection` handler. Reproduced with p-queue 8.1.1 (exit 1). Trigger: clone a private repo without a token. | `server/src/platform/jobs.ts:57-103`; callers `repos/service.ts:68,99,118,130`, `repo-intel/routes.ts:53` | `done.catch(() => {})` inside `enqueue` (failure is already persisted in `jobs`), plus a process-level `unhandledRejection` logger. | S |
| 0.2 | **Grounding gate bypass.** The model fills `kind`; `kind: 'hook'` / `secret_leak` / … skips the line check, so injected text in a diff can add invented findings. Reproduced. | `reviewer-core/src/grounding.ts:50`; `vendor/shared/contracts/findings.ts:66` | Remove `kind` from the model output schema or force it to `'finding'` before grounding; only trusted scanners set other kinds. Add tests. | S |
| 0.3 | **Huge line range passes grounding and blocks the event loop.** The check loops `start..end`; `1–2e8` took 2.6 s of sync CPU. | `reviewer-core/src/grounding.ts:35`; no bounds in `findings.ts:61-62` | Intersect hunk lines with `[lo, hi]` instead of looping; cap the span (~200); `.min(1)` on both fields. | S |
| 0.4 | **Finding shortcuts act on Cmd/Ctrl combos and on every open panel.** Cmd+A accepts, Cmd+D dismisses; `a` also clashes with the `g a` chord; one listener per open accordion. | `client/.../FindingsPanel/FindingsPanel.tsx:57-69` | Ignore modifier keys, reuse `isTextInput`, scope the listener to the focused list (`onKeyDown`), add a keyboard test. | S |
| 0.5 | **PR title/author enter the prompt unwrapped**, contradicting the injection guard text. `wrapUntrusted` escapes only the exact `</untrusted>`. | `server/src/modules/reviews/helpers.ts:84`; `reviewer-core/src/prompt.ts:32` | Wrap title/author; case- and whitespace-insensitive escape. | S |
| 0.6 | **Hot queries have no indexes.** Every PR-list load full-scans `findings`, `reviews`, `agent_runs`. | `server/src/db/schema/reviews.ts:14,30`, `runs.ts:14`, `pulls.ts:38,49` | Add `reviews(pr_id, kind, created_at)`, `findings(review_id, severity)`, `agent_runs(pr_id, ran_at)`, partial `agent_runs(pr_id) WHERE status='running'`, `pr_files(pr_id)`, `pr_commits(pr_id)` → `pnpm db:generate`. | S |
| 0.7 | **README recommends `docker compose down -v`**, which wipes the dev DB (forbidden in CLAUDE.md). | `README.md:160` | Replace with `docker compose down`. | S |

## Phase 1 — Correctness and data integrity · ~6–10 days

**Server**
- **1.1 Transactions for multi-step writes** (M). `server/src` has no `db.transaction` outside seeds. Wrap:
  review persist (`reviews/run-executor.ts:218-254`), `pr_files`/`pr_commits` rewrite (`pulls/routes.ts:257-291`),
  agent version snapshot (`agents/repository.ts:86-144`), repo-intel reindex (`pipeline/full.ts`, `incremental.ts`).
  Keep LLM/GitHub calls outside; per-repo advisory lock for indexing.
- **1.2 Error envelope** (S–M). Fallback returns raw `e.message` for every non-`AppError` (`app.ts:163-176`); no
  `setNotFoundHandler`; Octokit errors not mapped to `ExternalServiceError`; missing token gives 500 in one route and 400
  in another. Generic message for 5xx, status from `code`, not-found handler.
- **1.3 Retries and timeouts** (S–M). `withRetry` stacks on SDK retries and the repair loop; `withTimeout` does not
  abort, so timed-out LLM calls keep billing. One retry layer, pass `AbortSignal`.
- **1.4 Lifecycle** (M). Reviews run fire-and-forget outside `JobRunner`; `app.close()` does not drain; `jobs` rows stay
  `running` after restart; `RunBus` buffers never evicted (memory grows per run); `/runs/:id/events` for an unknown or
  old run never ends.
- **1.5 DB constraints** (S–M). No CHECK constraints; `text({enum})` is TS-only. Add `check()` for severity, statuses,
  verdict, score/confidence ranges; `agent_runs.status` NOT NULL; fix `pull_requests.status` default
  (`'needs_review'` vs GitHub state). Backfill before generating.
- **1.6 FK delete behaviour** (M). `reviews.run_id`/`agent_id` have no FK; `agent_runs.pr_id` is SET NULL, so deleting a
  repo leaves runs + large `run_traces` orphaned. Clean orphans, then add FKs/CASCADE.
- **1.7 N+1 upserts** (S). Per-PR upsert loops in `pulls/routes.ts:52-80` and `polling/routes.ts:31-57` (already drifted:
  polling never sets `openedAt`). One multi-row `onConflictDoUpdate`.

**Client**
- **1.8 Stale PR-list counts** (M). Finding/run mutations never invalidate `["pulls", …]`; refresh misses `["pull", prId]`.
  Introduce key factories per domain (`pullKeys`, `reviewKeys`, …) and fix invalidations in `lib/hooks/reviews.ts`.
- **1.9 Live trace never shown** (S). `pulls/[number]/page.tsx:175-181` never passes `running` to `RunTraceDrawer`.
- **1.10 SSE lifecycle** (M). `onerror` always closes the stream; `onDone` re-fires on every re-render; reviews can stay
  stale *(guess)*. Reconnect with `seq` dedupe, fire `onDone` once per transition.
- **1.11 Duplicated colour maps already disagree** (S). SUGGESTION is `--accent` in `FindingsSection.tsx:12` but `--sugg`
  elsewhere; verdict `comment` is `--warn` in `ReviewRunAccordion.tsx:15` but `--info` in `VerdictBanner`. Use `SEV` and
  `VERDICT_META`; move duplicated `formatWhen` to `lib/format-date.ts`.
- **1.12 Error UX** (S). Double toasts (inline + global), home page shows "No repositories yet" when the API is down,
  unhandled rejection in `RunReviewDropdown.tsx:41-49`.

## Phase 2 — Architecture (incremental, one module per PR) · ~10–15 days

**Server (onion-architecture)**
- **2.1 Thin routes** (L). `pulls/routes.ts` does sync, backfill, scoring and SQL inside `GET`. Extract `PullsService` +
  `PullRepository.upsertMany`; move sync to `/poll` or a job (also closes the GET-with-side-effects issue).
- **2.2 Burn down the 50 known violations**, by group: DB outside repositories (19) → services importing infra (9) →
  routes reaching persistence (8) → circular imports (5) → platform importing modules (4) → adapters importing modules
  (2) → service importing concrete adapters (2). Lower the baseline in each PR; rename `run-executor.ts` so service rules apply.
- **2.3 Response schemas and boundary parsing** (M). 0 `response:` schemas; job payloads and stored traces are cast,
  not parsed. Start with list endpoints.
- **2.4 Workspace scoping** (S). Several routes call `getContext` and ignore it; cancel of a missing run returns ok.

**Client (frontend-ui-architecture, next-best-practices)**
- **2.5 Fat pages → views** (M). 4 pages hold logic (`pulls/[number]` 185 lines, `pulls` 135, `agents/[id]` 124, home).
  Extract `PrDetailView`, `PullsListView`, `AgentEditorView`, `HomeView`; filtering/sorting into `helpers.ts`.
- **2.6 Next.js special files** (S, then M). Add root `error.tsx`, `global-error.tsx`, `not-found.tsx`; later move
  `AppShell` (rendered in 8 files, remounts per route) into a layout; `generateMetadata` for PR pages.
- **2.7 Imports** (S codemod). 52 imports climb ≥3 levels (28 climb ≥7, incl. 7 `vi.mock` paths). Rewrite to `@/`; add
  `no-restricted-imports`. Remove 4 `export *` barrels.
- **2.8 Hardcoded strings** (M). ≥30 literals in 11 files → `messages/en/*.json`.
- **2.9 Dead code** (S). `components/showcase` (test-only), `components/mermaid-diagram` (0 consumers), 4 unused hooks.

**Shared**
- **2.10 One source for Zod contracts.** Drift today in `adapters.ts`, `eval-ci.ts`, `knowledge.ts`, `productionize.ts`
  (client lacks `openrouter`, `AgentVersion`, …). Step 1 (S): `scripts/sync-contracts.sh` + CI `diff -r`. Step 2 (M):
  alias client to `server/src/vendor/shared` like reviewer-core (needs `externalDir`/`transpilePackages`).
- **2.11 reviewer-core purity** (M). `llm/openrouter.ts` does network `fetch`; move to an adapters entry or document the
  exception. Fix `sliceDiff` suffix match (`reduce.ts:64`, S).

## Phase 3 — Safety net · ~5–8 days

- **3.1 CI** (S each): contract-drift check; `npm run typecheck` in e2e; Dependabot + `audit`; ESLint per package;
  trigger `server-integration` on `reviewer-core/**`; pin `agent-browser`; move `dependency-cruiser` to devDependencies.
- **3.2 Tests**:
  - reviewer-core: move grounding/structured-output tests into the package, add bypass cases (0.2, 0.3).
  - server: `JobRunner`, `withRetry`/`withTimeout`, `RunBus`/SSE, error handler, `ReviewService`. Services take the whole
    `Container`; narrower ports (2.2) make them testable with fakes.
  - client: install `@testing-library/user-event`; pure tests for `parsePatch`, `buildThreads`; `useRunEvents` with a
    fake EventSource; 7 of 8 `helpers.ts` have no test; prefer MSW over mocking own hooks.
- **3.3 Accessibility** (M). 9 clickable `div`s (incl. `PRRow`, the main entry to a PR), nested interactive elements in
  `ReviewRunAccordion`, comment button only on hover, no `role="alert"` on inline errors.
- **3.4 Docs and tooling** (S). `TESTING.md` (Windows job, skip-worktree) outdated; `server/CLAUDE.md` lists missing
  `src/prompts/`; README "one schema, every package" untrue until 2.10; `skills-lock.json` lists two skills not
  installed; `.claude/skills/README.md` claims a `.cursor` symlink that does not exist; add `onion-architecture` to the
  catalog when it lands.
- **3.5 Small security hardening** (S). `chmod 600` the secrets file on every write; `Sec-Fetch-Site` check for
  state-changing GETs until 2.1 lands; pino `redact`.

## Suggested first sprint

1. Phase 0 in full (0.1–0.7), each with a regression test.
2. 1.8 + 1.9 + 1.11 (visible client bugs) and 1.1 for the review persist path.
3. 3.1 contract-drift CI check (cheap guard while 2.10 is planned).

## Strengths to keep

- Local-first security is thorough: loopback bind, Host/Origin guard against DNS rebinding, helmet, rate limits, secrets
  never returned, safe clone (`--end-of-options`, scoped token header, realpath containment), strict Markdown/mermaid.
- Review logic lives in reviewer-core; the score is recomputed from grounded findings, not trusted from the model.
- Strict TypeScript (`noUncheckedIndexedAccess`), clean typechecks, hermetic `inject()` tests, Zod-validated env.
- Client data layer is clean: no `fetch`/`process.env` outside `lib/`, no cross-route imports, type-only contract imports.
- All timestamps are `timestamptz`; raw SQL is parameterised; migrations match the schema.
