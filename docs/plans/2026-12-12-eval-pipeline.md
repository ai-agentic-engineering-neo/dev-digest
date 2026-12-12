# Development Plan: M6 Eval Pipeline (L06): eval cases з findings, frozen-snapshot runs, mechanical scoring, compare, dashboard
Статус: approved · Дата: 2026-12-12 · Модулі: server, client (shared — обидві копії) · Spec: `specs/server/M6-eval-pipeline.md` (SPEC-21, approved), `specs/client/M6-eval-pipeline.md` (SPEC-22, approved) · Режим: multi-agent (обрав користувач 2026-12-12)

## 1. Мета і Definition of Done
- Мета: accepted/dismissed findings стають eval cases (`must_find` / `must_not_flag`) із замороженим diff; агент проганяється на snapshot своїх cases і config; оцінювання механічне, без моделі; є історія, compare і dashboard; усе доводить одна герметична команда `cd server && pnpm verify:l06`.
- DoD:
  - [ ] SPEC-21 AC-1…AC-9 (draft) → кроки 4, 6, 7 → `eval-domain`, `eval.it`
  - [ ] SPEC-21 AC-10…AC-23 (save/edit/delete, dataset version, cascade, set null, `eval_case_id` на finding) → кроки 1, 3, 4–8 → `eval-domain`, `eval-service`, `eval.it`
  - [ ] SPEC-21 AC-24…AC-42 (run на frozen snapshot, config, ліміти, 409/400, runner, errored/failed, reaper, reads) → кроки 3, 5–7 → `eval-service`, `eval.it`
  - [ ] SPEC-21 AC-43…AC-50 (scorer) → крок 4 → `eval-scoring`
  - [ ] SPEC-21 AC-51…AC-57 (compare, dashboard, stale) → кроки 4, 6, 7 → `eval-domain`, `eval.it`
  - [ ] SPEC-21 AC-58…AC-65 (404/422/429, parity, sensitivity, log, без секретів/шляхів, untrusted body) → кроки 1, 4, 6, 7 → `eval-contract-parity`, `eval-sensitivity`, `eval-service`, `eval.it`
  - [ ] SPEC-21 NFR-1…NFR-7, зокрема NFR-6: `cd server && pnpm verify:l06` зелений → крок 9 + тести від test-writer
  - [ ] SPEC-22 AC-1…AC-15 (finding card + eval case modal) → кроки 10–14 → client tests
  - [ ] SPEC-22 AC-16…AC-30 (Evals tab, run, polling, stale) → кроки 10, 11, 15 → client tests
  - [ ] SPEC-22 AC-31…AC-39 (history + Compare modal) → кроки 15, 16 → client tests
  - [ ] SPEC-22 AC-40…AC-44 (Eval Dashboard + nav) → крок 17 → client tests
  - [ ] SPEC-22 AC-45…AC-50, NFR-1…NFR-8 (states, a11y, plain text, i18n) → кроки 11–17 → client tests; `pnpm arch` зелений
  - [ ] server: `scripts/check.sh server full --it`, client: `scripts/check.sh client full --build` (build — у копії в scratchpad), depcruise і `pnpm arch` без нових порушень

## 2. Аналіз вимог
| ID | Вимога (≤1 рядок) | Проблема | Як закрито |
|---|---|---|---|
| S21 AC-1…AC-9 | Draft з finding, scope file/pr, `location_in_diff`, `existing_case_id` | Повнота: draft `too_large` при scope `pr` може важити мегабайти | A-6 |
| S21 AC-10…AC-13, AC-15…AC-16 | Save з перевірками head/дубля/confirm/overlap/size | Узгодженість: дубль між двома паралельними POST | Унікальний індекс на `source_finding_id` → 409 (крок 3, 5) |
| S21 AC-14 | 422 `eval_case_invalid` з полем | Zod type-provider віддає 422 `validation_error` до handler для `kind`/`scope`/типів | A-3 |
| S21 AC-17…AC-22 | List зі статусом, PUT, DELETE, version +1, cascade, set null | — | OK (крок 3: FK cascade / set null) |
| S21 AC-23 | `eval_case_id` на кожному finding record | Клієнтські й MCP fixtures будують `FindingRecord` без поля | A-2 |
| S21 AC-24…AC-27 | Атомарний snapshot + config, читається лише snapshot | Конкурентність: case CRUD паралельно зі створенням run | Блокування рядка `eval_sets` `FOR UPDATE` в одному `uow.run` (крок 5, 6) |
| S21 AC-28…AC-31 | 422 no cases / >50, 409 active, 400 no_api_key | Конкурентність: два POST одночасно | Частковий унікальний індекс «один активний run на агента» (крок 3) |
| S21 AC-32, AC-33, AC-65 | Engine отримує лише frozen input; без intent і repo-intel; body як untrusted | — | Runner не має таких deps узагалі (крок 6) |
| S21 AC-34…AC-37 | Результат case, errored, done/failed | Повнота: статус result, поки run іде; вартість errored case | A-4, A-5 |
| S21 AC-38 | Reaper на boot | — | крок 7 (app.ts, поруч із reaper для reviews) |
| S21 AC-39…AC-42 | Reads і поля summary | — | OK |
| S21 AC-43…AC-50 | Scorer | — | OK, domain (крок 4) |
| S21 AC-51…AC-57 | Compare, dashboard, stale | — | OK |
| S21 AC-58…AC-60 | 404 / 422 uuid / 429 | Rate limit вимкнено під `NODE_ENV=test` | Окремий it-тест з env `development` (передача) |
| S21 AC-61 | Byte-identical контракти | Копії shared розійшлися (`knowledge.ts`, `eval-ci.ts`) | Новий `contracts/eval.ts` імпортує лише `zod` і `./findings.js`; parity-тест порівнює обидва файли (Q-1) |
| S21 AC-62…AC-64 | Sensitivity, log, без секретів і шляхів | Помилки адаптерів можуть містити абсолютний шлях | Domain `redactErrorText` (крок 4) |
| S21 NFR-1 | p95 < 300 ms на обсязі | p95 у testcontainers нестабільний | P-4 |
| S21 NFR-4 | Template-таблиці без даних замінюються | drizzle-kit питає «created or renamed?» (TTY) | P-2: два послідовні generate (крок 3) |
| S21 NFR-6 | `pnpm verify:l06` | INSIGHTS: «package.json skip-worktree» | Перевірено: `git ls-files -v` → `H`, запис застарів; скрипт додається штатно (крок 9) |
| S21 Q-1/Q-2/Q-3 | Питання «для planner» | — | Закрито в розд. 6 і A-1, A-7 |
| S22 AC-1…AC-4 | Дія на картці / «In eval set» | AC-3 потрібен агент case, а `FindingRecord` несе лише `eval_case_id` | A-8; P-1 |
| S22 AC-5…AC-15 | Стани модалки | — | OK (крок 12) |
| S22 AC-16…AC-22 | Evals tab, cases, metrics, edit, delete | AC-19: дельта відносно попереднього `done` | Чиста функція в клієнті з `GET /agents/:id/eval-runs` (A-9) |
| S22 AC-23…AC-29 | Run, poll 2 s, refresh, errors | AC-23 «at least N model calls» для map-reduce/auto | N = кількість cases як нижня межа (A-7) |
| S22 AC-30 | Stale banner | `stale` є лише в dashboard (S21 AC-55/57) | A-10 |
| S22 AC-31…AC-39 | History + Compare | S22 Q-2: розміщення | Modal; фокус через promoted focus-trap |
| S22 AC-40…AC-44 | Dashboard + nav | — | OK; `activeKeyFor` уже повертає `eval` для `/eval` |
| S22 AC-45…AC-50 | States, a11y, plain text | Vendored `Modal` без focus trap і Esc; `Button` не пробрасує ref | P-3 (застосовано), span-ref |
| S22 NFR-1…NFR-8 | perf, cost, security, compat, a11y, i18n | Лише локаль `en` | I18N тільки для `en` |

