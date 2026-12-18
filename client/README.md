# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Skills, Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff · findings)"]

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills · context)"]
  SKILLS["/skills"] --> SKILL["/skills/:id<br/>config · preview · stats · versions · context"]
  CTX["/repos/:repoId/context<br/>project documents"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /pulls/:id/smart-diff · /reviews · /pulls/:id/comments<br/>POST /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  AGENTS -->|"/agents · /agents/:id · /agents/:id/skills"| API
  SKILLS -->|"GET/POST /skills · GET/PUT/DELETE /skills/:id"| API
  SKILL -->|"/skills/:id/agents · /stats · /versions · /versions/:v/restore"| API
  SETTINGS -->|"/settings · /providers"| API
  CTX -->|"GET /repos/:id/context · GET|PUT /context/file · /context/usage"| API
  AGENT -->|"GET|PUT /agents/:id/context"| API
  SKILL -->|"GET|PUT /skills/:id/context"| API
```

**Project Context (F002).** Hooks live in `src/lib/hooks/context.ts` (plus `useContextFiles` in
`core.ts`).

- `/repos/:repoId/context` (`src/app/repos/[repoId]/context/_components/ProjectContextView/`) is a
  viewer and editor: a tree of the repo's `specs` / `docs` / `insights` markdown files (type tag, token
  count), a sanitized markdown preview (raw HTML stripped) and a "used by N agents, M skills" line.
  Refresh re-fetches; a repo that is not cloned (`409 repo_not_cloned`) shows a re-sync button.
- **Editing a document.** A `Preview | Edit` toggle (`_components/ModeToggle/`) switches the right pane
  to a plain-text editor (`_components/DocumentEditor/`, state in `useDocumentEditor.ts`). Edit is
  unavailable when the document has no `content` / `content_hash` (too large or unreadable). The
  editor shows a notice that the save goes only to the local clone (not committed; Resync replaces
  it), a byte counter against the 64 KiB cap, and **Save** / **Cancel**. **Ctrl/Cmd+S** in the
  textarea saves. Save is enabled only when the draft is dirty, within the cap and not pending; it
  sends `expected_hash` from the loaded document via `useSaveContextDocument` (`hooks/context.ts`),
  which on success writes the returned `SpecFile` into the document cache and invalidates the file
  list, usage and all agent / skill attachment queries; errors are shown inline (`meta.inlineError`).
  A `409 context_doc_conflict` shows a banner with **Reload latest** (confirms, drops the draft,
  refetches) and **Copy my text**; other known codes map to dedicated messages
  (`saveErrorKey`). A dirty draft is guarded by a `window.confirm` discard prompt on selecting
  another document or Refresh, and by a `beforeunload` handler; an "unsaved" badge marks it.
- **Context tab** on the agent editor (`AgentEditor/_components/ContextTab/`) and on the skill
  detail (`SkillDetail/_components/ContextTab/`) share `src/components/context-doc-list`:
  filterable list, attach/detach, reorder (move buttons and drag-and-drop), excerpt toggle, per-item
  token counts and a total, a "skipped" reason for unreadable documents, and "via skill" origin
  labels for documents an agent inherits. Attachments are scoped to the active repo; changes are
  saved with an optimistic `PUT`. The skill tab also shows how the documents are serialized into
  the prompt.
- **Run trace drawer:** `RunTraceDrawer/_components/ProjectContextBlock/` renders the run's
  `project_context` snapshot as an "untrusted" prompt block (copy, full-screen view, skipped
  documents listed with their reason); stored text is shown as plain text only.

The **Files changed** tab (`src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`)
has two orders behind one toggle: **Smart** (opt-in; files grouped core → tests →
wiring → docs → boilerplate, with Core, Tests and Wiring open and Docs and Boilerplate
collapsed) and **Original** (the flat API order, the default). Smart order and inline findings are
shown only when `smartDiff.head_sha` equals `pr.head_sha`; on a mismatch the client
refetches once, then falls back to Original order with a notice. Finding state comes
from `usePrReviews` only, never from `finding_lines`. The shared `src/components/diff-viewer`
renders the inline annotations, and, in Smart order, a "Show findings (N)" / "Hide findings (N)" toggle reveals or hides the findings (hidden by default). A token line ("N new tokens · built on M from last review") shows what the cached reviews cost; N stays 0 when only the order changes and grows when a new review run lands.

The **Overview** tab shows the Intent card next to the **Blast radius** card
(`.../OverviewTab/_components/BlastRadiusCard/`, data via `useBlastRadius` →
`GET /repos/:id/pulls/:number/blast-radius`): the symbols in the PR's changed files, their callers
(GitHub links pinned to the INDEX sha + line, since callers were read from that snapshot, not the PR head),
affected endpoint/cron chips, a Tree view and an own-SVG Graph view (opens as a full-screen dialog, Esc/× closes; Re-index is also offered when nothing was found, and a review run refreshes the index in parallel) (callers → symbol → endpoints; responsive,
with a text alternative). An incomplete index shows a reason-specific warning, never "no callers"; "Re-index"
is a manual button (`useReindexRepoIntel`), never automatic.

**PR Risk Brief.** The Overview tab shows the brief card (`.../OverviewTab/_components/PrBriefCard/`;
hooks in `src/lib/hooks/brief.ts`): `usePrBrief` → `GET /pulls/:id/brief`, polled every 2 s while the latest
generation is `queued` / `running`; `useGeneratePrBrief` → `POST /pulls/:id/brief` (202 seeds a queued state,
then refetches). The card shows its own error state for GET failures and toasts 429 / 503 itself. Risk and
focus items link to the Files changed tab with a deep link (`BriefRef`):

```mermaid
flowchart LR
  card["Overview: PrBriefCard"] -->|"?tab=diff&file=&line=&sha="| diff["DiffTab: useBriefDeepLink"]
  diff --> check{"file in diff?<br/>sha = PR head = diff head?"}
  check -->|yes| open["open file, scroll, mark line"]
  check -->|no| notice["notice: fileNotInDiff / lineStale / lineNotShown"]
```

`?tab=diff&file=<path>&line=<n>&sha=<head sha>` is untrusted input, parsed by `parseBriefDeepLink`
(`DiffTab/helpers.ts`): `file` must be one of the PR's files (else a "file not in diff" notice); `line` is
honoured only when `sha` is a valid sha equal to both `pr.head_sha` and the loaded smart-diff `head_sha`,
otherwise the file opens without the line and a "line stale" notice is shown. If the line is not rendered,
a "line not shown" notice appears. In Smart order the file's group is opened first.

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts: `g p` pull requests, `g s` skills, `g a` agents). The
agent editor and the Skills page share the master-detail shell in
`src/components/list-detail`. Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
