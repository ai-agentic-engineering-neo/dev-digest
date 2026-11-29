# M4 — Agent Stats tab

Status: implemented on `feat/agent-stats-tab` (2026-11-29), not committed. All checks green; checked on the dev stack. One spec for contracts, server,
client and e2e. Design: "Agent Editor · Stats" (shared 2026-11-29).

## Goal

An agent is a prompt, a model and skills; the user changes them and needs to see whether the agent got better or
worse. The Stats tab in the agent editor shows, for one agent, how much it runs, what it costs, how fast it is, how
often its findings are accepted, what it finds, which skills it uses, and its recent runs with a link to each trace.

Only widgets backed by data the app already stores are built. Nothing new is recorded by this feature.

## Background (checked in code and the dev DB on 2026-11-29)

- Editor tabs: `app/agents/[id]/_components/AgentEditor/constants.ts` has only `config` and `skills`; the comment says
  Evals / Stats / CI come later. `messages/en/agents.json` already has `editor.tabs.stats` = "Stats".
- Contract: `AgentStats` and `StatPoint` exist in `contracts/observability.ts` (both copies, byte-identical), meant
  for `GET /agents/:id/stats`. No route, no consumer, and no earlier implementation in git history.
- Strings: `messages/en/runs.json` has an unused `stats` block (metric labels, empty state, outcomes). Reused where
  the wording fits; the rest goes to `agents.json`.
- Data:
  - `agent_runs`: `agent_id`, `pr_id`, `ran_at`, `duration_ms`, `tokens_in`, `tokens_out`, `cost_usd`, `status`,
    `source` (`local` | `ci`), `findings_count`.
  - `findings` → `reviews.run_id` → `agent_runs`: `severity`, `category` (free text), `accepted_at`, `dismissed_at`.
  - `run_traces.trace.prompt_assembly.skills_used` (`{ id, name, version, tokens }[]`), written only by runs after
    M3 (dev DB: 7 of 19 runs have it).
  - Dev DB today: 4 agents, 19 runs (18 done, 1 failed, all `local`, all in the last 2 weeks), 63 findings
    (0 accepted, 1 dismissed), 5 categories.
- UI kit (`@devdigest/ui`): `MetricCard` (value, delta, sparkline), `Sparkline`, `Donut`, `BarRow`, `CircularScore`.
  Gaps: `MetricCard` colours any decrease red; `Donut` always renders `valuePrefix` (default `$`) plus
  `toFixed(2)`, which explains the design's `$48.00`; there is no stacked bar chart.
- `RunTraceDrawer(runId)` lives in `app/repos/[repoId]/pulls/[number]/_components/` and reads `GET /runs/:id/trace`.
- Server: `modules/agents` is a legacy module (service takes the whole `Container`, baselined in `lint:arch`).

## Decisions

1. **One endpoint, one payload.** `GET /agents/:id/stats` returns every widget's data. The existing `AgentStats`
   contract has no consumers and does not match the design, so it is replaced (both copies).
2. **New module `modules/agent-stats/`** in the onion shape (domain, ports, service, repository, module, routes),
   not new methods on the legacy agents service. SQL does the aggregation; the domain shapes it (rates, deltas, week
   buckets, top-N) and is unit-tested on plain data.
3. **Window: the last 30 days**, rolling, UTC, relative to a `now` the service receives (a clock port, so tests are
   deterministic). Severity by week uses the last 6 ISO weeks (Monday start, UTC), current week last.
4. **Which runs count.** Total runs = every run in the window (any status, local and CI). Average cost, duration and
   tokens use `done` runs with a non-null value. Findings, accept rate and categories use findings of reviews
   produced by the agent's runs in the window (`reviews.run_id` → `agent_runs`).
