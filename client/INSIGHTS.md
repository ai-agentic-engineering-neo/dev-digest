# Insights — client

Dated discoveries and decisions. Not loaded by default.
Promote an entry to `client/AGENTS.md` → Gotchas only if dropping it would make Claude err.

## 2026-11-24 — `apiFetch` sets JSON content-type only when a body is sent
A body-less POST with `content-type: application/json` makes Fastify reject it ("Body cannot be empty"). Keep that conditional header in `lib/api.ts`.

## 2026-11-24 — Cost UI: one formatter, "—" for no data
`lib/format-cost.ts` (`formatCost`) + `components/run-cost-badge` (compact/detailed) are the only places cost is formatted (PR list, run timeline, verdict banner, trace Stats). `RunSummary.cost_usd` is required-nullable in the contract, so test fixtures built as `Partial<RunSummary>` must set `cost_usd: null`. The verdict banner gets cost via `FindingsTab` → `prRuns.find(run_id === review.run_id)`; `reviews.run_id` is nullable, so old reviews just show no cost line.

## 2026-11-29 — [Decision] Severity counters count AFTER "Hide low confidence", BEFORE the severity filter
In `FindingsPanel` the counters use `applyConfidence(findings, hideLow)` and not the filtered list, so the numbers always equal what the list shows for that level and the two inactive levels do not drop to 0 while one level is selected. Filter state is one active level (click again = clear), kept per run inside the panel, not shared across runs.
Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx

## 2026-11-29 — [Mistake] Window-level j/k/a/d shortcuts fire while a button has focus
`FindingsPanel` listens on `window` and only skipped INPUT/TEXTAREA, so clicking a new focusable control (a severity counter) and then pressing `d` dismissed the focused finding. New controls inside the panel must carry `data-no-shortcuts` (handler checks `closest("[data-no-shortcuts]")`). Also reset `focusIdx` during render keyed on the filter, not in an effect, so no frame uses a stale index.
Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx, SeverityCounters.tsx

## 2026-11-29 — [Context] Counters are a custom component, not `Chip`; INFO is not filterable
`Chip` from `@devdigest/ui` colours its active state with `--accent` and restyles on hover, but the spec needs the active level in its own `SEV` colour with no hover dependence, so `SeverityCounters` styles `SEV[sv].c/.bg` itself. The Zod `Severity` contract has only CRITICAL/WARNING/SUGGESTION; `INFO` exists only in `SEV`/`SEVERITY_ORDER`, so it gets no counter.
Evidence: client/src/vendor/ui/primitives/tokens.ts:10, server/src/vendor/shared/contracts/findings.ts:11

## 2026-11-29 — [Context] `DevDigest Design (standalone).html` is a bundler file, not readable source
The JSX of the design screens sits gzip+base64 inside the `__bundler/manifest` script (UUID → `{mime, compressed, data}`). To read a screen: parse that JSON, base64-decode, gunzip, and grep the text (e.g. `function FindingsPanel`). A plain `grep` on the HTML finds nothing.
Evidence: ../DevDigest Design (standalone).html (outside the repo)