### Рекомендації
- P-1. Додати `eval_case_agent_id` у `FindingRecord`, щоб «In eval set» не робило окремого `GET /eval-cases/:id` — змінює контракт поза spec — потребує рішення користувача. У плані: lazy-запит (A-8).
- P-2. Міграція двома `pnpm db:generate`: 0016 лише DROP template-таблиць, потім 0017 з CREATE — обхід TTY-quirk — застосовано в кроці 3.
- P-3. Підняти `use-focus-trap.ts` з `CreateSkillModal/` у `client/src/lib/use-focus-trap.ts` (три споживачі) — застосовано в кроці 12.
- P-4. NFR-1 p95 перевіряти it-тестом із засіяним обсягом і м'якою межею; якщо нестабільно в CI — ручний замір у demo.
- P-5. Назва модуля — `evals` (`eval` не може бути ідентифікатором import у strict ESM) — застосовано в кроці 4.
- P-6. Перевірка «у diff» для expectation і draft — через наявний `groundFindings` з reviewer-core (синтетичний finding); engine не міняємо (NG-13) — застосовано в кроці 4.
- P-7. Cases виконуються послідовно (concurrency 1); паралельність — поза MVP — потребує рішення користувача.

## 3. Режим виконання (спитати користувача)
- Рекомендація: **multi-agent** — крос-модульна зміна (server + client + обидві копії shared), `CONTRACT` і `DB`, новий серверний модуль, 17 кроків, багато нових тестів, untrusted input (diff, PR body).
- multi-agent: implementer → plan-verifier (completeness) → test-writer → `/code-review` + `/security-review` → architecture-reviewer ∥ plan-verifier (final) ∥ cross-vendor → doc-writer.
- single-agent: головна сесія виконує кроки й передачі розділу 9 сама; рецензенти — за запитом користувача.
- Частини для implementer: A — кроки 1–3 (contract, test-update, DB) · B — 4–9 (server module, reviews, verify script) · C — 10–14 (client data, i18n, modal, finding card) · D — 15–17 (Evals tab, Compare, Dashboard).

## 4. Використаний контекст
- Spec / ADR: SPEC-21, SPEC-22, `specs/eval-pipeline.md`; `server/docs/adr/0001-onion-architecture.md`.
- INSIGHTS, які треба застосувати:
  - `server/INSIGHTS.md`: «ALWAYS wrap new multi-writes in uow.run and thread tx through every call in it, reads included» → створення/оновлення/видалення case + version, створення run + snapshot, запис результату + лічильник.
  - «NEVER combine MockUnitOfWork with a real repository» → сервісні unit-тести на in-memory `EvalStore`.
  - «`pnpm db:generate` needs a TTY…» → P-2; якщо prompt усе ж з'явиться — pty.
  - «ALWAYS pass `date.toISOString()` with a `::timestamptz` cast in raw sql fragments» → репозиторій evals.
  - «buildApp reaps 'running' agent_runs on boot» → так само для eval reaper в it-тесті.
  - «Rate limit is off under NODE_ENV=test» → тест 429 з env `development`.
  - «new-module.mjs … delete the generated test/<name>-service.test.ts placeholder» → крок 4.
  - «typecheck skips server/test».
  - «Budget cuts with String.slice can split a surrogate pair» → `redactErrorText` ріже по code points.
  - «Skills are trusted instructions … NEVER wrap skills as untrusted» → `renderSkills`.
  - «`server/package.json` is skip-worktree» → застаріло (перевірено `H`).
  - `client/INSIGHTS.md`: «ALWAYS `import type` from shared and mirror runtime constants in src/lib» → `src/lib/eval.ts`.
  - «Any growth of a baselined fat page.tsx fails `pnpm arch`» → `agents/[id]/page.tsx` (baseline 75) лише in-place у `VALID_TABS`; `pulls/[number]/page.tsx` не чіпаємо.
  - «cancelQueries in onMutate … pair it with invalidateQueries in onSettled» → mutation-хуки eval.
  - «vendored `Button` is not ref-forwarding, so wrap it in a span ref» → кнопка Compare.
  - «NEVER build in client/ while the user's dev server runs … delete src/test and *.test.* from the copy» → `pnpm build` тільки в копії в scratchpad.
  - «use `fireEvent`»; «pass `now={new Date()}`» → для test-writer.
  - «Shared RunCostBadge reads the `common` namespace» → тести передають `common`.
