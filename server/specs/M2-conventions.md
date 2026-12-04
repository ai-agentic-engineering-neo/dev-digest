# M2 — Conventions extractor (server)

UI side: [`client/specs/M2-conventions.md`](../../client/specs/M2-conventions.md).
Skills it feeds: [`M2-skills.md`](./M2-skills.md).

## Goal
Surface a repo's house rules ("conventions"), each backed by real code evidence, so the
user can accept, reject or edit them and save the accepted ones as one `convention`
skill that agents use in reviews (`## Skills / rules`).

## Scope / Non-goals
**In scope**
- Module `src/modules/conventions/` (domain / ports / service / repository / routes / index),
  onion layout like `skills/`. The existing `conventions` table is reused; no migration.
- Sampling in code, no model: the repo's config files (`tsconfig`, eslint, prettier,
  editorconfig) plus the top 12 files from `repoIntel.getConventionSamples()`; each file
  is cut to 8 KB and wrapped as untrusted.
- One structured call (`schemaName: 'ConventionExtraction'`) of the workspace's
  `conventions` feature model (Settings › Feature models).
- Evidence check in code, before anything is stored: the evidence file must be one of the
  files sent to the model, and the snippet must occur in it (whitespace-insensitive,
  at least 10 chars). Unverified candidates are dropped. Then: confidence clamped to 0..1,
  duplicates removed, strongest first, at most 15.
- A re-scan replaces all of the repo's candidates in one transaction.

**Non-goals**
- Background job / progress events: the extraction is one synchronous request (~20 s).
- Line numbers and a "last scan" time (the table has no columns for them).
- A dedicated skill endpoint: the client saves through `POST /skills`
  (`type: 'convention'`, `source: 'extracted'`).

## API / contract changes
`@devdigest/shared` (`contracts/knowledge.ts`): `ConventionDraft`, `ConventionExtraction`,
`ExtractConventionsResult`, `UpdateConventionInput`, `SetConventionsAcceptedInput`.

| Route | Result |
|---|---|
| `POST /repos/:id/conventions/extract` | `{ candidates, sampled_files }`; 404 unknown repo, 409 not cloned / nothing to analyze |
| `GET /repos/:id/conventions` | `ConventionCandidate[]` |
| `PATCH /repos/:id/conventions` `{accepted}` | accept / reject all; `ConventionCandidate[]` |
| `PATCH /conventions/:id` `{rule?, accepted?}` | `ConventionCandidate`; 404 unknown id |
| `DELETE /conventions/:id` | reject = discard; `{ ok: true }`; 404 unknown id |

## Acceptance criteria
- Only candidates whose snippet exists in a sampled file are stored (`test/conventions-domain.test.ts`,
  `test/conventions.it.test.ts`).
- The call uses the model chosen for `conventions` in Settings.
- Every query is workspace-scoped; `pnpm lint:arch` passes with no new violations.
