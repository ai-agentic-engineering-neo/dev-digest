# Development Plan: Project Context Page (M5)

- Specs: SPEC-02 — [server](../../server/specs/M5-project-context-page.md), [client](../../client/specs/M5-project-context-page.md)
- Packages: server, client (+ both `@devdigest/shared` copies)
- Execution mode: multi-agent — chosen by the user on 2026-12-06 (run with `concurrency=2`; client lane in two implementer calls; verifier gaps batched into one test-writer call)
- Status: implemented — 2026-12-06 (approved 2026-12-06). Still open: `cd client && pnpm build` and `./scripts/e2e.sh` (smoke of flows 01, 03) — not run, a dev stack was up

Builds on SPEC-01 (commit 0ee5d99, plan [m5-project-context-folder.md](m5-project-context-folder.md)): the listing
and file routes, the attachment tables and the client context hooks already exist and keep their behaviour.

## Goal and definition of done

`GET /repos/:repoId/context` reports, for each document, the workspace agents whose effective documents for that
repository contain it (direct attachments plus those inherited through enabled links to enabled skills), each agent
once, sorted by name. A new read-only Project Context page (`/repos/:repoId/context`, sidebar item under
WORKSPACE) shows the documents as a filterable tree, renders the selected one with the `Markdown` primitive, keeps
the selection in `?path=`, and shows "Used by N agents" with links to those agents.

- [ ] Every AC of the linked specs (server 8, client 23 = 31) has a step and a test, and the test passes (see Traceability)
- [ ] `scripts/check.sh contracts` passes: the two `@devdigest/shared` copies are identical
- [ ] No migration: no table or column is added (`git status server/src/db` shows nothing)
- [ ] The used-by lookup uses a fixed number of queries per request (four), not one per document, and none when there is no clone or no document (server NFR, AC-7)
- [ ] The client edge "file request fails for a listed document" behaves as the client spec's edge cases say: 404 → "Document not found", any other error → `context.previewError`
- [ ] The only changes under `client/src/vendor/ui/**` are the `NAV` entry and `aria-current` in `NavItem` (both named in the client spec)

## Requirements review

- Resolved — a disabled skill (`skills.enabled = false`) with an enabled link does not count: the spec-creator added
  server AC-8 and the edge-case line (user, 2026-12-06). Served by S4/S5/S6, tested in S2 and S3.
- Resolved — `aria-current="page"` on the active item in the vendored `NavItem`: second deliberate vendor change,
  named in the client spec's Module interactions; AC-2 unchanged. Served by S8.
- Resolved — agent list order: by name ignoring case, then by id, sorted on the server (now in the server spec under
  the AC list). Served by S4.
- Resolved — the file request for a listed document fails: 404 → "Document not found" (same as AC-18), any other
  error → the existing `context.previewError` text (client spec, Edge cases). Served by S13.
