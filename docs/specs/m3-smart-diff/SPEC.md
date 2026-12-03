# M3 · Smart Diff — specification

Roadmap: **M3 — Intent layer · Smart Diff** (root `README.md` §Roadmap); this spec
covers Smart Diff (Files changed tab).
Packages: `server` (new module `modules/smart-diff/`, revision columns and
`PullsService.get()` write path), `client` (Files changed tab in
`DiffTab/`, shared `components/diff-viewer` slots), `reviewer-core`
(pure classifier `src/smart-diff/`). Contracts: `SmartDiff` in `@devdigest/shared`
(both copies: `server/src/vendor/shared` and `client/src/vendor/shared`).

Delivered in stages: stage 0 `1d37e66` (contracts, revision columns), stage 1
`6850624` (backend endpoint, diff-viewer slots), stage 2 `733ab97` (Smart Diff UI),
stage 3 `3b50bad` (verification findings fixed), stage 4 (docs, this file).

## 1. Problem

The Files changed tab lists a PR's files in API order. A reviewer has to scan
tests, lockfiles and generated code next to the core logic, and the inline
findings from the latest review have no place on the diff. Two gaps block a
reliable fix:

| Gap | Where it was | Effect |
|---|---|---|
| No role for a file | nothing classified paths | no grouping, no order |
| No revision proof | `pr_files` not tied to a SHA | findings or files can belong to an older head |

## 2. Goal

1. **Smart order** (opt-in) on the Files changed tab: files grouped by role.
   **Original order** (default) keeps the flat API order.
2. Inline findings of the latest review on the diff line they point to
   (`start_line`), with Accept / Dismiss from the existing finding actions.
3. Show inline findings only when the diff and the PR head are the same
   revision. Otherwise fall back to Original order with a notice.

### Non-goals

- Large-PR banner and split suggestions content (the field is present, always empty).
- Ranking, pseudocode summary, extra LLM calls, prompt filtering.
- Persisting the toggle state.
- Changes to Agent runs or the Findings tab.

## 3. Behaviour

### 3.1 Classification (`reviewer-core/src/smart-diff/`)

First match wins: boilerplate → tests → wiring → docs → core. Display order is
core → tests → wiring → docs → boilerplate.

| Role | Matches (path-only, string checks) |
|---|---|
| boilerplate | `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, dirs `dist/`, `build/`, `__snapshots__/`; `*.snap`, `*.generated.*`, `*.min.js` |
| tests | `*.test.ts(x)`, `*.it.test.ts`, `*.spec.ts`; dirs `test/`, `tests/`, `__tests__/`, `e2e/` |
| wiring | basename `index.ts` / `index.js`, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`; dirs `.github/`, `.claude/` |
| docs | `*.md`, dir `docs/`, `README*`, `CHANGELOG*`, `LICENSE` |
| core | everything else |

Pinned conflicts: `tests/__snapshots__/x.snap` → boilerplate;
`.claude/skills/security/SKILL.md` → wiring; `e2e/README.md` → tests. Paths are
normalised (forward slashes, no leading `./`) and capped at 1024 characters.

### 3.2 Revision consistency

- Migration `0014` adds nullable `reviews.head_sha` and `pull_requests.files_head_sha`.
- `PullsService.get()` writes the files and `files_head_sha` in one transaction
  (`replaceDetailAtRevision`, row lock).
- `files_head_sha` is set only when proven: the last fetched commit equals
  `head_sha`, fewer than 100 commits, and the file count is complete. Otherwise it is NULL.
- Each review is stamped with the SHA it actually diffed (git path) or with the
  read-together `files_head_sha` (fallback).

### 3.3 Endpoint

`GET /pulls/:id/smart-diff` → `SmartDiff`. Workspace-scoped: an unknown or
foreign-workspace PR returns 404. Reads persisted data only (no LLM, no GitHub call).

- `groups`: always 5 groups; files ordered by churn descending, then path ascending.
- `head_sha`: `pull_requests.files_head_sha` (nullable).
- `finding_lines` per file: distinct ascending `start_line` of open findings of the
  latest review per agent whose `head_sha` matches.
- `split_suggestion`: `{ too_big: false, total_lines, proposed_splits: [] }`.

### 3.4 Client gate

- Toggle **Smart** / **Original** (default); the user switches manually.
- Groups: Core, Tests and Wiring open; Docs and Boilerplate collapsed; an empty
  group is disabled with "0 files"; ⇕ expands or collapses all files of one group.
- Group counter and file dot count distinct files with at least one open finding.
- Inline findings: severity stripe and badge on the `start_line` row, `FindingCard`
  below it (Accept / Dismiss / ×). Unmatched findings go to "Findings without a
  matching diff line" at the end of the file.
- Smart order only, and only when there are open findings: a toggle "Show findings (N)" / "Hide findings (N)". Inline findings are hidden by default; Show reveals them. PR comments are not part of it.
- Token line under the stats: "⚡ N new tokens · built on M from last review". M = tokens (in+out) of the latest review per agent present when the tab first loaded; N = tokens of reviews that landed after that (a new agent run or a re-run on a new commit). Switching Smart / Original order never spends tokens, so N stays 0. Hidden when no review reports tokens. Computed in the client from `usePrReviews`; no new endpoint.
- Gate: smart order and inline findings only when `smartDiff.head_sha === pr.head_sha`.
  One refetch on mismatch, then Original order plus notice. A finding is inline only
  if it belongs to the latest `kind='review'` review of its agent and that review's
  `head_sha` equals the rendered revision; legacy reviews (`head_sha` NULL) never
  show inline and stay in Agent runs. Dismissed findings are hidden; accepted ones
  stay visible but are not counted as open.
- Finding state comes from `usePrReviews` only; the UI never reads `finding_lines`.
  Accept / Dismiss and a settled run update it live on any tab.
- i18n keys: `prReview.smartDiff.*`.

## 4. Data flow

```mermaid
flowchart LR
  subgraph Refresh["PR detail refresh"]
    pullsGet["PullsService.get()"] -->|"replaceDetailAtRevision<br/>one transaction, row lock"| prFiles[("pr_files +<br/>pull_requests.files_head_sha")]
  end
  subgraph Endpoint["GET /pulls/:id/smart-diff"]
    route["smart-diff routes.ts"] --> svc["SmartDiffService"]
    svc --> repo["SmartDiffRepository<br/>one SQL: pull_requests LEFT JOIN pr_files + findings CTE"]
    repo --> build["reviewer-core buildSmartDiff"]
  end
  prFiles --> repo
  build --> groups["SmartDiff<br/>groups · head_sha · finding_lines"]
  groups --> diffTab["DiffTab<br/>Smart / Original order"]
  reviews["usePrReviews<br/>open findings"] --> gate{"smartDiff.head_sha<br/>equals pr.head_sha?"}
  diffTab --> gate
  gate -->|yes| inline["inline findings on diff rows"]
  gate -->|no| fallback["one refetch, then Original order + notice"]
```

## 5. Acceptance

A1–A17: all PASS. A10 and A11 are covered by manual checks and component tests.

| Layer | Tests |
|---|---|
| reviewer-core | classifier unit tests (`test/smart-diff.test.ts`) |
| server | `smart-diff.it.test.ts`, `pulls-detail-revision.it.test.ts`, `review-head-sha.it.test.ts` |
| client | helpers, DiffTab and diff-viewer characterization tests |

## 6. Open items

- Large-PR banner and split suggestions: contract field exists, no content yet.