- Зразок у коді: `server/src/modules/conventions/`, `server/src/modules/pulls/`, `server/src/modules/reviews/run-executor.ts`, `client/src/lib/hooks/conventions.ts`, `CreateSkillModal/`.

## 5. Зачеплені модулі та шари
| Модуль | Шар / зона | Файли (існує / новий) | Скіли |
|---|---|---|---|
| shared ×2 | Domain contract | `contracts/eval.ts` (новий), `index.ts`, `review-api.ts`, `knowledge.ts`, `eval-ci.ts` — в `server/src/vendor/shared` і `client/src/vendor/shared` | zod |
| server | DB | `src/db/schema/eval.ts`, `src/db/schema.ts`, `src/db/migrations/0016_*`, `0017_*` (нові) | drizzle-orm-patterns, postgresql-table-design |
| server | modules/evals | `constants.ts`, `types.ts`, `domain/{draft,validation,scoring,compare,stale,snapshot,redact}.ts`, `ports.ts`, `repository.ts`, `service.ts`, `runner.ts`, `routes.ts` (нові) | onion-architecture, fastify-best-practices, security |
| server | composition root / boot | `src/platform/container.ts`, `src/modules/index.ts`, `src/app.ts` | onion-architecture |
| server | reviews (legacy) | `src/modules/reviews/helpers.ts`, `service.ts` | onion-architecture |
| server | config / tests | `package.json`, `test/contracts.test.ts` | — |
| client | data | `src/lib/eval.ts`, `src/lib/hooks/eval.ts`, `src/lib/use-focus-trap.ts` (нові) | frontend-ui-architecture |
| client | UI | `src/components/eval-case-modal/` (новий); `FindingCard/_components/EvalCaseAction/` (новий); `FindingCard.tsx`, `FindingsPanel.tsx`, `DiffTab.tsx`; `AgentEditor/{constants.ts,AgentEditor.tsx}`, `AgentEditor/_components/EvalsTab/**` (новий); `agents/[id]/page.tsx`; `src/app/eval/page.tsx` + `_components/EvalDashboardView/` (нові); `src/vendor/ui/nav.ts`; `CreateSkillModal.tsx` | frontend-ui-architecture, next-best-practices, react-best-practices |
| client | i18n | `messages/en/eval.json` (переписується), `messages/en/agents.json` | frontend-ui-architecture S3 |

## 6. Контракти
- `@devdigest/shared` (Q-1). Новий `contracts/eval.ts`, **byte-identical** в обох копіях; імпортує лише `zod` і `{ Finding } from './findings.js'`. Provider і strategy — локальні неекспортовані `z.enum`. Barrel: `export * from './contracts/eval.js'` в обох `index.ts`. Template-контракти `EvalPerTrace`, `EvalRun`, `EvalOwnerKind`, `EvalCase` (`knowledge.ts`) і `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` (`eval-ci.ts`) **видаляються** з обох копій (споживач лише `server/test/contracts.test.ts`); також import `EvalRun`/`EvalOwnerKind` у `eval-ci.ts`. `PluginEvalCase` без змін. Схеми (snake_case):
  - `EvalExpectationKind` = `must_find|must_not_flag`; `EvalExpectation {kind, file, start_line:int, end_line:int, severity?, category?, title?}`; `EvalCaseScope` = `file|pr`.
  - `EvalDraftQuery {scope?}`; `EvalCaseDraft {source_finding_id, name, agent:{id,name}|null, expectation, scope, input_diff, input_bytes:int, too_large, pr_title, pr_body:string|null, head_sha, location_in_diff, existing_case_id:string|null}`.
  - `EvalCaseInput {source_finding_id:uuid, scope, head_sha, name, notes?:string|null, expectations: EvalExpectation[], confirm_must_not_flag?:boolean}` (агент у path); `EvalCaseUpdate {name, notes?, expectations, confirm_must_not_flag?}`. Лише структурні типи; правила «Case validation» — у domain (A-3).
  - `EvalCaseStatus` = `pass|fail|errored|never_run`; `EvalCaseLatest {run_id, status:'scored'|'errored', found, must_find_total, false_positives}`; `EvalCase {id, agent_id, source_finding_id|null, name, notes|null, scope, expectations, input_diff, input_bytes, pr_title, pr_body|null, head_sha, created_at, updated_at, status, latest|null}`; `EvalCasesResponse {dataset_version:int, cases}`.
  - `EvalRunStatus` = `queued|running|done|failed`; `EvalSkillSnapshot {id, name, version, description, body}`; `EvalRunConfig {agent_version, provider, model, system_prompt, strategy, skills}`.
  - `EvalRunSummary {id, agent_id, agent_name, status, error|null, created_at, finished_at|null, agent_version, provider, model, dataset_version, snapshot_hash, case_count, cases_finished, cases_passed, cases_errored, recall|null, precision|null, citation_pass_rate|null, invalid_citations, unlabelled, cost_usd|null, duration_ms|null}`.
  - `EvalMatchLabel` = `tp|fp|unlabelled`; `EvalCaseResult {case_id, name, position, status:'pending'|'scored'|'errored', passed, found, must_find_total, false_positives, unlabelled, grounded, invalid_citations, expectations, findings:(Finding & {label})[], dropped:{finding, reason}[], tokens_in, tokens_out, cost_usd|null, duration_ms|null, error|null}`; `EvalRunDetail {summary, config, results}`.
  - `EvalCompareQuery {base:uuid, head:uuid}`; `EvalCompareLabel` = `fixed|regressed|unchanged_pass|unchanged_fail|only_base|only_head`; `EvalCompare {base, head, base_config, head_config, same_dataset, deltas:{recall, precision, citation_pass_rate, invalid_citations, cases_passed, cost_usd}, cases:{case_id, name, label}[]}`.
  - `EvalDashboardRow {agent_id, name, provider, model, case_count, dataset_version, latest_run|null, latest_done_run|null, stale}`; `EvalDashboard {agents, recent_runs (≤20)}`.
  - `review-api.ts` (обидві копії): `FindingRecord.eval_case_id: z.string().nullish()` (A-2).
