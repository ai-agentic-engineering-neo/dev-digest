# Development Plan: M3 Intent cleanup — self-review warnings + batch-model guard

- Specs: none. This is a cleanup of review warnings left on PRs #11 and #12
  plus a small guard in Settings; no milestone behaviour is added. The intent
  specs `*/specs/M3-intent-layer.md` stay as they are.
- Packages: server, reviewer-core, client
- Status: approved 2026-11-29 (user: "make the follow-up PR that cleans up the warnings")
- Executed by: the `implementer` agent (no `.claude/` files are touched).

## Goal and definition of done

Every warning that `/pr-self-review` left on #11 and #12 is fixed, the small
suggestions that repeated across runs are applied, and a batch model id
(`…:batch`) can no longer break a feature that calls `chat/completions`.

- [ ] No `as`-cast of the Octokit `getContent` payload; the file branch is reached by narrowing.
- [ ] The run-trace intent row shows a translated confidence label, and a used intent with no confidence does not claim "weak".
- [ ] `server/test/intent-service.test.ts` keeps every behaviour listed in S2 with clearly fewer cases.
- [ ] `reviewer-core/src/prompt.ts` has no `!` on `riskAreas`, and its risk-area input type is derived from `IntentRiskArea`.
- [ ] IntentCard: `isEmptyScope` and `riskKindKey` have helper tests; the chip test uses role queries; the risk list is labelled by its heading; main gaps use `var(--gap)`; `"in" | "out"` is one exported type.
- [ ] A feature model whose id ends in `:batch` is rejected on save (400 `batch_model_not_supported`), ignored on resolve (the feature falls back to its registry default), and not offered in the Settings feature-model pickers.
- [ ] All checks in Verification pass.

## Context found

- Warnings come from the last `/pr-self-review` runs on #11 and #12 (see their PR descriptions, "Remaining warnings").
- `resolveFeatureModel` / `getFeatureModelOverride`: `server/src/modules/settings/feature-models.ts:39-55`; used by `platform/container.ts` for `conventions` and `review_intent`.
- `SettingsService.update` stores the body as is: `server/src/modules/settings/service.ts:33-36`.
- The user's workspace had `review_intent` and `conventions` set to batch ids (404 "cannot be used with the chat/completions endpoint (adapter AnthropicBatchAdapter)"); `risk_brief` is still `openai/gpt-5-nano:batch`. `server/INSIGHTS.md` already records the `:batch` 404.

## Steps

### S1. Octokit `getContent` narrowing
- Files: `server/src/adapters/github/octokit.ts` (`getFileContent`)
- Do: keep Octokit's type for `res.data` (no widening to `unknown`, no `as { type?; size?; content? }`); narrow with `Array.isArray`, `data.type === 'file'` and `'content' in data`; behaviour unchanged (null for 404, directory, non-file, oversize, empty).
- Skills: onion-architecture, typescript-expert, security
- Check: `cd server && pnpm typecheck && pnpm exec vitest run test/adapters.test.ts`

### S2. Typological `intent-service` tests
- Files: `server/test/intent-service.test.ts`
- Do: merge overlapping cases; keep these behaviours (one test may cover several): classify once then reuse; exactly one new call when the input changes (title, body, linked doc, commit list, model — one table-driven test); a ref to another repository or host is never requested; a classification failure never throws, stores `failed` and starts the backoff; a failure does not keep an earlier intent; concurrent reviews share one call; `get` makes no LLM/GitHub call; `recompute` always calls and maps errors (502 `intent_failed`, 409 `NotConfiguredError` rethrown); a missing PR returns no record; no body → `weak`; a linked doc is fetched at the head SHA as `explicit`; risk areas are clamped to changed paths; the `intent-v1` record is reclassified. Leave pure confidence rules to `intent-domain.test.ts`.
- Skills: typescript-expert
- Check: `cd server && pnpm exec vitest run test/intent-service.test.ts` (fewer `it` blocks than before, all pass)

