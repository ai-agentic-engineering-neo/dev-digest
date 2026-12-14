# Spec: Multi-Agent Review
Spec ID: SPEC-2026-12-14-multi-agent-review
Status: approved
Supersedes: None
Modules: client, server

## Problem and user
A reviewer on a PR wants several specialised agents (Security, Performance, Junior Mentor, …) to
review the same PR and compare what they found. Three problems block this today:
- Agents often find the same bug independently. Without grouping, the reviewer reads three identical
  findings and stops trusting the tool.
- Attribution ("which agent found it") is needed later by Export to CI and by per-agent statistics, so
  grouping must never lose the original findings or their authors.
- Running several agents takes minutes. Without live per-agent status the user sits in front of a
  frozen screen.

The user picks agents in a "Pick agents to run" picker on the PR page or on a new Multi-Agent Review →
Configure run page. They then watch every agent's status live on a results page with two modes
(Columns and Tabs + detail) and a "Where agents disagree" block.

Design: [2026-12-14-multi-agent-review.design.md](2026-12-14-multi-agent-review.design.md) (transcription
of 6 screens: Configure run filled and empty, results in Columns and Tabs mode, PR page with the agent
picker).

Code reality this spec builds on:
- `POST /pulls/:id/review` (`modules/reviews/routes.ts`) accepts only `{agentId}` or `{all:true}`
  (`RunRequest` in `vendor/shared/contracts/platform.ts`, identical in both copies today). It creates
  one `agent_runs` row per agent up front, returns `runs[]` with `reused` for agents already running on
  the PR, and runs the rest in the background. The route is rate-limited to 10/min.
- `ReviewRunExecutor.executeRuns` (`modules/reviews/run-executor.ts`) loads the diff once and derives
  intent once, then runs agents **one after another** (`for … await`). A failure of one agent is caught
  and does not stop the others. A diff-load failure fails every queued run.
- `multi_agent_runs (id, workspace_id, pr_id, ran_at)` exists and is empty. `agent_runs` has no link to
  it.
- `contracts/observability.ts` (both copies) already defines `MultiAgentRun`, `AgentColumn`
  (`status: done|failed|running`), `Conflict` and `ConflictTake` (`verdict: Severity | 'ignored'`). No
  route or page uses them. `client/messages/en/runs.json` already has `conflicts.*` and `page.*`
  strings (including "fan-out via p-queue").
- No finding-grouping heuristic exists in code. `modules/eval/scoring.ts` matches only by normalized
  file plus inclusive line overlap.
- `reviewer-core` `reviewPullRequest` returns `dropped: { finding, reason }[]`. The server persists
  only the summary string (`stats.grounding`, e.g. "3/4 passed") and the log lines
  `grounding dropped "<title>": <reason>`.
- Finding actions: `accept` and `dismiss` work. `learn` and `reply` exist in `FindingActionKind` but
  the server answers 400 `invalid_action`; Memory is not built. "Turn into eval case"
  (`FindingCard/_components/EvalCaseAction`) is enabled only after accept or dismiss.
- Reused UI: `LiveLogStream` (`@devdigest/ui`), `RunTraceDrawer`, `useRunEvents` (SSE with a replay
  buffer), `run_traces`. `RunReviewDropdown` offers "Run all" or one agent, and lists only enabled
  agents (a disabled one is a 409).
- The sidebar (`client/src/vendor/ui/nav.ts`) has no GLOBAL group and no Multi-Agent Review item;
  `activeKeyFor` already maps `/multi-agent` paths to `multi-agent`.
- MCP `startReview` sends `{agentId}` and must keep working.

## Goals / Non-goals
Goals:
- Replace `RunReviewDropdown` on the PR page with a multi-select "Pick agents to run" picker.
- Add the Multi-Agent Review page: Configure run (PR, agents, estimates) and results (Columns, Tabs +
  detail, Where agents disagree).
- Group every picker or Configure-run start under one `multi_agent_runs` row.
- Run the agents of a request truly in parallel (at most 4 at once), reusing the existing executor:
  diff and intent once per request, failure isolation per agent.
- Group similar findings deterministically on read, keeping every original and its author, on the
  results page and on the PR Findings tab.