- API (модуль `evals`, `/:id` через `IdParams`, відповіді через `response`-схеми):
  - `GET /findings/:id/eval-case-draft?scope` → 200 `EvalCaseDraft`
  - `POST /agents/:id/eval-cases` → 201 `EvalCase`
  - `GET /agents/:id/eval-cases` → 200 `EvalCasesResponse`
  - `GET|PUT|DELETE /eval-cases/:id` → 200 / 204
  - `POST /agents/:id/eval-runs` → 202 `EvalRunSummary`, rate limit `{max:5, timeWindow:'1 minute', keyGenerator: workspaceRateLimitKey(container)}`
  - `GET /agents/:id/eval-runs` → 200 `EvalRunSummary[]`
  - `GET /eval-runs/compare?base&head` → 200 `EvalCompare`
  - `GET /eval-runs/:id` → 200 `EvalRunDetail`
  - `GET /eval/dashboard` → 200 `EvalDashboard`
  - Коди помилок — за SPEC-21 через `AppError`; 409 `eval_run_active` / `eval_case_exists` несуть `details.id`; 400 `no_api_key` — `details.provider`; 422 `eval_case_invalid` — `details.field`.
- DB (Q-2). 0016: `DROP` template `eval_runs`, `eval_cases`. 0017:
  - `eval_sets` (`agent_id` PK FK agents CASCADE, `workspace_id` FK, `dataset_version int default 0`, `updated_at`)
  - `eval_cases` (`id`, `workspace_id` FK, `agent_id` FK CASCADE, `source_finding_id` FK findings SET NULL + **unique**, `name`, `notes`, `scope`, `input_diff`, `pr_title`, `pr_body`, `head_sha`, `expectations jsonb`, `created_at`, `updated_at`; index `(agent_id, created_at)`)
  - `eval_runs` (`id`, `workspace_id`, `agent_id` FK CASCADE, `status`, `error`, `config jsonb`, `dataset_version`, `snapshot_hash`, `case_count`, `cases_finished`, `cases_passed`, `cases_errored`, `recall`/`precision`/`citation_pass_rate`, `invalid_citations`, `unlabelled`, `cost_usd`, `duration_ms`, `created_at`, `started_at`, `finished_at`; indexes `(agent_id, created_at desc)`, `(workspace_id, created_at desc)`; **partial unique** `(agent_id) WHERE status IN ('queued','running')`)
  - `eval_run_results` (`id`, `run_id` FK CASCADE, `position`, `case_id` **без FK**, `case_snapshot jsonb`, `status` `pending|scored|errored`, `passed`, `result jsonb`, `tokens_in`, `tokens_out`, `cost_usd`, `duration_ms`, `error`; unique `(run_id, position)`, index `(case_id)`)
- UI: маршрут `/eval`; `/agents/:id?tab=evals`. Компоненти: `EvalCaseModal`, `EvalCaseAction`, `EvalsTab`, `CompareModal`, `EvalDashboardView`. i18n-namespace `eval`, `agents.editor.tabs.evals`. Nav: `{ key: "eval", label: "Eval Dashboard", icon, href: "/eval" }` після `conventions`.

## 7. Кроки
### Крок 1. Eval contract set + `eval_case_id` на FindingRecord
- Тип: CONTRACT
- Модуль / файли: `{server,client}/src/vendor/shared/contracts/eval.ts` (новий), `{…}/index.ts`, `{…}/contracts/review-api.ts`, `{…}/contracts/knowledge.ts`, `{…}/contracts/eval-ci.ts`
- Вимоги: S21 AC-7, AC-23, AC-39, AC-42, AC-51, AC-55, AC-61, NFR-4; S22 NFR-4
- Що зробити: написати `eval.ts` за розд. 6 і скопіювати байт-у-байт; видалити template Eval* з обох копій (решта drift лишається, NG-9); barrel-export; header-коментар `index.ts` однаковий в обох копіях; `eval_case_id` у `FindingRecord`.
- Скіл → правило: zod; onion OA-D2; FUA-C5
- Перевірка: `diff` трьох пар файлів → порожньо; `scripts/check.sh server fast`; `scripts/check.sh client fast`; `cd reviewer-core && npm run typecheck`; `cd mcp && npm run typecheck`
- Залежить від: —

