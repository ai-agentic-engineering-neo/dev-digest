# Development Plan: M4 Blast Radius

- Specs: [server](../../server/specs/M4-blast-radius.md), [client](../../client/specs/M4-blast-radius.md), [mcp-server](../../mcp-server/specs/M4-blast-radius.md)
- Packages: server, client, mcp-server (no reviewer-core source change; its typecheck runs because `brief.ts` and `adapters.ts` change)
- Status: draft
- Design source (approved by the user): `~/.claude/plans/https-claude-ai-artifact-kp2jt-rosy-flurry-of-6fb6479a-cd04-4a24-9b26-fcc0f1e83c99.md`. This plan follows it; where the code forced a concretization it is listed under "Context found → Docs vs code" and "Risks and open questions".
- Branch: `feat/blast-radius` (stacks on `demo/video`, which contains `mcp-server/`; `origin/main` does not yet).
- Order: P1/P2 = S1–S6 first, P3 = S7 (tree/graph/resync) and S8 (prior PRs) last.
- Already done by the planner: the three specs, their index rows, and the stub wording in `mcp-server/specs/M4-mcp-server.md`. The implementer does not edit specs.

## Goal and definition of done

A read-only route `GET /pulls/:id/blast` maps the repo-intel facade's flat
`BlastResult` into the shared `BlastRadius` contract (one facade call, no LLM,
no re-parse). The PR Overview tab shows a Blast radius card beside the Intent
card, and the MCP tool `devdigest_get_blast_radius` returns the same map
instead of an error. P3 adds a tree/graph toggle, a Resync button for a
degraded map, and a Prior PRs accordion backed by `GET /pulls/:id/prior`.

P1/P2
- [ ] `GET /pulls/:id/blast` answers 200 with a body that parses as `BlastRadius`: callers grouped per changed symbol (`{name, file, line}`), endpoints and crons per symbol, callers in the symbol's own declaring file dropped, groups ordered by highest caller rank, symbols without callers last with empty arrays.
- [ ] `summary` is `"N symbols · N callers · N endpoints · N crons"` and matches the body.
- [ ] No stored PR files → `degraded: true, reason: "no_data"`, facade not called; a degraded facade result keeps `degraded`/`reason`.
- [ ] `caller_limit` is present only when the facade returned `MAX_CALLERS_PER_SYMBOL` callers; the client has no `20` literal.
- [ ] Unknown PR → 404, malformed id → 422; the facade is called once with the PR's paths; no LLM and no GitHub call.
- [ ] Overview tab: Intent and Blast cards side by side, description below; summary stats, sections with caller count, `path:line` links to the GitHub line at the PR head (new tab, `rel="noopener noreferrer"`), accent endpoint chips, warn cron chips, `noDownstream`, degraded `role="status"` banner with readable reason, skeleton, `ErrorState` with retry.
- [ ] `devdigest_get_blast_radius {repo, pr}` returns `{repo, pr, ...BlastRadius}` that passes SDK output validation; degraded is a non-error result with a resync `Next:`; unknown PR is an error listing PR numbers.

P3
- [ ] Symbol sections are `<details>` (first open); Tree/Graph toggle shows a three-column SVG with legend; Resync calls `POST /repos/:id/resync` and refetches the map.
- [ ] `GET /pulls/:id/prior` returns ≤ 5 earlier PRs touching the PR's files, newest merge first, current PR excluded; the Prior PRs accordion loads it on open with loading/empty/error states.

## Context found