- Make the run trace explain tokens, cost and every grounding-gate decision.

Non-goals:
- No changes to the Compose review drawer, `ci/`, `agent-runner/`, `reviewer-core` or `mcp/`.
- No new MCP tool; legacy `{agentId}` and `{all}` requests keep their current behaviour and create no
  group.
- No "Learn" behaviour (Memory) and no "Reply to author".
- No LLM call for grouping or for "did not flag" reasons.
- No sidebar items other than "Multi-Agent Review" (Memory, Agent Performance, CI Runs are out of scope).
- No git worktrees.

## User stories
- US-1: As a reviewer on a PR page, I tick the agents I want and start them in one click, so I do not
  start them one by one.
- US-2: As a reviewer, I pick a PR and agents on Configure run and see estimated time and cost before I
  spend money.
- US-3: As a reviewer, I watch each agent's status change live and can cancel one agent without
  stopping the others.
- US-4: As a reviewer, I see one card for a bug that three agents found, with the three authors, and
  can still open each original.
- US-5: As a reviewer, I see for one code location what every agent concluded, including "did not
  flag", and can filter to conflicts only.
- US-6: As a reviewer, I open an agent's trace and see tokens, cost and why the grounding gate kept or
  dropped each finding.
- US-7: As a future Export to CI / statistics consumer, I can read for every finding which agent and
  run produced it, even when it is grouped.

## Acceptance criteria (EARS)

### PR page picker
- AC-01: `КОЛИ` the user opens the "Run Review" control on the PR page, the system (shall) show a
  "PICK AGENTS TO RUN" picker that lists every enabled agent with a checkbox and its estimated duration,
  and no disabled agent.
- AC-02: `КОЛИ` the picker opens and no previous selection is stored in this browser, the system
  (shall) check every enabled agent; `КОЛИ` a previous selection is stored, the system (shall) check
  exactly the stored agents that are still enabled.
- AC-03: `КОЛИ` the user clicks "Clear", the system (shall) uncheck every agent.
- AC-04: The system (shall) label the picker's run button "Run multi-agent review (N)", where N is the
  number of checked agents.
- AC-05: `ПОКИ` no agent is checked, the system (shall) keep the picker's run button disabled.
- AC-06: `КОЛИ` the user clicks the picker's run button, the system (shall) start a review for exactly
  the checked agents, store that selection, and navigate to the results page of the new multi-agent
  run (also when N = 1).
- AC-07: `ЯКЩО` no agent is enabled, `ТОДІ` the system (shall) show the "no enabled agents" item that
  links to the Agents page and no run button.
- AC-08: `ДЕ` the PR is merged or closed, the system (shall) show the existing merged warning row in
  the picker and still allow the run.
- AC-09: The system (shall) show a "Configure agents..." link in the picker that opens the Agents page.
- AC-10: The system (shall) leave the "Compose review" control and drawer unchanged.

### Configure run
- AC-11: The system (shall) show a "Multi-Agent Review" sidebar item that opens the Configure run page
  and is highlighted on every Multi-Agent Review page.
- AC-12: `КОЛИ` the user opens the Pull request dropdown, the system (shall) list the pull requests of
  the active repository.
- AC-13: `ПОКИ` no pull request is selected, the system (shall) show the "Pick a pull request first"
  placeholder instead of the agent list and keep the run button disabled.
- AC-14: `КОЛИ` a pull request is selected, the system (shall) show one card per enabled agent with its
  name, its `agents.description`, its estimated duration and cost, and a checkbox, with every card
  checked.
- AC-15: `КОЛИ` the user clicks "Select all", the system (shall) check every agent card.
- AC-16: The system (shall) compute an agent's estimate as the median duration and the median cost of
  that agent's last 10 runs with status `done` (costs that are null are ignored for the cost median).
- AC-17: `ЯКЩО` an agent has no `done` run, `ТОДІ` the system (shall) show "no estimate yet" on its card
  instead of a time and cost.
- AC-18: The system (shall) show next to the run button an estimate whose time is the largest estimate
  among the checked agents and whose cost is the sum of their cost estimates, followed by "parallel".