### Крок 2. Прибрати template EvalRun з contract-тесту
- Тип: TEST-UPDATE
- Модуль / файли: `server/test/contracts.test.ts`
- Вимоги: S21 NFR-4
- Що зробити: видалити import `EvalRun` і блок `EvalRun.parse(...)`; перейменувати тест на «Conformance / Onboarding / MemoryItem».
- Перевірка: `cd server && pnpm exec vitest run test/contracts.test.ts`
- Залежить від: 1

### Крок 3. Run-level схема eval і міграції 0016/0017
- Тип: DB
- Модуль / файли: `server/src/db/schema/eval.ts`, `server/src/db/schema.ts`, `server/src/db/migrations/0016_*.sql`, `0017_*.sql` + `meta/*`
- Вимоги: S21 AC-12, AC-20…AC-22, AC-25, AC-30, AC-38, NFR-4
- Що зробити: (a) прибрати `evalCases`/`evalRuns` → `pnpm db:generate` (лише DROP); (b) додати `evalSets`, `evalCases`, `evalRuns`, `evalRunResults` за розд. 6 (partial unique через `uniqueIndex(...).on(t.agentId).where(sql\`status in ('queued','running')\`)`) → `pnpm db:generate` (лише CREATE); (c) третій `pnpm db:generate` → «No schema changes». `conformanceChecks`/`composedReviews` не чіпати. `db:migrate` на dev-DB не запускати.
- Скіл → правило: drizzle-orm-patterns; postgresql-table-design; P-2
- Перевірка: `pnpm db:generate` → «No schema changes»; `scripts/check.sh server fast`; міграції в `eval.it.test.ts`
- Залежить від: 1

### Крок 4. Модуль `evals`: scaffold + чистий domain
- Тип: API
- Модуль / файли: `node .claude/skills/onion-architecture/scripts/new-module.mjs evals --table evalCases`, далі `server/src/modules/evals/{constants,types}.ts`, `domain/{draft,validation,scoring,compare,stale,snapshot,redact}.ts`; видалити згенерований `server/test/evals-service.test.ts`.
- Вимоги: S21 AC-2, AC-3, AC-5, AC-7, AC-8, AC-14, AC-15, AC-16, AC-43…AC-50, AC-52, AC-53, AC-57, AC-64
- Що зробити:
  - `constants.ts`: `EVAL_INPUT_MAX_BYTES = 200*1024`, `EVAL_MAX_CASES = 50`, `EVAL_MAX_EXPECTATIONS = 20`, `EVAL_NAME_MAX = 120`, `EVAL_NOTES_MAX = 2000`, `EVAL_FILE_MAX = 500`, `EVAL_DRAFT_NAME_MAX = 60`, `EVAL_RUNS_LIST_LIMIT = 50`, `EVAL_RECENT_RUNS = 20`, `EVAL_CASE_TIMEOUT_MS = 300_000`, `EVAL_ERROR_TEXT_MAX = 500`, `EVAL_RUN_LOG_MESSAGE = 'eval: run finished'`.
  - `draft.ts`: `draftName`, `proposeExpectation`, `fileDiffBlock(raw, path)` (header `diff --git a/… b/<path>` з точним ` b/<path>`), `scopedInput`, `inputBytes` (UTF-8), `locationInDiff` через `parseUnifiedDiff` + `groundFindings` (P-6), `evalTaskLine`.
  - `validation.ts`: `validateCase(input, raw)` за таблицею «Case validation»; `findOverlap(expectations)`.
  - `scoring.ts`: `scoreCase(grounded, dropped, expectations)`; `aggregateRun(results, caseCount)` (null при 0; cost — A-5).
  - `compare.ts`: `labelCases`, `metricDeltas`, `sameDataset`.
  - `stale.ts`: `isStale(current, lastDone)`.
  - `snapshot.ts`: `snapshotHash(cases)` — sha256 від канонічного JSON.
  - `redact.ts`: `redactErrorText(msg)` — абсолютні шляхи → `<path>`, key-подібні токени → `<redacted>`, обрізка по code points.
  - Усе — чисті функції без I/O.
- Скіл → правило: onion OA-L2, OA-D1, OA-L3; security
- Перевірка: `scripts/check.sh server fast server/src/modules/evals`
- Залежить від: 3

### Крок 5. Ports + Drizzle repository
- Тип: API
- Модуль / файли: `server/src/modules/evals/ports.ts`, `repository.ts`
- Вимоги: S21 AC-10, AC-12, AC-17…AC-20, AC-24…AC-30, AC-34, AC-36…AC-41, AC-55, AC-56, AC-58
- Що зробити: `EvalStore` з `tx?: TxHandle` через `executor(this.db, tx)`: `lockSet` (upsert + `FOR UPDATE`), `bumpVersion`, `datasetVersion`, `insertCase` (23505 → `{conflict}`), `updateCase`, `deleteCase`, `getCase`, `listCases`, `caseIdByFinding`, `caseIdsByFindings`, `latestCaseStatuses` (`DISTINCT ON`), `activeRun`, `insertRunWithSnapshot` (23505 → `{conflict}`), `markRunning`, `saveCaseResult` + `incrementFinished`, `finishRun`, `getRun`, `listRuns`, `runResults`, `latestRunPerAgent`, `latestDoneRunPerAgent`, `recentRuns`, `agentsWithEval`, `reapInterrupted`. Mapper поруч; дати — `toISOString()` + `::timestamptz`.
- Скіл → правило: onion OA-R1…OA-R4, OA-D2; drizzle-orm-patterns
- Перевірка: `scripts/check.sh server fast`
- Залежить від: 4