- Facade types: `BlastChangedSymbol`, `BlastCallerRow`, `BlastResult` (with `factsByFile`, `degraded`, `reason`) — `server/src/modules/repo-intel/types.ts:57-87`; `DegradedReason` — `types.ts:27-32`; `getBlastRadius(repoId, changedFiles)` — `types.ts:147`.
- Implementation `getBlastRadius` — `server/src/modules/repo-intel/service.ts:254`; fallback path always `degraded: true, reason: 'no_data'` without `factsByFile` — `service.ts:262-268, 331-337`; persistent path `tryPersistentBlast` — `service.ts:349-425`, callers sorted by rank (`:406`) and cut to `MAX_CALLERS_PER_SYMBOL` in total (`:420`); docs-only PR on an indexed repo → `degraded: false`, no symbols (`:371-373`).
- `MAX_CALLERS_PER_SYMBOL = 20` — `repo-intel/constants.ts:30`; `BFS_DEPTH` unused by blast — `constants.ts:49`. Both re-exported by `repo-intel/index.ts:8-9` (the only file another module may import).
- `container.repoIntel` (overridable facade) — `server/src/platform/container.ts:226`; `ContainerOverrides.repoIntel` — `container.ts:74`; `container.pullStore` — `:140`; `container.repoStore` — `:135`; `container.github()` (async, throws `NotConfiguredError`) — `:293-300`.
- Contract `BlastRadius` (no `degraded`/`reason`) — `server/src/vendor/shared/contracts/brief.ts:16-44`; client copy identical; the two `vendor/shared` trees are currently identical (`diff -rq` empty). `PriorEntry` does not exist. `PrBrief.blast` uses `BlastRadius` — `brief.ts:116-121`.
- `GitHubClient` interface lives in the shared copy — `server/src/vendor/shared/adapters.ts:161-192` (client copy too); implemented by `OctokitGitHubClient` — `server/src/adapters/github/octokit.ts:32` (pattern `withRetry(() => withTimeout(...))`, `:39-71`) and `MockGitHubClient` — `server/src/adapters/mocks.ts:137`. Stubbed-Octokit tests — `server/test/adapters.test.ts:110`.
- Module precedent without repository: `server/src/modules/smart-diff/{ports,service,routes,index}.ts` (ports satisfied by `container.pullStore`). Registry — `server/src/modules/index.ts:28-41`. `IdParams` — `server/src/modules/_shared/schemas.ts:11`. `NotFoundError` — `server/src/platform/errors.ts:30`, `ExternalServiceError` (502) — `:42`, `NotConfiguredError` (409) — `:58`.
- PR reads: `PullsRepository.getById(ws, id)` → `StoredPull { id, repoId, number, … }` — `server/src/modules/pulls/repository.ts:81`, `pulls/ports.ts:8`; `filesAndCommits(pullId)` — `pulls/repository.ts:162`. PR detail saves files before it returns — `pulls/service.ts:188-192`, so the Overview tab (rendered after detail loads) sees stored files.
- Integration-test pattern with zero LLM/GitHub calls — `server/test/smart-diff.it.test.ts:1-60`; contract tests — `server/test/contracts.test.ts`.
- Client: Overview render — `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:164`; `repoId` (`:43`), `repoFullName: string | null` (`:108`); `OverviewTab` — `…/_components/OverviewTab/OverviewTab.tsx`; layout to copy — `…/_components/IntentCard/` (constants, helpers + test, styles, index, test, `_components/`). Hooks pattern — `client/src/lib/hooks/intent.ts`; keys — `client/src/lib/hooks/query-keys.ts`; barrel — `client/src/lib/hooks/index.ts`; `useResyncRepoIntel` (invalidates only `repoIntelState`) — `client/src/lib/hooks/repo-intel.ts`; `githubBlobUrl`, `githubPrUrl` — `client/src/lib/github-urls.ts`; existing `client/messages/en/blast.json` (`stat.*`, `view.*`, `callerCount`, `noDownstream {count}`, `graph.*`), auto-loaded by `client/src/i18n/request.ts`; test `MESSAGES` lacks `blast` — `client/src/test/render.tsx:16`. UI barrel has `Badge` (`color`/`bg` props, no tone), `Button`, `Skeleton`, `ErrorState`, `Card`, `SectionLabel`; no Collapsible/Alert.
- MCP: stub — `mcp-server/src/tools/get-blast-radius.ts`; `BlastRadiusOutput {repo, pr, affected[]}` — `mcp-server/src/schemas.ts:110-116`; `ApiClient` — `mcp-server/src/api-client.ts:15-23, 66-74`; `resolveRepo`/`resolvePr` — `mcp-server/src/resolve.ts:9-27`; `ok()` — `mcp-server/src/tools/result.ts:8`; model tool — `mcp-server/src/tools/get-conventions.ts`; stub test — `mcp-server/test/read-tools.test.ts:44-51`; SDK-validation test — `mcp-server/test/server-output.test.ts`; fixtures — `mcp-server/test/fake-api.ts`; tool list — `mcp-server/test/server.test.ts:9`; README row — `mcp-server/README.md:65`.
- e2e flow 02 (`e2e/specs/02-repo-pulls-detail.flow.json`) opens seeded PR #482 and asserts only the title; the Overview layout change must keep it green.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md`: the shared copies drift — change both in one commit and diff them.
  - `server/INSIGHTS.md`: a type shared by domain and ports is declared in `domain.ts`; `domain-is-pure` forbids importing another module (smart-diff kept its own copy).
  - `server/INSIGHTS.md`: secret-backed adapters are injected as resolvers (`github: () => container.github()`).
  - `server/INSIGHTS.md`: `container.repoIntel` is the read facade a test may replace; read through it.
  - `server/INSIGHTS.md`: route 200/404 tests live in `*.it.test.ts` (getContext needs a DB); validation failures answer 422.
  - `server/INSIGHTS.md`: `pr_files` is empty until `GET /pulls/:id` ran (diff-loader note) — handled as degraded `no_data`.
  - `server/INSIGHTS.md`: `new URL()` normalises traversal; rebuild displayed URLs from validated parts — client builds prior-PR links with `githubPrUrl(repoFullName, number)`.
  - `client/INSIGHTS.md`: tests use `renderWithProviders` + `mockApi`, never `vi.mock` of hooks; a new namespace must be added to `MESSAGES`; no `@testing-library/user-event` (use `fireEvent`); vitest filters must not contain `[repoId]`.
  - `client/INSIGHTS.md`: lazy loading = pass `null` id to the hook (`usePriorPrs(open ? prId : null)`).
  - `client/INSIGHTS.md`: ICU messages — no literal `<…>` in `blast.json`.
  - `client/INSIGHTS.md`: a mutation that renders its own error sets `meta: { errorUi: "inline" }`; prefer `mutate(vars, { onSuccess })`.
  - `client/INSIGHTS.md`: jsdom proves no layout — check "beside" in the browser.
  - `mcp-server/INSIGHTS.md`: a structuredContent/outputSchema mismatch is only caught through the SDK client — add the success case to `server-output.test.ts`.
  - `mcp-server/INSIGHTS.md`: `registerTool` is called through a loose signature (TS2589); keep it.
  - `server/src/modules/repo-intel/INSIGHTS.md` does not exist.
- Docs vs code disagreements:
  - The design's server Check uses `pnpm lint`, but `server/package.json` has no `lint` script. Server checks here are `pnpm typecheck` + `pnpm deps:validate` + vitest.
  - The design lists three ports; the prior-PRs use case also needs the repo's `owner/name` (`StoredPull` has only `repoId`), so S8 adds a fourth port `BlastRepos` satisfied by `container.repoStore`.
  - The design writes the port as `listPullsTouchingFiles(repoFullName, files, excludeNumber)` and the adapter as `listPullsTouchingFiles(repo, files, {excludeNumber, limit})`. The plan uses the adapter signature (`RepoRef`) for both, so `container.github()` satisfies the port structurally.
  - The `GitHubClient` "port type" the design mentions is in `@devdigest/shared/adapters.ts`, so S8 is a shared-copy change in both packages.
  - The design says `caller_limit` is "filled from `MAX_CALLERS_PER_SYMBOL`"; the plan sends it only when the facade returned that many callers (the only case where the list may be cut). See Risks.
  - `mcp-server/specs/M4-mcp-server.md` called the blast output schema "final" and the tool "homework"; the planner already rewrote that text. `mcp-server/README.md:65` is updated in S6.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec |
|---|---|---|---|
| server | `vendor/shared/contracts/brief.ts` (`BlastRadius`, `BlastDegradedReason`, `PriorEntry`, `PriorPrsResponse`) | changed | server |
| server | `modules/blast/` — `GET /pulls/:id/blast`, (P3) `GET /pulls/:id/prior` | new | server |
| server | `modules/index.ts` registry | changed | server |
| server | (P3) `vendor/shared/adapters.ts` `GitHubClient`, `adapters/github/octokit.ts`, `adapters/mocks.ts` | changed | server |
| server | `README.md` (Blast Radius section) | changed | server |
| client | `vendor/shared/contracts/brief.ts`, (P3) `vendor/shared/adapters.ts` | changed (mirror) | client |
| client | `lib/hooks/blast.ts`, `query-keys.ts`, `index.ts`, (P3) `repo-intel.ts` | new / changed | client |
| client | PR page `page.tsx`, `OverviewTab/**`, `OverviewTab/_components/BlastRadiusCard/**` | changed / new | client |
| client | `messages/en/blast.json`, `src/test/render.tsx`, `README.md` | changed | client |
| mcp-server | `src/api-client.ts`, `src/schemas.ts`, `src/tools/get-blast-radius.ts`, tests, `README.md` | changed | mcp-server |