- AC-19: `ЯКЩО` some checked agents have no estimate, `ТОДІ` the system (shall) compute the summary from
  the others and mark it as partial; `ЯКЩО` none has an estimate, `ТОДІ` the system (shall) show "no
  estimate yet".
- AC-20: The system (shall) label the run button "Run multi-agent review (N)" with N = checked agents.
- AC-21: `ПОКИ` zero agents are checked, the system (shall) disable the run button and show why.
- AC-22: `КОЛИ` the user clicks the run button, the system (shall) start a review for exactly the
  checked agents on the selected PR and navigate to the results page of the new multi-agent run.
- AC-23: `ЯКЩО` the workspace has no enabled agent, `ТОДІ` the system (shall) show the "Enable agents
  to run reviews" empty state with a link to the Agents page.
- AC-24: `КОЛИ` the user clicks "Configure run" on a results page, the system (shall) open Configure
  run with that run's PR selected and that run's agents checked (agents that are no longer enabled are
  left out).
- AC-25: `ЯКЩО` loading the PR list, the agent list or the estimates fails, `ТОДІ` the system (shall)
  show an error state with a retry action and keep the run button disabled.

### Starting a multi-agent run (API)
- AC-26: `КОЛИ` `POST /pulls/:id/review` receives `agentIds`, the system (shall) create one multi-agent
  run for the PR, one agent run per distinct agent linked to it, and return the multi-agent run id with
  one `runs[]` entry per agent.
- AC-27: `КОЛИ` `POST /pulls/:id/review` receives `{agentId}` or `{all:true}`, the system (shall)
  behave as before and return no multi-agent run id (null).
- AC-28: `ЯКЩО` `agentIds` is empty, has more than 10 distinct ids, or is sent together with `agentId`
  or `all`, `ТОДІ` the system (shall) answer 422 and start nothing.
- AC-29: `ЯКЩО` an id in `agentIds` is not an agent of the workspace, `ТОДІ` the system (shall) answer
  404 and start nothing.
- AC-30: `ЯКЩО` an agent in `agentIds` is disabled, `ТОДІ` the system (shall) answer 409
  `agent_disabled` and start nothing.
- AC-31: The system (shall) treat repeated ids in `agentIds` as one agent.
- AC-32: `ЯКЩО` the PR does not exist in the workspace, `ТОДІ` the system (shall) answer 404 and create
  no multi-agent run.
- AC-33: `ЯКЩО` a selected agent is already running on the PR, `ТОДІ` the system (shall) link that
  existing run to the new multi-agent run, mark its entry `reused: true` and not start a second run
  for it.
- AC-34: The system (shall) load the PR diff and derive the PR intent at most once per start request,
  whatever the number of agents.
- AC-35: The system (shall) run the agents of one start request concurrently, with at most 4 agents
  executing at the same time; the others wait in a queued state. This applies to legacy `{all:true}`
  requests too.
- AC-36: `ЯКЩО` one agent fails or is cancelled, `ТОДІ` the system (shall) let every other agent of the
  same request continue to its own end state.
- AC-37: `ЯКЩО` the shared diff load fails, `ТОДІ` the system (shall) mark every agent run of the
  request failed with the same error message and persist a trace for each.
- AC-38: `КОЛИ` `POST /runs/:id/cancel` is called for one agent run of a multi-agent run, the system
  (shall) cancel only that run, including when it is still queued.
- AC-39: The system (shall) derive a multi-agent run's status from its agent runs: `running` while any
  is queued or running, `done` when all are done, `partial` when all ended and some but not all are
  done, `failed` when all failed, `cancelled` when all ended and none is done and at least one was
  cancelled.
- AC-40: `ЯКЩО` the server restarts while agent runs of a multi-agent run are in flight, `ТОДІ` the
  system (shall) report those runs as failed after boot and the multi-agent run (shall) not stay
  `running`.

### Results page
- AC-41: `КОЛИ` `GET /multi-agent-runs/:id` is called, the system (shall) return the multi-agent run
  with the PR number and title, its status, one column per agent in selection order, the finding
  groups, the disagreement locations, the total duration (from the run start to the last agent's end,
  or to now while running) and the total cost (sum of known agent costs; null when none is known).
