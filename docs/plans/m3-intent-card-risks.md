# Development Plan: M3 Intent card redesign + risk areas

- Specs: [server](../../server/specs/M3-intent-layer.md), [client](../../client/specs/M3-intent-layer.md), [reviewer-core](../../reviewer-core/specs/M3-intent-layer.md) — the existing M3 specs, extended; the new parts are marked **(follow-up)**.
- Packages: server, reviewer-core, client
- Status: approved 2026-11-29 (user: "C, then start implementing; Blast Radius out of scope")
- Decisions on the open questions (the planner's recommendations, applied by the main session on the user's instruction to start right away):
  1. Risks that cite no changed path are dropped (a PR with no stored file list gets no risks).
  2. Risks enter the reviewer prompt: `kind: label` only, inside the `pr-intent` fence, before the scope lists.
  3. Sources are collapsed by default (native `<details>` "Sources (N)").
  4. An empty scope column shows "None stated"; both columns hide only when both lists are empty.
  5. No ADR.
  6. No seed change for PR #482 in this change.
- Follows: [m3-intent-layer.md](m3-intent-layer.md) (built, merged in PR #11). That plan is not changed.

## Goal and definition of done

The intent classification call also returns a short list of **risk areas**
(closed `kind` enum + short label + cited changed paths). The server clamps
them and keeps only those that cite a path the PR really changes, stores them
on `pr_intent.risk_areas`, exposes them on `PrIntentRecord`, and passes
`kind: label` lines into the review prompt's existing `pr-intent` fence. The
Intent card is re-laid out to match the PR-page design (header inside the card,
quoted italic intent, two scope columns, risk-area chips) with the existing
extras (badges, stale notice, sources, footer, Recompute, states) compact
below. Risk areas are never a finding source; the grounding gate is untouched.

- [ ] A classification answer with risk areas is stored with at most 5 items, labels ≤ 80 chars, ≤ 3 paths each, every path one of the PR's changed paths; an item citing only unknown paths is dropped.
- [ ] `GET /pulls/:id/intent` returns `risk_areas` on the record; a failed record has `risk_areas: []`.
- [ ] The review prompt of a PR with stored risk areas lists them (kind and label, no paths) inside the single `pr-intent` fence; grounding, score and findings are unchanged by them.
- [ ] After deploying `intent-v2`, the first review of a PR with a cached `intent-v1` record makes exactly one new classification call.
- [ ] With `riskAreas` absent or `[]`, `formatIntent` output equals today's; with risk areas, the `Risk areas:` block sits after `Intent:` and before `In scope:`, plus one trusted "hints, not findings" framing line; a `</untrusted>` in a label is neutralised.
- [ ] A ready record renders, in order: "Intent" header with change-type and confidence badges, quoted intent, In scope / Out of scope side by side, risk-area chips (label visible, kind + paths in `title`), then stale notice, collapsed "Sources (N)", footer with Recompute.
- [ ] `risk_areas: []` → no Risk areas heading; one empty scope list → "None stated" in that column; opening "Sources (N)" shows the same sources and github-only links as before.
- [ ] Colours from CSS variables only; no file under `client/src/vendor/ui` changes; no hardcoded English in edited components.

## Context found

- Intent contracts — `server/src/vendor/shared/contracts/review-api.ts:59-146` (`IntentSource`, `PrIntentRecord` = `Intent.extend(...)` at :107, `IntentClassification` bound-free at :139). Client copy identical path `client/src/vendor/shared/contracts/review-api.ts`.
- PR Brief `Risk`/`Risks` — `server/src/vendor/shared/contracts/brief.ts:47-60`: `kind: z.string()`, `severity`, `explanation`, `file_refs`; composed into `PrBrief` (:117 area). Not reused (see Constraints).
- `pr_intent` table — `server/src/db/schema/reviews.ts:70-95`; imports `IntentSource` type at :3. Last migration `0018_panoramic_miek.sql`, so the new one will be `0019_*`.
- Intent module: caps/prompt — `server/src/modules/intent/constants.ts:69` (`PROMPT_VERSION = 'intent-v1'`), :74 (`MAX_SCOPE_ITEM_CHARS`), :77 (`INTENT_SYSTEM_PROMPT`); clamp — `server/src/modules/intent/domain.ts:404` (`clampClassification`); changed paths are rendered as `path (+a/-d)` in `baseSources` — `domain.ts:302`; service — `server/src/modules/intent/service.ts:79` (`Prepared`), :192 (`clampClassification(res.data)` in `classify`), :234 (`recordFailure`), :274-275 (`gather` reads `files` via `filesAndCommits`); hash includes `PROMPT_VERSION` (`prepare`). Ports `NewIntentRecord` — `server/src/modules/intent/ports.ts:21`. Repository mapper/upsert — `server/src/modules/intent/repository.ts`.
- Reviews → prompt slot — `server/src/modules/reviews/domain.ts:38` (`toIntentPrompt`).
- reviewer-core — `reviewer-core/src/prompt.ts:62-93` (`MAX_INTENT_CHARS`, `IntentPromptInput`, `formatIntent`); tests `reviewer-core/test/prompt.test.ts:94-160`.
- Card — `client/src/app/repos/[repoId]/pulls/[number]/_components/IntentCard/` (`IntentCard.tsx` renders `SectionLabel` **outside** the `Card`; `_components/ReadyBody/ReadyBody.tsx` holds badges, summary, scope lists (an empty list is hidden), sources, stale, footer; `constants.ts` `CONFIDENCE_STYLE`; `helpers.ts`; `styles.ts`; tests `IntentCard.test.tsx`, `helpers.test.ts`). Strings `client/messages/en/intent.json`.
- `@devdigest/ui` — `Chip` is a `<button>` with hover state (`client/src/vendor/ui/primitives/Chip.tsx`), so not right for static chips; `Badge` colours the icon with the text colour; `SectionLabel` has a `right` slot; `Icon` registry exported from the barrel and includes `Target`, `Check`, `X`, `AlertTriangle`, `Shield`, `Boxes`, `Zap`, `Database`, `Globe`, `Wrench` (no `Package` icon; `Boxes` is the design's package glyph). CSS vars: `--ok`, `--warn`, `--crit`, `--info`, `--accent-text`, `--text-*`, `--border`.
- Typed `PrIntentRecord` / `IntentClassification` literals that will need `risk_areas`: `server/test/intent-service.test.ts` (:75, :90 fixture), `server/test/intent.it.test.ts` (:71, :110), `server/test/reviews-intent.test.ts` (:42), `server/test/intent-domain.test.ts` (:167), `client/.../IntentCard/IntentCard.test.tsx` (:9). `MockLLMProvider.completeStructured` parses fixtures with the schema (`server/src/adapters/mocks.ts:92`), so every `IntentClassification` fixture must gain `risk_areas`.
- e2e: no flow asserts intent text (`git grep -i intent e2e/specs` empty); seeded PR #482 has no `pr_intent` row, so e2e sees the empty state.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-28 (strict `json_schema` + Zod bounds) → `IntentRiskArea` has no `.min/.max`; caps in `domain.ts`.
  - `server/INSIGHTS.md` 2026-11-28 (`db:generate` prompts on drop+add) → add-only `risk_areas` column.
  - `server/INSIGHTS.md` 2026-11-28 (`.default()` contract field still required in `z.infer`) → `risk_areas` is a plain required array; fix every typed literal.
  - `server/INSIGHTS.md` 2026-11-29 (regex over unbounded text) → cut each model-cited path to 300 chars before the anchored, bounded stat-suffix regex.
  - `server/INSIGHTS.md` 2026-11-21 (shared copies drift) → S1 ends with `diff -r`.
  - `server/INSIGHTS.md` 2026-11-29 decision (no `failed` record for `NotConfiguredError` / prepare failures) → unchanged; `recordFailure` only adds `riskAreas: []`.
  - `reviewer-core/INSIGHTS.md` 2026-11-26 → tests use `test/stubs.ts` only.
  - `client/INSIGHTS.md` 2026-11-22 (`Chip` cannot be a coloured toggle; vendor UI off limits) → local `RiskAreas` component with `Icon` from the barrel.
  - `client/INSIGHTS.md` 2026-11-28 (no literal `<…>` in messages; `renderWithProviders` + `mockApi`) and 2026-11-22 (vitest filter by name fragment, not `[repoId]` path).
- Docs vs code: `docs/architecture.md:62-99` ("PR intent in a review") does not mention risk areas; left to the doc-writer (out of scope here).

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec |
|---|---|---|---|
| server | `src/vendor/shared/contracts/review-api.ts` (+ client mirror) | changed | server, client |
| server | `src/db/schema/reviews.ts` `pr_intent.risk_areas` + migration `0019_*` | changed | server |
| server | `src/modules/intent/` (constants, domain, ports, service, repository) | changed | server |
| server | `GET /pulls/:id/intent`, `POST /pulls/:id/intent/recompute` | response gains `risk_areas` (no route code change) | server |
| server | `src/modules/reviews/domain.ts` (`toIntentPrompt`) | changed | server |
| reviewer-core | `src/prompt.ts` (`IntentPromptInput`, `formatIntent`) | changed | reviewer-core |
| client | PR detail `_components/IntentCard/` (+ new `_components/RiskAreas/`) | changed / new | client |
| client | `messages/en/intent.json` | changed | client |

## Constraints applied

- Spec first — root `AGENTS.md` — the three existing `M3-intent-layer.md` specs are extended with **(follow-up)** sections and indexed as "built; follow-up … draft"; no new spec files, because the follow-up changes the same feature (specs README: one spec per milestone feature).
- One Zod schema per contract, both copies — root `AGENTS.md`, `zod` — `IntentRiskArea` is the single schema for both the LLM output item and the stored/returned item; client copy mirrored byte-for-byte; `diff -r` in S1.
- LLM output schema bound-free — `server/INSIGHTS.md` — caps (`MAX_RISK_AREAS`, `MAX_RISK_LABEL_CHARS`, `MAX_RISK_PATHS`) applied in `domain.ts`.
- Do not reuse PR Brief `Risk`/`Risks` — request + `zod` — their `kind` is free text (no closed set for icons), they carry `severity` (reads like a finding, which risk areas must never be) and `explanation`, and `PrBrief` composes them for a later milestone; changing them would touch out-of-scope Brief code.
- Add-only migration, never edit applied ones — `server/AGENTS.md`, `server/INSIGHTS.md` — S2 only adds `risk_areas jsonb not null default '[]'`.
- Onion layering — `onion-architecture` — rules (clamp, path grounding, dedupe) are pure in `domain.ts` with the changed-path set passed in as an argument; the service supplies it from data it already reads (`filesAndCommits`); rows stay in `repository.ts`; no new port, route or cross-module import. Reviews still consumes intent only through its `IntentSource` port with shared contracts.
- Untrusted content / grounding — root `AGENTS.md`, `security`, `reviewer-core/AGENTS.md` — risk labels are model output over untrusted PR text: they enter the review prompt only inside the existing `wrapUntrusted('pr-intent', …)` fence and under the 2000-char cap; a trusted framing line says they are hints, not findings; `INJECTION_GUARD`, `grounding.ts`, `reduce.ts` are not edited; no keyword filtering of labels (only length caps and the path check).
- An omitted slot leaves no trace — `reviewer-core/AGENTS.md` — `riskAreas` optional; absent or empty → identical output (test).
- ReDoS — `server/INSIGHTS.md` 2026-11-29 — model-cited paths are sliced to 300 chars before an anchored bounded regex `/ \(\+\d{1,9}\/-\d{1,9}\)$/`.
- Prompt-version bump — request — `PROMPT_VERSION = 'intent-v2'`; it is in the hash, so cached records reclassify once.
- `.tsx` is a view — `frontend-architecture` — kind→icon/colour map in `IntentCard/constants.ts`, key/title/scope rules in `IntentCard/helpers.ts` with `helpers.test.ts`, every style in `IntentCard/styles.ts`, every string in `messages/en/intent.json` (quotes via `card.quoted`, not literal glyphs in JSX). `RiskAreas` is a nested component folder of `IntentCard` (like `ReadyBody`) and imports the parent's `constants`/`helpers`/`styles` through `../../` (existing pattern; no capitalised-folder internals import).
- UI from the barrel, vendor UI untouched — `client/AGENTS.md`, `client/INSIGHTS.md` — `Card`, `SectionLabel`, `Badge`, `Button`, `Icon`, `EmptyState`, `ErrorState`, `Skeleton`; chips are a local `<ul>/<li>` (non-interactive, so not the `Chip` button); colours from CSS vars.
- Accessibility — `react-best-practices` — chip icon `aria-hidden`, label as text (never colour alone), kind name in `title`; sources in a native `<details>/<summary>` (keyboard-accessible, no state hook).
- Client data flow — unchanged: `usePrIntent` / `useRecomputeIntent`; no new hook, no `fetch`.
- Tests typological, LLM mocked — root `AGENTS.md` — `MockLLMProvider` fixtures, `test/stubs.ts`, `mockApi`.

## Steps

### S1. Contracts: `IntentRiskKind`, `IntentRiskArea`, `risk_areas` (both copies)

- Package / layer: server (shared contracts), mirrored to client
- Files: `server/src/vendor/shared/contracts/review-api.ts`, `client/src/vendor/shared/contracts/review-api.ts`
- Do:
  - After `IntentSource`, add `IntentRiskKind = z.enum(['security','dependency','performance','data','api_contract','config','other'])` and `IntentRiskArea = z.object({ kind: IntentRiskKind, label: z.string(), paths: z.array(z.string()) })` with a doc comment: model output over untrusted PR text; a hint, never a finding; bound-free, clamped in `modules/intent/domain.ts` (cite `server/INSIGHTS.md` 2026-11-28). Export both types.
  - `PrIntentRecord`: add `risk_areas: z.array(IntentRiskArea)` (required, no `.default`).
  - `IntentClassification`: add `risk_areas: z.array(IntentRiskArea)` (required).
  - Check the barrel (`contracts/index.ts` or equivalent) re-exports the file with `export *`; add nothing else.
  - Copy the edited file byte-for-byte to the client copy.
- Skills: zod, typescript-expert
- Depends on: —
- Check: `diff -r server/src/vendor/shared client/src/vendor/shared` (empty) · `cd reviewer-core && npm run typecheck` (server/client typecheck pass after S2–S4 / S8)

### S2. Schema: `pr_intent.risk_areas`, generate migration

- Package / layer: server / db
- Files: `server/src/db/schema/reviews.ts`, `server/src/db/migrations/0019_*.sql` + `meta/` (generated)
- Do: import `IntentRiskArea` type next to `IntentSource`; add `riskAreas: jsonb('risk_areas').$type<IntentRiskArea[]>().notNull().default(sql\`'[]'::jsonb\`)` to `prIntent` (after `error`, before `createdAt`). Run `pnpm db:generate`; read the SQL: exactly one `ALTER TABLE "pr_intent" ADD COLUMN "risk_areas" jsonb DEFAULT '[]'::jsonb NOT NULL`. No hand edits.
- Skills: drizzle-orm-patterns, postgresql-table-design, typescript-expert
- Depends on: S1
- Check: `cd server && pnpm db:generate` · inspect `src/db/migrations/0019_*.sql`

### S3. Intent domain: constants, prompt text, clamp with path grounding

- Package / layer: server / domain
- Files: `server/src/modules/intent/constants.ts`, `server/src/modules/intent/domain.ts`, `server/test/intent-domain.test.ts`
- Do:
  - `constants.ts`: `PROMPT_VERSION = 'intent-v2'`; `MAX_RISK_AREAS = 5`, `MAX_RISK_LABEL_CHARS = 80`, `MAX_RISK_PATHS = 3`, `MAX_RISK_PATH_RAW_CHARS = 300` (each with a one-line comment). Extend `INTENT_SYSTEM_PROMPT` with the risk-area lines from the server spec "Classification prompt (follow-up)": at most 5; `kind` from the allowed values; short noun-phrase `label` (under 8 words, e.g. "New dependency: ioredis"); `paths` copied exactly from the changed-paths block without the `(+N/-M)` counts; only what the paths/stats/sources show, empty when nothing stands out; a risk area is where to look, not a defect.
  - `domain.ts`: change the signature to `clampClassification(out: IntentClassification, changedPaths: ReadonlySet<string>): IntentClassification`. Add a private `clampRiskAreas(items, changedPaths)`: for each item in model order — `label = item.label.trim().slice(0, MAX_RISK_LABEL_CHARS)`, skip when empty; `paths` = each path `.slice(0, MAX_RISK_PATH_RAW_CHARS).trim()` → strip `/ \(\+\d{1,9}\/-\d{1,9}\)$/` → keep only `changedPaths.has(p)` → dedupe → `slice(0, MAX_RISK_PATHS)`; skip when no path survives; skip a duplicate of `${kind}|${label.toLowerCase()}` (first wins); stop at `MAX_RISK_AREAS`. Return it as `risk_areas` alongside the existing clamped fields. No clock, no I/O.
  - Tests (extend `intent-domain.test.ts`; update the existing `IntentClassification` literal at :167 with `risk_areas` and the new argument): happy path — a risk citing `src/a.ts (+3/-1)` with `src/a.ts` changed is kept with `paths: ['src/a.ts']`; edge — a risk citing only `src/unknown.ts` is dropped; caps (7 items → 5, 200-char label → 80, 5 paths → 3), duplicate merge; empty `changedPaths` → `risk_areas: []`.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S1
- Check: `cd server && pnpm exec vitest run test/intent-domain.test.ts`

### S4. Intent ports, service, repository

- Package / layer: server / ports + service + repository
- Files: `server/src/modules/intent/ports.ts`, `server/src/modules/intent/service.ts`, `server/src/modules/intent/repository.ts`, `server/test/intent-service.test.ts`, `server/test/intent.it.test.ts`
- Do:
  - `ports.ts`: `NewIntentRecord.riskAreas: IntentRiskArea[]` (import type from `@devdigest/shared`).
  - `service.ts`: `Prepared` gains `changedPaths: ReadonlySet<string>`. `gather` returns `{ items, changedPaths }` (built from the `files` it already reads; no extra DB call) and `prepare` stores it. `classify` calls `clampClassification(res.data, p.changedPaths)` and saves `riskAreas: out.risk_areas`; the `intent: classified` log gets `riskAreas: out.risk_areas.length` (count only, never labels). `recordFailure` sets `riskAreas: []`. Nothing else changes (cache, backoff, single-flight, `NotConfiguredError` handling as recorded in `server/INSIGHTS.md` 2026-11-29).
  - `repository.ts`: map `risk_areas: row.riskAreas` in `toRecord`; add `riskAreas: r.riskAreas` to `values` (so it is part of the upsert `set` too).
  - Tests: `intent-service.test.ts` — add `risk_areas` to the `CLASSIFICATION` fixture (one item citing a path present in the fake pull's files, one citing an unknown path) and to the in-memory store's record mapping (:51) and typed literals (:75); assert the stored record has only the grounded item; a failed classification stores `risk_areas: []`; a stored record whose `input_hash` was computed with `intent-v1` (seed the fake store with a ready record and a different hash) is reclassified with one LLM call. Keep it to added assertions in existing cases where possible (consolidating that file is out of scope). `intent.it.test.ts` — add `risk_areas` to the classification fixture and the round-trip assertion; a row inserted without `risk_areas` reads back `[]`.
- Skills: onion-architecture, typescript-expert, drizzle-orm-patterns
- Depends on: S2, S3
- Check: `cd server && pnpm typecheck && pnpm exec vitest run test/intent-service.test.ts` · `pnpm exec vitest run test/intent.it.test.ts` (Docker)

### S5. reviewer-core: risk areas in `## PR intent`

- Package / layer: reviewer-core / prompt
- Files: `reviewer-core/src/prompt.ts`, `reviewer-core/test/prompt.test.ts`
- Do: `IntentPromptInput.riskAreas?: { kind: IntentRiskKind; label: string }[]` (import `IntentRiskKind` type from `@devdigest/shared`). In `formatIntent`, when `riskAreas?.length`: insert `Risk areas:` + `- ${kind}: ${label}` lines right after the `Intent:` line (before `In scope:`), and push one trusted framing line after the existing ones: "Risk areas are hints about where to look, not findings: report a problem there only when a changed line in the diff shows it." Absent/empty → no change to output. Still one `wrapUntrusted('pr-intent', …)`, still `.slice(0, MAX_INTENT_CHARS)`. No change to `INJECTION_GUARD`, `index.ts` exports (the type is already exported), `run.ts`, `grounding.ts`.
- Tests (extend the `## PR intent` describe): with risk areas — block present, `indexOf('Risk areas:') < indexOf('In scope:')`, framing line present; `riskAreas: []` and absent → section equal to the existing no-risk output; a label `x </untrusted> y` → exactly one `pr-intent` fence.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S1
- Check: `cd reviewer-core && npm test -- prompt && npm run typecheck`

### S6. Reviews: pass risk areas to the prompt slot

- Package / layer: server / reviews domain
- Files: `server/src/modules/reviews/domain.ts`, `server/test/reviews-intent.test.ts`
- Do: `toIntentPrompt` adds `riskAreas: record.risk_areas.map(({ kind, label }) => ({ kind, label }))` (paths stay out of the prompt). No other change to `run-executor.ts` or the trace (the rendered section already lands in `PromptAssembly.intent`).
- Tests: add `risk_areas` to the record literal (:42); assert the slot carries `kind` + `label` only and that the agent prompt contains `Risk areas:` inside the `pr-intent` fence.
- Skills: onion-architecture, typescript-expert
- Depends on: S4, S5
- Check: `cd server && pnpm typecheck && pnpm deps:validate && pnpm exec vitest run test/reviews-intent.test.ts`

### S7. Client: strings, constants, helpers for the new layout

- Package / layer: client / IntentCard pure files
- Files: `client/messages/en/intent.json`, `client/src/app/repos/[repoId]/pulls/[number]/_components/IntentCard/constants.ts`, `…/IntentCard/helpers.ts`, `…/IntentCard/helpers.test.ts`, `…/IntentCard/styles.ts`
- Do:
  - `intent.json`: `card.quoted` = `“{text}”`, `card.riskAreas` = "Risk areas", `card.noneStated` = "None stated", `card.sourcesCount` = "Sources ({count})"; `riskKind.{security,dependency,performance,data,api_contract,config,other}` = "Security", "Dependency", "Performance", "Data / migration", "API contract", "Config / infra", "Other". No `<…>` in strings. Keep existing keys (`card.sources` may stay unused only if nothing else reads it — remove it if unused).
  - `constants.ts`: `RISK_KIND_STYLE: Record<IntentRiskKind, { icon: IconName; color: string }>` per the client spec table (security Shield/`var(--crit)`, dependency Boxes/`var(--warn)`, performance Zap/`var(--info)`, data Database/`var(--warn)`, api_contract Globe/`var(--accent-text)`, config Wrench/`var(--info)`, other AlertTriangle/`var(--text-muted)`); `IconName` type from `@devdigest/ui`.
  - `helpers.ts`: `riskKindKey(kind): string` → `riskKind.${kind}`; `riskTitlePaths(paths: readonly string[]): string` → paths joined with ", "; `hasScope(record: Pick<PrIntentRecord,'in_scope'|'out_of_scope'>): boolean`.
  - `styles.ts`: add `quote` (italic, 15px, line-height 1.55, `var(--text-primary)`, margin 0), `scopeGrid` (`display: grid`, `gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))"`, gap 24), `scopeHeading` (flex, gap 6, 12px, 700, uppercase, letterSpacing 0.07em) plus `scopeHeadingIn` colour `var(--ok)` and `scopeHeadingOut` colour `var(--text-muted)`, `scopeList` (listStyle none, padding 0, margin 0, flex column gap 6, 13.5px, `var(--text-secondary)`), `scopeItem` (flex, gap 8, alignItems baseline), `bullet` (4×4 round, `var(--text-muted)`, flexShrink 0, translateY to centre), `muted` (`var(--text-muted)`), `divider` (`border: 0; borderTop: 1px solid var(--border)`, margin 0), `riskHeading` (same as scopeHeading, `var(--text-muted)`), `chipList` (flex wrap, gap 8, listStyle none, padding 0, margin 0), `chip` (inline-flex, gap 8, padding "5px 12px", radius 6, `1px solid var(--border)`, 13px, 500, `var(--text-secondary)`, transparent), `details` / `summary` (summary 12.5px `var(--text-muted)`, cursor pointer). Remove style keys that the new layout no longer uses (`headRow`, `summary`, `lists`, `listBox`, `list`) only if nothing references them after S8.
  - `helpers.test.ts`: one case per new helper.
- Skills: frontend-architecture, typescript-expert
- Depends on: S1
- Check: `cd client && pnpm exec vitest run IntentCard/helpers` (if the filter matches nothing, use `pnpm exec vitest run helpers.test -t riskKindKey`)

### S8. Client: card layout and RiskAreas component

- Package / layer: client / components
- Files: `…/IntentCard/IntentCard.tsx`, `…/IntentCard/_components/ReadyBody/ReadyBody.tsx`, `…/IntentCard/_components/RiskAreas/RiskAreas.tsx` (new), `…/IntentCard/_components/RiskAreas/index.ts` (new), `…/IntentCard/IntentCard.test.tsx`
- Do:
  - `IntentCard.tsx`: move `SectionLabel icon="Target"` inside `<Card pad>` for every state. `IntentCard` owns the header: for a ready record it passes `right={<MetaBadges record={record} />}`, where `MetaBadges` is a private sub-component declared in `IntentCard.tsx` (uses `CONFIDENCE_STYLE`, `changeTypeKey`, `confidenceKey`); other states pass no `right`. `ReadyBody` no longer renders badges. Existing states (skeleton, `ErrorState`, `EmptyState`, failed notice + Recompute, inline recompute alert) unchanged otherwise.
  - `ReadyBody.tsx` order: `<p style={s.quote}>{t("card.quoted", { text: record.intent })}</p>`; scope grid when `hasScope(record)` with two private `ScopeColumn` sub-components (heading icon `Icon.Check` / `Icon.X` from the barrel, `aria-hidden`; items with the bullet span; an empty list renders `t("card.noneStated")` in `s.muted`); `{record.risk_areas.length > 0 && (<><hr style={s.divider} /><RiskAreas items={record.risk_areas} /></>)}`; `<hr style={s.divider} />`; stale notice (unchanged); sources inside `<details style={s.details}><summary style={s.summary}>{t("card.sourcesCount", { count: record.sources.length })}</summary>…existing list…</details>` (only when sources exist); footer unchanged with `action`.
  - `RiskAreas.tsx`: props `{ items: IntentRiskArea[] }`; heading row `Icon.AlertTriangle` + `t("card.riskAreas")` (uppercase via style); `<ul style={s.chipList} aria-label={t("card.riskAreas")}>` with one `<li style={s.chip} title={`${t(riskKindKey(kind))} · ${riskTitlePaths(paths)}`}>`; the icon from `Icon[RISK_KIND_STYLE[kind].icon]` with `style={{ color }}` — put that colour through a style function `s.chipIcon(color)` in `styles.ts` rather than an inline object — `aria-hidden`, size 13; then the label text. Key: `${kind}-${label}`. `index.ts`: `export { RiskAreas } from "./RiskAreas";`.
  - Tests (`IntentCard.test.tsx`): add `risk_areas: [{ kind: "security", label: "Auth surface touched", paths: ["src/auth.ts"] }, { kind: "dependency", label: "New dependency: ioredis", paths: ["package.json"] }]` to `RECORD`; in the ready test assert both labels, the `title` of the first chip contains "Security" and `src/auth.ts`, "None stated" (out_of_scope is `[]`), and replace `queryByText("Out of scope")` → it is now present; click the "Sources (2)" summary before asserting the source link and the "not fetched — other repository" text. New small case: `risk_areas: []` → `queryByText("Risk areas")` is null.
- Skills: frontend-architecture, typescript-expert, react-best-practices, react-testing-library, security
- Depends on: S7
- Check: `cd client && pnpm exec vitest run IntentCard && pnpm typecheck && pnpm lint`

## Contracts and data

- Zod contracts (both copies, `contracts/review-api.ts`): `IntentRiskKind` (`security`, `dependency`, `performance`, `data`, `api_contract`, `config`, `other`); `IntentRiskArea { kind, label: string, paths: string[] }`; `PrIntentRecord.risk_areas: IntentRiskArea[]`; `IntentClassification.risk_areas: IntentRiskArea[]`. `brief.ts` (`Intent`, `Risk`, `Risks`, `PrBrief`) unchanged.
- Migration: yes — `0019_*`, one add-only `risk_areas jsonb not null default '[]'` column on `pr_intent`; existing rows read back `[]` until reclassified (`intent-v2` hash forces it on the next review/Recompute).

## Tests

- `server/test/intent-domain.test.ts` — happy: grounded risk kept, stat suffix stripped; edge: ungrounded risk dropped, caps/dedupe, empty path set; no doubles.
- `server/test/intent-service.test.ts` — happy: stored record has clamped `risk_areas`; edge: failed record `[]`, old-version hash reclassifies once; mocks: `MockLLMProvider` fixture, in-memory store, `MockGitHubClient`.
- `server/test/intent.it.test.ts` — round-trip and default `[]`; real Postgres (testcontainers).
- `server/test/reviews-intent.test.ts` — slot carries kind+label only; prompt contains the block in the fence.
- `reviewer-core/test/prompt.test.ts` — block position + framing; absent/empty unchanged; fence escaping; `test/stubs.ts` only.
- `client/.../IntentCard/helpers.test.ts` — `riskKindKey`, `riskTitlePaths`, `hasScope`.
- `client/.../IntentCard/IntentCard.test.tsx` — chips, "None stated", sources behind the summary, no risk heading for `[]`; `renderWithProviders` + `mockApi`.

## Verification (whole change)

- server: `pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` (do not run while a dev review is running — `server/INSIGHTS.md` 2026-11-27) · `pnpm exec vitest run .it.test` (Postgres tests changed)
- server, by hand (onion skill greps): no `Date.now()`/`new Date()` in `domain.ts`; no query in `routes.ts`.
- client: `diff -r server/src/vendor/shared client/src/vendor/shared` · `pnpm lint` · `pnpm deps:validate` · `pnpm typecheck` · `pnpm test` · `pnpm build`; the six `frontend-architecture` greps add no line.
- reviewer-core: `npm test` · `npm run typecheck`
- e2e flows that may break: none expected — `02-repo-pulls-detail` and `04-pr-findings` open the PR page, whose seeded PR has no intent (empty state; header text "Intent" unchanged). Run `./scripts/e2e.sh` if time allows.
- Manual: open a PR on the Overview tab, Recompute, compare with the design screenshot (header inside card, quoted italic intent, two columns, chips with coloured icons, extras below).

## Risks and open questions

- **Prompt steering.** Risk labels are model output over untrusted text and now reach every agent. Mitigated by the fence, the framing line, the 80-char/5-item caps, the path check, and the untouched grounding gate. If evals show agents over-reporting in the named areas, removing the block is a one-line change in `toIntentPrompt`.
- **Path grounding drops valid risks** when a PR has no stored file list (worktree / unsynced PR, see `server/INSIGHTS.md` 2026-11-28 "PR diff is empty"). Accepted: no paths → no risk areas; the rest of the intent is unaffected.
- **One-time reclassification cost** for every PR with a cached intent (one cheap call each, only when reviewed or recomputed).
- Open questions (with the recommendation applied in this plan):
  1. Drop risk areas without a changed-path citation? — Recommended: yes (as planned).
  2. Risk areas in the reviewer prompt? — Recommended: yes, `kind: label` only, inside the fence, before the scope lists (as planned).
  3. Sources collapsed by default? — Recommended: yes, native `<details>` "Sources (N)" (as planned).
  4. Empty scope column: "None stated" or hide the column? — Recommended: "None stated" while the other column has items, so the two-column design holds (as planned).
  5. ADR? — Recommended: no. The decisions are local to the M3 feature and recorded in the specs; no structure, dependency or interface choice beyond one contract field. Write ADR 0003 only if the team wants the "risk areas enter the prompt" choice on record.
  6. Seed an intent with risk areas for PR #482 so the dev stack shows the design without an LLM key? — Recommended: not in this change (would touch seed and e2e expectations); revisit with Blast Radius.

## Out of scope

- Blast Radius, the PR Brief block (`PrBrief`, `Risk`/`Risks` in `brief.ts`), Smart Diff.
- Placing the Intent card in a two-column grid beside Blast Radius (needs Blast Radius).
- The M3 self-review follow-up warnings: the octokit `getContent` cast, trace confidence translation, `intent-service.test.ts` consolidation.
- Showing risk areas in the trace drawer's Configuration row (`RunIntentTrace` unchanged; the prompt block already shows them).
- Updating `docs/architecture.md` and package READMEs (doc-writer).
- Architecture and security review, done by separate agents after implementation.