### S3. reviewer-core prompt typing
- Files: `reviewer-core/src/prompt.ts`, tests if needed
- Do: `riskAreas?: Pick<IntentRiskArea, 'kind' | 'label'>[]` (import the type from `@devdigest/shared`); bind `const risks = intent.riskAreas ?? []` and use `risks.length > 0` for both the block and the framing line; no `!`. Output byte-for-byte unchanged.
- Skills: typescript-expert
- Check: `cd reviewer-core && npm test && npm run typecheck`

### S4. Trace drawer confidence label
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/{helpers.ts,helpers.test.ts,_components/TraceBody/TraceBody.tsx}`, `client/messages/en/runs.json`
- Do: `intentTraceSummary` returns a confidence message key (reuse `intent.confidence.<value>` or add `runs.trace.intent.confidence.*`) instead of the raw enum, and a separate key variant when a used trace has no confidence (no invented "weak"); type the returned key as a literal union; translate in the view; helper test covers the missing-confidence case.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Check: `cd client && pnpm exec vitest run RunTraceDrawer`

### S5. IntentCard polish
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/IntentCard/{constants.ts,helpers.ts,helpers.test.ts,styles.ts,IntentCard.test.tsx}`, `_components/ReadyBody/ReadyBody.tsx`, `_components/RiskAreas/{RiskAreas.tsx,helpers.ts,helpers.test.ts,styles.ts}`
- Do:
  - `isEmptyScope(items)` in `IntentCard/helpers.ts` with a test; `ScopeColumn` uses it.
  - `export type ScopeKind = "in" | "out"` next to `SCOPE_ICON`; use it in `styles.ts` and `ScopeColumn` props.
  - `riskKindKey` returns `` `riskKind.${IntentRiskKind}` `` and gets a test case again.
  - The chip test finds the chip by role (`within(getByRole("list", { name: "Risk areas" })).getByRole("listitem", …)` or `getByTitle`), not `.closest("li")`.
  - The risk list uses `aria-labelledby` pointing at the heading (`useId()`), not a duplicate `aria-label`.
  - `chipList` gap uses `var(--gap)`; `scopeGrid` uses `calc(var(--gap) * 3)` (24px at default density, as in the design).
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Check: `cd client && pnpm exec vitest run IntentCard && pnpm typecheck && pnpm lint`

### S6. Batch-model guard
- Files: `server/src/modules/settings/{feature-models.ts,service.ts}` (and a pure helper where the module keeps its rules), server tests; client Settings feature-model picker (find it under `client/src/app/settings/`) and its test; `server/INSIGHTS.md`
- Do:
  - A pure `isBatchModelId(model)` (`/:batch$/`), tested.
  - `getFeatureModelOverride` treats a batch override like an invalid one: returns `undefined`, so `resolveFeatureModel` falls back to the registry default (conventions keeps its own dynamic default the same way). Test.
  - `SettingsService.update` rejects a `feature_models` entry whose model is a batch id with `BadRequestError('batch_model_not_supported', …)` naming the feature; other settings fields are unaffected. Test.
  - The client feature-model selectors do not offer `:batch` models (the chat/review model pickers, if they share the list, are out of scope unless they share the same component); test.
  - Append the lesson to `server/INSIGHTS.md` via the `engineering-insights` skill.
- Skills: onion-architecture, typescript-expert, zod, frontend-architecture, react-testing-library
- Check: `cd server && pnpm exec vitest run test/settings` (or the file you add) and the client test

## Verification (whole change)
- server: `pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `pnpm exec vitest run .it.test` (Docker is up)
- client: `diff -r server/src/vendor/shared client/src/vendor/shared` · `pnpm lint` · `pnpm deps:validate` · `pnpm typecheck` · `pnpm test` · `pnpm build`
- reviewer-core: `npm test` · `npm run typecheck`
- e2e flows that may break: 07 (Settings renders Feature Models) — keep its visible text.

## Out of scope
Blast Radius, PR Brief, Smart Diff; any new intent behaviour; DB CHECK constraints for enum columns; migrating stored settings (the resolve-time guard covers existing batch values).