- Recommendations accepted (plan only):
  - Reuse `SkillsRepository.contextPathsForSkills` (`server/src/modules/skills/repository.ts:273`); the agents
    repository gets one read method over its own tables; the merge rule is a pure `usedByPath` in
    `project-context/domain.ts` — S4, S5, S6. **Deviation from the review text:** instead of reusing
    `enabledByIds` (it selects every linked skill's `body`, up to 256 KB each, on every listing call), S5 adds a
    small `SkillsRepository.enabledIds(ids)` that selects ids only. Same query count (four).
  - The port is declared by the consumer in `project-context/ports.ts` and satisfied structurally by
    `AgentsRepository` / `SkillsRepository`, wired in `platform/container.ts` (as `AgentLinks` is for skills) — S5, S6.
  - No used-by queries when there is no clone or the listing is empty (AC-7 body unchanged) — S6.
  - New contract fields are required; the six fixtures that break are updated in the lane that owns them — S3, S6, S9.
  - `filterDocs`, `fileName`, `dirName` move from `client/src/components/context-docs/helpers.ts` to
    `client/src/lib/context-docs.ts` with their tests (second consumer) — S9.
  - The listing is requested only after the repo list has loaded (no `GET /repos/_/context` while loading) — S11.
  - The default first document (AC-17) is not written into the URL; only a click writes `?path=` (AC-15) — S14.
  - New strings go under the existing `context` namespace (already in the test `MESSAGES`) — S11–S14.
- Recommendations rejected or deferred:
  - A new e2e flow for the page: deferred — the seeded e2e repository has no clone, so the page would only show the
    no-clone state; component tests cover the page.

## Context found

- Listing use case `ProjectContextService.list` — `server/src/modules/project-context/service.ts:22`; returns early
  with `reason: 'no_clone'` at `:24`; constructor deps `{ repos, fs, head, globs }` at `:12`.
- Listing route — `server/src/modules/project-context/routes.ts:17` (response schema `ContextListing`); unchanged.
- Contract `ContextDocument` / `ContextListing` — `server/src/vendor/shared/contracts/platform.ts:283`, `:292`
  (identical copy in `client/src/vendor/shared/contracts/platform.ts`).
- Agent tables — `server/src/db/schema/agents.ts`: `agents` (`workspace_id`, `name`, `enabled`), `agent_skills`
  (`enabled` per link, `:63`), `agent_context_docs` (`agent_id`, `repo_id`, `path`, `:76`). Skill tables —
  `server/src/db/schema/skills.ts` (`skills.enabled`, `:31`), `skill_context_docs`.
- Existing reads: `AgentsRepository.enabledSkillIds` (per agent) `server/src/modules/agents/repository.ts:232`;
  `SkillsRepository.contextPathsForSkills(skillIds, repoId)` `server/src/modules/skills/repository.ts:273`;
  `SkillsRepository.enabledByIds` `:235` (selects bodies).
- The run's effective-skill rule — `SkillsService.effectiveSkills` `server/src/modules/skills/service.ts:91`
  (enabled links → enabled skills) and `inheritedContext` `:132`.
- Container wiring of the service — `server/src/platform/container.ts:139`; the `AgentLinks`-style structural port
  pattern — `container.ts:174-183` (`links: this.agentsRepo`).
- `agents` module has no `index.ts`; nothing needs to be imported from it (structural typing).
- Tests that compare listing documents with `toEqual` and will need the new fields:
  `server/test/project-context-service.test.ts:61`, `server/test/project-context.it.test.ts:68`,
  `server/test/project-context-contracts.test.ts:67`; client fixtures typed `ContextDocument`:
  `client/src/components/context-docs/ContextDocsPanel.test.tsx:15`, `client/src/components/context-docs/helpers.test.ts:13`,
  `client/src/app/skills/_components/SkillDetail/SkillDetail.test.tsx:30`.
- Client: `NAV` `client/src/vendor/ui/nav.ts:21`; `NavItem` `client/src/vendor/ui/shell/NavItem.tsx` (style-only
  active state; `LinkLike` accepts only `href/className/style/children/onClick`, `shell/types.ts:4`, so
  `aria-current` goes on the inner `div`); `activeKeyFor` already maps `/context` →
  `client/src/components/app-shell/helpers.ts:21`; label `nav.context` in `client/messages/en/shell.json:22`; the
  command palette lists every `NAV` item automatically (`hooks/useShellCommands.ts:21`).
- Hooks `useRepoContextDocs`, `useContextFile` — `client/src/lib/hooks/context.ts:16`, `:24`; keys
  `queryKeys.contextDocs/contextFile` — `client/src/lib/hooks/query-keys.ts:14`.
- Page pattern — `client/src/app/repos/[repoId]/conventions/page.tsx` (`AppShell`, `useRepoNotFound`,
  `RepoNotFound`); `useActiveRepo()` gives `{ activeRepo, reposLoaded }` — `client/src/lib/repo-context.tsx:76`.
- `?tab=` handling to copy for `?path=` — `client/src/app/agents/[id]/page.tsx:29` (`useSearchParams` +
  `router.replace`); `/agents/:id?tab=context` is a valid tab (`client/src/app/agents/[id]/constants.ts:17`).
- UI barrel has `Markdown`, `IconBtn` (sets `aria-label` + `title`), `ErrorState` (`onRetry`), `EmptyState`,
  `Skeleton`, `Button`; icons `Folder`, `FileText`, `RefreshCw` exist (`client/src/vendor/ui/icons.tsx`).
- `ApiError.status` — `client/src/lib/api.ts:8` (to tell a 404 file failure from others).
- Existing context messages (reuse): `context.loading`, `loadError`, `noClone.*`, `empty.*` (`{roots}`),
  `truncated`, `noMatch` (`{q}`), `previewError` — `client/messages/en/context.json`.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-28 — cross-module reads go through ports, not joins; do not join `skills` and
    `agent_skills` in one repository.
  - `server/INSIGHTS.md` 2026-11-26 — a type both a domain rule and a port mention is declared in `domain.ts`,
    imported by `ports.ts`.
  - `server/INSIGHTS.md` 2026-12-06 — a new required service dep breaks every test that constructs the service; add
    fakes in the same step. Also 2026-12-06: pass `null`, not `undefined`, for "no row" in test helpers.
  - `server/INSIGHTS.md` 2026-11-28 — `.default()` contract fields are still required in `z.infer`; typed literals in
    tests must add them.
  - `server/INSIGHTS.md` 2026-12-06 — `db.execute(sql)` on postgres-js returns the row array (no `.rows`).
  - `client/INSIGHTS.md` 2026-11-28 — component tests use `renderWithProviders` + `mockApi`, never `vi.mock` of
    hooks; `ApiErrorReply(status, body)` for an error.
  - `client/INSIGHTS.md` 2026-12-06 — `mockApi` records pathnames only; assert query strings from
    `vi.mocked(fetch).mock.calls`.
  - `client/INSIGHTS.md` 2026-12-06 — a `_components` child folder may not import its parent folder's
    `constants.ts`/`helpers.ts` (depcruise `component-folder-entered-through-index`); pass derived values as props
    or put shared code at the route level.
  - `client/INSIGHTS.md` 2026-11-22 — vitest path filters with `[repoId]` match nothing; filter by name fragment.
  - `client/INSIGHTS.md` 2026-11-29 — `@testing-library/user-event` is not installed; use `fireEvent`.
  - `client/INSIGHTS.md` 2026-11-28 — ICU messages: no literal `<…>` in message text.
  - `client/INSIGHTS.md` 2026-12-05 — `getByRole("status")` matches the toast region too; assert by text.
- Docs vs code: the server spec says the lookup reads "through ports owned by the agents and skills modules"; per
  `onion-architecture`, the consumer (`project-context`) declares the port and the agents/skills repositories
  implement it over their own tables. Same data ownership, recorded under Constraints.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec ACs |
|---|---|---|---|
| shared (both copies) | `contracts/platform.ts` — `ContextDocAgent`, `ContextDocument.used_by`, `used_by_count` | changed | server AC-1, client AC-20, AC-21 |
| server | `modules/project-context` — `domain.ts` (`usedByPath`), `ports.ts`, `service.ts` (`list`) | changed | server AC-1–AC-8 |
| server | `modules/agents/repository.ts` — `contextUsage(workspaceId, repoId)` | changed | server AC-1, AC-2, AC-4, AC-5 |
| server | `modules/skills/repository.ts` — `enabledIds(ids)` | changed | server AC-8 |
| server | `platform/container.ts` — wiring | changed | server AC-1 |
| client | `vendor/ui/nav.ts`, `vendor/ui/shell/NavItem.tsx` | changed (deliberate) | client AC-1, AC-2 |
| client | `lib/context-docs.ts` (moved helpers) | new | client AC-5, AC-14 |
| client | `app/repos/[repoId]/context/` — `page.tsx`, route `helpers.ts`/`constants.ts`, `_components/ProjectContextView`, `DocTree`, `DocPane` | new | client AC-3–AC-23 |
| client | `messages/en/context.json` — `page.*` keys | changed | client AC-3–AC-23 |

## Constraints applied

- One Zod schema per contract, both copies identical — `AGENTS.md`, `zod` — S1 edits both files the same way; `scripts/check.sh contracts` in S1.
- No migration — `AGENTS.md` — no table or column is needed; every read is over SPEC-01 tables.
- Consumer-owned ports, module writes/reads only its own tables — `onion-architecture`, server INSIGHTS 2026-11-28 — `project-context/ports.ts` declares `AgentContextUsage` and `SkillContextUsage`; `AgentsRepository` reads only `agents`, `agent_skills`, `agent_context_docs`; `SkillsRepository` reads only `skills`, `skill_context_docs`; no import from `modules/agents` or `modules/skills` into `project-context` (structural typing; wiring in `container.ts`).
- Shared domain/port types live in `domain.ts` — `onion-architecture`, server INSIGHTS 2026-11-26 — `UsageDirect`, `UsageLink` declared in `domain.ts`, imported by `ports.ts`.
- Rows stop at the repository; no business rule there — `drizzle-orm-patterns`, `onion-architecture` — repositories return plain `{ agent: { id, name }, path }` / `{ agent, skillId }` / `string[]`; the union, dedupe, enabled-skill filter and sort are `usedByPath` in `domain.ts`.
- Route stays thin and unchanged — `fastify-best-practices` — no edit to `routes.ts`; the response schema is the extended `ContextListing`.
- Fixed number of queries — server spec NFR — exactly one call to each of the four port methods per `list`, none on `no_clone` or empty listing; asserted in the service unit test (S6).
- Vendor UI changed only where the spec names it — client `AGENTS.md`, client spec Module interactions — S8 touches `nav.ts` (one item, no `gKey`, per client non-goal) and `NavItem.tsx` (`aria-current`) only.
- `.tsx` is a view — `frontend-architecture` — tree building, filtering, default selection, ancestor folders, the "is 404" decision live in route-level `helpers.ts` with `helpers.test.ts`; strings in `messages/en/context.json`; styles in `styles.ts` per folder.
- Data flow `page → hook → api.ts` — client `AGENTS.md` — only the existing `useRepoContextDocs` / `useContextFile`; no new hook, no `fetch`.
- Untrusted repository text — client spec, `security` — paths/titles as React text, contents only through `Markdown` (no `dangerouslySetInnerHTML`); `?path=` only matched against the listing before `useContextFile` gets it.
- Child folders do not import parent internals — client INSIGHTS 2026-12-06 — tree helpers live at the route level (`app/repos/[repoId]/context/helpers.ts`), which both `ProjectContextView` and `DocTree` may import.
- Moved code leaves no re-export behind — `frontend-architecture` — S9 updates every import of the three moved functions.

## Steps

### S1. Contract: used-by on `ContextDocument` (both copies)
- Package / layer: shared contracts
- ACs: server AC-1; client AC-20, AC-21
- Context: server AC-1 — the listing returns with each document the agents of the workspace whose effective documents for that repository contain its path, each with id and name, and their count. Client AC-20/21 render that count and list. Rule: a contract change goes into both copies identically (`AGENTS.md`); required fields break typed fixtures, fixed in S3/S6/S9 (server INSIGHTS 2026-11-28).
- Agent: implementer — Lane: contracts
- Files: `server/src/vendor/shared/contracts/platform.ts`, `client/src/vendor/shared/contracts/platform.ts`
- Do: add `export const ContextDocAgent = z.object({ id: z.string(), name: z.string() })` + type; extend `ContextDocument` with `used_by: z.array(ContextDocAgent)` and `used_by_count: z.number().int().nonnegative()` (both required, no default). Check the barrel already re-exports `platform.ts` exports (it does for `ContextDocument`). No other contract changes.
- Tests: none in this step (contract parse cases are in S3)
- Skills: zod
- Depends on: —
- Check: `scripts/check.sh contracts`

### S2. tdd — `usedByPath` domain tests (server)
- Package / layer: server / domain test
- ACs: server AC-1, AC-2, AC-3, AC-4, AC-6, AC-8 (+ the sort rule)
- Context: AC-1 direct attachment counts (id, name, count); AC-2 an agent inherits through an enabled skill link; AC-3 an agent that attaches and inherits (from one or more skills) is counted once; AC-4 a disabled link does not count; AC-6 an unused document gets `[]`/0; AC-8 a disabled skill (`skills.enabled = false`) does not count even through an enabled link; sort: by name ignoring case, then id (server spec, under the AC list). A disabled agent still counts (edge case) — the domain receives no agent-enabled flag.
- Agent: test-writer (tdd) — Lane: server
- Files: `server/test/project-context-used-by.test.ts` (new)
- Do: plain unit tests (no doubles) against the signature defined in S4:
  `usedByPath(input: { direct: UsageDirect[]; links: UsageLink[]; enabledSkillIds: ReadonlySet<string>; skillDocs: ReadonlyMap<string, readonly string[]> }): Map<string, ContextDocAgent[]>`
  where `UsageDirect = { agent: { id: string; name: string }; path: string }` and `UsageLink = { agent: { id: string; name: string }; skillId: string }` (links passed in are already enabled-link-only; disabled links never reach the domain — AC-4 is covered by the it test S3). Cases: direct only (AC-1); inherited through enabled skill (AC-2); direct + two skills with the same path → one entry (AC-3); skill not in `enabledSkillIds` → not counted (AC-8); path absent from the map → caller gets `undefined` (AC-6 handled in service); order `["bob","Alice","alice"(id z),"alice"(id a)]` → `Alice/alice(a)/alice(z)/bob` per case-insensitive name then id.
- Tests: this step writes them; they fail until S4
- Skills: — (test-only; the test-writer loads its own testing skills)
- Depends on: S1
- Check: `scripts/check.sh server test -- test/project-context-used-by.test.ts` (expected to fail: missing export)

### S3. tdd — route integration tests and contract parse cases (server)
- Package / layer: server / it + contract tests
- ACs: server AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8
- Context: AC-1 agent A attaches `docs/a.md` for repo R → listing of R reports A (id, name), count 1; AC-2 agent links skill S (enabled), S attaches `docs/a.md` for R → agent reported; AC-3 agent attaches `docs/a.md` and links two skills that attach it → count 1, listed once; AC-4 disabled link to a skill attaching `docs/a.md` → count 0; AC-5 agent attaches `docs/a.md` for repo S → listing of R count 0; AC-6 no attachments → every document count 0, `[]`; AC-7 repo with `clone_path` null → body unchanged from SPEC-01 (`documents: [], reason: 'no_clone'`); AC-8 enabled link to a disabled skill S attaching `docs/a.md` for R → count 0. Order by name (case-insensitive) then id. An agent of another workspace is not counted (AC-1 "agents of the workspace"). INSIGHTS: `db.execute` returns the row array (server 2026-12-06); a Postgres test is `*.it.test.ts`.
- Agent: test-writer (tdd) — Lane: server
- Files: `server/test/project-context-used-by.it.test.ts` (new); `server/test/project-context.it.test.ts` (update the `toEqual` at `:68` to include `used_by: [], used_by_count: 0` — AC-6 at route level); `server/test/project-context-contracts.test.ts` (add `used_by`/`used_by_count` to the `ContextListing` fixture at `:70`; add one case: a document without `used_by` fails to parse)
- Do: follow `server/test/project-context.it.test.ts` setup (testcontainers `startPg`, `seed`, temp clone dir with `docs/a.md`, `docs/b.md`, `buildApp` with `MockGitClient`/`MockGitHubClient`). Insert agents, skills, `agent_skills` (with `enabled`), `agent_context_docs`, `skill_context_docs` rows directly via the schema tables (`t.*`). Two repos R (cloned) and S; one no-clone repo for AC-7. Use agent names that prove the order (e.g. `zeta`, `Alpha`).
- Tests: this step writes them; the new it cases and the updated `toEqual` fail until S6
- Skills: —
- Depends on: S1
- Check: `scripts/check.sh server it -- test/project-context-used-by.it.test.ts test/project-context.it.test.ts` (needs Docker; if not available, record "cannot run" and the main session runs it) · `scripts/check.sh server test -- test/project-context-contracts.test.ts`

### S4. Domain rule `usedByPath` and usage ports (server)
- Package / layer: server / domain + ports
- ACs: server AC-1, AC-2, AC-3, AC-8 (+ sort rule)
- Context: as S2 (AC-1, AC-2, AC-3, AC-8, sort by name ignoring case then id). `domain.ts` is pure: no I/O, no clock, imports only ring 0 (`@devdigest/shared`, `./constants.js`). A type both the domain and a port mention is declared in `domain.ts` and imported by `ports.ts` (server INSIGHTS 2026-11-26).
- Agent: implementer — Lane: server
- Files: `server/src/modules/project-context/domain.ts`, `server/src/modules/project-context/ports.ts`
- Do:
  - `domain.ts`: export types `UsageDirect`, `UsageLink` (shapes in S2) and `usedByPath(input)` → `Map<path, ContextDocAgent[]>`: for each direct row add the agent to its path; for each link whose `skillId` is in `enabledSkillIds`, add the agent to every path in `skillDocs.get(skillId)`; dedupe by agent id per path; sort each list with a comparator `a.name.toLowerCase() < b.name.toLowerCase()` → then `a.id < b.id` (plain code-unit comparison, not `localeCompare`). Use `ContextDocAgent` type from `@devdigest/shared`.
  - `ports.ts`: add
    `export interface AgentContextUsage { contextUsage(workspaceId: string, repoId: string): Promise<{ direct: UsageDirect[]; links: UsageLink[] }>; }` (doc: direct attachments of the workspace's agents for the repo; enabled links only, of the workspace's agents)
    `export interface SkillContextUsage { enabledIds(skillIds: readonly string[]): Promise<string[]>; contextPathsForSkills(skillIds: readonly string[], repoId: string): Promise<Map<string, string[]>>; }`
- Tests: existing (tdd): `server/test/project-context-used-by.test.ts` — do not modify
- Skills: onion-architecture
- Depends on: S2
- Check: `scripts/check.sh server typecheck deps test -- test/project-context-used-by.test.ts`

### S5. Repository reads: `AgentsRepository.contextUsage`, `SkillsRepository.enabledIds` (server)
- Package / layer: server / repository
- ACs: server AC-1, AC-2, AC-4, AC-5, AC-8
- Context: AC-1 agents of the workspace with id and name; AC-2 enabled skill links; AC-4 disabled link excluded; AC-5 only attachments for this repository; AC-8 disabled skills excluded (by `enabledIds`). Each module reads only its own tables; no join across `skills` and `agent_skills` (server INSIGHTS 2026-11-28). Rows stop at the repository (`drizzle-orm-patterns`). A disabled agent still counts — no `agents.enabled` filter.
- Agent: implementer — Lane: server
- Files: `server/src/modules/agents/repository.ts`, `server/src/modules/skills/repository.ts`
- Do:
  - `AgentsRepository.contextUsage(workspaceId, repoId)`: two selects, run with `Promise.all`: (1) `agent_context_docs` inner join `agents` on `agent_id`, where `agents.workspace_id = workspaceId` and `agent_context_docs.repo_id = repoId` → `{ agent: { id, name }, path }[]`; (2) `agent_skills` inner join `agents`, where `agents.workspace_id = workspaceId` and `agent_skills.enabled = true` → `{ agent: { id, name }, skillId }[]`. Return `{ direct, links }`. Do not add `implements AgentContextUsage` with a cross-module import — structural typing is enough (no import from `project-context` into `agents`).
  - `SkillsRepository.enabledIds(ids)`: `[]` for empty input; else `select id from skills where id in (ids) and enabled = true`. Reuse the existing `contextPathsForSkills` unchanged.
- Tests: covered by S3's it tests (run in S6's check); no new file here
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: S4
- Check: `scripts/check.sh server typecheck deps`