- AC-42: `ЯКЩО` the multi-agent run id is unknown or belongs to another workspace, `ТОДІ` the system
  (shall) answer 404.
- AC-43: `КОЛИ` `GET /pulls/:id/multi-agent-runs` is called, the system (shall) list the PR's
  multi-agent runs newest first, each with id, start time, status and agent count.
- AC-44: The system (shall) show in the results header the PR number and title, "N selected agents ·
  parallel", the total duration and the total cost, and never the word "worktrees".
- AC-45: The system (shall) offer a Columns / Tabs toggle, remember the last chosen mode in this
  browser, and open in that mode.
- AC-46: `ПОКИ` Columns mode is active, the system (shall) show one column per agent with name,
  status, duration, cost, score, its finding cards (severity, title, `file:line`), its findings count
  and a "View trace" link.
- AC-47: `ЯКЩО` there are more than 4 agent columns, `ТОДІ` the system (shall) keep every column at its
  normal width and let the column area scroll horizontally.
- AC-48: `ПОКИ` an agent run is queued or running, the system (shall) show in its column and tab its
  status, the elapsed time, the last Live Log line and a Cancel action, updated from the run's event
  stream without a page reload.
- AC-49: `КОЛИ` an agent run reaches `done`, the system (shall) show its score, cost, duration and
  findings in its column and tab without a page reload.
- AC-50: `ЯКЩО` an agent run fails, `ТОДІ` the system (shall) show the status "failed", the stored error
  text and "View trace" in its column and tab, while the other columns keep updating.
- AC-51: `ЯКЩО` an agent run is cancelled, `ТОДІ` the system (shall) show the status "cancelled" and
  "View trace" in its column and tab.
- AC-52: `ЯКЩО` the event stream of a running agent disconnects, `ТОДІ` the system (shall) re-read the
  run's status from the API on reconnect and show its current state, including an end state reached
  while disconnected.
- AC-53: `КОЛИ` the user clicks "View trace", the system (shall) open the existing run trace drawer for
  that agent run, with the Live log while it runs and the trace when it has ended.
- AC-54: `ПОКИ` Tabs mode is active, the system (shall) show one tab per agent with its score, an agent
  summary card (score, summary, View trace, duration, cost) and the agent's findings as expandable
  cards.
- AC-55: `КОЛИ` the user expands a finding in Tabs mode, the system (shall) show its severity, title,
  category, `file:line`, confidence as a percentage, rationale, suggested fix (when present) and the
  actions Accept, Dismiss, Learn and Turn into eval case.
- AC-56: The system (shall) render "Learn" disabled with an explanation that learning to memory is not
  available yet, and (shall) not render "Reply to author".
- AC-57: `КОЛИ` the user accepts or dismisses a finding, the system (shall) change only that original
  finding, not the other findings of its group.
- AC-58: The system (shall) apply the existing "Turn into eval case" rules to findings on the results
  page (enabled only after the finding was accepted or dismissed).
- AC-59: `ЯКЩО` an agent was deleted after the run, `ТОДІ` the system (shall) still show its column with
  the agent name recorded for the run.
- AC-60: `ДЕ` the PR's repository was not indexed when the run started, the system (shall) show a
  "diff-only (repo not indexed)" badge in the results header.
- AC-61: The system (shall) let the user switch from the results page to any earlier multi-agent run of
  the same PR.
- AC-62: `ЯКЩО` loading the results fails, `ТОДІ` the system (shall) show an error state with a retry
  action.