5. **Accept rate** = accepted / (accepted + dismissed). `null` (shown "—") when nothing is decided. Ring colour:
   ≥ 60 % ok, 40–59 % warn, < 40 % crit (matches the design's 78 / 64 / 41 examples).
6. **Avg cost delta** compares with the previous 30 days; `null` when that window has no costed run. A lower cost is
   good, so a decrease is green and an increase red (the design's red `-$0.01` is a mock-up error, like `$48.00`).
7. **Most-used skills** = for each skill, the share of the window's runs that have `skills_used` in their trace and
   list that skill. Top 5, keyed by skill id, named from the newest trace. Only post-M3 runs count; the card says
   "Based on N runs". No traced runs → the card shows its own empty message.
8. **Findings by category** shows counts (no currency): top 5 categories, the rest summed as "other". `Donut` gets a
   value formatter instead of the hard-wired `$` + 2 decimals.
9. **Most-pulled memory card is dropped.** Memory is never injected into prompts, so there is no data.
10. **Run history** = the agent's 20 newest runs regardless of the window: timestamp, PR (`#number`, links to
    `/repos/:repoId/pulls/:number`; "—" when the PR is gone), tokens (in + out, compact `16k`), cost, findings,
    source tag, failed runs marked, **View trace** opens `RunTraceDrawer`. `RunTraceDrawer` gets a second consumer,
    so it is promoted to `src/components/runs/`.
11. **Empty state.** An agent with no runs at all shows one empty state (title, body, from `runs.json` `stats.empty`)
    instead of six empty cards.

## Requirements

### Server: `GET /agents/:id/stats`

1. Agent loaded within the workspace; `404` otherwise.
2. Response `AgentStats` (see Contracts), computed in at most a handful of SQL queries (no per-run queries).
3. Totals: `runs_30d`, `runs_by_day` (30 points, oldest first, zero-filled), `avg_cost_usd`, `avg_cost_delta_usd`,
   `avg_duration_ms`, `accepted`, `dismissed`, `accept_rate`.
4. `severity_by_week`: 6 items `{ week_start, critical, warning, suggestion }`, zero-filled.
5. `findings_by_category`: up to 6 items `{ category, count }` (top 5 + `other`), count desc.
6. `skills`: `{ traced_runs, items: { skill_id, name, runs, share }[] }`, up to 5, share desc.
7. `recent_runs`: up to 20 items, newest first.
8. Logs nothing per request beyond the default request log.

### Client: Stats tab

- `TABS` gains `{ key: "stats", labelKey: "editor.tabs.stats", icon: "Activity" }`; `?tab=stats` deep-links.
- Row 1, four tiles: Total runs (30d) + sparkline · Avg cost / run + delta · Avg duration (seconds, 1 decimal) ·
  Accept rate + ring. Missing values show "—".
- Row 2: Most-used skills (bar rows with %) · Findings by category (donut with counts).
- Row 3: Findings by severity, stacked weekly bars w1…w6 with the Critical / Warning / Suggestion legend.
- Row 4: Run history table with View trace.
- Loading skeleton, error state with retry, empty state for an agent with no runs.
- Data through `useAgentStats(agentId)` in `lib/hooks/agents.ts`. It refetches when the tab mounts; live updates
  while a run is in progress are not required.
- All strings in `messages/en/agents.json` (or reused from `runs.json`); severity colours from the existing
  severity helpers; no runtime imports from `@devdigest/shared` (client INSIGHTS).

## Contracts (both `server/src/vendor/shared` and `client/src/vendor/shared`, `contracts/observability.ts`)

```ts
export const AgentStats = z.object({
  agent_id: z.string(),
  window_days: z.number().int(),                 // 30
  runs_30d: z.number().int(),
  runs_by_day: z.array(StatPoint),               // 30 points, label = YYYY-MM-DD
  avg_cost_usd: z.number().nullable(),
  avg_cost_delta_usd: z.number().nullable(),     // vs the previous 30 days
  avg_duration_ms: z.number().nullable(),
  accepted: z.number().int(),
  dismissed: z.number().int(),
  accept_rate: z.number().min(0).max(1).nullable(),
  severity_by_week: z.array(z.object({
    week_start: z.string(), critical: z.number().int(), warning: z.number().int(), suggestion: z.number().int(),
  })),
  findings_by_category: z.array(z.object({ category: z.string(), count: z.number().int() })),
  skills: z.object({
    traced_runs: z.number().int(),
    items: z.array(z.object({ skill_id: z.string(), name: z.string(), runs: z.number().int(), share: z.number() })),
  }),
  recent_runs: z.array(z.object({
    run_id: z.string(), ran_at: z.string(), status: z.string().nullable(), source: z.enum(['local', 'ci']),
    pr_number: z.number().int().nullable(), repo_id: z.string().nullable(),
    tokens: z.number().int().nullable(), cost_usd: z.number().nullable(), findings: z.number().int().nullable(),
  })),
});
```

`StatPoint` stays. The old `AgentStats` fields are removed (no consumers).

## API

| Method | Path | Response | Errors |
|---|---|---|---|
| GET | `/agents/:id/stats` | `AgentStats` | 404 |

`params` and `response` schemas on the route.

## Changes by module

**server** (onion-architecture skill; `pnpm lint:arch` must not grow the baseline)
- `modules/agent-stats/`: `domain.ts` (`acceptRate`, `costDelta`, `fillDays`, `weekBuckets`, `topCategories`,
  `skillShares`, `toStats`), `ports.ts` (`AgentStatsRepository`, `Clock`), `service.ts`, `repository.ts` (Drizzle,
  workspace-scoped), `module.ts`, `routes.ts`; register in `modules/index.ts`.
- No schema change, no migration. If a query needs an index (`agent_runs (agent_id, ran_at)`), add it through
  `pnpm db:generate` and say why in the PR.

**client** (frontend-ui-architecture skill)
- `app/agents/[id]/_components/AgentEditor/_components/StatsTab/` with route-owned parts (`StatTiles`,
  `SkillsUsageCard`, `CategoryCard`, `SeverityByWeekCard`, `RunHistoryTable`) and helpers (formatting, colours).
- `src/components/runs/RunTraceDrawer/` (promoted; the PR-detail page imports it from there).
- `@devdigest/ui`: `Donut` takes a `formatValue` prop (default keeps today's `$` + 2 decimals for existing callers);
  `MetricCard` takes `deltaGood: 'up' | 'down'` (default `'up'`); a `StackedBars` chart in `charts/`.
- `lib/hooks`: `useAgentStats`, key under the agents key factory.
- `messages/en/agents.json`: `stats.*` strings.

**e2e**
- `10-agent-stats.flow.json`: open the seeded Test Quality Reviewer → Stats tab → the empty state renders (the
  hermetic seed has no runs). Widgets with data are covered by client component tests and the server integration
  test.

## Tests

- **Domain** (`test/agent-stats-domain.test.ts`): accept rate with none decided → null; cost delta null without a
  previous window, sign correct; 30 zero-filled days; 6 ISO weeks with the current week last and a run on Sunday
  23:59 UTC in the right week; top-5 categories + other; skill shares over traced runs only, top 5, newest name.
- **Service** (`test/agent-stats-service.test.ts`, fakes + fixed clock): 404 for another workspace's agent;
  composition of the payload.
- **Integration** (`test/agent-stats.it.test.ts`, Testcontainers): seed an agent with runs inside and outside the
  window, done and failed, local and CI, findings accepted / dismissed / pending in several categories and
  severities, traces with and without `skills_used` → exact numbers in the response; runs of another agent and
  another workspace are not counted.
- **Client**: StatsTab renders all cards from a fixture, "—" for null values, empty state, error state; View trace
  opens the drawer; helpers (compact tokens, duration, accept-rate tone); `Donut` / `MetricCard` new props;
  `StackedBars`.
- `pnpm test`, `pnpm typecheck`, `pnpm lint:arch` (server); `pnpm test`, `pnpm typecheck` (client);
  `npm run e2e:hermetic`.

## Acceptance

P1
- [x] The agent editor has a Stats tab (`?tab=stats`).
- [x] Total runs (30d) with a daily sparkline, avg cost / run with the delta, avg duration and accept rate show real
  numbers for an agent with runs. (Dev stack, Test Quality Reviewer: 9 runs, $0.0012, 26.2s, accept rate "—" because
  no finding is decided yet; all equal to direct SQL. The cost delta is null there: no runs in the previous window.)
- [x] Run history lists the agent's recent runs with PR, tokens, cost, findings and source; View trace opens the trace.
- [x] Server tested (domain, service, integration with exact numbers); `pnpm test` and `pnpm typecheck` green.

P2
- [x] Findings by severity per week (6 weeks) and findings by category (counts, not money).
- [x] Most-used skills from run traces, with the number of runs it is based on.
- [x] Empty, loading and error states; "—" for values that cannot be computed.

P3
- [x] All strings in `messages/en`; e2e flow 10 green.

## Implementation notes (2026-11-29)

Checks: server `pnpm test` 40 files / 298 tests (integration with `DOCKER_HOST`, 0 skipped), `pnpm typecheck`,
`pnpm lint:arch` (50 known, 0 new); client `pnpm test` 37 files / 207 tests, `pnpm typecheck`; `npm run e2e:hermetic`
10/10 flows (04 covers the moved drawer). On the dev stack the endpoint's numbers match direct SQL, and the tab and
View trace were checked in a browser.

Deviations from the text above, and why:
- **Skills denominator** = runs whose trace has `prompt_assembly.skills` (every post-M3 trace has the key, `null`
  when no skill was injected), not runs with `skills_used`: the executor writes `skills_used` only when at least one
  skill was injected, so the spec's rule would leave skill-less runs out and inflate every share.
- **Costs** use the app's `formatCost` (adaptive precision: `$0.0012`, `$0.060`), so a run's cost reads the same here,
  in the trace drawer and on the PR pages; not the design's 2 decimals.
- **UI kit**: besides `Donut.formatValue`, `MetricCard.deltaGood`/`formatDelta` and the new `StackedBars`,
  `CircularScore` got optional `color` and `showValue` (its built-in colours switch at 75/50; the accept ring needs
  60/40 and sits next to the number). Existing callers are unchanged.
- **Accept-rate tone** follows the displayed (rounded) percent, so 59.6 % shows "60%" and is green.
- Each card has its own empty message (no traced runs, runs without skills, no findings in the window).
- **No index added.** With 19 runs `EXPLAIN` says nothing; at scale the candidates are `agent_runs (agent_id, ran_at)`
  and `reviews (run_id)`.
- The hook key is inline (`["agent", id, "stats"]`): `hooks/agents.ts` has no key factory.

## Out of scope

- The agent card footer from the design ("142 runs · 78% accept · $0.04 avg"): it needs the agents list response to
  carry stats; separate small change after this one.
- Most-pulled memory (decision 9), Evals and CI tabs, Agent Performance page, cross-agent comparison.
- Choosing the window (7 / 30 / 90 days), CSV export, live refresh over SSE.

## Risks

- **Little data, flat charts.** Dev data has 19 runs in 2 weeks and almost no accepted/dismissed findings, so the
  accept rate shows "—" or extreme values. Mitigation: the integration fixture covers realistic numbers; for the
  demo, accept/dismiss a few findings first.
- **Skills usage only from post-M3 traces.** Older runs have no `skills_used`. Mitigation: the share is over traced
  runs and the card says how many.
- **Query cost on large `agent_runs`.** Mitigation: workspace + agent + window filters; an index on
  `(agent_id, ran_at)` only if `EXPLAIN` shows a sequential scan that matters.
- **Promoting `RunTraceDrawer`** touches the PR-detail page. Mitigation: move only, existing tests move with it, e2e
  flow 04 covers the PR detail.

Estimate: 1.5–2 days (server ~0.5–0.75 day, client ~0.75–1 day including the three UI-kit changes, tests and e2e
~0.25 day). Assumes no index or migration is needed.