### S6. Service `list` with used-by, container wiring, service tests (server)
- Package / layer: server / service + composition root
- ACs: server AC-1, AC-6, AC-7 (and makes S3's AC-1–AC-8 pass)
- Context: AC-6 a document no agent uses → `used_by: []`, `used_by_count: 0`; AC-7 no clone → body unchanged from SPEC-01 with no used-by lookup; NFR: fixed number of queries per request, not one per document. A new required dep breaks every test constructing the service — add fakes in the same step (server INSIGHTS 2026-12-06); use `null`, not `undefined`, for "no row" in test helpers (server INSIGHTS 2026-12-06).
- Agent: implementer — Lane: server
- Files: `server/src/modules/project-context/service.ts`, `server/src/platform/container.ts`, `server/test/project-context-service.test.ts`
- Do:
  - Service deps gain `usage: { agents: AgentContextUsage; skills: SkillContextUsage }`.
  - In `list`, after the documents are built and only when `documents.length > 0`: `const { direct, links } = await usage.agents.contextUsage(workspaceId, repoId)`; `const skillIds = dedupe(links.map(l => l.skillId))`; `const [enabled, skillDocs] = await Promise.all([usage.skills.enabledIds(skillIds), usage.skills.contextPathsForSkills(skillIds, repoId)])` (both short-circuit on `[]`); `const map = usedByPath({ direct, links, enabledSkillIds: new Set(enabled), skillDocs })`; set `used_by = map.get(doc.path) ?? []`, `used_by_count = used_by.length` on each document. The no-clone early return stays as is (no `used_by` lookup; `documents: []`). A private method `usedBy(workspaceId, repoId)` keeps `list` readable.
  - `container.ts`: pass `usage: { agents: this.agentsRepo, skills: this.skillsRepo }` to `ProjectContextService`.
  - `project-context-service.test.ts`: add in-memory fakes for `usage` (counting calls); update the `toEqual` at `:61` with `used_by: [], used_by_count: 0`; add cases: (a) direct + inherited agents land on the right documents with count; (b) no clone → `contextUsage` never called; (c) one `list` over 3 documents calls `contextUsage` once, `enabledIds` once, `contextPathsForSkills` once.
- Tests: with the step — `server/test/project-context-service.test.ts`; existing (tdd): `server/test/project-context-used-by.it.test.ts`, `server/test/project-context.it.test.ts`, `server/test/project-context-contracts.test.ts` — do not modify
- Skills: onion-architecture
- Depends on: S3, S5
- Check: `scripts/check.sh server typecheck deps test -- test/project-context-service.test.ts test/project-context-used-by.test.ts test/project-context-contracts.test.ts` · `scripts/check.sh server it -- test/project-context-used-by.it.test.ts test/project-context.it.test.ts` (needs Docker; else report and leave to the main session) · the `onion-architecture` greps from `server/` (`routes.ts` queries, `process.env`, clock in `domain.ts`) print nothing new

### S7. tdd — route tree helpers tests (client)
- Package / layer: client / route helpers test
- ACs: client AC-4, AC-5, AC-16, AC-17, AC-18 (helper parts)
- Context: AC-4 documents as a tree of collapsible folders by directory, folders before files, each level sorted by name (`specs/x/b.md`, `docs/a.md`, `README-notes.md` → folders `docs`, `specs` > `x`; files under them; root file after the folders); AC-5 filter shows only documents whose path or title contains the text, ignoring case, together with their folders ("rate" leaves `rate-limiting.prd.md` and its parent folder); AC-16 `?path=` naming a listed document opens it and expands its folders; AC-17 no `?path=` → first document of the tree; AC-18 `?path=` naming no listed document → not found. Edge: a file request 404 for a listed document → "not found"; other error → preview error. Same file name in two folders stays apart. Cases for a helper go in `helpers.test.ts`, no render (`frontend-architecture`).
- Agent: test-writer (tdd) — Lane: client
- Files: `client/src/app/repos/[repoId]/context/helpers.test.ts` (new)
- Do: tests against these signatures (defined in S10):
  - `buildDocTree(docs: readonly ContextDocument[]): TreeNode[]` with `type TreeNode = { kind: "folder"; name: string; path: string; children: TreeNode[] } | { kind: "file"; name: string; doc: ContextDocument }` — folders first, then files, each sorted by name (plain code-unit comparison).
  - `firstFile(nodes: readonly TreeNode[]): ContextDocument | null` — depth-first, first file in display order.
  - `folderPathsOf(path: string): string[]` — `specs/x/b.md` → `["specs", "specs/x"]`.
  - `allFolderPaths(nodes): string[]` — every folder path (used to expand all while filtering).
  - `selectedDoc(docs, pathParam: string | null): { kind: "doc"; doc: ContextDocument } | { kind: "notFound" } | { kind: "none" }` — `pathParam` listed → doc; unlisted → notFound; null → first file of the tree, or none for an empty list.
  - `isNotFound(error: unknown): boolean` — true for an `ApiError` with `status === 404` (import `ApiError` from `@/lib/api`).
  - Filtering is `filterDocs` (moved to `@/lib/context-docs` in S9) followed by `buildDocTree`; one case here asserts "rate" keeps `docs/rate-limiting.prd.md` under `docs`.
- Tests: this step writes them; they fail until S9/S10
- Skills: —
- Depends on: S1
- Check: `scripts/check.sh client test -- context/helpers` (expected to fail: module missing). If the fragment matches nothing, use `scripts/check.sh client test -- helpers.test` scoped by reading the reporter output (client INSIGHTS 2026-11-22: `[repoId]` paths match nothing).

### S8. Sidebar entry and `aria-current` (client, vendor)
- Package / layer: client / vendor UI
- ACs: client AC-1, AC-2
- Context: AC-1 the sidebar shows "Project Context" in WORKSPACE after Pull Requests, linking to `/repos/:repoId/context` (shell with active repo `r1` → link `/repos/r1/context` after "Pull Requests"); AC-2 while the page is open the item is active with `aria-current` (pathname `/repos/r1/context`). Non-goal: no `g`-key shortcut. Both vendor edits are named in the client spec (Module interactions); nothing else under `src/vendor/ui` changes. `activeKeyFor` already maps `/context` (`client/src/components/app-shell/helpers.ts:21`).
- Agent: implementer — Lane: client (call A)
- Files: `client/src/vendor/ui/nav.ts`, `client/src/vendor/ui/shell/NavItem.tsx`, `client/src/components/app-shell/Sidebar.test.tsx` (new)
- Do: in `NAV` WORKSPACE add after `pulls`: `{ key: "context", label: "Project Context", icon: "Folder", href: "/repos/:repoId/context" }` (no `gKey`; `SHORTCUTS` unchanged). In `NavItem`, set `aria-current={active ? "page" : undefined}` on the inner `div` (the `LinkLike` contract does not forward ARIA props; do not widen it). Test: render `<Sidebar ctx={{ repoId: "r1", activeKey: activeKeyFor("/repos/r1/context") }} />` from `@devdigest/ui`; assert the "Project Context" link's `href` is `/repos/r1/context`, it follows "Pull Requests" in DOM order (`compareDocumentPosition`), and its item carries `aria-current="page"` while "Pull Requests" does not.
- Tests: with the step — `client/src/components/app-shell/Sidebar.test.tsx`
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: —
- Check: `scripts/check.sh client typecheck test -- Sidebar`

### S9. Move list helpers to `src/lib/context-docs.ts`; fix contract fixtures (client)
- Package / layer: client / lib
- ACs: client AC-5, AC-14 (shared helpers); keeps SPEC-01 client tests green after S1
- Context: AC-5 filter by path or title, ignoring case (existing `filterDocs` does exactly this); AC-14 header shows the file name (`fileName`). Second consumer → move down a row, with tests and every import; no re-export left behind (`frontend-architecture`). S1 made `used_by`/`used_by_count` required on `ContextDocument`.
- Agent: implementer — Lane: client (call A)
- Files: `client/src/lib/context-docs.ts` (new), `client/src/lib/context-docs.test.ts` (new), `client/src/components/context-docs/helpers.ts`, `client/src/components/context-docs/helpers.test.ts`, every importer of the three functions inside `client/src/components/context-docs/**` (find with `grep -rn "filterDocs\|fileName\|dirName" client/src`), `client/src/components/context-docs/ContextDocsPanel.test.tsx`, `client/src/app/skills/_components/SkillDetail/SkillDetail.test.tsx`
- Do: move `filterDocs`, `fileName`, `dirName` (and their test cases) to `src/lib/context-docs.ts` / `.test.ts`; import them as `@/lib/context-docs` in the panel files; leave the panel-only helpers in place. Add `used_by: [], used_by_count: 0` to the `ContextDocument` fixtures in `ContextDocsPanel.test.tsx:15`, `helpers.test.ts:13` and `SkillDetail.test.tsx:30`.
- Tests: with the step — `client/src/lib/context-docs.test.ts` (moved cases); existing panel tests stay green
- Skills: frontend-architecture
- Depends on: S1
- Check: `scripts/check.sh client typecheck deps test -- context-docs ContextDocsPanel SkillDetail` · the skill's grep 3 (`src/lib` importing `components`/`app`) prints nothing new

### S10. Route helpers and constants for the tree (client)
- Package / layer: client / route helpers
- ACs: client AC-4, AC-5, AC-16, AC-17, AC-18 (helper parts)
- Context: as S7. Pure file: no React, no `t()`, no clock (`frontend-architecture`).
- Agent: implementer — Lane: client (call A)
- Files: `client/src/app/repos/[repoId]/context/helpers.ts` (new), `client/src/app/repos/[repoId]/context/constants.ts` (new only if a named value is needed, e.g. the `?path=` param name `PATH_PARAM = "path"`)
- Do: implement exactly the S7 signatures; `TreeNode` type exported from `helpers.ts`. Filtering composes `filterDocs` from `@/lib/context-docs` with `buildDocTree` (export `filteredTree(docs, query)`), no copy of the filter rule.
- Tests: existing (tdd): `client/src/app/repos/[repoId]/context/helpers.test.ts` — do not modify
- Skills: frontend-architecture
- Depends on: S7, S9
- Check: `scripts/check.sh client typecheck test -- context/helpers` (see S7 for the filter note)

### S11. Page and `ProjectContextView` with list states (client)
- Package / layer: client / route page + view
- ACs: client AC-3, AC-8, AC-9, AC-10, AC-11, AC-12, AC-23 (filter and Refresh names)
- Context: AC-3 left-column header shows the repository's full name and the configured globs from the listing; AC-8 while the repo list or the document list loads → loading state, not the "no repository" state (pending `GET /repos` → loading visible, no empty state); AC-9 listing fails → error with Retry (500, click Retry → listing requested again); AC-10 `reason: "no_clone"` → "not cloned" message; AC-11 empty list → empty state naming the globs; AC-12 `truncated: true` → "only the first 1,000 documents" notice; AC-23 the icon-only Refresh button and the filter have accessible names. Page pattern of `/repos/[repoId]/conventions/page.tsx` (`AppShell`, `useRepoNotFound` → `RepoNotFound`). Request the listing only once `reposLoaded` is true (plan decision; avoids `GET /repos/_/context`). Reuse `context.loading`, `loadError`, `noClone.*`, `empty.*` (`{roots}` = globs joined), `truncated`. Component tests via `renderWithProviders` + `mockApi`; no `vi.mock` of hooks (client INSIGHTS 2026-11-28); `fireEvent`, not user-event (2026-11-29).
- Agent: implementer — Lane: client (call B)
- Files: `client/src/app/repos/[repoId]/context/page.tsx` (new), `client/src/app/repos/[repoId]/context/_components/ProjectContextView/{ProjectContextView.tsx,styles.ts,index.ts,ProjectContextView.test.tsx}` (new), `client/messages/en/context.json`
- Do: `page.tsx` — thin: crumb (`context.page.crumbWorkspace`, `context.page.crumbContext`), `RepoNotFound` when `useRepoNotFound(repoId)`, else `<ProjectContextView repoId={repoId} repo={activeRepo} reposLoaded={reposLoaded} />`. View: two-column layout (left: header with `repo.full_name` and each glob, filter input with `aria-label={t("page.filterLabel")}`, `IconBtn icon="RefreshCw" label={t("page.refresh")}` = "Refresh", then the list area; right: pane placeholder until S13). `useRepoContextDocs(reposLoaded ? repoId : null)`; loading (`Skeleton` / `context.loading`) when `!reposLoaded || listing.isLoading`; `ErrorState` with `onRetry={() => listing.refetch()}`; no-clone, empty (globs named), truncated notice. Filter text is local state; rendering of the tree arrives in S12 (render a simple placeholder list or nothing until then). New keys under `context.page.*` (crumbs, `filterLabel`, `refresh`, `headerGlobs`, …); no `<…>` in message text.
- Tests: with the step — `ProjectContextView.test.tsx`: AC-3 header shows repo name and both globs; AC-8 pending `/repos` (or `reposLoaded=false`) → loading, no empty state; AC-9 500 then Retry → second listing call; AC-10; AC-11 globs visible; AC-12 notice; AC-23 `getByRole("button", { name: "Refresh" })` and `getByRole("textbox", { name: … })`.
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S8, S10
- Check: `scripts/check.sh client typecheck lint test -- ProjectContextView`

### S12. `DocTree` component (client)
- Package / layer: client / route component
- ACs: client AC-4, AC-5, AC-6, AC-7, AC-23 (folder state); NFR selected document announced
- Context: AC-4 tree of collapsible folders, folders before files, sorted; AC-5 filter shows matches with their folders; AC-6 filter matches nothing → "no matches" message (`context.noMatch` with `{q}`); AC-7 a long name is truncated and the full path is in a `title` tooltip; AC-23 folders expose `aria-expanded`; NFR: keyboard reaches folders and documents (real `<button>`s), the selected document has `aria-current="true"`. Folders start collapsed except the ancestors of the open document (`folderPathsOf`); while the filter is non-empty, every folder of the filtered tree is shown expanded (`allFolderPaths`) — plan decision serving AC-5/AC-16. Child folders may import route-level `helpers.ts`, never a sibling folder's internals (client INSIGHTS 2026-12-06).
- Agent: implementer — Lane: client (call B)
- Files: `client/src/app/repos/[repoId]/context/_components/DocTree/{DocTree.tsx,styles.ts,index.ts,DocTree.test.tsx}` (new), `client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx` (render `DocTree`), `client/messages/en/context.json` (if a new key is needed)
- Do: `DocTree({ nodes, expanded, onToggleFolder, selectedPath, onSelect })` — recursive rendering; folder row = `<button aria-expanded>` with `Folder` icon; file row = `<button aria-current={selected ? "true" : undefined} title={doc.path}>` showing `fileName` with CSS ellipsis (`styles.ts`). The view owns `expanded: Set<string>` state and passes `filteredTree(listing.documents, query)`; the no-match message is rendered by the view when the filtered tree is empty and the query is non-empty.
- Tests: with the step — `DocTree.test.tsx` (AC-4 order in DOM, folder toggles `aria-expanded`, AC-7 `title` holds full path, selected row has `aria-current`); extend `ProjectContextView.test.tsx` with AC-5 ("rate") and AC-6 ("zzz" → message).
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S11
- Check: `scripts/check.sh client typecheck lint test -- DocTree ProjectContextView`

### S13. `DocPane`: preview, used-by, file states (client)
- Package / layer: client / route component
- ACs: client AC-14, AC-18 (pane message), AC-19, AC-20, AC-21, AC-22; client edge "file request fails"
- Context: AC-14 selecting a document shows its file name, its full path and its content rendered by the `Markdown` primitive, without raw HTML or loaded images (content `<img onerror>` and `# T` → heading rendered, no `img`); AC-18 "Document not found" in the right pane, tree stays usable; AC-19 loading state while the file loads; AC-20 "Used by N agents" with singular and zero forms ("Used by 1 agent", "Not used by any agent"; counts 0, 1, 3); AC-21 activating the used-by control lists the agents by name, each linking to `/agents/:id?tab=context`; AC-22 count 0 → zero text, no list control. Edge (client spec): file 404 → "Document not found"; other error → `context.previewError`. Untrusted content only through `Markdown`, never `dangerouslySetInnerHTML`. Agents are shown in the server's order (no client sort).
- Agent: implementer — Lane: client (call B)
- Files: `client/src/app/repos/[repoId]/context/_components/DocPane/{DocPane.tsx,styles.ts,index.ts,DocPane.test.tsx}` (new), `client/messages/en/context.json`
- Do: `DocPane({ repoId, selection })` where `selection` is the `selectedDoc(...)` result. For `{ kind: "doc" }`: header = `fileName(doc.path)`, full path, used-by; body = `useContextFile(repoId, doc.path)` → `Skeleton`/`context.loading` while loading; `isNotFound(error)` → `page.notFound` ("Document not found"); other error → `context.previewError`; data → `<Markdown>{content}</Markdown>`. `{ kind: "notFound" }` → `page.notFound`. `{ kind: "none" }` → nothing. Used-by: ICU plural key `page.usedBy` = `"{count, plural, =0 {Not used by any agent} one {Used by 1 agent} other {Used by # agents}}"`; when `used_by_count > 0` the text is a `<button aria-expanded>` that toggles a list of `next/link` links `/agents/${id}?tab=context` with the agent name; when 0, plain text and no button.
- Tests: with the step — `DocPane.test.tsx` (AC-14 `<img onerror>` + `# T`: heading present, `container.querySelector("img")` null, path shown; AC-19 pending file → loading; AC-20 three counts; AC-21 click → link `href="/agents/a1?tab=context"` with name; AC-22 no button at 0; edge 404 → "Document not found", 500 → preview error)
- Skills: frontend-architecture, react-best-practices, react-testing-library, security
- Depends on: S11
- Check: `scripts/check.sh client typecheck lint test -- DocPane`

### S14. Selection in `?path=`, default document, Refresh (client)
- Package / layer: client / route view
- ACs: client AC-13, AC-15, AC-16, AC-17, AC-18
- Context: AC-13 Refresh requests the listing and the open document again, without starting a resync (one new listing request, one new file request, no `POST …/resync`); AC-15 selecting a document puts its path in the URL (`?path=docs/a.md`); AC-16 opening with `?path=` naming a listed document opens it and expands its folders (`?path=specs/x/b.md` → content shown, `specs` and `x` expanded); AC-17 no `?path=` and non-empty list → first document of the tree opens; AC-18 `?path=` unlisted → "Document not found", rows still clickable; edge: repo switched → old `?path` falls to AC-18; document gone after Refresh → AC-18. Plan decision: the default first document is not written to the URL; only a click writes `?path=` (`router.replace`, as the agent editor does for `?tab=`). `mockApi` records pathnames only; assert `?path=` of the file request from `vi.mocked(fetch).mock.calls` (client INSIGHTS 2026-12-06). Reopening a document inside the cache lifetime makes no request (existing query key per path).
- Agent: implementer — Lane: client (call B)
- Files: `client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.tsx`, `client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx`
- Do: read `useSearchParams().get("path")`; `selection = selectedDoc(listing.documents, pathParam)`; on select, `router.replace` to `/repos/${repoId}/context?path=${encodeURIComponent(path)}`; when the selection resolves to a doc, add `folderPathsOf(doc.path)` to `expanded` (effect keyed on the selected path). Refresh: `listing.refetch()` and, when a doc is open, the file query's `refetch()` (lift `useContextFile` into the view and pass its result to `DocPane`, or invalidate `queryKeys.contextFile(repoId, path)` through a small handler — keep one approach; no `fetch` in the component). Pass `selection` to `DocPane`.
- Tests: with the step — extend `ProjectContextView.test.tsx`: AC-13 (one more listing and file call, no `resync`), AC-15 (router `replace` called with `?path=docs/a.md`; mock `next/navigation` `useRouter`/`useSearchParams` as other page tests do), AC-16, AC-17, AC-18 (message + a row still clickable).
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S12, S13
- Check: `scripts/check.sh client typecheck lint deps test -- ProjectContextView DocPane DocTree` · the `frontend-architecture` greps 1, 2, 4, 5, 6 from `client/` print no line from the new folders

## Traceability

| AC | Source (from spec) | Step(s) | Test (file › name) | Verify (from spec) |
|---|---|---|---|---|
| server AC-1 | `9.png` "Used by 3 agents"; answer Q3 | S1, S4, S5, S6 | `server/test/project-context-used-by.it.test.ts › reports a direct attachment with id, name and count`; `project-context-used-by.test.ts › direct` | it |
| server AC-2 | answer Q3 (effective documents) | S4, S5, S6 | `project-context-used-by.it.test.ts › counts an agent inheriting through an enabled skill link` | it |
| server AC-3 | answer Q3; SPEC-01 AC-17 | S4, S6 | `project-context-used-by.it.test.ts › counts an agent once for direct + two skills`; `project-context-used-by.test.ts › dedupe` | it |
| server AC-4 | SPEC-01 AC-17 | S5, S6 | `project-context-used-by.it.test.ts › ignores a disabled skill link` | it |
| server AC-5 | answer Q3 (per repository) | S5, S6 | `project-context-used-by.it.test.ts › ignores an attachment for another repository` | it |
| server AC-6 | edge: unused document | S6 | `server/test/project-context.it.test.ts › lists a document of the clone and serves its content` (`used_by: []`, 0); `project-context-service.test.ts › returns path, type, title…` | route |
| server AC-7 | edge: no clone; SPEC-01 AC-7 | S6 | `project-context-used-by.it.test.ts › no clone: body unchanged`; `project-context-service.test.ts › no clone: usage never queried` | it |
| server AC-8 | planner review; user decision 2026-12-06 | S4, S5, S6 | `project-context-used-by.it.test.ts › ignores a disabled skill even with an enabled link`; `project-context-used-by.test.ts › skill not enabled` | it |
| server (sort rule) | user decision 2026-12-06 | S4 | `project-context-used-by.test.ts › sorts by name ignoring case, then id`; it order case | unit + it |
| server NFR (fixed queries) | Non-functional | S6 | `project-context-service.test.ts › one list calls each usage port once` | unit |
| client AC-1 | `9.png` sidebar; request | S8 | `client/src/components/app-shell/Sidebar.test.tsx › Project Context links to /repos/r1/context after Pull Requests` | component |
| client AC-2 | `9.png` active item | S8 | `Sidebar.test.tsx › marks Project Context aria-current on /repos/r1/context` | component |
| client AC-3 | D1; Q7 | S11 | `ProjectContextView.test.tsx › header shows repo name and globs` | component |
| client AC-4 | D2; Q7 | S7, S10, S12 | `context/helpers.test.ts › buildDocTree folders first, sorted`; `DocTree.test.tsx › renders folders before files` | unit + component |
| client AC-5 | D3; Q7 | S7, S9, S10, S12 | `context/helpers.test.ts › filter keeps match and parent folder`; `ProjectContextView.test.tsx › filter "rate"` | unit + component |
| client AC-6 | edge: filter no match | S12 | `ProjectContextView.test.tsx › filter "zzz" shows no matches` | component |
| client AC-7 | edge: long names | S12 | `DocTree.test.tsx › title holds the full path` | component |
| client AC-8 | D8; SPEC-01 AC-15 | S11 | `ProjectContextView.test.tsx › loading while repos load, no empty state` | component |
| client AC-9 | D8 | S11 | `ProjectContextView.test.tsx › error with Retry refetches the listing` | component |
| client AC-10 | D8 | S11 | `ProjectContextView.test.tsx › no_clone message` | component |
| client AC-11 | D8 | S11 | `ProjectContextView.test.tsx › empty state names the globs` | component |
| client AC-12 | D8 | S11 | `ProjectContextView.test.tsx › truncated notice` | component |
| client AC-13 | D6; Q6 | S14 | `ProjectContextView.test.tsx › Refresh refetches listing and file, no resync` | component |
| client AC-14 | `9.png` preview; D5 | S9, S13 | `DocPane.test.tsx › renders markdown without img, shows name and path` | component |
| client AC-15 | D10; Q11 | S14 | `ProjectContextView.test.tsx › click writes ?path=` | component |
| client AC-16 | D10; Q11 | S7, S10, S14 | `context/helpers.test.ts › folderPathsOf`; `ProjectContextView.test.tsx › ?path= opens doc and expands folders` | component |
| client AC-17 | `9.png`; Q11 | S7, S10, S14 | `context/helpers.test.ts › selectedDoc defaults to first file`; `ProjectContextView.test.tsx › opens first document` | component |
| client AC-18 | edge: unknown path | S7, S10, S13, S14 | `context/helpers.test.ts › selectedDoc notFound`; `ProjectContextView.test.tsx › ?path=gone.md shows Document not found, rows clickable` | component |
| client edge: file request fails | client spec Edge cases | S7, S10, S13 | `context/helpers.test.ts › isNotFound`; `DocPane.test.tsx › 404 → Document not found; 500 → preview error` | component |
| client AC-19 | D8 | S13 | `DocPane.test.tsx › loading while file pending` | component |
| client AC-20 | `9.png` used by; D7 | S1, S13 | `DocPane.test.tsx › used-by text for 0, 1, 3` | component |
| client AC-21 | D7; Q3 | S1, S13 | `DocPane.test.tsx › used-by list links to /agents/a1?tab=context` | component |
| client AC-22 | D7 | S13 | `DocPane.test.tsx › no list control at zero` | component |
| client AC-23 | D9 | S11, S12 | `ProjectContextView.test.tsx › Refresh and filter have names`; `DocTree.test.tsx › folder has aria-expanded` | component |

## Contracts and data

- Zod contracts (both copies, `contracts/platform.ts`): new `ContextDocAgent { id: string; name: string }`;
  `ContextDocument` gains `used_by: ContextDocAgent[]` and `used_by_count: int >= 0` (both required).
  `ContextListing` shape otherwise unchanged; `no_clone` still returns `documents: []`.
- Migration: no — every read is over the SPEC-01 tables (`agent_context_docs`, `skill_context_docs`,
  `agent_skills.enabled`, `skills.enabled`, `agents.name`); existing indexes `agent_context_docs_repo_id_idx` and the
  `agent_skills` PK cover the two agents queries.
- Query budget per `GET /repos/:id/context` with documents: 2 (agents repo) + 1 (`enabledIds`) + 1
  (`contextPathsForSkills`); 0 when no clone or no documents; 0 LLM calls.

## Tests

- `server/test/project-context-used-by.test.ts` (new, tdd S2) — happy: direct + inherited; edge: dedupe, disabled skill, sort; no doubles — covers server AC-1, 2, 3, 8, sort.
- `server/test/project-context-used-by.it.test.ts` (new, tdd S3) — happy: AC-1; edges: AC-2–AC-5, AC-7, AC-8, other workspace; real Postgres (testcontainers), temp clone, mocked git/GitHub.
- `server/test/project-context.it.test.ts` (updated S3) — AC-6 at route level.
- `server/test/project-context-contracts.test.ts` (updated S3) — new fields parse; missing `used_by` rejected.
- `server/test/project-context-service.test.ts` (updated S6) — in-memory usage fakes; AC-6, AC-7 (no lookup), NFR call counts.
- `client/src/app/repos/[repoId]/context/helpers.test.ts` (new, tdd S7) — tree, filter, default/unknown selection, ancestors, 404 detection; no render.
- `client/src/lib/context-docs.test.ts` (moved S9) — `filterDocs`, `fileName`, `dirName` cases.
- `client/src/components/app-shell/Sidebar.test.tsx` (new S8) — AC-1, AC-2.
- `ProjectContextView.test.tsx` (S11, S12, S14), `DocTree.test.tsx` (S12), `DocPane.test.tsx` (S13) — `renderWithProviders` + `mockApi`; `fireEvent`; `next/navigation` mocked for router/search params.
- Existing client tests updated for the contract: `ContextDocsPanel.test.tsx`, `components/context-docs/helpers.test.ts`, `SkillDetail.test.tsx` (S9).

## Execution

Run with `/run-plan docs/plans/m5-project-context-page.md`, `concurrency=2`.

- multi-agent:
  1. S1 (contracts, implementer).
  2. tdd in parallel: test-writer S2 + S3 (server) · test-writer S7 (client).
  3. Lanes in parallel (no shared files):
     - server — one implementer call: S4 → S5 → S6.
     - client — **two implementer calls** in sequence (retro 2026-12-06: a lane over ~4 steps is split):
       call A: S8 → S9 → S10; call B: S11 → S12 → S13 → S14.
  4. plan-verifier (whole-change verification below).
  5. Gaps: **one batched test-writer call** for all missing or failing tests the verifier reports, then one implementer call per lane only if production code is at fault.
  6. architecture-reviewer and security-reviewer in parallel → doc-writer (server README API map line for the listing fields, client README route map `/repos/:repoId/context`, `server/docs/architecture.md` project-context section; INSIGHTS via `engineering-insights`).

## Verification (whole change)

Run once by the plan-verifier, not by the implementer.
- contracts: `scripts/check.sh contracts`
- server: `scripts/check.sh server` · `scripts/check.sh server it -- test/project-context-used-by.it.test.ts test/project-context.it.test.ts test/context-attachments.it.test.ts` (needs Docker — main session if the verifier cannot)
- reviewer-core: `scripts/check.sh reviewer-core` (type-checks against `server/src/vendor/shared`)
- client: `scripts/check.sh client` · `cd client && pnpm build` (main session; not while `pnpm dev` is up — client INSIGHTS 2026-12-05)
- mcp-server: not affected (no contract it uses changes) — skip
- e2e flows that may break: none expected (no flow asserts the sidebar item list; flow 01 waits for "Pull Requests", still present; flow 03 opens the agent Context tab, whose listing only gains fields) — run `./scripts/e2e.sh` (main session) as a smoke, flows 01 and 03

## Risks and open questions

- The S3 it test needs Docker; if the test-writer's environment has none, the tdd failure of S3 is unverified until the main session runs it (as in the SPEC-01 run).
- `NavItem` puts `aria-current` on the inner `div`, not the anchor, because `LinkLike` forwards no ARIA props. Screen readers announce it on the item; if the architecture reviewer wants it on the anchor, that is a wider vendor change (`LinkLike` type) and goes back to the spec-creator.
- Agents the user cannot see in `/agents` (none today: single workspace) — the workspace filter in S5 is the guard.
- Performance: the listing now adds two indexed joins and two small selects; the 2 s budget (SPEC-01) is dominated by the clone walk. Not measured in tests.
- Refresh implementation in S14 leaves a choice (lift `useContextFile` into the view vs. invalidate the key); either meets AC-13 — the implementer picks one and states it.

## Out of scope

- Spec changes (spec-creator): none pending — AC-8, the sort rule, the `NavItem` change and the file-failure edge are already in the approved specs.
- Edit mode, new file / folder, upload, coverage score, "Indexed" footer, a `g`-key shortcut, attaching from this page, a new MCP tool (spec non-goals).
- A new e2e flow for the page (deferred; seeded e2e repo has no clone).
- Architecture and security review (separate agents), documentation (doc-writer).
