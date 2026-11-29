# M3 — Conventions Extractor

Status: implemented on `feat/review-agent-skills` (2026-11-29), not committed. Automated checks green; the
manual run with a real model is pending (see "Implementation notes"). Built on top of the skills feature. One spec for contracts,
server, client and e2e. Builds on [M3-review-agent-skills.md](M3-review-agent-skills.md).

## Goal

A team's house rules live in the code, not in a document. The Conventions Extractor scans a repository, proposes
**conventions** (rules the code already follows), each backed by a file and a code fragment from that repo, and lets
the user turn the accepted ones into a `repo-conventions` skill that review agents use.

The model drafts; the user decides. Some candidates will be weak. The user accepts, rejects or edits each one, then
reviews the skill text before it is saved.

## Background (what already exists)

- DB: table `conventions` in `server/src/db/schema/knowledge.ts` (`workspace_id`, `repo_id`, `rule`, `evidence_path`,
  `evidence_snippet`, `confidence`, `accepted`). Nothing reads or writes it yet.
- Contract: `ConventionCandidate` in `vendor/shared/contracts/knowledge.ts` (both copies): `id`, `rule`,
  `evidence_path`, `evidence_snippet`, `confidence`, `accepted`.
- Skills: `skills.type` has `convention`, `skills.source` has `extracted`, `skills.evidence_files` exists. The skills
  module (CRUD, linking, prompt injection, trace block) is done.
- File sampling: `RepoIntel.getConventionSamples(repoId, n)` returns the top-ranked file paths without tests,
  configs and migrations. It returns `[]` when repo-intel is disabled or the repo is not indexed.
- File reading: `GitClient.readFile(repo, path)` reads from the clone and rejects paths that escape it (S6).
- Model: feature `conventions` in `FEATURE_MODELS` (default `openai` / `gpt-5.4`), overridable in
  Settings → Feature Models; `resolveFeatureModel(container, workspaceId, 'conventions')`.
- LLM: `LLMProvider.completeStructured({ schema, schemaName, maxRetries })`. `MockLLMProvider` returns a fixture
  per `schemaName` through `structuredBySchema`. `MockGitClient` serves files from `opts.files`.
- Client: strings in `messages/en/conventions.json` (title, empty state, Run extraction, Re-scan, Accept as Skill);
  `activeKeyFor()` already maps `/conventions` to the `conventions` nav key; icon `ListChecks` exists.

## Decisions

1. **Code picks the files, the model only reads them.** Input = repo config files (eslint, tsconfig, prettier) plus
   the top 12 files from `getConventionSamples()`. Selection is deterministic, testable and costs nothing, and the
   model cannot ask for arbitrary paths.
2. **One structured model call per run**, schema `ConventionExtraction`, `maxRetries: 0`. A malformed answer fails
   the run with a clear error; the user re-runs. (The `ConventionFileSelection` step hinted at in `mocks.ts` is not
   used.)
3. **Code checks every piece of evidence before anything is saved.** A candidate is kept only when its
   `evidence_path` is one of the files sent to the model **and** its snippet occurs in that file. Matching ignores
   leading/trailing whitespace on each line and blank lines. The match gives the line range. Candidates without
   evidence are dropped and counted, never stored.
4. **A candidate has three states: `pending`, `accepted`, `rejected`.** The `accepted` boolean cannot tell
   "not reviewed" from "rejected", and the UI shows both. Migration: replace the `accepted` column with `status`
   (with a CHECK constraint, see server INSIGHTS). `ConventionCandidate.accepted` stays, derived as
   `status === 'accepted'`, so existing consumers keep working.
