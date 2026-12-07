# How e2e works

What `scripts/e2e.sh` does under the hood, what makes the flows deterministic, and how to add a
flow without breaking that. The flow format, run commands, env knobs and coverage table are in
[`../README.md`](../README.md); this file does not repeat them.

## The hermetic stack, step by step

```mermaid
sequenceDiagram
  participant SH as scripts/e2e.sh
  participant PG as docker: devdigest-e2e-postgres (:5433)
  participant API as server (tsx, :3101)
  participant WEB as client (next dev, :3100)
  participant RUN as e2e/run.ts
  SH->>SH: export DATABASE_URL, API_PORT, WEB_PORT, NEXT_PUBLIC_API_BASE, E2E_BASE_URL
  SH->>SH: trap cleanup EXIT INT TERM
  SH->>PG: docker run --rm (no volume) + wait until healthy
  SH->>SH: install deps if missing (server and client with pnpm, reviewer-core with npm ci)
  SH->>SH: guard: DATABASE_URL must point at :5433
  SH->>PG: pnpm db:migrate, pnpm db:seed
  SH->>API: pnpm exec tsx src/server.ts &  → poll /health
  SH->>WEB: pnpm exec next dev -p 3100 &  → poll /
  SH->>RUN: cd e2e && npm test
  SH->>SH: cleanup: kill_tree web, api · free ports · docker rm -f
```

Key mechanics, with the line that does it:

- **Env is exported before anything starts.** dotenv never overrides variables that are already
  set, so the exported values beat `server/.env` without editing it. `WEB_PORT` matters too: the
  API derives its CORS origin from it. `127.0.0.1` avoids an IPv6 `::1` vs IPv4 mismatch with the
  container: `scripts/e2e.sh:40` (`export DATABASE_URL`).
- **The trap is installed before the first process starts**, so Ctrl-C or a failure still tears
  everything down: `scripts/e2e.sh:82` (`trap cleanup EXIT INT TERM`).
- **`kill_tree` walks the process tree leaves-first.** `pnpm exec tsx` and `next dev` run the real
  listener as a grandchild, so killing only the PID would leave the port bound:
  `scripts/e2e.sh:60` (`kill_tree`). As a backstop, `cleanup` also kills whatever still listens
  on the two isolated ports, never 3000/3001: `scripts/e2e.sh:74` (`for port in`).
- **Postgres is ephemeral**: `--rm`, no named volume, bound to `127.0.0.1` only, with a
  `pg_isready` health check polled for up to 60 s: `scripts/e2e.sh:87` (`docker run`).
- **reviewer-core needs its own `node_modules`** even though nothing compiles it: the API imports
  its source through the tsconfig alias and crashes with `ERR_MODULE_NOT_FOUND` without them:
  `scripts/e2e.sh:117` (`npm ci`).
- **A hard guard refuses to migrate or seed** unless `DATABASE_URL` contains `:5433/`:
  `scripts/e2e.sh:121` (`case "$DATABASE_URL"`).
- **The API runs with plain `tsx`**, not `tsx watch` (a mid-suite restart would break flows) and
  not `pnpm start` (needs a build). Each health wait gives up early if the process has died
  (`kill -0`): `scripts/e2e.sh:134` (`pnpm exec tsx src/server.ts`), `scripts/e2e.sh:140` (`kill -0`).
- **The exit code** of `npm test` is captured with `set +e` and passed through the trap:
  `scripts/e2e.sh:162` (`set +e`).

### How CI differs

`.github/workflows/e2e-web.yml` does not call this script. It has no Postgres service: it starts
the repo's compose Postgres with `docker compose up -d` and polls its health
(`.github/workflows/e2e-web.yml:56`), then runs migrate and seed, starts the API with `tsx`, and serves the client with **`pnpm build` + `pnpm start`**
(a production build), while the local script uses `next dev`: `.github/workflows/e2e-web.yml:101`
(`pnpm build`). A flow that passes locally can still fail in CI on a build-only error, and the
reverse.