### Finding grouping
- AC-63: The system (shall) treat two findings as similar when they come from different agent runs,
  their normalized file paths are equal (leading `./` removed, `\` replaced by `/`), their inclusive
  line ranges overlap, and either their categories are equal or the Jaccard similarity of their
  lower-cased title word sets is at least 0.5.
- AC-64: The system (shall) form groups as the connected sets of similar findings, so that the same
  findings always produce the same groups regardless of their order.
- AC-65: The system (shall) choose a group's representative by highest severity, then highest
  confidence, then the earliest agent in selection order.
- AC-66: The system (shall) keep every original finding of a group unchanged and expose, for each, its
  finding id, agent id, agent name, run id, severity, confidence, title, rationale and suggestion.
- AC-67: The system (shall) compute groups when results are read, without storing them and without any
  LLM or network call.
- AC-68: `ЯКЩО` a finding's title has no words, `ТОДІ` the system (shall) decide its similarity by the
  file, line and category rule only.
- AC-69: `КОЛИ` a finding on the results page belongs to a group with other authors, the system (shall)
  show an "also found by: <agent names>" chip on it.
- AC-70: The system (shall) show in the results header the number of duplicate findings that were
  grouped.
- AC-71: `КОЛИ` the PR page Findings tab shows findings that form a group, the system (shall) show the
  group as one card with the representative's title, severity and `file:line` and one chip per author.
- AC-72: `КОЛИ` the user expands a group card on the PR Findings tab, the system (shall) show every
  original finding with its author and its own actions and accepted / dismissed state.
- AC-73: The system (shall) show a finding that has no similar finding as a normal single card on the
  PR Findings tab.

### Where agents disagree
- AC-74: The system (shall) treat each finding group, and each finding not in a group, as one location
  with its `file:line` and the representative's title.
- AC-75: The system (shall) show for each location one take per agent of this multi-agent run, and no
  take for an agent outside it.
- AC-76: The system (shall) show a take as the agent's severity and its finding title when the agent
  flagged the location, "did not flag" when its run is done and it did not flag it, "did not run" when
  its run failed or was cancelled, and "pending" while its run is queued or running.
- AC-77: The system (shall) show no reason text under "did not flag".
- AC-78: The system (shall) mark a location as a conflict when at least one done agent flagged it and
  at least one done agent did not, or when the agents that flagged it gave different severities.
- AC-79: `КОЛИ` "Show only conflicts" is on, the system (shall) show only conflict locations; `КОЛИ` it
  is off, the system (shall) show every location.
- AC-80: `ЯКЩО` "Show only conflicts" is on and there is no conflict, `ТОДІ` the system (shall) show
  "No conflicts — the agents agree on every flagged location."
- AC-81: `ЯКЩО` the multi-agent run has only one agent, `ТОДІ` the system (shall) not show the "Where
  agents disagree" block.

### Run trace
- AC-82: The system (shall) show in each agent run's trace its tokens in, tokens out and cost (or
  "n/a" when the cost is unknown).
- AC-83: The system (shall) show in each completed run's trace a "Grounding gate" section that lists
  every finding the model proposed with "kept" or "dropped" and, for each dropped finding, the gate's
  reason.
- AC-84: The system (shall) make the kept and dropped counts of the "Grounding gate" section equal to
  the run's grounding summary.
- AC-85: `ЯКЩО` a run failed or was cancelled before the gate ran, `ТОДІ` the system (shall) show in the
  "Grounding gate" section that the gate was not reached.
- AC-86: `ЯКЩО` a trace was stored before this feature and has no gate decisions, `ТОДІ` the system
  (shall) still open the trace and show "not recorded" in the "Grounding gate" section.

### Untrusted content
- AC-87: The system (shall) render model-written text (finding titles, rationales, suggested fixes,
  summaries, error texts, gate reasons) and PR titles as text or through the existing Markdown renderer
  without raw HTML.
- AC-88: The system (shall) show the "also found by" names and agent names only from the workspace's
  agent records and run records, never from model output.

## Edge cases
| Edge case | AC |
|---|---|
| Run button on Configure run with no PR selected (enabled in mock 40) | AC-13 |
| Zero agents checked | AC-05, AC-21 |
| No enabled agents in the workspace | AC-07, AC-23 |
| Stored picker selection contains an agent that is now disabled or deleted | AC-02 |
| Merged or closed PR | AC-08 |
| Agent without any finished run (no estimate) | AC-17, AC-19 |
| Run of one agent from the picker | AC-06, AC-81 |
| Legacy `{agentId}` / `{all}` from MCP | AC-27, AC-35 |
| Empty, oversized or mixed request body | AC-28 |
| Unknown or foreign agent id | AC-29 |
| Disabled agent in the selection | AC-30 |
| Duplicate ids | AC-31 |
| Unknown PR | AC-32 |
| Agent already running on the PR | AC-33 |
| More than 4 agents selected (concurrency cap) | AC-35, AC-48 |
| One agent fails (missing provider key, timeout, quota) | AC-36, AC-50 |
| Diff load fails for everyone | AC-37 |
| Cancel one agent, also while queued | AC-38, AC-51 |
| Server restart mid-run (stale runs reaped on boot) | AC-40 |
| All agents fail / mixed end states | AC-39 |
| SSE drop or page reload during a run | AC-52 |
| Unknown or foreign multi-agent run id | AC-42 |
| More than 4 columns | AC-47 |
| Agent deleted after the run | AC-59 |
| Unindexed repository (silent diff-only review) | AC-60 |
| Results or configure data fail to load | AC-25, AC-62 |
| Same bug found by several agents | AC-63, AC-64, AC-69, AC-71 |
| Same agent reports two different issues on the same line (design: `ratelimit.ts:52`) | AC-63, AC-74 |
| Accept / dismiss on a grouped finding | AC-57, AC-72 |
| Finding title empty | AC-68 |
| Paths differ only by `./` or `\` | AC-63 |
| Agent not in this run appears in disagreements (design shows Architecture) | AC-75 |
| "did not flag" reason has no data source | AC-77 |
| Agent failed or still running in a disagreement row | AC-76 |
| No conflicts with the toggle on | AC-80 |
| Old traces without gate decisions | AC-86 |
| Run ended before the grounding gate | AC-85 |
| Learn and Reply to author have no backend | AC-56 |
| Model output with HTML or prompt-injection text | AC-87, AC-88 |
| Long finding titles and many findings per column | AC-46 (column scrolls vertically; titles wrap) |

## Module interactions
- client PR page picker and Configure run → `POST /pulls/:id/review` with body `{ agentIds: string[] }`
  → `ReviewService` (target resolution for a list, multi-agent run creation) → `ReviewRunExecutor`
  (concurrent execution, cap 4, shared diff and intent). Response: `ReviewRunResponse` plus
  `multi_agent_run_id: string | null`.
- Contract changes, made identically in `server/src/vendor/shared` and `client/src/vendor/shared`
  (diff both copies first): `RunRequest` gains `agentIds`; `ReviewRunResponse` gains
  `multi_agent_run_id`; `MultiAgentRun` / `AgentColumn` gain the run status, `queued` and `cancelled`
  column states, per-column `error`, finding groups with their originals and authors, and the
  disagreement locations (the existing `Conflict` / `ConflictTake` shapes are extended for "did not
  run" and "pending"); `RunTrace` gains an optional structured grounding-gate section. The old
  observability comment naming `POST /pulls/:id/multi-agent-run` no longer applies: the existing route
  is reused.
- client results page → new `GET /multi-agent-runs/:id` and `GET /pulls/:id/multi-agent-runs` → a
  multi-agent-run service under `server/src/modules/` (new files) that reads agent runs, reviews and
  findings through repositories and computes groups and disagreements on read.
- client Configure run → a new estimates read (per-agent median of the last 10 `done` runs) served by
  the same service.
- client → existing `GET /runs/:id/events` (SSE, one stream per agent run, replay first),
  `GET /runs/:id`, `GET /runs/:id/trace` (RunTraceDrawer), `POST /runs/:id/cancel`,
  `POST /findings/:id/accept|dismiss`, and the existing eval-case flow.
- client PR Findings tab → the same pure grouping rule applied to the findings it already shows (the
  rule lives in one place; the server is the source of truth for the results page).
- Data ownership: `multi_agent_runs` and the link from `agent_runs` to it belong to the reviews / multi-
  agent-run service; the schema change is generated with `pnpm db:generate` (migrations are not
  hand-written). Groups and disagreements are derived, never stored. Original findings stay in
  `findings` with their `review_id` → review → agent and run.
- `reviewer-core` is unchanged: it already returns the dropped findings with reasons; the server stores
  them in the trace. MCP, `ci/`, `agent-runner/` and the Compose review drawer are unchanged.

## Non-functional requirements
- Concurrency cap of 4 agent executions per start request; the existing 10/min rate limit on
  `POST /pulls/:id/review` stays.
- `GET /multi-agent-runs/:id` answers within 500 ms on a local machine for 10 agents with 50 findings
  each; grouping is deterministic and does no I/O beyond the database reads.
- Live status reaches the UI within 2 s of the server event while the SSE connection is open.
- Tests use the mocked LLM / GitHub / git adapters; no keys. DB-backed tests are `*.it.test.ts`.
- All user-facing strings go through next-intl (`runs`, `prReview` namespaces).
- Accessibility: checkboxes and the conflicts toggle have labels; status changes are announced through
  a polite live region; the Columns / Tabs toggle is keyboard operable.
- Agent names in the picker and on agent cards meet normal text contrast (the mock shows them too dim).

## Inputs and provenance
| Input | Source | Trust |
|---|---|---|
| Selected agent ids, PR id, multi-agent run id | client request | user input, validated by zod (422) and workspace checks (404/409) |
| Agent name, description, provider, model, enabled | `agents` table, edited by the local user | trusted local config |
| PR number, title, body, diff | GitHub via adapters, stored in `pull_requests` / `pr_files` / clone | untrusted |
| Findings (title, rationale, suggestion, category, severity, confidence, lines) | LLM output after the grounding gate | untrusted |
| Review summary, verdict, score | LLM output; score recomputed by reviewer-core | untrusted (score derived) |
| Grounding gate decisions and reasons | reviewer-core over LLM output | reasons are trusted text; dropped finding titles are untrusted |
| Run status, duration, tokens, cost, error text | `agent_runs`, written by the server; error text may contain provider messages | partly untrusted (error text) |
| Estimates | aggregates over `agent_runs` | trusted derived data |
| Picker selection and view mode memory | browser localStorage | user-controlled; ids validated against the agent list |

## Untrusted inputs
- PR title, body and diff (GitHub): rendered as text; reach the model only through the existing prompt
  assembly with `INJECTION_GUARD` (unchanged).
- All model output (titles, rationales, suggestions, summaries, dropped-finding titles): rendered
  without raw HTML (AC-87); grouping reads it only as plain text for word-set similarity, never
  executes or follows it; it never decides authorship (AC-88).
- Provider error texts shown on failed columns: rendered as text.
- localStorage values: ignored when they do not match current enabled agents (AC-02).

## Open questions
- Assumption, not confirmed by the user (Q3 default): similarity = same normalized file + overlapping
  lines + (same category OR title word Jaccard ≥ 0.5), deterministic, no LLM (AC-63–AC-68).
- Assumption, not confirmed by the user (Q4 default): "did not flag" has no reason text; only agents of
  the multi-agent run appear; failed or cancelled agents show "did not run" (AC-75–AC-77).
- Defaults accepted by the user: estimates = median of the last 10 `done` runs with "no estimate yet"
  fallback; groups and conflicts computed on read; only the "Multi-Agent Review" sidebar item; no new
  MCP tool; proposals P1–P9 (disabled Run button, live column states with Cancel, "also found by"
  chips and duplicate counter, Grounding gate trace section, diff-only badge, preselection and picker
  memory, earlier runs switcher, remembered view mode with horizontal scroll, "parallel" wording).
- How the queued state is represented (new `agent_runs.status` value vs. derived from the event
  stream) is left to the plan; AC-35, AC-38 and AC-48 fix the behaviour.
- Whether a reused run (AC-33) may belong to two multi-agent runs requires a link table instead of a
  column on `agent_runs`; the plan decides the storage, AC-33 fixes the behaviour.
- The PR Findings tab groups the findings it already displays; if that tab mixes old and current runs
  of the same agent, two runs of one agent may group together. Confirm during planning whether grouping
  there should be limited to the latest run per agent.

## Suggested edits outside scope
- `server/README.md` API map and `client/README.md` route map: add the new routes and pages once
  implemented.
- MCP could later accept `agentIds` and return the multi-agent run id (separate spec in `mcp/specs/`).
- `docs/` for the reviews module: document that `executeRuns` is concurrent with a cap of 4 after this
  feature.