### Крок 6. EvalsService (use cases) + EvalRunner
- Тип: API
- Модуль / файли: `server/src/modules/evals/service.ts`, `runner.ts`, `types.ts`
- Вимоги: S21 AC-1…AC-20, AC-24…AC-37, AC-39…AC-41, AC-51, AC-54…AC-57, AC-62…AC-65; NFR-2, NFR-3, NFR-5
- Що зробити:
  - deps: `store`, `uow`, `findings: FindingSource`, `prDiff: PrDiffSource`, `agents: AgentEvalSource`, `llm(provider)`, `schedule(job)`, `now()`, `log`.
  - Методи: `draft`, `createCase` (404 → undecided 422 → `head_sha` 409 → too_large 422 → confirm 422 → validate 422 → overlap 422 → `uow.run{lockSet, insertCase, bumpVersion}` → 409 exists), `getCase`, `listCases`, `updateCase`, `deleteCase` (у `uow.run` з bump), `startRun` (404 → no cases 422 → >50 422 → active 409 → `no_api_key` 400 → `uow.run{lockSet, cases + version, insertRunWithSnapshot}` → `schedule` → 202), `getRun`, `listRuns`, `compare` (422 `eval_compare_invalid`), `dashboard`, `reapInterrupted`, `caseIdsForFindings`.
  - `EvalRunner.execute(runId)`: читає лише `config` і `case_snapshot`; `markRunning`; на кожен case `reviewPullRequest({systemPrompt, model, diff, llm, strategy, skills: renderSkills(config.skills).blocks, prDescription: pr_body, task: evalTaskLine(pr_title), sessionId})` під `withTimeout`; без intent/callers/repoMap; `scoreCase` → `uow.run{saveCaseResult, incrementFinished}`; помилка → case `errored` з `redactErrorText`; наприкінці `aggregateRun` → `done`/`failed` → один `log.info` без prompt/diff/findings.
  - Мережевий виклик ніколи не всередині `uow.run`.
- Скіл → правило: onion OA-A1…OA-A4, OA-B1, OA-P1; security
- Перевірка: `scripts/check.sh server fast`
- Залежить від: 5

### Крок 7. Routes, wiring, boot reaper
- Тип: API
- Модуль / файли: `server/src/modules/evals/routes.ts`, `server/src/platform/container.ts`, `server/src/modules/index.ts`, `server/src/app.ts`
- Вимоги: S21 AC-1, AC-10, AC-17…AC-19, AC-24, AC-38, AC-39, AC-41, AC-51, AC-55, AC-58…AC-60
- Що зробити: thin-routes за розд. 6 (`compare` до `/eval-runs/:id`); container-getter `evals` збирає deps (`reviewRepo.findingContext`, `agentsRepo`, `loadDiff`, `this.llm`, `schedule` з логуванням помилок, `uow`, `log`); `app.ts`: `await container.evals.reapInterrupted()` після reviews reaper у non-fatal try/catch.
- Скіл → правило: onion OA-F1, OA-F2, OA-F4, OA-C1; fastify-best-practices
- Перевірка: `scripts/check.sh server fast`; depcruise (`oa-routes-thin`)
- Залежить від: 6

### Крок 8. `eval_case_id` у відповідях reviews
- Тип: API
- Модуль / файли: `server/src/modules/reviews/helpers.ts`, `server/src/modules/reviews/service.ts`
- Вимоги: S21 AC-23, NFR-4
- Що зробити: `findingRowToDto` повертає `eval_case_id: null`; `reviewsForPull` одним викликом `this.container.evals.caseIdsForFindings(ws, ids)` проставляє значення.
- Скіл → правило: onion OA-B1
- Перевірка: `scripts/check.sh server fast server/src/modules/reviews`
- Залежить від: 7

### Крок 9. Скрипт `verify:l06`
- Тип: CONFIG
- Модуль / файли: `server/package.json`
- Вимоги: S21 NFR-6
- Що зробити: `"verify:l06": "vitest run test/eval"` (охоплює `test/eval-*.test.ts` і `test/eval.it.test.ts`, який пропускається без Docker).
- Перевірка: `cd server && pnpm verify:l06`; `scripts/check.sh server full --it`
- Залежить від: 8

### Крок 10. Клієнтський data layer eval
- Тип: UI-DATA
- Модуль / файли: `client/src/lib/eval.ts`, `client/src/lib/hooks/eval.ts` (нові)
- Вимоги: S22 AC-4, AC-6, AC-11, AC-21…AC-26, AC-28, AC-33, AC-41…AC-46; NFR-1, NFR-4
- Що зробити: `lib/eval.ts` — дзеркальні константи (`EVAL_INPUT_MAX_BYTES`, `EVAL_POLL_MS = 2000`, `ACTIVE_RUN_STATUSES`), `formatRate`, `signedDelta`. `lib/hooks/eval.ts` — `evalKeys`, query-хуки (`useEvalRun` з `refetchInterval` 2000 при `queued|running`), мутації (`useCreateEvalCase` інвалідовує `cases`, `dashboard`, `reviewsKeys.pull(prId)`; `useStartEvalRun` на 409 повертає `details.id`), `useEvalRunSync`. `cancelQueries` → обов'язково `invalidateQueries` в `onSettled`. Лише `import type` з shared.
- Скіл → правило: frontend-ui-architecture FUA-D1…D4, C4, C5
- Перевірка: `scripts/check.sh client fast`
- Залежить від: 1, 7

### Крок 11. Рядки i18n
- Тип: I18N
- Модуль / файли: `client/messages/en/eval.json` (переписати), `client/messages/en/agents.json` (`editor.tabs.evals`)
- Вимоги: S22 NFR-8
- Що зробити: namespaces `card`, `caseModal`, `evalsTab`, `history`, `compare`, `dashboard`, `errors`, `common`; ICU plural; тексти з AC.
- Перевірка: `cd client && pnpm test`
- Залежить від: —