## Constraints applied

- Spec first — root `AGENTS.md` — three specs written with the same file name, cross-linked, indexed.
- One Zod schema per contract, both copies identical — root `AGENTS.md`, `zod` — S1 and S8 edit server and client copies in the same step and end with `diff -r`; `reviewer-core` typecheck is in Verification.
- New behaviour is a module; imports point inward — `onion-architecture`, `server/AGENTS.md` — `modules/blast/` with `domain/ports/service/routes/index`, no repository (it owns no table; reads go through ports satisfied by `pullStore`, `repoStore`, `repoIntel`, `github()`), wiring at the top of `routes.ts`, registry entry in `modules/index.ts`.
- `domain.ts` is pure and imports no other module — `onion-architecture`, `server/INSIGHTS.md` — `mapBlastResult` declares its own `BlastResultLike` input type and takes `limit` as an argument; the service (ring 1) imports `MAX_CALLERS_PER_SYMBOL` from `../repo-intel/index.js` and passes it in.
- Thin routes, schema in options — `fastify-best-practices` — `getContext`, one service call, `IdParams` + response schema; no `parse` in handlers; errors are named `AppError`s.
- Secret-backed adapter as resolver — `onion-architecture`, `server/INSIGHTS.md` — `github: () => container.github()`.
- Facade and pipeline untouched — `server/AGENTS.md` do-not-touch — the quirks (total cap, unused `BFS_DEPTH`, fallback `no_data`) are documented in the server spec and README, not fixed.
- No migration — `server/src/db/schema/` is not touched; no table is needed.
- Client data flow — `frontend-architecture`, `client/AGENTS.md` — component → `lib/hooks/blast.ts` → `api.ts`; keys only in `query-keys.ts`; no `useQueryClient` in components (the blast invalidation after resync goes into `useResyncRepoIntel`).
- A `.tsx` is a view — `frontend-architecture` — every threshold, colour map, reason-key map and layout constant in `constants.ts`/`styles.ts`; counts, labels, hrefs and graph layout in `helpers.ts` with `helpers.test.ts`; strings in `blast.json`; colours from CSS variables.
- `src/vendor/ui` untouched — `client/AGENTS.md` — native `<details>`/`<summary>` and `role="status"` divs instead of a Collapsible/Alert.
- No hardcoded cap — design decision 4 — the "first N" note reads `caller_limit` from the response.
- Untrusted content — `security` — no prompt is built, so `wrapUntrusted` does not apply; file paths, symbol names and PR titles from the repo/GitHub are rendered as React text (escaped), never as HTML; links are built from validated parts (`githubBlobUrl` encodes each path segment; prior links via `githubPrUrl(repoFullName, number)`, not the GitHub `url` field); `target="_blank"` carries `rel="noopener noreferrer"`; the MCP summary line is built from counts, the reason enum and the repo name only.
- MCP conventions — `mcp-server/AGENTS.md` — response parsed with the shared contract in `api-client.ts`; the tool's `outputSchema` is this package's own zod in `schemas.ts` (never the contract); `readOnlyHint: true`; errors are `ToolError(message, next)`; every non-error branch returns `structuredContent`.
- Tests typological, providers mocked — root `AGENTS.md`, `TESTING.md` — one happy path plus the edges named per step; Postgres tests are `*.it.test.ts`; GitHub/LLM via mocks.

## Steps

### S1. Contracts: degraded fields, caller limit, prior PRs (both copies)
- Package / layer: server + client / shared contracts (ring 0)
- Files: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`, `server/test/contracts.test.ts`
- Do:
  - Add `BlastDegradedReason = z.enum(['flag_off','index_failed','index_partial','repo_too_large','no_data'])` (+ type) in the Blast radius section.
  - Extend `BlastRadius` with `degraded: z.boolean().optional()`, `reason: BlastDegradedReason.optional()`, `caller_limit: z.number().int().positive().optional()`. No `.default()` (keeps `PrBrief` literals valid; see `server/INSIGHTS.md` 2026-11-28).
  - Add `PriorEntry = z.object({ number: z.number().int(), title: z.string(), author: z.string(), merged_at: z.string().nullable(), url: z.string(), files: z.array(z.string()) })` and `PriorPrsResponse = z.object({ items: z.array(PriorEntry) })` (+ types), in a `// ---- Prior PRs ----` section.
  - Copy the file byte-for-byte to the client.
  - `contracts.test.ts`: one case that `BlastRadius` parses without the new fields and with `{degraded: true, reason: 'no_data', caller_limit: 20}`, rejects `reason: 'other'`; one case that `PriorPrsResponse` parses an item with `merged_at: null`.
- Skills: zod, typescript-expert
- Depends on: —
- Check: `diff -r server/src/vendor/shared client/src/vendor/shared && cd server && pnpm exec vitest run test/contracts.test.ts && pnpm typecheck`