## The runner in one paragraph

`run.ts` loads `specs/*.flow.json` in lexical order (`e2e/run.ts:53`, `loadFlows`), runs each step
as one `agent-browser` process with a 60 s timeout against a shared browser session, stops the flow
at the first failure and writes `test-results/<id>-fail.png` (`e2e/run.ts:63`, `runFlow`), then
always runs `agent-browser close` and exits 1 if any flow failed (`e2e/run.ts:95`, `main`).
Flows share the session, so a flow must start with its own `open`.

## The determinism contract

Assertions rest on fixed data from `server/src/db/seed.ts` and fixed UI strings. Editing either
means editing the flows.

| Flow | Asserts | Comes from |
|---|---|---|
| 01, 02, 04, 05, 08 | `/` redirects to `/repos/<id>/pulls` of the **first** repo | the seed's only repo `acme/payments-api`: `server/src/db/seed.ts:85` (`fullName`) |
| 02, 04, 05, 08 | row "Add rate limiting to public API endpoints", URL `/pulls/482` | `server/src/db/seed.ts:105` (`number: 482`) |
| 03 | "Security Reviewer" | `server/src/db/seed.ts:194` (`name`) |
| 04 | "Request changes" (label from `client/messages/en/prReview.json`, `verdict.requestChanges`) | `server/src/db/seed.ts:142` (`verdict`) |
| 04 | "2 findings" | the two finding rows: `server/src/db/seed.ts:158` and `server/src/db/seed.ts:170` (`title`) |
| 04 | "Hardcoded Stripe secret key in commit" visible without a click | `server/src/db/seed.ts:158` (`title`) plus the first accordion being open by default |
| 05 | "src/config.ts" in Files changed | `server/src/db/seed.ts:123` (`path`) |
| 06, 07 | page headings | client `messages/en/*.json` and components, not the seed |
| 08 | "4 files" counted in "Core" | the four seeded `pr_files`, all classified `core`: `server/src/db/seed.ts:120` (`prFiles`) |
| 08 | both finding titles, "Hide comments (2)" / "Show comments (2)" | the two findings of the seeded review: `server/src/db/seed.ts:150` (`findings`) |
| 08 | "FINDINGS OUTSIDE THIS DIFF", the Core explanation | `client/messages/en/shell.json` (`diffViewer.findingsOutsideDiff`), `client/messages/en/prReview.json` (`smartDiff.coreHint`) |
| 08 | while the cards are hidden, "FINDINGS OUTSIDE THIS DIFF" twice and "1 finding hidden" twice | `client/messages/en/shell.json` (`diffViewer.findingsOutsideDiff`, `diffViewer.findingsOutsideDiffHidden`); one seeded finding in each of two files: `server/src/db/seed.ts:153` and `server/src/db/seed.ts:165` (`file`) |
| 08 | buttons "Collapse all files" / "Expand all files" | `client/messages/en/prReview.json` (`smartDiff.collapseAll`, `smartDiff.expandAll`) |
| 08 | one badge "Blocker findings: 1" and one "Warning findings: 1", each showing `1` | `client/messages/en/shell.json` (`diffViewer.severityCount`); the severities of the two seeded findings: `server/src/db/seed.ts:156` and `server/src/db/seed.ts:168` (`severity`) |
| 08 | "No diff text available (binary or unfetched patch)." four times while the files are open, absent while they are collapsed | `client/messages/en/shell.json` (`diffViewer.noDiffText`); the seeded `pr_files` have no `patch` |

Two non-obvious facts behind flow 04:

- The Agent runs accordion is built from **reviews**, not runs. The seed review has no
  `agent_runs` row and no `run_id`, and the flow still passes. Adding a seeded run would not change
  what it checks. See [`../../client/docs/pr-page-data-flow.md`](../../client/docs/pr-page-data-flow.md).