5. **Re-scan keeps the user's decisions.** It deletes only `pending` candidates of that repo, keeps `accepted` and
   `rejected`, and skips a new candidate whose normalized rule (lowercase, whitespace collapsed) matches a kept one
   **or whose evidence overlaps a kept one's** (same file, intersecting line ranges). The rule-text check alone let
   the model re-propose an accepted rule in other words about the same lines (seen in a real run on 2026-11-29:
   "Define a custom ApiError class and apiFetch…" at `client/src/lib/api.ts:8-19`, already accepted as "Client code
   calls the API only through apiFetch…" at the same lines). Trade-off: a genuinely different rule about the same
   lines is skipped too; the user can still write it by hand.
6. **The skill is created by the conventions module, not by `POST /skills`.** `CreateSkillInput.source` allows only
   `manual` and `imported_file`; widening it would let any client claim `extracted`. The conventions endpoint
   calls the skills service through its public API with `type: convention`, `source: extracted` and
   `evidence_files` = the accepted candidates' paths.
7. **The skill draft is built on the server** (pure domain function), returned to the modal, edited there, then
   saved. Only `accepted` candidates go into it; that rule is tested.
8. **A skill from conventions is saved disabled by default.** Its text comes from untrusted repository code through
   a model, and it lands in every linked agent's prompt. The modal shows the toggle (off), like the import flow.
9. **Evidence links point to a commit, not a branch.** The run stores the clone's HEAD sha; the link is
   `https://github.com/<full_name>/blob/<sha>/<path>#L<start>-L<end>`, so it stays correct after new pushes.
   Built on the server (`evidence_url`); falls back to `default_branch` when the sha is missing.
10. **Extraction runs inside the HTTP request** (no job queue). One run takes one model call, tens of seconds;
    the client shows "Scanning…". A second run for the same repo while one is in progress gets `409`.

## Requirements

### Extraction (`POST /repos/:id/conventions/extract`)

1. Load the repo (workspace-scoped, `404` otherwise) and its HEAD sha (`GitClient.currentHead`).
2. Samples: `getConventionSamples(repoId, 12)`. Empty → `422 repo_not_indexed` ("Index the repository first").
3. Config files: for the repo root and each distinct top-level folder of the samples, try `tsconfig.json`,
   `.eslintrc`, `.eslintrc.json`, `.eslintrc.js`, `.eslintrc.cjs`, `eslint.config.js`, `eslint.config.mjs`,
   `.prettierrc`, `.prettierrc.json`, `prettier.config.js`. Missing files are skipped silently. At most 6.
4. Budget: each sample truncated to 300 lines / 12 KB, each config to 4 KB. Every file is sent with its path and
   1-based line numbers, inside a delimited data block that the prompt marks as untrusted content.
5. Model call: one `completeStructured` with the workspace's `conventions` model. Output schema
   (`ConventionExtraction`): up to 15 items of `{ rule ≤ 300 chars, category ≤ 40 chars, evidence_path,
   evidence_snippet ≤ 20 lines, confidence 0..1 }`.
6. Verify evidence (decision 3), then apply re-scan rules (decision 5), then insert the survivors with
   `status: pending`, the line range and the sha, in one transaction with the delete of old `pending` rows.
7. Response: `{ items, scanned_at, stats: { sampled_files, proposed, dropped_no_evidence, skipped_duplicates } }`.
   Log the same stats plus model, tokens and cost.

### Review

- `GET /repos/:id/conventions` → `{ items, scanned_at }`, items ordered by status (pending first) then confidence
  desc. `scanned_at` = newest `created_at`, `null` when never run.
- `PATCH /conventions/:id` with `{ status?, rule? }`. `rule` is trimmed, 1–300 chars. Editing the rule does not
  change the evidence.

### Skill from accepted conventions

- `GET /repos/:id/conventions/skill-draft` → `{ name, description, body, convention_ids }` from `accepted`
  candidates only; `422 no_accepted_conventions` when there are none.
  - name: `repo-conventions`; if taken in the workspace, `<repo name>-conventions`, then a numeric suffix.
  - description: imperative, e.g. "Flag changes that break the house conventions of acme/payments-api".
  - body: one intro line, then `## <category>` sections; each rule as a bullet with
    ``Evidence: `path:start-end` ``. Must fit `SKILL_BODY_MAX`.
- `POST /repos/:id/conventions/skill` with `{ name, description, body, enabled }` → `Skill`
  (`type: convention`, `source: extracted`, `evidence_files`). Same validation as the skill editor; name clash →
  `422`.

### UI — `/repos/[repoId]/conventions`

- Nav: "Conventions" in SKILLS LAB (`ListChecks`, shortcut `g c`), repo-scoped like Pull Requests.
- Header: "Conventions in <full_name>", "N candidates · last scan <relative time>", buttons **Re-scan** and
  **Create skill** (enabled when at least one is accepted; shows "N of M accepted").
- Empty state (never scanned): title, body and **Run extraction** from `conventions.json`.
- Running: button shows "Scanning…", list stays visible on re-scan.
- Error: inline error with the server message (`repo_not_indexed`, model failure, `409`), the list stays.
- Card: rule (editable inline: Edit → textarea → Save/Cancel), category tag, status tag (Accepted/Rejected),
  evidence block (`path:start-end` as a link to `evidence_url`, new tab, and the snippet), confidence bar with %,
  **Accept** / **Reject** buttons (clicking the active one returns the card to `pending`).
- Create skill modal: fields name, description, body (markdown), enabled toggle (off), **Cancel** / **Create skill**.
  On success: toast with a link to `/skills`.
- All strings in `messages/en/conventions.json`.

## Contracts (both `server/src/vendor/shared` and `client/src/vendor/shared`)

```ts
export const ConventionStatus = z.enum(['pending', 'accepted', 'rejected']);
export const ConventionCandidate = z.object({
  id, rule, evidence_path, evidence_snippet, confidence, accepted,   // unchanged
  status: ConventionStatus,
  category: z.string().nullable(),
  evidence_start_line: z.number().int().nullable(),
  evidence_end_line: z.number().int().nullable(),
  evidence_url: z.string().url().nullable(),
  created_at: z.string(),
});
export const ConventionList = z.object({ items: z.array(ConventionCandidate), scanned_at: z.string().nullable() });
export const ExtractConventionsResult = ConventionList.extend({ stats: z.object({ … }) });
export const UpdateConventionInput = z.object({ status: ConventionStatus.optional(), rule: … }).refine(non-empty);
export const ConventionSkillDraft = z.object({ name, description, body, convention_ids: z.array(z.string()) });
export const CreateConventionSkillInput = CreateSkillInput.pick({ name, description, body, enabled });
```

## API

| Method | Path | Body | Response | Errors |
|---|---|---|---|---|
| POST | `/repos/:id/conventions/extract` | — | `ExtractConventionsResult` | 404, 409 running, 422 not indexed, 502 model |
| GET | `/repos/:id/conventions` | — | `ConventionList` | 404 |
| PATCH | `/conventions/:id` | `UpdateConventionInput` | `ConventionCandidate` | 404, 422 |
| GET | `/repos/:id/conventions/skill-draft` | — | `ConventionSkillDraft` | 404, 422 none accepted |
| POST | `/repos/:id/conventions/skill` | `CreateConventionSkillInput` | `Skill` | 404, 422 |

Every route has `params`, `body` and `response` schemas.

## Changes by module

**server** (onion-architecture skill; `pnpm lint:arch` must not grow the baseline)
- `db/schema/knowledge.ts`: `conventions` gets `status` (CHECK), `category`, `evidence_start_line`,
  `evidence_end_line`, `head_sha`, `created_at`, `updated_at`, index `(workspace_id, repo_id)`; drop `accepted`.
  `pnpm db:generate` → new migration (the table is empty everywhere, nothing to backfill).
- `modules/conventions/`:
  - `domain.ts`: `findSnippet(file, snippet) → {start,end} | null`, `verifyCandidates`, `dedupeAgainst`,
    `buildSkillDraft`, `pickSkillName`, `evidenceUrl`, `configCandidates(samples)`, `buildExtractionPrompt`.
  - `ports.ts`: `ConventionsRepository`, `ModelResolver`, `SkillCreator`; `import type` of `GitClient`,
    `LLMProvider`, `RepoIntel`.
  - `service.ts`: `ConventionsService({ repo, git, repoIntel, llm, resolveModel, skills })`; per-repo in-flight lock.
  - `repository.ts`: Drizzle, `DbOrTx`, `transaction(fn)`, repo lookup by id within the workspace.
  - `module.ts`: wires `resolveFeatureModel(…, 'conventions')`, `container.llm`, `container.git`,
    `container.repoIntel`, and the skills service from `modules/skills/index.ts`.
  - `routes.ts`, `index.ts`; register in `modules/index.ts`.
- `modules/skills`: export a `createSkill(workspaceId, input & { source, evidence_files })` entry in `index.ts`;
  `SkillsService.create` accepts `source: 'extracted'` and `evidence_files` from internal callers only.
- `adapters/mocks.ts`: nothing new expected (`structuredBySchema`, `MockGitClient.files` cover it).

**client** (frontend-ui-architecture skill)
- `app/repos/[repoId]/conventions/page.tsx` (thin) + `_components/ConventionsView/` with `ConventionCard`,
  `EvidenceBlock`, `CreateConventionSkillModal`.
- `SkillFormFields` is reused by a second route → promote from `app/skills/_components/…` to `src/components/skills/`.
- `lib/hooks/conventions.ts`: `useConventions`, `useExtractConventions`, `useUpdateConvention` (optimistic),
  `useConventionSkillDraft`, `useCreateConventionSkill` (invalidates `skillKeys`).
- `vendor/ui/nav.ts`: Conventions item and `g c` shortcut.
- `messages/en/conventions.json`: Reject, Rejected, Edit, Save, Cancel, Create skill, N of M accepted, modal and
  error strings.
- Contract limits used by the form are mirrored locally (client INSIGHTS: no runtime imports from `@devdigest/shared`).

**e2e**
- Seed 3 `pending` conventions for `acme/payments-api`, inserted directly by the seed, so the flow needs no model.
  The seeded repo has no clone and no repo-intel index (0 rows in `file_rank`), so extraction there returns
  `422 repo_not_indexed`; that is expected.
- `09-conventions.flow.json`: open Conventions → seeded candidates and evidence paths render; empty state on a repo
  without conventions is covered by a client unit test instead.

## Tests

- **Domain** (`test/conventions-domain.test.ts`): snippet found with different indentation; not found; blank lines
  ignored; line range correct; path outside the sample set rejected; dedupe by normalized rule; draft contains
  accepted rules only, grouped by category, rejected and pending excluded; name fallback on clash; `evidenceUrl`
  with sha and with branch fallback; body within `SKILL_BODY_MAX`.
- **Service** (`test/conventions-service.test.ts`, fakes): exactly one `completeStructured` call with
  `schemaName: 'ConventionExtraction'`; ungrounded candidates never reach `repo.insert`; empty samples → 422;
  concurrent run → 409; re-scan keeps accepted and rejected; `createSkill` passes `type: convention`,
  `source: extracted`, `evidence_files`.
- **Integration** (`test/conventions.it.test.ts`, Testcontainers + `MockLLMProvider.structuredBySchema` +
  `MockGitClient.files`): extract → list → accept two, reject one → draft → create skill → link to an agent → run a
  review → trace `skills_used` contains the new skill. Run with `DOCKER_HOST` set (server INSIGHTS) and check
  `skipped = 0`.
- **Client**: `ConventionCard` (accept/reject/edit), `CreateConventionSkillModal` (prefill, edit, cancel, save),
  empty and error states, helpers.
- `pnpm test`, `pnpm typecheck`, `pnpm lint:arch` (server); `pnpm test`, `pnpm typecheck` (client);
  `npm run e2e:hermetic`.

## Acceptance

P1 (blocks the homework)
- [ ] Running the analysis shows the list of found conventions in the UI. (Extract → list is covered by the
  integration test with a mocked model, and the page renders seeded candidates in e2e flow 09. Not yet checked
  with a real model in the browser.)
- [x] Each convention can be accepted or rejected.
- [x] A skill is created from the accepted conventions; rejected ones are not in it.
- [x] The created skill can be linked to an agent and a review runs with it. (Integration test: link → review →
  trace `skills_used`. The skill is saved disabled, so the user enables it in the modal or on /skills first.)
- [ ] A PR in the fork with an implementation description and a 1–3 min demo video (video recorded by the user).

P2
- [x] Each convention has evidence from real code (file and fragment); clicking it opens the file on GitHub.
  (The stored snippet is the file's own lines, the link is pinned to the scanned sha. The link was not clicked
  against github.com in a manual run yet.)
- [x] Candidates without evidence are dropped by code, without a model call.
- [x] Files are selected by code via `getConventionSamples()`; one model call per run.
- [x] The convention text and the future skill text can be edited before saving.
- [x] The skill is saved with type `convention` and source `extracted`; the run trace shows it in the skills block.
- [x] Server tested with a mocked LLM; `pnpm test` and `pnpm typecheck` green.

P3
- [x] Re-scan does not duplicate accepted conventions.
- [x] Empty state before the first run; a clear error when it fails.
- [x] Page strings come from `client/messages/en/conventions.json`.

Demo script (from the homework): open Conventions for your repo → run → show the list → accept two, reject one →
create the skill and show that its text has the two accepted rules and not the rejected one → link it in an agent's
Skills tab → run a review on a PR → open the trace and show the skills block → one sentence on why code, not the
model, picks the files (decision 1).

## Implementation notes (2026-11-29)

Checks: server `pnpm test` 37 files / 279 tests (integration run with `DOCKER_HOST`, 0 skipped), `pnpm typecheck`,
`pnpm lint:arch` (50 known, 0 new); client `pnpm test` 33 files / 170 tests, `pnpm typecheck`;
`npm run e2e:hermetic` 9/9 flows. The dev DB is migrated (0012, 0013).

Not done yet: the demo run with a real model on `AndriiKostenko/dev-digest` (needs a cheap model chosen in
Settings → Feature Models → Conventions; the default is `gpt-5.4`), and clicking an evidence link on github.com.

Deviations from the text above, and why:
- **Output limits are applied by code, not by the JSON schema.** `ConventionExtraction` only types the fields;
  `verifyCandidates` takes the first 15, drops rules over 300 chars and snippets over 20 non-blank lines (counted in
  `dropped_no_evidence`), cuts categories to 40 chars and clamps confidence to 0..1. Strict JSON-schema mode and
  cheaper models honour `maxLength`/`maxItems` unevenly, and with `maxRetries: 0` one violation would fail the run.
- **Stored snippet = the file's own lines** for the matched range, not the model's copy. Line-number prefixes
  (`12| `) copied from the prompt are stripped before matching when every snippet line has one.
- **Error statuses**: no new error class. `repo_not_indexed` (422), `no_accepted_conventions` (422) and
  `extraction_running` (409) are `AppError` codes; `platform/errors.ts` maps code → status and the error handler
  applies it (onion-architecture: application code never picks a status).
- **Skills module**: `SkillsService.create` also accepts an internal input (`source` of any kind, `evidence_files`),
  exported with `makeSkillsModule` from `modules/skills/index.ts`. Default `enabled` is now `source === 'manual'`
  (was `source !== 'imported_file'`), so extracted skills are off by default. `POST /skills` still rejects
  `source: extracted` (tested).
- **`modules/settings/index.ts`** added so `conventions/module.ts` can use `resolveFeatureModel` without a
  cross-module import violation.
- **Migration in two files** (0012 adds columns, CHECK and index; 0013 drops `accepted`): drizzle-kit asks an
  interactive "rename or create" question when one generate both adds and drops columns.
- **Model failure (502)** returns a fixed message naming provider/model, not the provider's raw error text.
- Client: one-line evidence shows as `path:12`; a scan that found nothing shows "No conventions found" instead of
  the never-scanned empty state; `toast.success` takes an optional link (for "Open Skills");
  `SkillFormFields` moved to `src/components/skills/` and got a `hideType` prop.
- Known edge: `scanned_at` comes from the newest stored candidate, so a scan that stores nothing in a repo with no
  candidates still reads as "never scanned".

Follow-up after a manual run with a real model (2026-11-29, `openrouter/deepseek/deepseek-v4-flash` on
`AndriiKostenko/dev-digest`; demo script passed end to end):
- **Re-scan dedupe also compares evidence** (decision 5 updated): the second run re-proposed an accepted and a
  rejected rule in new words about the same lines.
- **Skill cards label `extracted` skills** ("Extracted" badge), as in the homework screenshots; imported skills keep
  the warning badge, manual ones get none (`sourceBadgeColor` in `app/skills/helpers.ts`).
- **The run executor writes the trace before the terminal status** (success and failure paths). It used to mark the
  run `done` first, so a reader polling `agent_runs` could fetch a missing trace; `reviews.it` and `conventions.it`
  failed intermittently in full `pnpm test` runs because of it. The order came from the starter code.
- Real-run numbers: 44 s per run, 15 proposed, 1 and 7 dropped for missing evidence on two runs of the same model.

## Out of scope

- **Several skills from one set of conventions** (P3 wish). Possible later: one skill per category from the same
  draft builder.
- **API Contract Reviewer** agent, its four skills and the with/without-skills experiment: separate step of the
  homework, after this feature.
- `pr-self-review` before submission: lives on `feat/pr-self-review` (PR #10).
- Background jobs, SSE progress, multi-repo extraction, scheduled re-scans.
- Agent Stats tab (`feat/agent-stats-tab`).

## Risks

- **Weak candidates from a cheap model.** Mitigation: evidence check in code, confidence shown, user review. Pick the
  model in Settings before demoing (the default `gpt-5.4` is expensive).
- **Snippets that do not match verbatim** (the model reformats code) drop good candidates. Mitigation:
  whitespace-tolerant matching; the prompt asks to copy lines exactly; `dropped_no_evidence` is shown so the rate is
  visible.
- **Repo not indexed** → no samples. Mitigation: `422 repo_not_indexed` with a clear message. Demo on
  `AndriiKostenko/dev-digest` (indexed, 320 ranked files on 2026-11-29), not on the seeded `acme/payments-api`.
- **Prompt injection from repository code** into the skill and from there into agents. Mitigation: files sent as
  marked data, rule length cap, skill saved disabled, the user reviews the body; reviewer-core's guard stays last.
- **Request timeout** on a slow model. Mitigation: `timeoutMs` on the call, client keeps "Scanning…"; move to a job
  only if it becomes a problem.

Estimate: 1.5–2.5 days for P1–P3 above (server ~1 day, client ~1 day, tests/e2e/demo ~0.5 day). Assumes the repo is
indexed and no schema work beyond the one migration.
