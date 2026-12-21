# Data flow

How data gets from the API to the screen and stays up to date. For the route map, see [`../README.md`](../README.md).

## The path

Component → hook in `src/lib/hooks/` → `api` in `src/lib/api.ts` → Fastify API.

Requests with a new query key use `src/domains/<domain>/` instead of `src/lib/hooks/`: component → `queries.ts` or `mutations.ts` → `service.ts` → `api`. See the `frontend-architecture` skill.

- `apiFetch` is the only place that calls `fetch`. It turns network and HTTP failures into an `ApiError` with a `status`; 0 means the API can't be reached.
- TanStack Query caches the results. Defaults in `src/lib/providers.tsx`: data counts as fresh for 30 seconds, one retry, no reload when the window gets focus.

## Main query keys

| Key | Data | Reloads by itself |
|---|---|---|
| `["pulls", repoId]` | PR list | every 60 seconds, and on window focus if older than 30 seconds |
| `["pull", prId]` | PR details | no |
| `["reviews", prId]` | reviews with their findings | no |
| `["pr-runs", prId]` | all runs, for the Timeline | every 4 seconds while one of them is active |
| `["pr-active-runs", prId]` | active runs only | every 4 seconds while there are any |
| `["run-trace", runId]` | one run's trace | no |
| `["repo-intel-state", repoId]` | index status | every 1.5 seconds, if the caller asks for it |
| `["skills"]` | skill list, with agent counts | no |
| `["skill", skillId]` | one skill | no |
| `["agent-skills", agentId]` | an agent's skills, in prompt order | no |

## What an action refreshes

| Action | Refreshed keys |
|---|---|
| Start a review | `pr-active-runs`, `reviews` |
| All active runs end | `pr-active-runs`, `pr-runs`, `reviews` |
| Accept or dismiss a finding | `reviews` |
| Delete a run | `pr-runs`, `reviews` |
| Delete a review | `reviews` |
| Refresh a repo | `repos`, `pulls` |
| Create a skill | `skills` |
| Update or delete a skill | `skills`, every `agent-skills`, `agents`; `skill` is set from the response, or removed on delete |
| Save an agent's skills | `agent-skills` (set from the response), `agents`, `skills` |

None of the review actions refresh `pulls`. After a review, the PR list can show old values until its next reload.

## Live log

1. `usePrActiveRuns` finds the active runs. They come from the server, so the live log survives a page reload.
2. `useRunEvents` opens one `EventSource` per run on `/runs/:id/events`.
3. When all streams are closed, `RunStatus` calls `onDone`, and the page refreshes the runs and reviews.

## Errors

- A failed action always shows a toast.
- A failed load shows a toast only if the API can't be reached or returns a 5xx error. Other errors, such as 404, are left to the component.
- Errors inside a review run arrive through the live log and also show a toast.

## State in the URL

| Page | Parameter | Meaning |
|---|---|---|
| PR list | `?status` | filter; `needs_review` by default |
| PR details | `?tab` | `overview` (default), `findings` (labelled "Agent runs") or `diff` (labelled "Files changed") |
| PR details | `?trace` | id of the run whose trace is open |
| Agent editor | `?tab` | editor tab; `config` by default, or `skills` |
| Skill editor | `?tab` | `config` (default) or `preview` |