- "2 findings" counts **all** findings of that review, including any you accept or dismiss.

What flow 08 additionally depends on (see
[`../../server/docs/smart-diff.md`](../../server/docs/smart-diff.md)):

- **The seeded `pr_files` have no `patch`** (`server/src/db/seed.ts:120`, `prFiles`), so both cards
  appear under "Findings outside this diff", one block per file. With a patch containing those lines
  the cards would sit under the lines, and that heading and its hidden note would be gone. The "No
  diff text available" body is also how the flow tells an open file card from a collapsed one, so a
  seeded patch breaks those steps too.
- **All seeded files have at most 200 changed lines** (`server/src/db/seed.ts:120`, `prFiles`), so
  all four start open (`client/src/components/diff-viewer/open-state.ts:15`, `opensByDefault`). A
  file with a finding that is not dismissed, here `src/config.ts` and `src/api/users.ts`, would
  start open at any size; a larger seeded file without such a finding would start collapsed and
  break the count of four.
- **Only Core has files**, so there is exactly one group button, which the flow finds by its name
  (`client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/_components/SmartGroup/SmartGroup.tsx:50`,
  `allFiles`). A seeded file in a second group would add another button.
- **The seeded review has no agent** (`server/src/db/seed.ts:136`, `review`). It is shown because
  reviews without an agent form a group of their own in the "latest review" rule.
- **No GitHub comments**, so the button counts the two findings only and starts as "Hide
  comments". The flow is written for a run without a GitHub token, where the comments route
  answers an empty list: `server/src/modules/pulls/routes.ts:322` (`serving no PR comments`).
- **CSS upper case.** `wait --text` must use the text as rendered: the heading has
  `textTransform: "uppercase"` (`client/src/components/diff-viewer/comments.ts:166`,
  `outdatedTitle`), so the flow asserts it in capitals. The "1 finding hidden" note is not upper
  case (`client/src/components/diff-viewer/OutsideFindings/OutsideFindings.tsx:28`, `cs.hint`).
- **`wait --fn`** is used where text is not enough: which group holds the count, the group button
  and open or collapsed files, the badges by `role="img"` and `aria-label`, that hidden cards are
  gone while both block titles and both hidden notes stay (counted in `innerText`), and
  `aria-pressed` on the order switch.

PR detail and Files changed work offline because `GET /pulls/:id` falls back to the stored
`pr_files` when GitHub fails: [`../../server/docs/repo-and-pr-ingestion.md`](../../server/docs/repo-and-pr-ingestion.md).

## Adding a flow: checklist

1. Name it `specs/NN-<what>.flow.json` with the next number. Lexical order is run order.
2. Start with `open {BASE}/…`. Never rely on the page a previous flow left behind.
3. Assert with `wait --url`, `wait --text`, `find role|text|label`; use `wait --fn` only for state
   those cannot express (absence, attributes, text inside one element). Never `chat`.
4. Use only strings that already exist in the seed or in `messages/en/*.json`. If you need new
   data, add it to `server/src/db/seed.ts` (idempotent) and add a row to the table above.
5. Do not click anything that starts a review, posts a comment or saves a key: those call an LLM
   or GitHub.
6. After `open` on a data page, add `wait --load networkidle` before asserting on fetched text.
7. Run `./scripts/e2e.sh` locally, then update the coverage table in `../README.md`.

## Pitfalls

- The hermetic stack isolates the **database and ports, not secrets**. The API still reads
  `~/.devdigest/secrets.json`. With a real `GITHUB_TOKEN` there, PR list and detail calls try GitHub
  for `acme/payments-api`, fail, and fall back to the seed. Flows still pass, but more slowly.
- A model key in that file (or in the environment) makes opening PR #482 a **paid** intent call.
  To run without keys, as CI intends, use a `HOME` with no `.devdigest/secrets.json` and keep keys
  out of the environment and `server/.env`.
- `docker compose down -v` is never the way to get a clean DB for e2e; this script is.