### Крок 12. Focus trap у lib + спільна EvalCaseModal
- Тип: UI
- Модуль / файли: `use-focus-trap.ts` → `client/src/lib/use-focus-trap.ts` (оновити import у `CreateSkillModal.tsx`); `client/src/components/eval-case-modal/{EvalCaseModal.tsx,helpers.ts,constants.ts,index.ts}`
- Вимоги: S22 AC-4…AC-15, AC-21, AC-48…AC-50; NFR-3, NFR-7
- Що зробити: `mode: draft|edit`. Draft: scope-toggle зі збереженням редагувань (`mergeDraft`), agent picker, confirm-checkbox для `must_not_flag`, warning `location_in_diff`, `existing_case_id` → link без Save, `too_large` → Save вимкнено, помилки inline за `details.field`, `eval_case_head_changed` → «Reload draft», Retry, toast з переходом на `/agents/<id>?tab=evals`. Edit: 1–20 expectations, input read-only, PUT. Diff/body/notes — тільки текст (AC-50). Tailwind-токени.
- Скіл → правило: frontend-ui-architecture P3, P6, I1, S1–S3, D3
- Перевірка: `scripts/check.sh client fast`; `pnpm arch`
- Залежить від: 10, 11

### Крок 13. Дія «Add to eval set» / «In eval set» на FindingCard
- Тип: UI
- Модуль / файли: `…/FindingCard/_components/EvalCaseAction/` (новий), `FindingCard.tsx`, `FindingsPanel.tsx`, `DiffTab.tsx` (прокинути `prId`). `pulls/[number]/page.tsx` не чіпати.
- Вимоги: S22 AC-1…AC-4, AC-11, NFR-4
- Що зробити: дія лише для accepted/dismissed; `eval_case_id` → `InEvalSetLink` (A-8); інакше модалка в draft-режимі, повернення фокусу через span-ref.
- Скіл → правило: frontend-ui-architecture P2, P5, I3, S2
- Перевірка: `scripts/check.sh client fast`; `pnpm arch`
- Залежить від: 12

### Крок 14. Namespace `eval` у наявних тестах finding
- Тип: TEST-UPDATE
- Модуль / файли: `FindingCard.test.tsx`, `FindingsPanel.test.tsx`, `DiffTab.test.tsx`
- Що зробити: додати `eval` messages у provider; assertions не міняти.
- Перевірка: `cd client && pnpm exec vitest run src/app/repos`
- Залежить від: 13

### Крок 15. Вкладка Evals у Agent Editor
- Тип: UI
- Модуль / файли: `agents/[id]/page.tsx` (лише `VALID_TABS`, net-zero), `AgentEditor/constants.ts`, `AgentEditor.tsx`, `AgentEditor/_components/EvalsTab/**` (нові: `EvalCaseList`, `EvalMetricCards`, `EvalRunControls`, `StaleBanner`, `EvalRunHistory`)
- Вимоги: S22 AC-16…AC-33, AC-45…AC-47, AC-49; NFR-1, NFR-2
- Що зробити: список cases (порожній стан, статус іконка + текст, «found x of y · flagged z», Edit, Delete з confirm); 4 metric cards + invalid citations (`metricDeltas` між двома останніми `done`); «Run all evals (N)» + hint `v… · d… · N cases · at least N model calls`; прогрес з активного run (відновлення polling); 409 → прогрес активного; `no_api_key` → link `/settings/api-keys`; `failed` → текст; StaleBanner з dashboard (A-10); History з чекбоксами, Compare при рівно 2 `done`, base — старший; `aria-label`.
- Скіл → правило: frontend-ui-architecture P1, P2, C1, C2, D5, S1–S3
- Перевірка: `scripts/check.sh client fast`; `pnpm arch` (FUA-P1 baseline 75)
- Залежить від: 12

### Крок 16. Compare modal
- Тип: UI
- Модуль / файли: `EvalsTab/_components/CompareModal/{CompareModal.tsx,helpers.ts,index.ts}`
- Вимоги: S22 AC-33…AC-39, AC-46…AC-48, AC-50
- Що зробити: «v<base> → v<head>»; 4 картки old → new зі знаком і ▲/▼; warning `same_dataset:false`; fixed/regressed; таблиця config з позначкою відмінностей; `promptLineDiff` (LCS по рядках, `+`/`-`, «No prompt change»); focus trap; Esc/Close повертають фокус на Compare.
- Скіл → правило: frontend-ui-architecture C2, S1–S3, P2
- Перевірка: `scripts/check.sh client fast`; `pnpm arch`
- Залежить від: 15

### Крок 17. Eval Dashboard + nav
- Тип: UI
- Модуль / файли: `client/src/app/eval/page.tsx` (thin), `client/src/app/eval/_components/EvalDashboardView/`, `client/src/vendor/ui/nav.ts`
- Вимоги: S22 AC-40…AC-47, NFR-1
- Що зробити: рядки агентів (Last run, метрики, badge «Stale» з текстом), клік/Enter → `/agents/<id>?tab=evals`; «Recent eval runs · all agents»; порожній стан; помилка + Retry; locale formatter.
- Скіл → правило: frontend-ui-architecture P1, N1, S3, I5
- Перевірка: `scripts/check.sh client full --build` (build — у копії в scratchpad); `pnpm arch`
- Залежить від: 15

## 8. Тест-план
| Suite | Команда | Коли запускати | Що має покрити |
|---|---|---|---|
| server-unit | `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'` | після кроків 2, 4–9 | contracts.test без EvalRun; reviews helpers з `eval_case_id: null` |
| server arch | `nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err` | кінець частини B | без нових порушень |
| server-integration | `cd server && pnpm exec vitest run .it.test` | кінець частини B (Docker) | міграції 0016/0017; reviews/runs не зламались |
| verify | `cd server && pnpm verify:l06` | після test-writer | NFR-6 (a)–(e) |
| mcp / reviewer-core | `cd mcp && npm run typecheck && npm test`; `cd reviewer-core && npm run typecheck` | після кроку 1 | `FindingRecord` сумісний |
| client | `cd client && pnpm typecheck && pnpm test && pnpm arch` | після кроків 10–17 | наявні тести FindingCard/AgentEditor/nav зелені |