### S2. Server module `blast`: domain, ports, service, route
- Package / layer: server / domain → ports → service → routes → registry
- Files: `server/src/modules/blast/domain.ts` (new), `ports.ts` (new), `service.ts` (new), `routes.ts` (new), `index.ts` (new), `server/src/modules/index.ts`, `server/README.md`
- Do:
  - `domain.ts`:
    - `export interface BlastResultLike { changedSymbols: {file; name; kind}[]; callers: {file; symbol; viaSymbol; line; rank}[]; factsByFile?: Record<string, {endpoints: string[]; crons: string[]}>; degraded?: boolean; reason?: BlastDegradedReason }` (structural; the facade's `BlastResult` satisfies it).
    - `export function mapBlastResult(result: BlastResultLike, limit: number): BlastRadius` — behaviour exactly as in the server spec, Behaviour step 4: group by `viaSymbol`; caller → `{name: symbol, file, line}`, dedupe `file:line` per group; drop a caller whose `file` is in the set of files that declare that name in `changedSymbols`; `endpoints_affected`/`crons_affected` = sorted deduped union of `factsByFile[caller.file]` (missing entry → nothing); order groups by max caller `rank` desc, ties by name asc; then changed-symbol names with no remaining callers, by name, with empty arrays (one entry per name); `summary` = `${S} symbols · ${C} callers · ${E} endpoints · ${K} crons` (S = `changed_symbols.length`, C = unique `file:line` across groups, E/K = unique endpoints/crons across groups); copy `degraded`/`reason` when defined; set `caller_limit: limit` only when `result.callers.length >= limit`.
    - `export function emptyBlast(reason: BlastDegradedReason): BlastRadius` → `mapBlastResult({changedSymbols: [], callers: [], degraded: true, reason}, Infinity-free limit)` or a literal with the same summary `"0 symbols · 0 callers · 0 endpoints · 0 crons"`.
    - Constants used by the rule (the separator ` · `) may live in `modules/blast/constants.ts` if more than one; no clock, no I/O.
  - `ports.ts` (types only, import `StoredPull`-like shapes as minimal inline types, not from `pulls/`):
    - `BlastPulls { getById(workspaceId: string, id: string): Promise<{ id: string; repoId: string; number: number } | undefined>; filesAndCommits(pullId: string): Promise<{ files: { path: string }[] }> }`
    - `BlastIntel { getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastResultLike> }` (import `BlastResultLike` from `./domain.js`).
  - `service.ts`: `BlastService` with `constructor(private deps: { pulls: BlastPulls; intel: BlastIntel })`; `async forPull(workspaceId, prId): Promise<BlastRadius>`: `getById` or `throw new NotFoundError('Pull request not found')`; `filesAndCommits(pr.id)`; no files → `emptyBlast('no_data')`; else `mapBlastResult(await intel.getBlastRadius(pr.repoId, paths), MAX_CALLERS_PER_SYMBOL)` with `MAX_CALLERS_PER_SYMBOL` imported from `../repo-intel/index.js`. Exactly one facade call.
  - `routes.ts`: copy `smart-diff/routes.ts`: `new BlastService({ pulls: container.pullStore, intel: container.repoIntel })` at the top of the plugin; `app.get('/pulls/:id/blast', { schema: { params: IdParams, response: { 200: BlastRadius } } }, …)` → `getContext` + `service.forPull`. Header comment: "Reads the index through the facade only: no LLM, GitHub, git or index job."
  - `index.ts`: public surface comment; export `mapBlastResult` only if needed elsewhere (otherwise a comment-only file like smart-diff's, exporting nothing is acceptable — export `mapBlastResult`).
  - `modules/index.ts`: `import blast from './blast/routes.js'` and entry `blast`.
  - `server/README.md`: a "Blast Radius (M4)" section after "Smart Diff (M3)" with the route table, the status table (404, 422) and the three facade facts (total cap 20, `BFS_DEPTH` unused, fallback `no_data` without per-symbol endpoints/crons). Add `blast` to the module diagram if the README has one for each module.
- Skills: onion-architecture, typescript-expert, fastify-best-practices, zod
- Depends on: S1
- Check: `cd server && pnpm typecheck && pnpm deps:validate`, then the by-hand greps from `onion-architecture` ("What the checker cannot see") print nothing for `src/modules/blast`.

### S3. Server tests for S2
- Package / layer: server / tests
- Files: `server/test/blast-domain.test.ts` (new), `server/test/blast-service.test.ts` (new), `server/test/blast.it.test.ts` (new)
- Do:
  - `blast-domain.test.ts` (no doubles): grouping by `viaSymbol` with `{name, file, line}`; same `file:line` once; self-file caller dropped; endpoints deduped and sorted, crons kept apart; rank ordering with a name tie-break; symbol without callers appended with empty arrays; summary counts; empty input → `"0 symbols · 0 callers · 0 endpoints · 0 crons"`; `degraded: true, reason: 'no_data'` passed through and `factsByFile` absent → empty endpoint/cron arrays; `caller_limit` present at `callers.length === limit`, absent below.
  - `blast-service.test.ts` (hand-written in-memory ports, no container, no LLM): unknown PR → `NotFoundError`; no files → degraded `no_data` and `getBlastRadius` never called; files present → called exactly once with `(pr.repoId, [paths])`, result mapped.
  - `blast.it.test.ts` (Testcontainers, pattern of `smart-diff.it.test.ts`): seed, `buildApp` with `overrides: { git, github: new MockGitHubClient(), llm: {…MockLLMProvider}, repoIntel: fakeIntel }` where `fakeIntel` implements `RepoIntel` with `getBlastRadius` recording calls and returning a persistent-shaped `BlastResult` (other methods may throw "not used"). PR #482: 200, `BlastRadius.parse(res.json())`, facade called once with the PR's stored paths, `llm` and `github.calls` record nothing; a PR with no stored files (insert one `pull_requests` row, or delete #482's `pr_files` in a second test) → `degraded: true, reason: 'no_data'`; unknown uuid → 404; `not-a-uuid` → 422.
- Skills: onion-architecture, typescript-expert, fastify-best-practices
- Depends on: S2
- Check: `cd server && pnpm exec vitest run test/blast-domain.test.ts test/blast-service.test.ts && pnpm exec vitest run test/blast.it.test.ts` (the last needs Docker; it self-skips without it — report which).

### S4. Client hooks
- Package / layer: client / lib/hooks
- Files: `client/src/lib/hooks/blast.ts` (new), `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/index.ts`
- Do:
  - `query-keys.ts`: `blastRadiusAll: () => ["blast-radius"] as const`, `blastRadius: (prId: Id) => ["blast-radius", prId] as const`, `priorPrs: (prId: Id) => ["prior-prs", prId] as const`.
  - `blast.ts` (header comment like `intent.ts`): `useBlastRadius(prId: string | null | undefined)` → `useQuery({ queryKey: queryKeys.blastRadius(prId), queryFn: () => api.get<BlastRadius>(\`/pulls/${prId}/blast\`), enabled: !!prId })`; `usePriorPrs(prId)` → same shape over `/pulls/${prId}/prior` → `PriorPrsResponse`. Types from `@devdigest/shared`.
  - Barrel: `export * from "./blast";`.
- Skills: frontend-architecture, typescript-expert, react-best-practices
- Depends on: S1
- Check: `cd client && pnpm typecheck && pnpm lint`

### S5. Client Blast radius card on the Overview tab (P1)
- Package / layer: client / route components
- Files (base `client/src/app/repos/[repoId]/pulls/[number]/`): `page.tsx`, `_components/OverviewTab/OverviewTab.tsx`, `_components/OverviewTab/styles.ts`, `_components/OverviewTab/_components/BlastRadiusCard/{BlastRadiusCard.tsx, constants.ts, helpers.ts, helpers.test.ts, styles.ts, index.ts, BlastRadiusCard.test.tsx}` (new), `…/BlastRadiusCard/_components/SymbolSection/{SymbolSection.tsx, styles.ts, index.ts}` (new); `client/messages/en/blast.json`; `client/src/test/render.tsx`; `client/README.md`
- Do:
  - `page.tsx:164`: `<OverviewTab prId={prId} prBody={pr.body} repoId={repoId} repoFullName={repoFullName} headSha={pr.head_sha} />`.
  - `OverviewTab`: new props `repoId: string; repoFullName: string | null; headSha: string`. Render a grid (`s.cards`: `display: grid`, `gridTemplateColumns: repeat(auto-fit, minmax(<min>, 1fr))`, gap from the existing scale) with `IntentCard` and `BlastRadiusCard` when `prId`, then the description section unchanged. The min column width is a named value in `OverviewTab/styles.ts`.
  - `BlastRadiusCard` props `{ prId; repoId; repoFullName: string | null; headSha }` (`repoId` is used from S7). Wrap in `<section><Card pad><SectionLabel icon=…>{t("title")}</SectionLabel>…` like `IntentCard`. States: `isLoading` → `<Skeleton height={…} />` with `aria-label`/text `t("loading")`; `isError` → `<ErrorState title={t("error")} onRetry={() => refetch()} />`; data → summary row (four stats from `blastStats(blast)`, labels `t("stat.symbols")` …), degraded banner `<div role="status">{t("degraded", { reason: t(reasonKey(blast.reason)) })}</div>` when `blast.degraded`, capped note `t("capped", { limit })` when `callerLimit(blast) != null`, then `noDownstream` (`t("noDownstream", { count: blast.changed_symbols.length })`) when `!hasDownstream(blast) && !blast.degraded`, else one `SymbolSection` per `downstream` entry.
  - `SymbolSection` props `{ impact: DownstreamImpact; repoFullName: string | null; headSha: string }`: symbol name (mono), `t("callerCount", { count })`, caller list: `callerHref(...)` → `<a href target="_blank" rel="noopener noreferrer">{callerLabel(caller)}</a>`, else plain text; endpoint chips `<Badge mono color bg>` from the accent tokens in `styles.ts`, cron chips from the warn tokens.
  - `constants.ts`: `REASON_KEY: Record<BlastDegradedReason, string>` (→ `reason.flag_off` …), `UNKNOWN_REASON_KEY`, `SKELETON_HEIGHT` if not a plain UI prop.
  - `helpers.ts` (pure, no React/`t()`): `blastStats(blast)` → `{ symbols, callers, endpoints, crons }` (same counting rule as the server summary: unique `file:line`, unique endpoints/crons); `hasDownstream(blast)`; `reasonKey(reason?)`; `callerLabel(caller)` → `` `${file}:${line}` ``; `callerHref(repoFullName, headSha, caller)` → `githubBlobUrl(...)` or `null` when no repo name; `callerLimit(blast)` → `blast.caller_limit ?? null`.
  - `styles.ts`: `s` object; colours only from CSS variables (`var(--accent…)`, warn variable used by existing warn UI — grep `src/vendor/ui` for the names).
  - `blast.json`: keep existing keys; add `title` ("Blast radius"), `loading`, `error`, `retry`, `degraded` ("Blast radius is incomplete: {reason}"), `capped` ("Showing the first {limit} callers"), `reason.{flag_off,index_failed,index_partial,repo_too_large,no_data}` (readable sentences, e.g. no_data: "the repository is not indexed yet, or this PR's files are not loaded"), and for S7/S8 now so the file is edited once: `resync`, `resyncStarted`, `resyncFailed`, `legend.{symbol,caller,endpoint,cron}`, `prior.{title,count,loading,empty,error,item}` (`item`: "#{number} {title} · {author} · {date}"). No `<…>` in any string.
  - `render.tsx`: import `blast.json`, add `blast` to `MESSAGES`.
  - `client/README.md`: add `/pulls/:id/blast` to the PR page arrow in the route diagram (and `/pulls/:id/prior` in S8) and one sentence on the Overview cards.
  - Tests: `helpers.test.ts` — one case per helper (stats with a duplicated `file:line`, href with and without repo name, reason key incl. undefined, capped null/number). `BlastRadiusCard.test.tsx` with `renderWithProviders` + `mockApi` answering `GET /pulls/:id/blast`: happy path (stats text, section with caller count, link `href` = blob URL at `headSha`#L line, `target="_blank"`, `rel` contains `noopener`, endpoint and cron chips); `noDownstream`; degraded → `getByRole("status")` contains the reason text; error (`new ApiErrorReply(500, …)`) → Retry issues a second request; `caller_limit` → capped note.
- Skills: frontend-architecture, typescript-expert, next-best-practices, react-best-practices, react-testing-library, security
- Depends on: S4
- Check: `cd client && pnpm exec vitest run BlastRadius OverviewTab && pnpm typecheck && pnpm lint`, then the six greps from `frontend-architecture` "Check before you finish" add no line for the new files.

### S6. MCP tool `devdigest_get_blast_radius`
- Package / layer: mcp-server / api-client, schemas, tool, tests, README
- Files: `mcp-server/src/api-client.ts`, `mcp-server/src/schemas.ts`, `mcp-server/src/tools/get-blast-radius.ts`, `mcp-server/test/read-tools.test.ts`, `mcp-server/test/server-output.test.ts`, `mcp-server/test/api-client.test.ts`, `mcp-server/test/fake-api.ts` (a `blast()` fixture), `mcp-server/README.md`
- Do:
  - `api-client.ts`: import `BlastRadius` from `@devdigest/shared`; `ApiClient.getBlastRadius(prId: string): Promise<BlastRadius>` → `call('GET', \`/pulls/${id(prId)}/blast\`, BlastRadius)`.
  - `schemas.ts`: replace `BlastRadiusOutput` with this package's zod mirror: `{ repo: z.string(), pr: z.number().int(), changed_symbols: z.array(z.object({ name, file, kind })), downstream: z.array(z.object({ symbol, callers: z.array(z.object({ name, file, line: z.number().int() })), endpoints_affected: z.array(z.string()), crons_affected: z.array(z.string()) })), summary: z.string(), degraded: z.boolean().optional(), reason: z.enum([...5 reasons]).optional(), caller_limit: z.number().int().optional() }`; doc comment "mirrors `BlastRadius` in `@devdigest/shared`; keep in sync".
  - `get-blast-radius.ts`: title "Get a PR's blast radius"; description exactly "Call before approving or reviewing a PR to see which callers, HTTP endpoints and crons its changed symbols reach; read-only, from the repo index."; annotations `{ readOnlyHint: true, openWorldHint: false }`; handler `({ repo: repoArg, pr }) => try { repo = await resolveRepo(api, repoArg); stored = await resolvePr(api, repo, pr); blast = await api.getBlastRadius(stored.id); out = { repo: repo.full_name, pr, ...blast }; return ok(summary, out) } catch (err) { return toToolResult(err) }`. Summary: `Blast radius of ${repo}#${pr}: ${blast.summary}.`; if `degraded` append ` Index is degraded (${reason ?? 'no_data'}). Next: Resync the repo on its Project context page in DevDigest, then call again.`; if no callers and not degraded append ` No downstream callers found.` Summary text is built from the repo name, PR number, counts and the reason enum only. The summary builder may go in `src/select.ts` as a pure function if it grows beyond a few lines.
  - Tests: in `read-tools.test.ts` replace the stub `describe` with three cases — success (`structuredContent.downstream` equals the fake route body's, `repo`/`pr` set, not `isError`), degraded (`isError` falsy, text contains `Next:` and `Resync`), unknown PR (`isError`, text lists the known PR number). In `server-output.test.ts` add `'GET /pulls/:id/blast'` to the fake routes and an `it('devdigest_get_blast_radius', …)` that goes through `call(...)`. In `api-client.test.ts` add one parse case for `getBlastRadius` (bad body → `badResponse`).
  - `README.md:65`: row → `| \`devdigest_get_blast_radius\` | \`repo\`, \`pr\` | yes | before approving or reviewing a PR: which callers, endpoints and crons its changed symbols reach (from the repo index) |`.
- Skills: typescript-expert, zod, security
- Depends on: S2 (route contract), S1
- Check: `cd mcp-server && npm test && npm run typecheck`

### S7. (P3) Tree, graph and resync (client only)
- Package / layer: client / route components + hooks
- Files: `…/BlastRadiusCard/BlastRadiusCard.tsx`, `constants.ts`, `helpers.ts`, `styles.ts`, `BlastRadiusCard.test.tsx`; `…/BlastRadiusCard/_components/SymbolSection/SymbolSection.tsx`; `…/BlastRadiusCard/_components/BlastGraph/{BlastGraph.tsx, constants.ts, helpers.ts, helpers.test.ts, styles.ts, index.ts}` (new); `…/BlastRadiusCard/useBlastView.ts` (new, only if the view state needs more than one `useState`); `client/src/lib/hooks/repo-intel.ts`
- Do:
  - Tree: `SymbolSection` root becomes `<details open={defaultOpen}>` with `<summary>` holding name + caller count; `BlastRadiusCard` passes `defaultOpen={isDefaultOpen(index)}` (helper: index 0).
  - Toggle: two `Button`s with `active` (or `aria-pressed`) labelled `t("view.tree")` / `t("view.graph")`; `BLAST_VIEWS` in `constants.ts`; state in the card.
  - `BlastGraph` props `{ downstream: DownstreamImpact[] }`: empty → `t("graph.empty")`; else `<svg role="img" aria-label={t("graph.ariaLabel")} viewBox=…>` with nodes and edges from `graphLayout(downstream)`, and a legend (`legend.symbol|caller|endpoint|cron`) with swatches from `styles.ts`. `graphLayout(downstream, dims = GRAPH_DIMS)` in `BlastGraph/helpers.ts` returns `{ width, height, nodes: { id, kind: 'symbol'|'caller'|'endpoint'|'cron', label, x, y }[], edges: { from, to }[] }`: column 0 symbols, column 1 unique callers (by `file:line`, label = caller name), column 2 unique endpoints then crons; edges symbol→caller and caller→endpoint/cron only where that caller's file contributes (use the group membership: a group's endpoints link from each of the group's callers). Sizes and column x positions in `BlastGraph/constants.ts`. No new dependency.
  - Resync: when `blast.degraded`, a `Button` `t("resync")` beside the banner calls `resync.mutate(undefined, { onSuccess: () => setNotice("started") })` from `useResyncRepoIntel(repoId)`; show `t("resyncStarted")`, or `role="alert"` `t("resyncFailed")` on `resync.isError`. In `hooks/repo-intel.ts` `useResyncRepoIntel`: also `qc.invalidateQueries({ queryKey: queryKeys.blastRadiusAll() })` on success and add `meta: { errorUi: "inline" }` (the card renders its own error; check the other caller of `useResyncRepoIntel` — ProjectContextView — still shows its error; if it relies on the toast, leave the meta off and accept the toast instead).
  - Tests: `BlastGraph/helpers.test.ts` — node counts per column, dedup of shared callers/endpoints, edges, empty input; `BlastRadiusCard.test.tsx` — first `<details>` open, second closed; clicking Graph renders `getByRole("img", { name: /blast radius graph/i })`; degraded + Resync click → `mockApi` saw `POST /repos/:repoId/resync` and a second `GET /pulls/:id/blast`.
- Skills: frontend-architecture, typescript-expert, next-best-practices, react-best-practices, react-testing-library
- Depends on: S5
- Check: `cd client && pnpm exec vitest run BlastRadius BlastGraph && pnpm typecheck && pnpm lint`

### S8. (P3) Prior PRs: adapter, route, accordion
- Package / layer: server shared adapter + adapters + blast module; client hook use + component
- Files: `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`, `server/src/modules/blast/{ports,service,routes}.ts`, `server/test/adapters.test.ts`, `server/test/blast-service.test.ts`, `server/README.md`; `…/BlastRadiusCard/_components/PriorPrs/{PriorPrs.tsx, helpers.ts, helpers.test.ts, styles.ts, index.ts, PriorPrs.test.tsx}` (new), `…/BlastRadiusCard/BlastRadiusCard.tsx`, `client/README.md`
- Do:
  - Shared `GitHubClient` (both copies, identical): `listPullsTouchingFiles(repo: RepoRef, files: string[], opts: { excludeNumber: number; limit: number }): Promise<PriorEntry[]>` with a doc comment; import `PriorEntry` type from `./contracts/brief.js` as the file does for others.
  - `OctokitGitHubClient.listPullsTouchingFiles`: inside `withRetry(() => withTimeout(…, TIMEOUT))`: for the first 5 `files` (`PRIOR_MAX_FILES = 5`, `PRIOR_COMMITS_PER_FILE = 10` as module constants), `rest.repos.listCommits({ owner, repo, path, per_page: 10 })`; collect unique SHAs with the files they touched; for each SHA `rest.repos.listPullRequestsAssociatedWithCommit({ owner, repo, commit_sha })`; merge by PR number (union of overlapping files), drop `excludeNumber`, map to `PriorEntry { number, title, author: user?.login ?? 'unknown', merged_at, url: html_url, files }`, sort by `merged_at` desc with nulls last, slice `limit`.
  - `MockGitHubClient`: `MockGitHubOptions.priorPulls?: PriorEntry[]`; method records the call in `this.calls` and returns `priorPulls` filtered by `excludeNumber`, sliced to `limit` (default `[]`).
  - `blast/ports.ts`: `BlastRepos { getById(workspaceId: string, id: string): Promise<{ owner: string; name: string } | undefined> }`; `PriorPrSource { listPullsTouchingFiles(repo: { owner: string; name: string }, files: string[], opts: { excludeNumber: number; limit: number }): Promise<PriorEntry[]> }`.
  - `BlastService` deps gain `repos: BlastRepos` and `github: () => Promise<PriorPrSource>`; `priorFor(workspaceId, prId): Promise<PriorPrsResponse>`: PR or 404; files empty → `{ items: [] }` (no resolver call); repo missing → `NotFoundError('Repository not found')`; `const gh = await deps.github()` (a `NotConfiguredError` propagates as 409); call with `{ excludeNumber: pr.number, limit: PRIOR_LIMIT }` (`PRIOR_LIMIT = 5` in `blast/constants.ts`); a non-`AppError` failure from the adapter → `throw new ExternalServiceError('GitHub lookup of prior PRs failed')`.
  - `routes.ts`: wire `repos: container.repoStore, github: () => container.github()`; `app.get('/pulls/:id/prior', { schema: { params: IdParams, response: { 200: PriorPrsResponse } } }, …)`.
  - `server/README.md`: add the `/prior` row and its 404/409/422/502 statuses.
  - Client `PriorPrs` props `{ prId: string; repoFullName: string | null }`: `const [open, setOpen] = useState(false)`; `usePriorPrs(open ? prId : null)`; `<details onToggle={e => setOpen(e.currentTarget.open)}>` with `<summary>{t("prior.title")}{data && <Badge>{t("prior.count", { count })}</Badge>}</summary>`; loading `Skeleton`, error text `t("prior.error")` with `role="alert"`, empty `t("prior.empty")`, list items `t("prior.item", { number, title, author, date })` wrapped in a link built by `priorHref(repoFullName, number)` (`githubPrUrl`, `null` without repo name → plain text), `target="_blank" rel="noopener noreferrer"`. `helpers.ts`: `priorHref`, `formatMergedDate(mergedAt)` (reuse an existing date formatter if `grep -rnE "function (format|relative)" src` finds one; `null` → the `prior.unmerged`-style key returned, not text). Render `PriorPrs` at the bottom of `BlastRadiusCard` (all states except loading/error of the blast query).
  - Tests: `adapters.test.ts` (stubbed Octokit) — two files, overlapping commits, one commit → current PR (dropped), one unmerged PR (sorted last), limit respected, `files` merged. `blast-service.test.ts` — prior: no files → resolver never called; current number and limit passed; adapter throwing a plain `Error` → `ExternalServiceError`. `PriorPrs.test.tsx` — no request before opening (mockApi saw no `/prior`), list after opening with link href `https://github.com/<repo>/pull/<n>`, empty state, error state. `PriorPrs/helpers.test.ts` — href with/without repo name, date with null.
- Skills: onion-architecture, typescript-expert, fastify-best-practices, zod, security, frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S2, S5
- Check: `diff -r server/src/vendor/shared client/src/vendor/shared && cd server && pnpm typecheck && pnpm deps:validate && pnpm exec vitest run test/adapters.test.ts test/blast-service.test.ts`, then `cd client && pnpm exec vitest run PriorPrs BlastRadius && pnpm typecheck && pnpm lint`, then `cd reviewer-core && npm run typecheck` (the shared `adapters.ts` changed).

## Contracts and data

- Zod contracts (both copies, `contracts/brief.ts`):
  - `BlastDegradedReason` = `flag_off | index_failed | index_partial | repo_too_large | no_data` (same members as `repo-intel` `DegradedReason`).
  - `BlastRadius` += `degraded?: boolean`, `reason?: BlastDegradedReason`, `caller_limit?: number` (int, positive).
  - `PriorEntry { number: int, title, author, merged_at: string | null, url, files: string[] }`; `PriorPrsResponse { items: PriorEntry[] }`.
- Shared adapter interface (both copies, `adapters.ts`, S8): `GitHubClient.listPullsTouchingFiles(repo, files, { excludeNumber, limit }): Promise<PriorEntry[]>`.
- MCP-only schema (`mcp-server/src/schemas.ts`): `BlastRadiusOutput` = `{ repo, pr }` + a zod mirror of `BlastRadius`.
- Migration: no — nothing in `server/src/db/schema/` changes; the route reads `pull_requests`/`pr_files` through `PullsRepository` and the index through the facade; the map is not stored.

## Tests

- `server/test/contracts.test.ts` — happy: `BlastRadius` with and without new fields, `PriorPrsResponse`; edge: unknown `reason` rejected.
- `server/test/blast-domain.test.ts` — happy: grouping, ordering, summary; edges: self-file drop, endpoint/cron split and dedup, symbols without callers, empty, degraded pass-through, `caller_limit` boundary. No doubles.
- `server/test/blast-service.test.ts` — happy: facade called once with paths; edges: 404, no files → degraded without facade call; (S8) prior no-files, exclusion/limit passed, adapter error → 502. In-memory ports.
- `server/test/blast.it.test.ts` — happy: 200 parses as `BlastRadius`, zero LLM/GitHub calls; edges: no files → degraded, 404, 422. Testcontainers; fake facade via `overrides.repoIntel`; GitHub/LLM mocks.
- `server/test/adapters.test.ts` (S8) — stubbed Octokit: commits → PRs, dedup, exclude, sort, limit, overlapping files.
- `client/.../BlastRadiusCard/helpers.test.ts`, `BlastRadiusCard.test.tsx` — happy: sections, links, chips, stats; edges: noDownstream, degraded banner, error + retry, capped note; (S7) details open state, graph toggle, resync requests. `renderWithProviders` + `mockApi`, `fireEvent`.
- `client/.../BlastGraph/helpers.test.ts` (S7) — layout columns, dedup, edges, empty.
- `client/.../PriorPrs/PriorPrs.test.tsx`, `helpers.test.ts` (S8) — happy: list after open; edges: no request before open, empty, error.
- `mcp-server/test/read-tools.test.ts` — happy: success; edges: degraded hint, unknown PR. `server-output.test.ts` — SDK validation of the success result. `api-client.test.ts` — parse failure. Fetch faked.

## Verification (whole change)

- server: `pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `pnpm exec vitest run .it.test` (Docker up; `blast.it.test.ts` is new). There is no `pnpm lint` in `server/`.
- client: `diff -r server/src/vendor/shared client/src/vendor/shared` (must print nothing) · `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build` (do not run while `pnpm dev` is up — shared `.next`, `client/INSIGHTS.md`). `client/package.json` has no `deps:validate`; skip it.
- reviewer-core: `npm test` · `npm run typecheck` (it type-checks against `server/src/vendor/shared`, which changes in S1 and S8).
- mcp-server: `cd mcp-server && npm test && npm run typecheck` — **not covered by the implementer's default checks; run it explicitly.** `test/server.test.ts` must still list exactly 5 tools.
- e2e: `./scripts/e2e.sh` — flow `02-repo-pulls-detail` (Overview layout change on seeded PR #482; the blast card there is degraded, and the closed Prior PRs accordion makes no request). No flow asserts blast text; no flow edit expected.
- Manual checks, main session with the user (from the design's Verification; the implementer reports which it could not run):
  1. `curl -s :3001/repos/<fork repo id>/index-state` → `status: "full"` (the fork `DanZhul/dev-digest` is indexed at old sha `92268dc`; resync first if needed).
  2. Test PR preparation: no current fork PR edits a shared helper. Before branching, query the index (e.g. a temporary `curl :3001/pulls/<any fork PR>/blast` on a PR that touches the candidate file, or the repo-intel tables read-only) to confirm the chosen exported function has ≥ 2 importers and that a caller file has endpoints in `file_facts` — prefer a server helper such as one in `server/src/modules/reviews/helpers.ts` (endpoints come from server route files); fall back to `client/src/components/diff-viewer/helpers.ts`. Prepare branch `demo/blast-test` with a minimal change to that function. **Ask the user to push it and open the PR** (no push or PR by an agent), then open `GET /pulls/:id` once (PR page) and resync if the index is behind.
  3. `curl -s :3001/pulls/<id>/blast | jq` → valid, ≥ 2 callers, ≥ 1 endpoint; open each caller file at the reported line and confirm it really uses the symbol.
  4. States: a docs-only PR → `noDownstream`; seeded `acme/payments-api` PR #482 (no clone/index) → degraded banner with the readable reason and the Resync button.
  5. MCP: `cd mcp-server && npm run call -- devdigest_get_blast_radius '{"repo":"DanZhul/dev-digest","pr":<n>}'` and diff its `downstream` against the route JSON (must be equal). Optionally `npm run inspect`: 5 tools, each with a description.
  6. UI in the browser: Overview cards side by side (measure, jsdom cannot), a caller link opens the GitHub line, Tree/Graph toggle, Prior PRs list.
  7. Server log during `GET /pulls/:id/blast`: no index/AST job enqueued and no LLM call.

## Risks and open questions

- `caller_limit` semantics: sent only when the facade returned `MAX_CALLERS_PER_SYMBOL` (20) callers. Because the cap is on the **total** callers of a request, a multi-symbol PR can lose callers of lower-ranked symbols entirely; the note says "first N callers", not "per symbol". If the reviewer wants it always present, change one line in `mapBlastResult` and the spec.
- Fallback path (no index / flag off) returns `reason: 'no_data'` without `factsByFile`, so endpoints are never shown there even though the facade's flat `impactedEndpoints` may list some. Accepted per design; the degraded banner explains it.
- Grouping is by symbol **name** (`viaSymbol`); two changed symbols with the same name in different files merge into one `downstream` entry, and the self-file drop uses every declaring file of that name.
- Race on first visit: blast is requested after PR detail loaded (detail saves files first, `pulls/service.ts:188-192`); if GitHub is offline and nothing was ever stored, the result is degraded `no_data` (correct, not silent).
- Resync is asynchronous (202 + job): the immediate refetch after S7's Resync usually still returns the degraded map; the notice says the resync started. Seeded PR #482's repo has no clone, so Resync there will not make it non-degraded.
- `useResyncRepoIntel` gains a blast invalidation (and possibly `errorUi: "inline"`); its other caller (Project context view) must keep working — S7 says to check it.
- Prior PRs cost: up to 5 `listCommits` + up to 50 `listPullRequestsAssociatedWithCommit` calls per request; mitigated by loading only when the accordion is opened (`usePriorPrs(open ? prId : null)`). Open question for the user: eager loading would show the count badge on arrival at that cost.
- S8 changes the shared `GitHubClient` interface; any test double that `implements GitHubClient` must add the method (only `MockGitHubClient` does today; others use `Pick<>` or the mock).
- The design's S2 Check named `pnpm lint` for the server, which does not exist; replaced by `pnpm typecheck && pnpm deps:validate`.
- `client/src/test/render.tsx` must get `blast` in `MESSAGES` or every card test fails with missing-message errors.

## Out of scope

- Any change to `repo-intel` (facade, constants, pipeline), migrations, `src/vendor/ui`, `server/clones/**`, `.env`.
- Blast data in the review prompt or in `PrBrief` composition; an LLM-written impact summary; caching the map.
- A prior-PRs MCP tool; graph zoom/pan or a graph library.
- Pushing `demo/blast-test` or opening any PR (the user does it); the PR description draft and demo script (main session).
- `engineering-insights` entries (main session after the implementer).
- Architecture and security review, done by separate agents (`architecture-reviewer`, `plan-verifier`, `security-reviewer`) on the branch diff.