## 9. Передача іншим агентам
| Робота | Агент (multi-agent) | Після кроку | Що передати |
|---|---|---|---|
| `server/test/eval-scoring.test.ts`: AC-43…AC-50, EC-17…EC-21, NFR-1 (200 findings × 20 exp < 50 ms), `llm.calls` порожній | test-writer | 4 | domain `scoring.ts` |
| `server/test/eval-domain.test.ts`: AC-2, AC-3, AC-5, AC-8, AC-14, AC-15, draftName, `fileDiffBlock`, AC-52, AC-53, AC-57, `redactErrorText` (AC-64), `snapshotHash` | test-writer | 4 | domain-файли |
| `server/test/eval-service.test.ts` (in-memory `EvalStore` + `MockUnitOfWork`, fake schedule): AC-25…AC-37, AC-27 / NFR-6(b) (case змінено після `startRun` → `execute` бачить snapshot), AC-31…AC-33, AC-62…AC-65 | test-writer | 6 | ports, service, runner |
| `server/test/eval-sensitivity.test.ts`: fixture з 8 cases; fake `LLMProvider` залежний від system prompt; baseline / changed / bad → різні метрики, bad recall < baseline (AC-62, NFR-6(d)) | test-writer | 6 | runner + реальний `reviewPullRequest` |
| `server/test/eval-contract-parity.test.ts`: byte-порівняння `contracts/eval.ts` і `contracts/findings.ts` між копіями + fixtures parse (AC-61) | test-writer | 1 | шляхи обох копій |
| `server/test/eval.it.test.ts` (testcontainers, skip без Docker): маршрути розд. 6, AC-4, AC-6, AC-9…AC-13, AC-16…AC-22, AC-24, AC-28…AC-30, AC-38, AC-39…AC-42, AC-51, AC-54…AC-56, AC-58…AC-60 (env `development`), `eval_case_id` у `/pulls/:id/reviews`, NFR-1 (P-4) | test-writer | 8 | container overrides |
| Client tests: `EvalCaseModal`, `EvalCaseAction`, `EvalsTab` + діти, `CompareModal`, `EvalDashboardView` + nav, `lib/hooks/eval`, `lib/eval`; `fireEvent`, `now` у provider, namespaces `eval`/`agents`/`common` | test-writer | 17 | шляхи компонентів |
| README server/client, ADR `server/docs/adr/0005-eval-run-snapshot-storage.md` | doc-writer | після verified | план + specs |
| Рев'ю: `/code-review`, `/security-review`, architecture-reviewer, plan-verifier, cross-vendor | головна сесія / рецензенти | після implementer / test-writer | діапазон комітів |
| `pnpm db:migrate` на dev-DB, ручний sensitivity-run на реальній моделі, курування ≥ 8 cases через UI, скриншот compare, відео | користувач | після verified | — |

## 10. Ризики та архітектурні обмеження
- 23505 при гонці дубля case або другого активного run → repository мапить у domain-результат → 409, не 500.
- `withTimeout` не скасовує HTTP-запит адаптера; адаптери не міняємо, case стає `errored`.
- Великий PR: draft при `too_large` не передає diff клієнту (A-6).
- `FindingCard` і `AgentEditor` — legacy `styles.ts`; нові частини на Tailwind, ratchet не росте.
- `vendor/ui/nav.ts` — vendored; додається лише nav-item.
- `reviews/service.ts` — legacy service locator; новий виклик лише через фасад `container.evals`.

## 11. Поза межами
- P-1 (відхилено) і P-7 (паралельні cases).
- Усі NG SPEC-21/22: LLM-judge, trends і sparklines, cancel/replay/promote, SSE, MCP/CI, skill evals, authoring з нуля, Files input, кілька trials.
- e2e-флоу.
- Міграція `FindingCard`/`AgentEditor` з `styles.ts` на Tailwind.

## 12. Відкриті питання
- Q-1. Вирішено 2026-12-12: lazy `GET /eval-cases/:id` (A-8); P-1 відхилено.
- Q-2. Вирішено 2026-12-12: сума по scored cases (A-5).
- Q-3. Вирішено 2026-12-12: multi-agent.

## 13. Припущення
- A-1. Один файл `contracts/eval.ts` (імпорти `zod`, `./findings.js`); template Eval* видаляються.
- A-2. `FindingRecord.eval_case_id` — `z.string().nullish()`.
- A-3. Порушення типу/enum у body → 422 `validation_error` від type-provider; правила «Case validation» → 422 `eval_case_invalid` з `details.field`.
- A-4. Поки run іде, case result — `pending`; після reaper pending лишаються.
- A-5. Cost run — сума scored cases; `null`, якщо в будь-якого scored `null`; errored не входять.
- A-6. Draft `too_large: true` → `input_diff: ""` і справжній `input_bytes`.
- A-7. «at least N model calls» = кількість cases.
- A-8. «In eval set» отримує агента через `GET /eval-cases/:id`.
- A-9. Дельти metric cards рахує клієнт з `GET /agents/:id/eval-runs`.
- A-10. `stale` для Evals tab — з `GET /eval/dashboard`.
- A-11. 200 KB = 204 800 байт; cases послідовно; таймаут case 300 с.
- A-12. Compare — modal.
- A-13. Перший case дає `dataset_version` 1.
- A-14. Модуль сервера — `evals`.
