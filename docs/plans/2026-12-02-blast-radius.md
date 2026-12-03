# Development Plan: Blast Radius: карта впливу PR (server + client + MCP, M4 / L04)
Статус: verified · Дата: 2026-12-02 · Модулі: server, client, mcp, shared (обидві копії) · Spec: створюються в кроках 1–3 (`server/specs/M4-blast-radius.md`, `client/specs/M4-blast-radius.md`, оновлення `mcp/specs/M4-devdigest-mcp.md`)

> **Verified 2026-12-03** (рішення користувача). architecture-reviewer: PASS (повне рев'ю кроків 1–13 і дельта кроку 14). plan-verifier: 69/73 PASS, 0 MISSING, 0 UNVERIFIED. Пункти DoD-5, DoD-13, DoD-14 і AC-S4 мали статус PARTIAL лише тому, що хук верифікатора не дозволяє запускати ці команди. Їх доведено прогонами головної сесії: server integration 13 files / 62 passed (exit 0); client `pnpm build` exit 0; mcp `npm run build` exit 0 (у бандлі 0 входжень `@devdigest/shared`); Resync форку → `status: full` (476 файлів, `e8fba23`); живий `GET /pulls/:id/blast` (PR #2: 115 callers, 16 indirect, max_depth 2). Свідомо лишено без змін: MEDIUM OA-A4 (`AppError(…, 400)` у `blast/service.ts`, як у `pulls/service.ts`) і MEDIUM FUA-C1 (мапи в `BlastGraph.tsx` / `IndexDegradedNotice.tsx`).

> **Обсяг погодив користувач:** усе P1, P2 і P3. Робота йде на гілці `feature/L04`, де вже лежить незакомічена робота MCP (L04). Комітів план не передбачає. Наявних незакомічених змін поза файлами кроків не чіпати.
> **Дизайн-референс** (прототип `blast.jsx` і `screen_pr_detail.jsx`, витяг у scratchpad головної сесії) уже перенесено в кроки 10.x. Посилатися на scratchpad не треба.

## 1. Мета і Definition of Done
- **Мета.** Рев'юер на вкладці Overview сторінки PR бачить, що ще може зачепити diff. Блок «Blast radius» показує змінені символи, їхніх викликачів у форматі `file:line` (з посиланням на GitHub), HTTP-ендпоінти й крони, які від них залежать, чесну деградацію індексу з кнопкою Resync і список «Prior PRs touching these files». Claude Code отримує ту саму карту через MCP-інструмент `get_blast_radius`. Дані лише читаються з готового індексу repo-intel: без LLM і без повторного парсингу.
- **DoD** (кожен пункт перевіряється):
  - [ ] **DoD-1.** Три spec записано дослівно з кроків 1–3 і додано в індекси `server/specs/README.md`, `client/specs/README.md`, `mcp/specs/README.md`. Кроки 1–3.
  - [ ] **DoD-2.** `BlastDegradedReason`, `BlastStats`, `BlastFileFacts`, `BlastCallerHop`, `BlastDownstream`, `BlastRadiusResponse` і `PriorPrsResponse` є в `contracts/review-api.ts` обох копій shared, байт-у-байт однакові. Наявні `BlastRadius`, `DownstreamImpact`, `PrHistory` (`brief.ts`) не змінено. Перевірка: `diff` обох копій нічого не виводить. Крок 4.
  - [ ] **DoD-3.** Порт `GitHubClient.listMergedPullsTouching` і тип `PrFileTouch` є в обох `adapters.ts`, в `OctokitGitHubClient` (GraphQL, Zod-валідація, `ExternalServiceError`) і в `MockGitHubClient`. Крок 5.
  - [ ] **DoD-4.** Фасад `RepoIntelService.getBlastRadius` чесно ставить `reason`:
    - `flag_off`, коли repo-intel вимкнено;
    - `no_data`, коли рядка індексу немає;
    - `index_failed`, коли статус `failed`, і `degradedReason` рядка, коли статус `degraded`;
    - `index_partial` разом із даними, коли статус `partial`.
    
    Фасад не читає клон (ripgrep-fallback прибрано). Обходить граф викликів у ширину до `BFS_DEPTH` (2) лише по persistent-індексу (`references.decl_file` + `symbols`): викликачі викликачів мають `depth: 2` і `via`. Цикли й дублі відсікає visited на кожен кореневий символ. Файл оголошення відкидається на кожному хопі. Ліміт `MAX_CALLERS_PER_SYMBOL` діє **на символ** разом для всіх глибин, прямі першими. На хоп припадає не більше 2 запитів до БД. Повертає `indexedSha`. Не кидає помилок. Перевірка: наявний `test/repo-intel-facade-degraded.test.ts` зелений плюс нові тести (test-writer). Крок 6.
  - [ ] **DoD-5.** `GET /pulls/:id/blast` повертає тіло, валідне за `BlastRadiusResponse` (response-схема маршруту), а отже й за `BlastRadius`. Маршрут робить рівно один виклик `getBlastRadius`, LLM-порту в deps немає. Пише `info`-лог `source: 'repo-intel-index'`. Повертає 404 поза workspace і 422 для не-uuid. Перевірка: it-тест (test-writer) і depcruise. Крок 7.
  - [ ] **DoD-6 (P2).** Чиста функція `toBlastRadius` групує плаский `callers` за `viaSymbol`:
    - відкидає викликача з файлу, де символ оголошений;
    - обмежує групу `maxCallersPerSymbol` (усі глибини разом) і віддає `max_depth`; обидва значення приходять з `repo-intel/constants.ts` (`MAX_CALLERS_PER_SYMBOL`, `BFS_DEPTH`) через DI, без літерала;
    - зберігає `depth` і `via` кожного викликача; непрямі (depth > 1) рахуються в `stats.indirect_callers`;
    - збирає ендпоінти й крони з `factsByFile` за файлами викликачів **усіх глибин**;
    - сортує символи за `rank`;
    - будує `summary` з чисел;
    - передає `degraded`/`reason` далі.
    
    Перевірка: unit-тест (test-writer). Крок 7.
  - [ ] **DoD-7 (P3).** `GET /pulls/:id/history` повертає `PriorPrsResponse` (`PrHistory`): змерджені PR, що змінювали ті самі файли, без поточного PR. Джерело — лише порт GitHub. Без токена маємо 400 `github_unavailable`. Rate limit 30/хв. Перевірка: тести сервісу на `MockGitHubClient`. Крок 7.
  - [ ] **DoD-8.** `lib/hooks/blast.ts` містить `blastKeys`, `useBlastRadius`, `usePriorPrs`, `useResyncBlast`. У `repo-intel.ts` є фабрика `repoIntelKeys`. `pnpm arch` зелений. Крок 8.
  - [ ] **DoD-9.** Усі підписи блоку беруться з `client/messages/en/blast.json`, у JSX немає захардкоджених рядків. Крок 9.
  - [ ] **DoD-10 (P1).** На Overview, у правій колонці PR Brief, є блок «Blast radius». Що в ньому:
    - рядок підсумку: symbols / callers / endpoints / cron;
    - під кожним символом викликачі `file:line` як посилання `githubBlobUrl(repoFullName, ref ?? baseRef, file, line)`; непрямі (depth 2) вкладені під свого `via`-викликача з позначкою «via …»;
    - чіпи ендпоінтів;
    - текст `noDownstream` або `noSymbols`, коли викликачів немає;
    - окремий бейдж деградації з причиною.
    
    Перевірка: компонентні тести (test-writer), ручне відео. Крок 10.
  - [ ] **DoD-11 (P3).** У блоці є:
    - дерево, що згортається (перший символ відкритий);
    - перемикач Tree/Graph, граф на SVG без нової залежності;
    - крони окремим рядком від ендпоінтів;
    - символи, відсортовані за rank;
    - кнопка Resync біля бейджа (`POST /repos/:id/resync`, опитування `index-state`, рефетч карти);
    - акордеон «Prior PRs touching these files» з лічильником.
    
    Крок 10.
  - [ ] **DoD-12 (P1, MCP).** `get_blast_radius` викликає `GET /pulls/:id/blast` (repo `owner/name` + номер PR резолвляться так само, як у `run_agent_on_pr`). Інструмент має `readOnlyHint: true`, короткий опис без «Placeholder» і стислий текст з тими самими числами, символами, `file:line`, ендпоінтами й кронами, що й UI. Тіло карти загорнуто в `<devdigest-data>`. Невідомий repo або PR дає `isError` з наступним кроком. Перевірка: тести mcp. Кроки 11–12.
  - [ ] **DoD-14 (кроки 13–14).** Видалений у diff файл не робить індекс `partial`. Неповний індекс (`partial`/`degraded`/`failed`) перебудовується повністю **лише** на ручний Resync (`resyncRepo`), зокрема на тому самому SHA. `refreshIndex` (Refresh) лишається дешевим і не запускає другий повний прохід поруч із clone→index. Перевірка: unit-тести incremental (test-writer), `POST /repos/:id/resync` форку → `status: full`.
  - [ ] **DoD-13.** Лейни зелені:
    - server: `pnpm typecheck`, unit, depcruise; integration, якщо є Docker;
    - client: `pnpm typecheck`, `pnpm test`, `pnpm arch`, `pnpm build` (через копію в scratchpad, якщо запущено dev-сервер);
    - mcp: `npm run typecheck`, `npm run arch`, `npm run build`, `npm test`;
    - reviewer-core: `npm run typecheck`.
    
    Усі кроки.

## 2. Використаний контекст
- **Spec / ADR.** Spec фічі немає, тож кроки 1–3 її створюють. Шаблон: `server/specs/README.md`. ADR: `server/docs/adr/0001-onion-architecture.md`. Зразок плану: `docs/plans/2026-12-01-mcp-server.md`. Вимоги: Task.pdf (P1/P2/P3, «Як перевірити»).
- **INSIGHTS, які треба застосувати:**
  - `server/INSIGHTS.md` § What Doesn't Work: «Building a service + repository inside routes.ts → fails depcruise oa-routes-thin → ALWAYS wire services as a Container getter». Звідси модуль `blast` отримує getter `container.blast`, а `routes.ts` викликає один метод сервісу.
  - `server/INSIGHTS.md` § Codebase Patterns: «`@devdigest/shared` exists twice … reviewer-core reads the **server** copy → update both and diff them». Кроки 4–5 змінюють обидві копії. mcp теж читає server-копію (`mcp/INSIGHTS.md` § Codebase Patterns).
  - `server/INSIGHTS.md` § Codebase Patterns: «Unindexed repo = diff-only review → repo map and blast-radius sections only populate after indexing». Тому деградація — штатний стан, а не помилка (бейдж + Resync).
  - `server/INSIGHTS.md` § Tool & Library Notes: «Rate limit is off under NODE_ENV=test → cover per-route caps explicitly». Ліміт 30/хв на `/pulls/:id/history` має окремий тест з `nodeEnv: 'development'`.
  - `server/INSIGHTS.md` § Tool & Library Notes: «Run depcruise via nvm exec + root .nvmrc». Усі depcruise і `pnpm arch` запускаються через `nvm exec --silent`.
  - `server/INSIGHTS.md` § Tool & Library Notes: «MockUnitOfWork … NEVER combine with a real repository». Сервіс `blast` лише читає, UoW йому не потрібен. Unit-тести сервісу пишуться на in-memory фейках портів.
  - `client/INSIGHTS.md` § What Doesn't Work: «Value imports from @devdigest/shared break `pnpm build` only → ALWAYS `import type`». Клієнт імпортує з shared лише типи. Рантайм-мапи причин деградації лежать у `constants.ts` компонента.
  - `client/INSIGHTS.md` § What Doesn't Work: «`pnpm build` while `pnpm dev` is running breaks the dev server», а також § What Works: «build such a copy in the scratchpad». Якщо `lsof -i :3000` показує процес, `pnpm build` іде в rsync-копії в scratchpad.
  - `client/INSIGHTS.md` § Codebase Patterns: «Design tokens are already Tailwind utilities». Стилі пишуться token-класами (`bg-bg-elevated`, `stroke-border-strong`, `fill-text-primary`). Для SVG — класи `fill-*`/`stroke-*`, не hex.
  - `client/INSIGHTS.md` § Codebase Patterns: «client has no ESLint … pulls/[number]/page.tsx ~185 lines». `page.tsx` — legacy (P1/I1 у baseline). У ньому змінюється лише один рядок пропсів `OverviewTab`, нових `../` імпортів і style-об'єктів не додається.
  - `client/INSIGHTS.md` § Codebase Patterns: «Shared RunCostBadge reads the `common` namespace». Для test-writer: провайдер у тестах має містити всі namespace, які читає дерево (`blast`, `brief`, `common`).
  - `mcp/INSIGHTS.md` § Tool & Library Notes: «SDK 1.32 turns inputSchema validation failures into isError results». Тести mcp перевіряють `isError`.
  - `mcp/INSIGHTS.md` § Supersedes (redact): «NEVER reorder these calls». Новий інструмент віддає текст лише через `results.toolText`/`toolError`.
  - `mcp/INSIGHTS.md` § Tool & Library Notes: «dependency-cruiser needs exportsFields … prove a rule». Новий `domain/blast.ts` не імпортує SDK і `node:*` (`mcp-domain-pure`, `mcp-domain-no-node-core`).
- **Зразки в коді:**
  - `server/src/modules/smart-diff/`: модуль без таблиці, вузькі порти над фасадами (`PrFilesReader.persistedDetail`), response-схема маршруту, getter `container.smartDiff`.
  - `server/src/modules/conventions/ports.ts`: структурні підмножини фасаду repo-intel, бо з модуля не можна імпортувати `repo-intel/types.ts` (OA-B1, `oa-no-cross-module`).
  - `server/src/adapters/github/octokit.ts` `listClosingIssueNumbers` + `ClosingIssuesResponse`: зразок GraphQL-виклику з `withRetry`/`withTimeout`, Zod-парсингом і `ExternalServiceError`.
  - `server/src/modules/pulls/service.ts` `createComment`: зразок `AppError('github_unavailable', …, 400)`, коли немає токена.
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBrief/_components/IntentCard/`: зразок картки (класи `CARD`, `constants.ts` з `import type`, чисті `helpers.ts`).
  - `client/src/lib/hooks/intent.ts`, `smart-diff.ts`: фабрика ключів + query.
  - `client/src/lib/hooks/reviews.ts` `useReviewResultsSync`: синхронізація кешу після асинхронної події всередині `lib/hooks`.
  - `mcp/src/tools/get-conventions.ts`, `run-agent-on-pr.ts`: резолв `findRepo` → `listPulls` → `findPull`, `mapApiError` з `notFound`.

### 2.1 Звірка «що вже є» з PDF і реального коду
| Твердження PDF | Факт у коді | Наслідок для плану |
|---|---|---|
| `repoIntel.getBlastRadius(repoId, changedFiles)` повертає `BlastResult` (`changedSymbols`, `callers{file,symbol,viaSymbol,line,rank}`, `impactedEndpoints`, `factsByFile`, `degraded`, `reason`) | **Так** (`repo-intel/types.ts`, `service.ts`). `factsByFile` є лише на persistent-шляху | Мапінг спирається на ці поля |
| Фасад відкидає файл, де символ оголошений | ripgrep-шлях фільтрує явно. Persistent-шлях відкидає **структурно**: `decl_file` резолвиться через import-ребро `from_path → decl_file`, а файл сам себе не імпортує | Явна перевірка на кожному хопі BFS у фасаді (крок 6) + захисний фільтр у `toBlastRadius` (DoD-6) |
| Ліміт 20 викликачів **на символ** | **Ні.** Persistent-шлях робить `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` на **всіх** символах разом. ripgrep-шлях ліміту не має взагалі | Крок 6: ліміт на символ |
| Глибина обходу 2 (`BFS_DEPTH`) | **Ні.** `BFS_DEPTH` використовує лише `getCriticalPaths`. Blast читає прямі (1 хоп) resolved-посилання | **Рішення OQ-2:** крок 6 додає BFS до `BFS_DEPTH` (2) у `getBlastRadius` лише по persistent-індексу (наявні `getResolvedCallers` + `getSymbolRows`, одне нове поле `declFile` у select). Глибина повертається як `max_depth` |
| Помилок фасад не кидає, `degraded` з причиною `flag_off` / `index_failed` / `index_partial` / `repo_too_large` / `no_data` | **Ні.** Fallback завжди повертає `no_data`. При вимкненому флазі фасад іде в ripgrep-fallback, а той **читає клон** (`codeIndex`, `readClone`, `extractEndpoints`). `partial` повертається як `degraded: false`. `repo_too_large` пайплайн не ставить ніде. DB-помилки persistent-шляху не перехоплені | Крок 6 (OQ-1) |
| `BlastRadius` у `brief.ts`, копії ідентичні | **Так** (`diff` порожній). Полів `degraded`/`reason`/`rank` немає | Крок 4: `BlastRadiusResponse = BlastRadius.extend(…)` |
| `githubBlobUrl(repoFullName, sha, file, startLine)` | **Так** (+ `endLine?`, тест `github-urls.test.ts`) | Використовується як є |
| `blast.json` містить `stat.*`, `callerCount`, `noDownstream`, `view.tree`/`view.graph` | **Так**, плюс `graph.empty`, `graph.ariaLabel`. Локаль лише `en` | Крок 9 розширює файл |
| `GET /repos/:id/index-state`, `POST /repos/:id/resync` | **Так** (`repo-intel/routes.ts`; resync повертає 202 і асинхронну job). Клієнтські `useRepoIntelStatus`/`useResyncRepoIntel` існують, але **ніде не використовуються** і мають inline-ключі (FUA-D2, у baseline 2) | Крок 8: `repoIntelKeys`, опитування для Resync |
| `get_blast_radius` — заглушка з описом і схемою | **Так** (`BlastRadiusInput {repo, pr}`). Три наявні тести закріплюють поведінку заглушки | Крок 12 (TEST-UPDATE) |
| Overview показує лише опис PR | **Ні.** `OverviewTab` уже рендерить `PrBrief` (IntentCard, M3). Коментар `PrBrief` резервує другу колонку під Blast Radius. У `.fua-baseline.json` є запис для неіснуючого `OverviewTab/styles.ts` | Блок іде в другу колонку `PrBrief` |
| Клієнтського хука немає | **Так** | Крок 8 |
| `PrHistory` є, даних немає | **Так**. У `GitHubClient` немає методу «PR, що змінювали файли» | Крок 5: новий метод порту |
| — | Рядки викликачів беруться з індексу на `lastIndexedSha`, а не на head PR. Дизайн-мок показує викликача з того ж файлу (`bucketKey` ← `rateLimit` у `ratelimit.ts`), що суперечить P2 | Посилання на `ref = indexedSha`. Самофайл відкидаємо (OQ-6) |
| — | У клієнті вже є `mermaid` і `recharts`, бібліотеки графів немає. Дизайн-граф — hand-rolled SVG | SVG без нової залежності |

## 3. Зачеплені модулі та шари
| Модуль | Шар / зона | Файли (існує / новий) | Скіли |
|---|---|---|---|
| server | spec | `server/specs/M4-blast-radius.md` (новий), `server/specs/README.md` (існує) | — |
| client | spec | `client/specs/M4-blast-radius.md` (новий), `client/specs/README.md` (існує) | — |
| mcp | spec | `mcp/specs/M4-devdigest-mcp.md`, `mcp/specs/README.md` (існують) | — |
| shared (обидві копії) | Domain contract / Port | `{server,client}/src/vendor/shared/contracts/review-api.ts`, `{server,client}/src/vendor/shared/adapters.ts` (існують) | `zod`, `onion-architecture` (OA-D2, OA-P2), `frontend-ui-architecture` (FUA-C5) |
| server | Infra driven (adapter) | `src/adapters/github/octokit.ts`, `src/adapters/mocks.ts` (існують) | `onion-architecture` (OA-P1–P3), `zod`, `security` |
| server | repo-intel (фасад) | `src/modules/repo-intel/service.ts`, `src/modules/repo-intel/types.ts`, `src/modules/repo-intel/repository.ts` (існують) | `onion-architecture` (OA-A1, OA-B1, OA-R2), `drizzle-orm-patterns` (одне додаткове поле в select `getResolvedCallers`) |
| server | blast (новий модуль) | `src/modules/blast/{types,constants,helpers,ports,service,routes}.ts` (нові), `src/platform/container.ts`, `src/modules/index.ts` (існують) | `onion-architecture` (OA-L2, OA-D1, OA-A2, OA-A4, OA-B1, OA-C1, OA-F1), `fastify-best-practices`, `security` |
| client | data layer | `src/lib/hooks/blast.ts` (новий), `src/lib/hooks/repo-intel.ts` (існує) | `frontend-ui-architecture` (D1–D4), `react-best-practices` |
| client | i18n | `messages/en/blast.json` (існує) | `frontend-ui-architecture` (S3) |
| client | UI | `…/pulls/[number]/_components/PrBrief/_components/BlastRadiusCard/**` (нові), `PrBrief/PrBrief.tsx`, `OverviewTab/OverviewTab.tsx`, `pulls/[number]/page.tsx` (існують) | `frontend-ui-architecture` (P2, P4, P5, C1, C2, C5, S1–S3), `react-best-practices`, `next-best-practices` |
| mcp | api / domain / tools | `mcp/src/api/client.ts`, `mcp/src/constants.ts`, `mcp/src/tools/get-blast-radius.ts` (існують), `mcp/src/domain/blast.ts` (новий) | `typescript-expert`, `zod`, `security` (правила `mcp/CLAUDE.md`) |
| mcp | наявні тести | `mcp/test/tools-list.test.ts`, `mcp/test/list-agents-and-blast-radius.test.ts`, `mcp/test/safety.test.ts` (існують) | `typescript-expert` |

## 4. Контракти

### 4.1 `@devdigest/shared`: `contracts/review-api.ts` (обидві копії, дописати в кінець файлу)
Імпорт на початку файлу розширити: `import { BlastCaller, BlastRadius, DownstreamImpact, IntentDraft, IntentSource, PrHistory, SmartDiff } from './brief.js';`
```ts
/** Why a blast radius is degraded (mirrors repo-intel's DegradedReason literals). */
export const BlastDegradedReason = z.enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data']);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

/** Headline numbers of a blast radius (distinct endpoints / crons across all symbols). */
export const BlastStats = z.object({
  symbols: z.number().int(),
  callers: z.number().int(),
  /** Callers at depth > 1 (callers of callers); already included in `callers`. */
  indirect_callers: z.number().int(),
  endpoints: z.number().int(),
  crons: z.number().int(),
});
export type BlastStats = z.infer<typeof BlastStats>;

/** Precomputed facts of one caller file (from the repo-intel index). */
export const BlastFileFacts = z.object({ endpoints: z.array(z.string()), crons: z.array(z.string()) });
export type BlastFileFacts = z.infer<typeof BlastFileFacts>;

/** One changed symbol's downstream + its rank (max file_rank of its callers) for ordering. */
/**
 * A caller found at some BFS depth: depth 1 calls the changed symbol directly; depth N
 * calls `via` (the name of a depth N-1 caller). A superset of BlastCaller.
 */
export const BlastCallerHop = BlastCaller.extend({ depth: z.number().int().min(1), via: z.string() });
export type BlastCallerHop = z.infer<typeof BlastCallerHop>;

export const BlastDownstream = DownstreamImpact.extend({ rank: z.number(), callers: z.array(BlastCallerHop) });
export type BlastDownstream = z.infer<typeof BlastDownstream>;

/**
 * GET /pulls/:id/blast — the PR Brief BlastRadius plus honest degradation and the
 * numbers the UI / MCP show. A superset of BlastRadius: BlastRadius.parse(body) succeeds too.
 */
export const BlastRadiusResponse = BlastRadius.extend({
  downstream: z.array(BlastDownstream),
  stats: BlastStats,
  degraded: z.boolean(),
  reason: BlastDegradedReason.nullable(),
  /** Commit the index was built at; caller line numbers refer to it. null when unknown. */
  ref: z.string().nullable(),
  /** Server cap per symbol (repo-intel MAX_CALLERS_PER_SYMBOL). */
  max_callers_per_symbol: z.number().int(),
  /** Max BFS depth the server walked (repo-intel BFS_DEPTH); callers carry their own `depth`. */
  max_depth: z.number().int(),
  /** Facts of the returned callers' files (only files with an endpoint or cron) — graph edges. */
  facts_by_file: z.record(z.string(), BlastFileFacts),
});
export type BlastRadiusResponse = z.infer<typeof BlastRadiusResponse>;

/** GET /pulls/:id/history — merged PRs that touched the same files (from GitHub). */
export const PriorPrsResponse = PrHistory;
export type PriorPrsResponse = z.infer<typeof PriorPrsResponse>;
```

### 4.2 Порт `adapters.ts` (обидві копії, перед `export interface GitHubClient`, і новий метод після `listClosingIssueNumbers`)
```ts
/** One (merged PR, path) pair: the PR merged a commit that touched `path`. */
export interface PrFileTouch {
  number: number;
  title: string;
  mergedAt: string;   // ISO
  author: string;     // login, '' when unknown
  path: string;
}
// in GitHubClient:
  /**
   * Merged PRs whose commits touched each path on `branch`: the last `perPath` commits
   * per path (GraphQL Commit.history(path:) → associatedPullRequests), newest first.
   * Paths missing on the branch yield nothing. Unmerged PRs are skipped.
   */
  listMergedPullsTouching(repo: RepoRef, branch: string, paths: string[], perPath: number): Promise<PrFileTouch[]>;
```

### 4.3 Server HTTP API
| Метод, маршрут | Params | Response | Помилки | Rate limit | Сервіс / getter |
|---|---|---|---|---|---|
| `GET /pulls/:id/blast` (**новий**) | `IdParams` | `200: BlastRadiusResponse` | 404 `not_found` (PR поза workspace), 422 не-uuid | глобальний | `container.blast` → `BlastService.forPull(workspaceId, prId)` |
| `GET /pulls/:id/history` (**новий**) | `IdParams` | `200: PriorPrsResponse` | 404, 422, 400 `github_unavailable` (немає токена), 502 `external_service_error` (GitHub) | **30/хв** | `BlastService.priorPrs(workspaceId, prId)` |
| `GET /repos/:id/index-state`, `POST /repos/:id/resync` | наявні | без змін | — | — | repo-intel |

### 4.4 DB
Нових таблиць і міграцій немає. Сервер лише читає наявні `symbols`, `references`, `file_rank`, `file_facts`, `repo_index_state` через фасад.

### 4.5 UI
- Маршрут той самий: `/repos/[repoId]/pulls/[number]?tab=overview`. Блок стоїть у правій колонці сітки PR Brief.
- Компоненти (нові): `PrBrief/_components/BlastRadiusCard/` з дочірніми `_components/{BlastTree,BlastGraph,IndexDegradedNotice,PriorPrs}/`.
- i18n: namespace `blast` (крок 9).

### 4.6 MCP
`get_blast_radius(repo: "owner/name", pr: integer)`. Annotations: `readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false`. Відповідь — лише текст.

## 5. Кроки

### Крок 1. Spec сервера `M4-blast-radius.md` + індекс
- Тип: SPEC
- Модуль / файли: `server/specs/M4-blast-radius.md` (новий), `server/specs/README.md` (існує)
- Що зробити: записати дослівно текст нижче. У `server/specs/README.md` в кінець розділу `## Index` додати рядок:
  `- [M4 — Blast Radius](M4-blast-radius.md) — \`GET /pulls/:id/blast\` (impact map from the repo-intel index, honest degradation, no model) and \`GET /pulls/:id/history\` (prior PRs from GitHub)`

````markdown
# M4 — Blast Radius

Status: draft

## Goal
A reviewer sees the diff but not what else in the repository the change can hit.
Blast Radius answers "what else can this diff affect?": the symbols declared in the
changed files, who imports or calls them (file:line), and which HTTP endpoints and
crons depend on that code. The data is already computed by repo-intel when the repo
is indexed; this feature only reads it. It never parses the repository again and
never calls a model.

## Scope
- New module `src/modules/blast/` (`types`, `constants`, `helpers`, `ports`,
  `service`, `routes`), wired as `container.blast`, registered in `modules/index.ts`.
- `GET /pulls/:id/blast`: takes the PR's persisted changed files, calls
  `repoIntel.getBlastRadius(repoId, files)` exactly once and maps the flat
  `BlastResult` into `BlastRadiusResponse`:
  - callers grouped by `viaSymbol` (the changed symbol they reach) into `downstream`,
    each keeping its `depth` (1 = direct, 2 = caller of a caller) and `via`;
  - a caller in the file that declares the symbol is dropped;
  - each group capped at `max_callers_per_symbol` (repo-intel `MAX_CALLERS_PER_SYMBOL`,
    injected, never a literal);
  - endpoints / crons per group from `factsByFile` of the group's caller files at
    every depth;
  - groups ordered by rank (max caller file_rank), then caller count, then name;
  - `stats` and a `summary` string built from numbers (no model);
  - `degraded` + `reason` passed through from the facade; `ref` = indexed commit.
  - One `info` log line per request: source `repo-intel-index`, file / symbol /
    caller counts, degraded, reason.
- repo-intel facade `getBlastRadius` (owner change): serves only the persistent index;
  reasons `flag_off` (repo-intel disabled), `no_data` (no index row / unreadable),
  `index_failed` / the row's degraded reason (failed / degraded index),
  `index_partial` (partial index — data still returned); walks callers breadth-first
  up to `BFS_DEPTH` (2) over resolved references only (cycle-safe, deduped, the
  declaring file excluded at every hop, at most two index queries per hop); caps
  callers per symbol across all depths (direct callers first);
  returns `indexedSha`; never reads the clone, never throws.
- `GET /pulls/:id/history`: merged PRs that touched the PR's changed files (top 20
  files by churn, 10 commits per file) on the PR's base branch, via the new
  `GitHubClient.listMergedPullsTouching` port (Octokit GraphQL + mock). Excludes the
  PR itself, groups by PR, sorts by overlap then merge date, at most 10. `notes` is
  empty (no model). Rate limit 30/min. Related: `client/specs/M4-blast-radius.md`,
  `mcp/specs/M4-devdigest-mcp.md`.

## Contracts
- `@devdigest/shared` `contracts/review-api.ts` (both copies): `BlastDegradedReason`,
  `BlastStats`, `BlastFileFacts`, `BlastCallerHop`, `BlastDownstream`, `BlastRadiusResponse`
  (extends `BlastRadius`), `PriorPrsResponse` (= `PrHistory`).
- `@devdigest/shared` `adapters.ts` (both copies): `PrFileTouch`,
  `GitHubClient.listMergedPullsTouching(repo, branch, paths, perPath)`.
- `GET /pulls/:id/blast` → `BlastRadiusResponse`; 404 outside the workspace; 422 non-uuid.
- `GET /pulls/:id/history` → `PriorPrsResponse`; 400 `github_unavailable` without a
  token; 502 on GitHub failure.
- No DB tables, no migrations.

## Acceptance criteria
- [ ] The flat → grouped mapping (grouping, depth / via, self-file exclusion, per-symbol cap,
      endpoints/crons attribution, rank order, stats, summary, degraded/reason) is
      covered by a unit test.
- [ ] `GET /pulls/:id/blast` validates against `BlastRadiusResponse` and `BlastRadius`,
      calls `getBlastRadius` once, and is workspace-scoped.
- [ ] The facade reports `flag_off`, `no_data`, `index_failed` and `index_partial`
      correctly, caps callers per symbol, never reads the clone, and walks to depth
      `BFS_DEPTH` without revisiting a caller (cycles) or listing the declaring file.
- [ ] Against a real Postgres index the breadth-first walk returns depth-2 callers
      with `via`, stops at `BFS_DEPTH`, survives an import cycle, and attributes
      endpoints of depth-2 caller files.
- [ ] The blast path has no LLM dependency; the request log shows the index read.
- [ ] `GET /pulls/:id/history` returns grouped prior PRs from the GitHub port,
      excludes the current PR, and fails with `github_unavailable` without a token.
- [ ] The 30/min cap on `/pulls/:id/history` is tested with rate limiting on.
- [ ] Tests are hermetic (mock GitHub client, injected repo-intel facade).

## Out of scope
- Traversal deeper than `BFS_DEPTH`, or through unresolved (NULL `decl_file`) references.
- An LLM-written summary or notes for prior PRs.
- Recomputing the index on request (Resync stays `POST /repos/:id/resync`).
````
- Скіл → правило: — (тип SPEC)
- Перевірка (з кореня): `head -1 server/specs/M4-blast-radius.md` → `# M4 — Blast Radius`; `grep -c "M4-blast-radius.md" server/specs/README.md` → `1`
- Залежить від: —

### Крок 2. Spec клієнта `M4-blast-radius.md` + індекс
- Тип: SPEC
- Модуль / файли: `client/specs/M4-blast-radius.md` (новий), `client/specs/README.md` (існує)
- Що зробити: записати дослівно текст нижче. У `client/specs/README.md` в кінець `## Index` додати рядок:
  `- [M4 — Blast Radius](M4-blast-radius.md) — Overview block: impact summary, collapsible tree / SVG graph, degraded badge + Resync, prior PRs`

````markdown
# M4 — Blast Radius

Status: draft

## Goal
On a pull request's Overview tab the reviewer sees what else the diff can affect:
changed symbols, their callers as clickable `file:line` links to GitHub, and the
HTTP endpoints and crons behind them — without a model call.

## Scope
- A "Blast radius" card in the right column of the PR Brief grid (Overview tab),
  next to the Intent card. Server side: `server/specs/M4-blast-radius.md`.
- Data hooks in `src/lib/hooks/blast.ts`: `useBlastRadius(prId)`
  (`GET /pulls/:id/blast`), `usePriorPrs(prId)` (`GET /pulls/:id/history`),
  `useResyncBlast(repoId, prId)` (`POST /repos/:id/resync`, then poll
  `GET /repos/:id/index-state` until the index is rewritten, then refetch the map).
- Card content:
  - Summary row: symbols, callers (with the indirect count), endpoints, cron counts
    (from `stats`).
  - Tree / Graph toggle (hidden when there is nothing downstream).
  - Tree (default): one collapsible row per changed symbol (rank order, first one
    open) with "N callers"; under it callers as `file:line` links to
    `githubBlobUrl(repoFullName, ref ?? base branch, file, line)` plus the caller
    name; indirect callers (depth 2) nested under the caller they go through and
    marked "via …"; then endpoint chips and, on their own row, cron chips; a note when a
    symbol hit the server's caller cap; a line counting changed symbols without callers.
  - Graph: dependency-free SVG, changed symbols → direct callers → indirect callers
    → endpoints / crons, with
    a legend; caller nodes link to GitHub.
  - Empty states: "no downstream callers" and "no indexed symbols in the changed files".
  - Degraded: a separate "Index incomplete" badge with the reason and, unless
    repo-intel is turned off, a Resync button.
  - "Prior PRs touching these files": collapsible, count badge, rows with #number
    (link to the PR), title, author, merge date, overlapping files.
- All copy from `messages/en/blast.json`.

## Contracts
- `BlastRadiusResponse`, `BlastDegradedReason`, `PriorPrsResponse` from
  `@devdigest/shared` (type imports only).
- `GET /pulls/:id/blast`, `GET /pulls/:id/history`, `GET /repos/:id/index-state`,
  `POST /repos/:id/resync`.

## Acceptance criteria
- [ ] The Overview tab shows the Blast radius card with the summary counts.
- [ ] Every downstream symbol lists its callers (indirect ones nested under their
      `via` caller) as `file:line` links that open that
      line on GitHub, with endpoint chips beneath and crons on a separate row.
- [ ] Symbols are ordered by rank and collapse / expand.
- [ ] Tree / Graph switch renders the SVG graph.
- [ ] No downstream callers → explanatory text; degraded → badge with the reason;
      Resync triggers `POST /repos/:id/resync` and refetches when the index changes.
- [ ] Prior PRs accordion shows the count and the rows; GitHub unavailable shows a message.
- [ ] No hard-coded copy; `pnpm arch` green.

## Out of scope
- Editing or recomputing the index from the card beyond Resync.
- Persisting the Tree / Graph choice in the URL.
````
- Скіл → правило: — (тип SPEC)
- Перевірка (з кореня): `head -1 client/specs/M4-blast-radius.md` → `# M4 — Blast Radius`; `grep -c "M4-blast-radius.md" client/specs/README.md` → `1`
- Залежить від: —

### Крок 3. Оновити spec `mcp/specs/M4-devdigest-mcp.md` + індекс
- Тип: SPEC
- Модуль / файли: `mcp/specs/M4-devdigest-mcp.md`, `mcp/specs/README.md` (існують)
- Що зробити (точкові заміни, решту тексту не чіпати):
  1. `Status: done` → `Status: in progress`.
  2. Рядок таблиці Tools для `get_blast_radius` замінити на:
     `| \`get_blast_radius\` | \`repo\` "owner/name", \`pr\` integer | Impact map of a PR from DevDigest's repo-intel index: resolves repo and PR like \`run_agent_on_pr\`, refreshes the PR's files (\`GET /pulls/:id\`, best-effort), calls \`GET /pulls/:id/blast\`, and returns the same numbers, symbols, callers (\`file:line\`, indirect ones marked \`via\`), endpoints and crons as the UI block (≤ 25 symbols, map wrapped in \`<devdigest-data>\`); degraded index → reason + Resync hint (\`isError: false\`). Read-only, no model call. |`
  3. У `## Contracts` після рядка про `GET /repos/:id/conventions` додати: `- \`GET /pulls/:id/blast\` → \`BlastRadiusResponse\` (server spec \`../../server/specs/M4-blast-radius.md\`).`
  4. AC `- [x] \`get_blast_radius\` says it is a placeholder and calls no API.` замінити на два рядки:
     `- [ ] \`get_blast_radius\` returns the blast map of a PR (same counts, symbols, callers, endpoints, crons as the UI) via \`GET /pulls/:id/blast\`, with \`readOnlyHint: true\`.`
     `- [ ] \`get_blast_radius\` gives \`isError: true\` with a next step for an unknown repo or PR, and reports a degraded index with its reason.`
  5. AC `tools/list …`: лишається, текст без змін.
  6. У `## Out of scope` рядок `- Implementing blast radius (homework, later milestone).` замінити на `- Prior PRs (GitHub history) in \`get_blast_radius\`; the tool reads only the index map.`
  7. `mcp/specs/README.md`: у рядку індексу замінити `placeholder \`get_blast_radius\`` на `\`get_blast_radius\` (blast map from the repo-intel index)`.
- Скіл → правило: — (тип SPEC)
- Перевірка (з кореня): `grep -c "Placeholder\|placeholder" mcp/specs/M4-devdigest-mcp.md mcp/specs/README.md` → `0` для обох; `grep -n "GET /pulls/:id/blast" mcp/specs/M4-devdigest-mcp.md` → ≥ 2 рядки
- Залежить від: —

### Крок 4. Контракти відповіді Blast/History в обох копіях shared
- Тип: CONTRACT
- Модуль / файли: `server/src/vendor/shared/contracts/review-api.ts`, `client/src/vendor/shared/contracts/review-api.ts`
- Що зробити:
  - Розширити import з `./brief.js` і дописати блок §4.1 у кінець обох файлів, однаковим текстом.
  - `brief.ts` і `index.ts` не міняти: `review-api.ts` уже реекспортується, а `BlastRadius`, `PrBrief` і тест `test/contracts.test.ts` лишаються як є.
  - У `client/src/lib` нічого не дзеркалиться: клієнт використовує лише типи.
- Скіл → правило: `zod` (`.extend`, `z.infer`, `z.record(z.string(), …)`); `onion-architecture` → OA-D2 (контракти лише в shared, shared залежить лише від zod); `frontend-ui-architecture` → FUA-C5 (обидві копії)
- Перевірка:
  - з кореня: `diff server/src/vendor/shared/contracts/review-api.ts client/src/vendor/shared/contracts/review-api.ts` → порожньо;
  - у `server/`: `pnpm typecheck` → 0;
  - у `reviewer-core/`: `npm run typecheck` → 0;
  - у `mcp/`: `npm run typecheck` → 0;
  - у `client/`: `pnpm typecheck` → 0, `pnpm build` → 0 (якщо `lsof -i :3000` зайнятий — збирати rsync-копію в scratchpad, INSIGHT client).
- Залежить від: 1, 2

### Крок 5. Порт `GitHubClient.listMergedPullsTouching` + Octokit + мок
- Тип: ADAPTER
- Модуль / файли: `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`
- Що зробити:
  1. Додати `PrFileTouch` і метод з §4.2 в обидві копії, однаковим текстом. Наявні розбіжності між копіями (OpenRouter, CommitFiles) не чіпати: це наявний борг.
  2. `OctokitGitHubClient.listMergedPullsTouching(repo, branch, paths, perPath)`:
     - якщо `paths` порожній, повернути `[]`;
     - зібрати GraphQL-запит з аліасами:
       `query($owner:String!,$name:String!,$branch:String!,$n:Int!,$p0:String!,…){repository(owner:$owner,name:$name){ref(qualifiedName:$branch){target{... on Commit{f0:history(first:$n,path:$p0){nodes{associatedPullRequests(first:1){nodes{number title mergedAt author{login}}}}} f1:…}}}}}`.
       Шляхи йдуть лише як змінні `$pI`, у текст запиту не інтерполюються;
     - виконати через `withRetry(() => withTimeout(this.octokit.graphql(…), TIMEOUT))`;
     - розібрати відповідь Zod-схемою `PriorPrsResponseGql` (поруч із `ClosingIssuesResponse`; `ref` nullable, `target` з record аліасів `fI → {nodes:[{associatedPullRequests:{nodes:[{number, title, mergedAt: string|null, author: {login}|null}|null]}}]}`);
     - зібрати `PrFileTouch` для кожного `(fI, вузол)` з `mergedAt !== null`; `author` = `login ?? ''`;
     - будь-яку помилку загорнути в `ExternalServiceError('GitHub prior PRs lookup failed', { cause })`.
  3. `MockGitHubClient`:
     - додати опцію `MockGitHubOptions.priorPrs?: PrFileTouch[]` (JSDoc «Rows returned by listMergedPullsTouching»);
     - додати публічне поле `priorPrQueries: { branch: string; paths: string[]; perPath: number }[]`;
     - метод записує виклик і повертає `(this.opts.priorPrs ?? []).filter((t) => paths.includes(t.path))`.
- Скіл → правило: `onion-architecture` → OA-P1 (Octokit лише в `src/adapters/github`), OA-P2 (порт за потребою ядра, валідація чужого payload Zod, `ExternalServiceError`), OA-P3 (фейк у `mocks.ts`; слот `ContainerOverrides.github` уже є); `zod`; `security` → GraphQL-змінні замість інтерполяції шляхів
- Перевірка:
  - у `server/`: `pnpm typecheck` → 0; `pnpm exec vitest run --exclude '**/*.it.test.ts'` → зелено;
  - у `server/`: `nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err` → без нових порушень;
  - у `client/`: `pnpm typecheck` → 0;
  - у `reviewer-core/` і `mcp/`: `npm run typecheck` → 0.
- Залежить від: 4

### Крок 6. Фасад repo-intel: чесна деградація, BFS до `BFS_DEPTH`, ліміт на символ, `indexedSha`, без читання клону
- Тип: API
- Модуль / файли: `server/src/modules/repo-intel/service.ts`, `server/src/modules/repo-intel/types.ts`, `server/src/modules/repo-intel/repository.ts`
- Що зробити:
  1. `types.ts`: у `BlastResult` додати `/** repo_index_state.last_indexed_sha the data was read at (persistent path). */ indexedSha?: string;`. У `BlastCallerRow` додати `/** BFS hop: 1 = calls viaSymbol directly; N = calls \`via\`, a depth N-1 caller. */ depth: number;` і `/** Name of the symbol this caller calls (= viaSymbol at depth 1). */ via: string;`. JSDoc `viaSymbol` замінити на «Which changed symbol this caller reaches (the BFS root).». Коментар над блоком «Adopted by blast/service.ts in T2; in T1 … degraded best-effort» замінити на «Read by modules/blast via container.repoIntel; served only from the persistent index.».
  2. `service.ts` `getBlastRadius` переписати так:
     ```ts
     const empty = (reason: DegradedReason): BlastResult =>
       ({ changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason });
     if (!this.container.config.repoIntelEnabled) return empty('flag_off');
     if (changedFiles.length === 0) return empty('no_data');
     const state = await this.repo.tryGetIndexState(repoId);
     if (!state) return empty('no_data');
     if (state.status === 'failed' || state.status === 'degraded')
       return empty(state.degradedReason ?? (state.status === 'failed' ? 'index_failed' : 'no_data'));
     try {
       const result = await this.persistentBlast(repoId, changedFiles, state.lastIndexedSha);
       return state.status === 'partial' ? { ...result, degraded: true, reason: 'index_partial' } : result;
     } catch {
       return empty('no_data');
     }
     ```
     Імпортувати тип `DegradedReason` з `./types.js`. Блок ripgrep-fallback (`codeIndex.symbols`/`references`, `readClone`, `extractEndpoints`) з методу **видалити**. Після цього видалити невикористані `enclosingSymbolName` та імпорт `extractEndpoints`, якщо їх більше ніде не використовують (`readClone` ще потрібна іншим методам — лишити). JSDoc методу оновити: «Served only from the persistent index; never reads the clone, never throws; degraded reasons …».
  3. `repository.ts` (`RepoIntelRepository`): у `ResolvedCallerRow` додати `/** File the reference resolved to. */ declFile: string;`. У `getResolvedCallers` до `select` додати `declFile: t.references.declFile` і мапити `declFile: r.declFile ?? ''` (`where` уже має `inArray(t.references.declFile, …)`, тож NULL не повертається). Сигнатуру не змінювати: єдиний виклик — у фасаді (`service.ts`). Нових методів і raw SQL немає: обхід користується наявними `getResolvedCallers` (індекс `references_repo_decl_symbol_idx`), `getSymbolRows` і `getFileFacts`.
  3a. `service.ts`: `tryPersistentBlast` перейменувати на `persistentBlast(repoId, changedFiles, indexedSha)`, перевірку стану з нього прибрати (стан перевіряє виклик вище). Імпортувати `BFS_DEPTH` з `./constants.js`, числових літералів глибини немає. Алгоритм обходу:
     - **Корені.** `declRows = getSymbolRows(repoId, changedFiles)` як зараз (без `Class.method`). Далі `rootDecl: Map<name, Set<file>>`. Visited кожного кореня ініціалізується парами `${declFile}|${name}`.
     - **Хоп 1.** `rows = getResolvedCallers(repoId, changedFiles, [...rootDecl.keys()])`. Лишити рядки, де `rootDecl.get(row.toSymbol)?.has(row.declFile)`. Корінь вузла — `row.toSymbol`, `via = row.toSymbol`, `depth = 1`.
     - **Хоп d (2..`BFS_DEPTH`).** Frontier — вузли попереднього хопу, які пройшли ліміт, мають справжнє ім'я символу (`enclosingFromRows` не null; вузол із fallback-basename не розширюється) і чий рядок символу має `exported === true` (лише експортовані мають resolved `decl_file`). Якщо frontier порожній, обхід зупиняється. Інакше `rows = getResolvedCallers(repoId, unique(frontier.files), unique(frontier.names))`, і лишаються рядки, чия пара `(declFile, toSymbol)` є у frontier (пари, а не декартів добуток). Вузол frontier може належати кільком кореням, тоді обробка йде окремо для кожного.
     - **Вузол.** На кожен хоп робиться один `getSymbolRows(repoId, newCallerFiles)`. `enclosing = enclosingFromRows(rows, line)`, fallback — basename файлу. Вузол: `{ file: fromPath, symbol: enclosing, viaSymbol: root, via: row.toSymbol, depth: d, line, rank }`.
     - **Відкидання (на кожному хопі, для кожного кореня):** (a) `fromPath === row.declFile` (захисно); (b) `rootDecl.get(root)?.has(fromPath)` — файл, де оголошено корінь, не буває його викликачем на жодній глибині; (c) `${fromPath}|${enclosing}` уже є у visited кореня — так відсікаються цикли й дублі, виграє перше входження з найменшою глибиною.
     - **Ліміт.** Нова чиста функція модульного рівня `capCallersPerSymbol(nodes, MAX_CALLERS_PER_SYMBOL)`: на кожен `viaSymbol` сортує за `depth` asc, `rank` desc, `file` asc, `line` asc і лишає перші N разом для всіх глибин. Застосовується після кожного хопу. Корінь, що вже досяг N, далі не розширюється.
     - **Вартість.** 1 (`tryGetIndexState`) + 1 (`getSymbolRows` коренів) + 2 на хоп (`getResolvedCallers`, `getSymbolRows`) + 1 (`getFileFacts`), разом ≤ 3 + 2·`BFS_DEPTH` запитів. Розмір frontier обмежено `MAX_CALLERS_PER_SYMBOL × кількість коренів`.
     - **Факти.** Після обходу робиться один `getFileFacts(repoId, файли всіх залишених вузлів)`. `factsByFile` і `impactedEndpoints` охоплюють усі глибини. Повернути `callers` у порядку `depth` asc, `rank` desc, разом з `indexedSha: indexedSha || undefined`.
  4. Шапку-коментар файлу (рядки про «`getBlastRadius`: best-effort port … always tagged degraded») оновити одним реченням: «`getBlastRadius`: served from the persistent index (degraded with a reason otherwise)».
- Скіл → правило: `onion-architecture` → OA-A1 (метод фасаду лишається одним use case без SQL; SQL — у наявних методах `RepoIntelRepository`), OA-B1 (`repo-intel` змінює лише власний фасад), OA-D1 (`capCallersPerSymbol` чиста), OA-R2 (репозиторій повертає `ResolvedCallerRow`, без рядків Drizzle назовні); `drizzle-orm-patterns` (одне поле в `select`, без raw SQL)
- Перевірка (у `server/`): `pnpm typecheck` → 0; `pnpm exec vitest run test/repo-intel-facade-degraded.test.ts test/repo-intel-rank-map.test.ts test/repo-intel-resync.test.ts` → зелено; unit → зелено; depcruise (команда з кроку 5) → без нових; `grep -n "codeIndex\|readClone" src/modules/repo-intel/service.ts` → немає входжень у тілі `getBlastRadius`/`persistentBlast`; `grep -n "BFS_DEPTH\|MAX_CALLERS_PER_SYMBOL" src/modules/repo-intel/service.ts` → обидві константи використовуються в `persistentBlast`/`capCallersPerSymbol`; `pnpm exec vitest run .it.test` → зелено (якщо є Docker, інакше SKIPPED з причиною)
- Залежить від: —

### Крок 7. Модуль `blast`: `GET /pulls/:id/blast` і `GET /pulls/:id/history`
- Тип: API
- Модуль / файли: `server/src/modules/blast/{types,constants,helpers,ports,service,routes}.ts` (нові), `server/src/platform/container.ts`, `server/src/modules/index.ts` (існують)
- Що зробити (генератор `new-module.mjs` не підходить, бо вимагає `--table`; форму копіювати зі `smart-diff`):
  1. **`types.ts`** (лише типи; з shared імпортуються тільки типи):
     - `BlastIndexView`: `{ changedSymbols: {file,name,kind}[]; callers: {file,symbol,viaSymbol,via,depth,line,rank}[]; impactedEndpoints: string[]; factsByFile?: Record<string,{endpoints:string[];crons:string[]}>; degraded?: boolean; reason?: BlastDegradedReason; indexedSha?: string }` — структурна копія `BlastResult` (OA-B1);
     - `BlastLimits { maxCallersPerSymbol: number; maxDepth: number }`;
     - `BlastLogger { info(obj: unknown, msg?: string): void }`;
     - `PrScope { number: number; base: string; files: { path: string; additions: number; deletions: number }[] }`.
  2. **`constants.ts`** (UPPER_SNAKE + JSDoc):
     - `PRIOR_PRS_MAX = 10` — рядків у відповіді;
     - `PRIOR_PRS_MAX_FILES = 20` — файлів PR, за якими питаємо GitHub;
     - `PRIOR_PRS_PER_FILE = 10` — комітів історії на файл;
     - `BLAST_LOG_SOURCE = 'repo-intel-index'`.
  3. **`helpers.ts`** (чисті функції, без I/O):
     - `changedPaths(files): string[]` — унікальні `path` у порядку файлів.
     - `toBlastRadius(index: BlastIndexView, limits: BlastLimits): BlastRadiusResponse`:
       - (a) `declFilesByName` з `changedSymbols`;
       - (b) відкинути викликача, якщо `declFilesByName.get(viaSymbol)?.has(file)`;
       - (c) згрупувати за `viaSymbol` (порядок першої появи); усередині групи сортувати за `depth` asc, `rank` desc, `file` asc, `line` asc і обрізати до `limits.maxCallersPerSymbol` (усі глибини разом); caller = `{ name: symbol, file, line, depth, via }`; викликачів з `depth > limits.maxDepth` відкинути (захисно);
       - (d) (з урахуванням викликачів усіх глибин) `endpoints_affected`/`crons_affected` — унікальне об'єднання `factsByFile[file]` за файлами викликачів у їхньому порядку;
       - (e) `rank` групи = max rank викликачів;
       - (f) `downstream` сортувати за `rank` desc, кількістю callers desc, `symbol` asc;
       - (g) `changed_symbols` — `{name,file,kind}` без дублів `name+file`;
       - (h) `stats`: `symbols` = `changed_symbols.length`, `callers` = сума, `indirect_callers` = кількість викликачів з `depth > 1`, `endpoints`/`crons` = кількість унікальних по всіх групах;
       - (i) `facts_by_file` — лише файли викликачів, що лишилися, з непорожнім endpoints або crons;
       - (j) `degraded = index.degraded === true`, `reason = degraded ? (index.reason ?? 'no_data') : null`;
       - (k) `ref = index.indexedSha || null`;
       - (l) `max_callers_per_symbol = limits.maxCallersPerSymbol`, `max_depth = limits.maxDepth`;
       - (m) `summary = blastSummary(stats, reason)`.
     - `blastSummary(stats, reason)` → `"{symbols} symbol(s) changed → {callers} caller(s), {endpoints} endpoint(s), {crons} cron(s)"` (однина при 1, «s» в інших випадках); якщо `indirect_callers > 0`, після callers додати ` ({indirect_callers} indirect)`. Якщо `reason` не null, додати ` (index degraded: {reason})`.
     - `EMPTY_INDEX_VIEW: BlastIndexView` (порожні масиви, не degraded) — у `constants.ts`.
     - `pickHistoryPaths(files, max)` → шляхи, відсортовані за `additions + deletions` desc, далі `path` asc, перші `max`.
     - `buildPrHistory(touches: PrFileTouch[], currentPrNumber: number, max: number): PrHistory`: відкинути поточний PR, згрупувати за `number`, `files_overlap` — унікальні шляхи (sort asc), `merged_at = mergedAt`, `author`, `title`, `notes: ''`; сортувати за довжиною `files_overlap` desc, далі `merged_at` desc; обрізати до `max`.
  4. **`ports.ts`**:
     - `PrScopeReader { persistedDetail(workspaceId: string, prId: string): Promise<{ detail: PrScope; repo: RepoRef & { id: string } }> }` (структурно сумісно з `PullsService.persistedDetail`);
     - `BlastIndexReader { getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastIndexView> }`;
     - `PriorPrsSource { listMergedPullsTouching(repo: RepoRef, branch: string, paths: string[], perPath: number): Promise<PrFileTouch[]> }`.
  5. **`service.ts`**: `BlastServiceDeps { prs: PrScopeReader; index: BlastIndexReader; github: () => Promise<PriorPrsSource>; limits: BlastLimits; log: BlastLogger }`. Клас `BlastService`, конструктор `(private readonly deps)`. JSDoc класу: «Never calls a model; blast reads only the repo-intel index».
     - `forPull(workspaceId, prId): Promise<BlastRadiusResponse>`:
       - `persistedDetail` → `files = changedPaths(detail.files)`;
       - якщо `files.length === 0`, береться `EMPTY_INDEX_VIEW`, інакше **один** виклик `deps.index.getBlastRadius(repo.id, files)`;
       - `out = toBlastRadius(view, deps.limits)`;
       - `deps.log.info({ prId, repoId: repo.id, files: files.length, source: BLAST_LOG_SOURCE, degraded: out.degraded, reason: out.reason, symbols: out.stats.symbols, callers: out.stats.callers }, 'blast radius read from the repo-intel index (no parsing, no model)')`;
       - повернути `out`.
     - `priorPrs(workspaceId, prId): Promise<PriorPrsResponse>`:
       - `persistedDetail` → `paths = pickHistoryPaths(detail.files, PRIOR_PRS_MAX_FILES)`;
       - якщо шляхів немає, повернути `{ history: [] }`;
       - `let gh; try { gh = await deps.github(); } catch { throw new AppError('github_unavailable', 'Connect a GitHub token to see prior PRs.', 400); }` (мережевих викликів поза цим немає, UoW немає);
       - `touches = await gh.listMergedPullsTouching({ owner: repo.owner, name: repo.name }, detail.base, paths, PRIOR_PRS_PER_FILE)` (`ExternalServiceError` пропускається далі);
       - повернути `buildPrHistory(touches, detail.number, PRIOR_PRS_MAX)`.
  6. **`routes.ts`**: шапка-коментар «blast module — transport only (OA-F1)» з переліком двох маршрутів. Далі `const service = container.blast;` і:
     - `app.get('/pulls/:id/blast', { schema: { params: IdParams, response: { 200: BlastRadiusResponse } } }, async (req) => { const { workspaceId } = await getContext(container, req); return service.forPull(workspaceId, req.params.id); })`;
     - `app.get('/pulls/:id/history', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { params: IdParams, response: { 200: PriorPrsResponse } } }, …service.priorPrs…)`.
  7. **`container.ts`**:
     - імпорти `BlastService` (у блоці `onion:module-imports`) і `MAX_CALLERS_PER_SYMBOL`, `BFS_DEPTH` з `../modules/repo-intel/constants.js`;
     - поле `private _blast?: BlastService;` (`onion:module-fields`);
     - getter (`onion:module-getters`) з JSDoc «Blast radius + prior PRs read model, wired in the composition root (OA-C1); limits from repo-intel constants»: `get blast(): BlastService { return (this._blast ??= new BlastService({ prs: this.pulls, index: this.repoIntel, github: () => this.github(), limits: { maxCallersPerSymbol: MAX_CALLERS_PER_SYMBOL, maxDepth: BFS_DEPTH }, log: this.log })); }`.
  8. **`modules/index.ts`**: `import blast from './blast/routes.js';` і запис `blast,` біля маркерів.
- Скіл → правило:
  - `onion-architecture`:
    - OA-L2 (helpers/types/constants без fastify, drizzle, адаптерів);
    - OA-D1 (`toBlastRadius`, `buildPrHistory` чисті);
    - OA-A2 (deps через конструктор, getter у composition root);
    - OA-A4 (`AppError`, `NotFoundError` з фасаду pulls);
    - OA-B1 (жодного імпорту `repo-intel/*` чи `pulls/*` з модуля `blast`; ліміт приходить через DI);
    - OA-C1;
    - OA-F1 (route: params, `getContext`, один виклик);
    - OA-F4.
  - `fastify-best-practices` (response-схема, per-route `config.rateLimit`).
  - `security`: rate limit на маршрут, що ходить у GitHub; тексти помилок без токена.
- Перевірка (у `server/`): `pnpm typecheck` → 0; unit → зелено; depcruise (команда з кроку 5) → без нових порушень; `grep -rn "repo-intel\|pulls/" src/modules/blast` → порожньо; `grep -rn "llm\|LLMProvider" src/modules/blast` → порожньо; integration (`pnpm exec vitest run .it.test`) → зелено, якщо є Docker
- Залежить від: 4, 5, 6

### Крок 8. Data-хуки `lib/hooks/blast.ts` + `repoIntelKeys`
- Тип: UI-DATA
- Модуль / файли: `client/src/lib/hooks/blast.ts` (новий), `client/src/lib/hooks/repo-intel.ts` (існує)
- Що зробити:
  1. `repo-intel.ts`: додати `export const repoIntelKeys = { all: ["repo-intel-state"] as const, state: (repoId: string) => ["repo-intel-state", repoId] as const };`. У `useRepoIntelStatus` і `useResyncRepoIntel` замінити inline-ключі на `repoIntelKeys.state(repoId ?? "")`. Значення ключів ті самі, поведінка не змінюється (FUA-D2, legacy-fix).
  2. `blast.ts` (`"use client"`, шапка-коментар як у `intent.ts`; з shared лише `import type { BlastRadiusResponse, PriorPrsResponse }`):
     - `export const blastKeys = { all: ["blast"] as const, pull: (prId: string) => ["blast", prId] as const, history: (prId: string) => ["blast", prId, "history"] as const };`
     - `/** Stale time of the prior-PRs list (GitHub-backed). */ const PRIOR_PRS_STALE_MS = 5 * 60_000;` і `/** Give up waiting for a resync after this long (JobRunner hard limit is 120 s). */ export const RESYNC_POLL_TIMEOUT_MS = 130_000;`
     - `useBlastRadius(prId)` → `useQuery({ queryKey: blastKeys.pull(prId ?? ""), queryFn: () => api.get<BlastRadiusResponse>(\`/pulls/${prId}/blast\`), enabled: !!prId })`.
     - `usePriorPrs(prId)` → `GET /pulls/${prId}/history`, `staleTime: PRIOR_PRS_STALE_MS`, `retry: false`.
     - `useResyncBlast(repoId, prId): { resync: () => void; state: "idle" | "running" | "done" | "failed" | "timeout" }`:
       - мутація `api.post<{ status: string }>(\`/repos/${repoId}/resync\`)`;
       - `onSuccess` записує `startedAt = Date.now()` у ref і ставить state `running`; `onError` ставить `failed`;
       - поки `running`, `useRepoIntelStatus(repoId, true)` опитує стан;
       - effect: коли `Date.parse(data.updatedAt) > startedAt`, виконати `qc.invalidateQueries({ queryKey: blastKeys.pull(prId) })` і `qc.invalidateQueries({ queryKey: repoIntelKeys.state(repoId) })`, state → `done`;
       - якщо `Date.now() - startedAt > RESYNC_POLL_TIMEOUT_MS`, state → `timeout`.
       
       Інвалідація кешу живе лише тут (D3).
  3. У barrel `hooks/index.ts` `blast` **не** додавати: імпорт іде з `@/lib/hooks/blast` (I4).
- Скіл → правило: `frontend-ui-architecture` → D1 (fetch лише через `api`), D2 (фабрика ключів, без inline-масивів), D3 (інвалідація в хуку), D4, I4, C5 (`import type`); `react-best-practices` (effect із коректними залежностями, ref для `startedAt`)
- Перевірка (у `client/`): `pnpm typecheck` → 0; `pnpm test` → зелено; `nvm exec --silent pnpm arch` → без нових порушень (покращення в `repo-intel.ts` допустиме)
- Залежить від: 4

### Крок 9. i18n `blast.json`
- Тип: I18N
- Модуль / файли: `client/messages/en/blast.json` (єдина локаль, `messages/` містить лише `en`)
- Що зробити: замінити вміст на (наявні ключі збережено):
```json
{
  "title": "Blast radius",
  "stat": { "symbols": "symbols", "callers": "callers", "endpoints": "endpoints", "crons": "cron/jobs" },
  "view": { "tree": "tree", "graph": "graph", "label": "Blast radius view" },
  "callerCount": "{count} callers",
  "indirectCount": "{count} indirect",
  "viaCaller": "via {name}",
  "noDownstream": "{count} changed symbol(s), no downstream callers found.",
  "noSymbols": "No indexed symbols are declared in the files this PR changes.",
  "symbolsWithoutCallers": "{count} more changed symbol(s) without callers",
  "callersCapped": "Showing the top {max} callers by rank.",
  "endpoints": "Endpoints",
  "crons": "Cron jobs",
  "openOnGitHub": "Open {location} on GitHub",
  "loading": "Loading blast radius…",
  "error": "Couldn't load the blast radius.",
  "retry": "Retry",
  "degraded": {
    "badge": "Index incomplete",
    "reason": {
      "flag_off": "repo-intel is turned off (REPO_INTEL_ENABLED=false)",
      "index_failed": "indexing failed",
      "index_partial": "the index is partial, some callers may be missing",
      "repo_too_large": "the repository is too large to index fully",
      "no_data": "the repository has not been indexed yet"
    },
    "resync": "Resync",
    "resyncing": "Resyncing…",
    "resyncDone": "Index updated.",
    "resyncFailed": "Resync could not be started.",
    "resyncTimeout": "Resync is still running; reload later."
  },
  "graph": {
    "empty": "No downstream callers to graph.",
    "ariaLabel": "Blast radius graph",
    "more": "+{count} more callers — switch to Tree to see all",
    "legend": { "symbol": "changed symbol", "callers": "callers", "indirect": "indirect callers", "endpoints": "endpoints affected", "crons": "crons affected" }
  },
  "history": {
    "title": "Prior PRs touching these files",
    "empty": "No merged PRs touched these files.",
    "unavailable": "Prior PRs are unavailable (GitHub token missing or GitHub unreachable).",
    "loading": "Loading prior PRs…",
    "overlap": "{count} shared file(s)",
    "merged": "merged {date}"
  }
}
```
- Скіл → правило: `frontend-ui-architecture` → S3 (один namespace на фічу, увесь текст у `messages/`)
- Перевірка (у `client/`): `node -e "JSON.parse(require('fs').readFileSync('messages/en/blast.json','utf8'))"` → exit 0; `pnpm test` → зелено
- Залежить від: —

### Крок 10. UI: картка Blast radius у PR Brief
- Тип: UI
- Модуль / файли (усі під `client/src/app/repos/[repoId]/pulls/[number]/`):
  - нові: `_components/PrBrief/_components/BlastRadiusCard/{BlastRadiusCard.tsx,constants.ts,helpers.ts,index.ts}`;
  - нові дочірні: `BlastRadiusCard/_components/BlastTree/{BlastTree.tsx,index.ts}`, `BlastGraph/{BlastGraph.tsx,constants.ts,helpers.ts,types.ts,index.ts}`, `IndexDegradedNotice/{IndexDegradedNotice.tsx,constants.ts,index.ts}`, `PriorPrs/{PriorPrs.tsx,helpers.ts,index.ts}`;
  - змінюються: `_components/PrBrief/PrBrief.tsx`, `_components/OverviewTab/OverviewTab.tsx`, `page.tsx`.
- Що зробити:
  1. **Проброс пропсів.**
     - `page.tsx`: рядок `<OverviewTab prBody={pr.body} prId={prId} />` замінити на `<OverviewTab prBody={pr.body} prId={prId} repoId={repoId} repoFullName={repoFullName} baseRef={pr.base} />`. Інших змін у legacy-файлі немає.
     - `OverviewTab` отримує нові пропси `repoId: string; repoFullName: string | null; baseRef: string` і передає їх у `<PrBrief prId repoId repoFullName baseRef />`.
     - `PrBrief`: у сітці `grid grid-cols-1 lg:grid-cols-2 gap-4` після `<IntentCard prId={prId} />` додати `<BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} baseRef={baseRef} />`. JSDoc оновити: «…second column: Blast Radius (M4)».
  2. **`BlastRadiusCard.tsx`** (`"use client"`, ns `blast`; класи картки як `CARD` в IntentCard: `bg-bg-elevated border border-border rounded-lg p-4 flex flex-col gap-3`):
     - Заголовок `<SectionLabel icon="Workflow">{t("title")}</SectionLabel>`.
     - Дані: `useBlastRadius(prId)`.
       - Loading → два `Skeleton`.
       - Error → `text-sm text-text-muted` `t("error")` + `Button` `t("retry")` → `refetch()`.
     - Рядок підсумку (дизайн) — `flex flex-wrap items-center gap-4 text-[12.5px] text-text-secondary`. Чотири елементи: іконка `text-text-muted` 13px + `<b className="tnum text-text-primary font-semibold">{n}</b>` + підпис:
       - `Code` → `stats.symbols`, `t("stat.symbols")`;
       - `CornerDownRight` → `stats.callers`, `t("stat.callers")`; якщо `stats.indirect_callers > 0`, поруч muted `(t("indirectCount", { count: stats.indirect_callers }))`;
       - `Globe` → `stats.endpoints`, `t("stat.endpoints")`;
       - `Clock` → `stats.crons`, `t("stat.crons")`.
     - Справа (`ml-auto`), лише коли `downstream.length > 0`, сегментований перемикач: контейнер `flex gap-0.5 bg-bg-surface border border-border rounded-[7px] p-0.5`, `role="group"`, `aria-label={t("view.label")}`. Дві кнопки `type="button"` з `aria-pressed`, класи `px-2.5 py-0.5 text-[11.5px] font-semibold rounded-[5px] capitalize`; активна `bg-bg-elevated text-text-primary`, неактивна `text-text-muted`. Підписи `t("view.tree")` / `t("view.graph")`. Локальний `useState<BlastView>("tree")` (D5: UI-стан).
     - `{data.degraded && <IndexDegradedNotice reason={data.reason ?? "no_data"} repoId={repoId} prId={prId} />}` — окремий рядок під підсумком.
     - Тіло:
       - якщо `changed_symbols.length === 0` і не degraded → `t("noSymbols")`;
       - якщо `downstream.length === 0` → `t("noDownstream", { count: changed_symbols.length })` (`text-sm text-text-muted`);
       - інакше `view === "tree"` → `<BlastTree …/>`, або `<BlastGraph …/>`.
     - Посилання будуються через `linkFor = (file, line) => repoFullName ? githubBlobUrl(repoFullName, data.ref ?? baseRef, file, line) : null` — передається в дочірні компоненти.
     - Нижче розділювач `h-px bg-border my-2` і `<PriorPrs prId={prId} repoFullName={repoFullName} />`.
  3. **`BlastRadiusCard/helpers.ts`** (чисті функції):
     - `symbolsWithoutCallers(changed, downstream): number` — кількість унікальних імен `changed_symbols`, яких немає в `downstream`;
     - `callerLocation(file, line): string` → `` `${file}:${line}` ``;
     - `isCapped(group, max): boolean` → `group.callers.length >= max`.
     - `nestCallers(callers: BlastCallerHop[]): { caller: BlastCallerHop; children: BlastCallerHop[] }[]`: викликачі `depth === 1` у порядку сервера, під кожним — `depth > 1` з `via === caller.name` (кілька батьків з одним іменем → під першим); сироти без батька йдуть окремими пунктами в кінці. `BlastCallerHop` імпортується через `import type`.
     
     **`constants.ts`**: `/** Views of the card. */ export const BLAST_VIEWS = ["tree", "graph"] as const;` і `export type BlastView = (typeof BLAST_VIEWS)[number];`.
  4. **`BlastTree.tsx`** (пропси: `downstream`, `changedSymbols`, `maxCallers`, `linkFor`):
     - Локальний стан відкритих символів `Set<string>`, початково відкритий перший (`DEFAULT_OPEN = 1` у `BlastRadiusCard/constants.ts`). Порядок символів = порядок `downstream` (уже за rank із сервера).
     - Рядок символу — `<button type="button" aria-expanded>`, класи `flex items-center gap-1.5 w-full px-1.5 py-[5px] rounded-md text-left`, відкритий з `bg-bg-hover`. Вміст:
       - `ChevronRight` 13px `text-text-muted` з `rotate-90`, коли відкрито (`transition-transform`);
       - `Code` 13px `text-accent`;
       - `<span className="font-mono text-[12.5px] font-semibold">{symbol}()</span>`;
       - `<span className="ml-auto text-[11px] text-text-muted">{t("callerCount", { count })}</span>`.
     - Відкритий вміст — `pl-3.5 pt-1 pb-2`:
       - список викликачів (з `nestCallers`; непрямий рядок має додатковий відступ `pl-5`, ту саму іконку й посилання, а праворуч muted `t("viaCaller", { name: via })` замість імені; лічильник у заголовку символу — `t("callerCount")` плюс `t("indirectCount")`, якщо є непрямі) з лівою лінією-деревом (`border-l border-border-strong ml-2.5 pl-2`). Кожен рядок: `CornerDownRight` 13px `text-text-muted`, далі `MonoLink href={linkFor(file,line)}` з текстом `callerLocation` (без `repoFullName` — простий `font-mono` span), далі `text-text-muted text-[11px] ml-auto` з `caller.name`. Посилання має `aria-label={t("openOnGitHub", { location })}`;
       - якщо `isCapped` → `text-[11px] text-text-muted` `t("callersCapped", { max: maxCallers })`;
       - ендпоінти (якщо є) — рядок `flex flex-wrap gap-1.5 pt-2 pl-[18px]` з `<Badge mono icon="Globe" color="var(--accent-text)" bg="var(--accent-bg)">{e}</Badge>`;
       - крони (якщо є) — **окремий** рядок `pt-1.5` з `<Badge mono icon="Clock" color="var(--warn)" bg="var(--warn-bg)">{c}</Badge>`.
       
       Badge приймає CSS-змінні як runtime-значення, як в IntentCard.
     - Після списку, якщо `symbolsWithoutCallers > 0`: `text-[11px] text-text-muted` `t("symbolsWithoutCallers", { count })`.
  5. **`BlastGraph`** (дизайн: hand-rolled SVG, без бібліотеки):
     - `constants.ts`:
       - `GRAPH_WIDTH = 760`;
       - `COLUMN_X = [70, 260, 450, 660]` (символи, depth 1, depth 2, ендпоінти/крони; колонка викликача = `min(depth, COLUMN_X.length - 2)`, тож більша глибина з сервера не ламає розмітку);
       - `NODE_WIDTH = [110, 130, 130, 150]`;
       - `NODE_HEIGHT = 26`;
       - `ROW_GAP = 36`;
       - `GRAPH_PAD_Y = 24`;
       - `LABEL_MAX = 16`;
       - `GRAPH_MAX_CALLER_NODES = 30`.
       
       Кожна константа з JSDoc.
     - `types.ts`: `GraphNode { id: string; kind: "symbol" | "caller" | "indirect" | "endpoint" | "cron"; label: string; title: string; x: number; y: number; width: number; href?: string | null }`, `GraphEdge { id: string; from: string; to: string; weak: boolean }`, `GraphLayout { nodes; edges; height; hiddenCallers: number }`.
     - `helpers.ts`:
       - `layoutBlastGraph(downstream, factsByFile, linkFor): GraphLayout`, чиста:
         - колонка 0 — символи;
         - колонки 1..N — унікальні викликачі (кожен у колонці своєї найменшої глибини; kind `caller` для depth 1, `indirect` для глибших; title непрямого має ` (via {via})`; ліміт `GRAPH_MAX_CALLER_NODES` спершу заповнюють depth 1) за ключем `file|name` (label = name, title = `name — file:line`, href), перші `GRAPH_MAX_CALLER_NODES`, решта йде в `hiddenCallers`;
         - остання колонка — унікальні ендпоінти (`endpoint`), а за ними крони (`cron`) з `facts_by_file` видимих викликачів;
         - y кожної колонки рівномірно `GRAPH_PAD_Y + i*ROW_GAP`, колонка центрується за найвищою; `height = 2*GRAPH_PAD_Y + (maxRows-1)*ROW_GAP + NODE_HEIGHT`;
         - ребра: викликач depth N-1 з іменем `via` → викликач depth N (`weak: false`); символ → викликач depth 1 (`weak: false`) і викликач → ендпоінт/крон за `facts_by_file[caller.file]` (`weak: true`).
       - `edgePath(a, b)` → `M{a.x+a.width/2},{a.y} C{mx},{a.y} {mx},{b.y} {b.x-b.width/2},{b.y}` (`mx` — середина між вузлами).
       - `truncateLabel(s, LABEL_MAX)` → обрізка з `…`.
     - `BlastGraph.tsx`:
       - якщо вузлів-викликачів немає → `t("graph.empty")`;
       - інакше `<div className="overflow-x-auto"><svg role="img" aria-label={t("graph.ariaLabel")} viewBox={\`0 0 ${GRAPH_WIDTH} ${height}\`} width="100%" className="block">`;
       - ребра: `<path fill="none" strokeWidth={1.5} className={weak ? "stroke-border" : "stroke-border-strong"} />`;
       - вузли: `<g transform>` з `<rect rx={6} height={NODE_HEIGHT} width className="fill-bg-elevated stroke-accent|stroke-border-strong|stroke-border (indirect, атрибут strokeDasharray="4 3")|stroke-warn" strokeWidth={1.25}/>` + `<text textAnchor="middle" className="fill-text-primary font-mono text-[11px]">` + `<title>` з повним текстом. Вузол-викликач з `href` обгорнутий у `<a href target="_blank" rel="noreferrer">`;
       - під SVG легенда `flex gap-3.5 text-[11px] text-text-muted mt-2` з крапками `inline-block size-2 rounded-full bg-accent | bg-border-strong | bg-border | bg-accent | bg-warn` (symbol, callers, indirect, endpoints, crons) і підписами `graph.legend.*`;
       - якщо `hiddenCallers > 0` → `t("graph.more", { count })`.
       
       Атрибут `style` не використовується, координати йдуть через SVG-атрибути (S2).
  6. **`IndexDegradedNotice`** (пропси `reason: BlastDegradedReason` тип-імпортом, `repoId`, `prId`):
     - `constants.ts`: `/** Reasons where Resync can help (not when repo-intel is turned off). */ export const RESYNCABLE: ReadonlySet<BlastDegradedReason> = new Set(["index_failed","index_partial","repo_too_large","no_data"]);`;
     - рендер `flex flex-wrap items-center gap-2`: `<Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">{t("degraded.badge")}</Badge>` + `<span className="text-xs text-text-muted">{t(\`degraded.reason.${reason}\`)}</span>`;
     - якщо `RESYNCABLE.has(reason)` → `Button` (icon `RefreshCw`, size small) з `onClick={resync}` з `useResyncBlast(repoId, prId)`, неактивна під час `running`, підпис `t("degraded.resync")` / `t("degraded.resyncing")`;
     - стан `failed` / `timeout` / `done` показує відповідний `t("degraded.resync…")` текстом `text-xs`.
  7. **`PriorPrs`** (дизайн HistoryAccordion/HistoryRow; пропси `prId`, `repoFullName`):
     - дані `usePriorPrs(prId)`; локальний `open` (за замовчуванням false);
     - контейнер `border border-border rounded-[7px] overflow-hidden`;
     - заголовок — `<button type="button" aria-expanded className="flex items-center gap-2 w-full px-3 py-[9px] …">` (відкритий з `bg-bg-surface`) з `History` 14px `text-text-muted`, `text-[12.5px] font-semibold` `t("history.title")`, `<Badge>{history.length}</Badge>` (лише коли дані є) і `ChevronDown` `ml-auto` з `rotate-180`, коли відкрито;
     - тіло (`border-t border-border py-1`):
       - loading → `t("history.loading")`;
       - помилка → `t("history.unavailable")`;
       - порожньо → `t("history.empty")`;
       - інакше рядки `flex gap-3 px-3.5 py-2.5 border-b border-border last:border-b-0`. Ліворуч таймлайн-крапка `size-2 rounded-full bg-text-muted` і вертикальна лінія `w-px flex-1 bg-border` (крім останнього). Праворуч:
         - перший рядок: `#{pr_number}` — `font-mono text-xs text-accent-text`, посилання `githubPrUrl(repoFullName, pr_number)`, якщо є `repoFullName`; `text-[13px] font-semibold` title;
         - другий рядок `text-[11.5px] text-text-muted`: `<Avatar name={author} size={15} />`, author, «·», `t("history.merged", { date: mergedDate(merged_at) })`;
         - третій рядок `font-mono text-[11px] text-text-muted`: `files_overlap.join(", ")` з префіксом `t("history.overlap", { count })`;
         - `notes`, лише якщо непорожній: `text-[12.5px] text-text-secondary`, простим текстом без markdown.
     - `helpers.ts`: `mergedDate(iso) → iso.slice(0, 10)`.
  8. Кожна папка має `index.ts` з named re-export (P4). Тести пише test-writer (§8).
- Скіл → правило:
  - `frontend-ui-architecture`:
    - P2/P4/P5 (route-private `_components`, вкладені дочірні з власним станом);
    - C1 (пороги й розмітка графа в `constants.ts`);
    - C2 (layout, підрахунки в `helpers.ts`);
    - C5 (`import type` із shared);
    - D1/D3 (лише хуки, без `useQueryClient` у компонентах);
    - I1 (нема `../../../`);
    - S1/S2 (token-класи, без hex і style-об'єктів);
    - S3 (усі рядки з `blast`).
  - `react-best-practices` (стабільні `key`, без копіювання серверних даних у state).
  - `next-best-practices` (`"use client"` лише в компонентах, сторінку не перетворюємо).
- Перевірка (у `client/`): `pnpm typecheck` → 0; `pnpm test` → зелено; `nvm exec --silent pnpm arch` → «no new violations»; `grep -rn "\"#[0-9a-fA-F]\|style={{" src/app/repos/\[repoId\]/pulls/\[number\]/_components/PrBrief/_components/BlastRadiusCard` → порожньо; `pnpm build` → 0 (копія в scratchpad, якщо dev-сервер працює)
- Залежить від: 8, 9

### Крок 11. MCP: робочий `get_blast_radius`
- Тип: MCP
- Модуль / файли: `mcp/src/api/client.ts`, `mcp/src/constants.ts`, `mcp/src/tools/get-blast-radius.ts` (існують), `mcp/src/domain/blast.ts` (новий)
- Що зробити:
  1. **`api/client.ts`**:
     - імпорт `BlastRadiusResponse`, `PrDetail` з `@devdigest/shared`;
     - `const PullDetailItem = PrDetail.pick({ number: true });`;
     - методи `refreshPull(prId, signal): Promise<{ number: number }>` → `GET /pulls/${encodeURIComponent(prId)}` і `getBlast(prId, signal): Promise<BlastRadiusResponse>` → `GET /pulls/${…}/blast` зі схемою `BlastRadiusResponse`.
  2. **`constants.ts`**:
     - `/** Max symbols listed by get_blast_radius (rest counted). */ export const BLAST_SYMBOLS_MAX = 25;`;
     - в `INSTRUCTIONS` додати рядок `'Call get_blast_radius(repo, pr) to see what else a PR can affect (callers, endpoints, crons) before reviewing or changing it.'`.
  3. **`domain/blast.ts`** (чистий: без SDK, `node:*`, `process`; з shared лише `import type`):
     - `BLAST_REASON_TEXT: Record<BlastDegradedReason, string>` — тексти як у `blast.json` `degraded.reason.*`;
     - `blastText(slug: string, pr: number, b: BlastRadiusResponse, symbolsMax: number): string`, що повертає:
       - рядок 1: `Blast radius of {slug}#{pr}: {stats.symbols} symbols · {stats.callers} callers ({stats.indirect_callers} indirect) · {stats.endpoints} endpoints · {stats.crons} crons · depth {max_depth}` (ті самі числа, що в UI);
       - якщо `degraded`: `Index incomplete: {BLAST_REASON_TEXT[reason]}.` + (`reason !== 'flag_off'` → ` Resync the repo in DevDigest (PR Overview → Blast radius → Resync).`; `flag_off` → ` Enable repo-intel on the API (REPO_INTEL_ENABLED).`);
       - якщо `downstream` порожній: `{changed_symbols.length} changed symbol(s), no downstream callers found.` (той самий зміст, що в UI `noDownstream`). Інакше блок `wrapData('blast-radius', \`pr:${slug}#${pr}\`, body)`, де `body` — для перших `symbolsMax` символів:
         ```
         {symbol}() — {n} callers ({k} indirect)
           ↳ {file}:{line} ({name})
             ↳ {file}:{line} ({name}) via {via}
           endpoints: {a, b}
           crons: {c}
         ```
         (непрямі `depth > 1` вкладені з відступом під викликача з іменем `via`; сироти йдуть у кінці. Логіка та сама, що `nestCallers` в UI, але це окрема чиста функція в `domain/blast.ts`, бо mcp не імпортує client. `({k} indirect)` показується лише якщо k > 0; рядки endpoints/crons лише за наявності; `[capped at {max_callers_per_symbol}]` біля заголовка, якщо досягнуто ліміту);
       - поза блоком: якщо символів більше за `symbolsMax`, `{k} more symbols omitted; open the PR in DevDigest.`; якщо є `ref`, `Caller lines refer to indexed commit {ref.slice(0,12)}.`.
  4. **`tools/get-blast-radius.ts`**, переписати:
     - опис: `'Show what a pull request can affect: the symbols it changes, their callers (file:line) and the HTTP endpoints and crons behind them, read from DevDigest\'s repo index. Use it before reviewing or changing a PR; it never calls a model.'` (2 речення, без «Placeholder»);
     - `inputSchema: BlastRadiusInput`, annotations без змін (read-only);
     - обробник `async (args, extra)`, `signal = extra.signal`:
       - `repos = await api.listRepos(signal)`; `findRepo` → немає: `toolError(\`Repository ${args.repo} is not connected to DevDigest.\`, 'Add it in the DevDigest UI (Repos → Add repository), wait for the clone and indexing, then retry.')`;
       - `pulls = await api.listPulls(repo.id, signal)`; `findPull` → немає: `toolError(\`PR #${args.pr} not found in ${args.repo}.\`, 'DevDigest just synced PRs from GitHub; check the number, or configure the GitHub token in DevDigest Settings.')`;
       - `try { await api.refreshPull(pull.id, signal); } catch { /* best-effort: persisted files are used */ }`;
       - `blast = await api.getBlast(pull.id, signal)`;
       - повернути `results.toolText(blastText(repo.full_name, args.pr, blast, BLAST_SYMBOLS_MAX))`;
       - `catch (err)` → `mapApiError(err, { apiUrl, results, notFound: { message: \`PR #${args.pr} not found in ${args.repo}.\`, nextStep: 'Check the PR number in DevDigest.' } })`.
     
     Деградація — `isError: false`.
- Скіл → правило: `mcp/CLAUDE.md` (thin client; шари `domain` ← `api` ← `tools`; увесь вивід через `toolText`/`toolError`; untrusted у `wrapData`; 4 принципи інструментів); `zod` (`safeParse` shared-контракту в `api`); `security` (prompt-injection через шляхи/імена з репозиторію загорнуто; редакція); `typescript-expert`
- Перевірка (у `mcp/`): `npm run typecheck` → 0; `nvm exec --silent npm run arch` → 0 порушень; `npm run build` → 0; `grep -c "@devdigest/shared" dist/index.js` → `0`; `grep -rn "console.log" src` → порожньо; `npm test` → червоні лише 3 тести заглушки до кроку 12
- Залежить від: 4, 7

### Крок 12. Оновити наявні тести mcp, що закріплювали заглушку
- Тип: TEST-UPDATE
- Модуль / файли: `mcp/test/tools-list.test.ts`, `mcp/test/list-agents-and-blast-radius.test.ts`, `mcp/test/safety.test.ts`
- Що зробити (лише поведінку, яку план змінив):
  - `tools-list.test.ts`: рядок `expect(byName.get_blast_radius!.description!.startsWith('Placeholder — not implemented yet')).toBe(true);` замінити на `expect(byName.get_blast_radius!.description!).not.toMatch(/placeholder/i);`. READ_ONLY-перевірка лишається.
  - `list-agents-and-blast-radius.test.ts`: блок `describe('get_blast_radius (DoD-15)')` замінити одним тестом: фейкові маршрути `GET /repos` → `[repo()]`, `GET /repos/repo-1/pulls` → `[pull()]`, `GET /pulls/pr-1` → `{ number: 482 }`, `GET /pulls/pr-1/blast` → мінімальна валідна `BlastRadiusResponse` з 1 символом і 2 викликачами. Очікування: `isError false`; текст містить `2 callers`, `src/a.ts:10`, `<devdigest-data kind="blast-radius"`.
  - `safety.test.ts` (stdout hygiene): виклик `get_blast_radius` лишити. Маршрутів blast немає, тож результат — `isError` з next step; перевірка stdout не змінюється. Правка потрібна лише тоді, якщо тест падає через відсутні маршрути: тоді додати ті самі 4 маршрути з фікстурою.
  
  Повне покриття нового інструмента (degraded, unknown repo/PR, 404, обрізання символів, ін'єкція в шляху) пише test-writer.
- Скіл → правило: `typescript-expert`; INSIGHT mcp «validation failures → isError»
- Перевірка (у `mcp/`): `npm test` → зелено; `npm run typecheck` → 0
- Залежить від: 11

### Крок 13. repo-intel incremental: видалені файли — не помилка парсингу; `partial` лікується Resync
Додано 2026-12-03 за рішенням користувача: після проходу A Resync форку дав `partial` через 3 файли, видалені між `92268dc` і `e8fba23`.
- Тип: CODE (server). Модуль / файли: `server/src/modules/repo-intel/pipeline/incremental.ts`.
- Причина (перевірено):
  - (а) `runIncremental` бере `git.diffNameOnly(old, new)`. До нього потрапляють і видалені файли. `readContainedFile` для них повертає `null`, і файл іде в `parseDegraded`. Через це `clean = false` і статус `partial`.
  - (б) `status = clean && state.status === 'full' ? 'full' : 'partial'`. Отже `partial` «липкий»: інкрементальний прохід його не знімає ніколи. Повторний Resync на тому самому SHA лише робить `touchIndexState` (гілка `sha_unchanged`).
- Зміни:
  1. У циклі slice-шляху перед `readContainedFile` перевірити, чи файл існує в клоні (`lstat` на `join(clonePath, relPath)`, `ENOENT` → видалено). Видалений файл не рахується у `filesSkipped` і не потрапляє в `parseDegraded`. Його старі рядки й далі видаляються наявним кодом нижче (як і для решти змінених файлів). Інші причини `null` (symlink поза клоном, завеликий файл) лишаються `parseDegraded`, як зараз.
  2. Нова гілка (1b) одразу після перевірки версії індексатора: якщо `state.status !== 'full'`, викликати `runFullIndex`. Так Resync лікує `partial`/`degraded`, і кнопка Resync у UI (крок 10) має сенс для `index_partial`. Гілка стоїть **перед** `sha_unchanged`, тож повторний Resync на тому ж SHA теж перебудовує неповний індекс.
- Перевірка: `pnpm typecheck`; unit + it-тести repo-intel зелені. Нові тести пише test-writer (§8): видалений файл у diff → статус лишається `full` і `parseDegraded` порожній; стан `partial` + Resync на тому ж SHA → повний перебіг і `full`.
- Після кроку головна сесія робить `POST /repos/:id/resync` форку і очікує `status: full`.

### Крок 14. Лікування неповного індексу — лише на Resync
Додано 2026-12-03 за знахідкою architecture-reviewer і рішенням користувача. Гілка (1b) з кроку 13 спрацьовує в **кожному** `runIncremental`, зокрема в `refreshIndex`. Тому ручний Refresh репо, що не в стані `full`, запускає два паралельні `runFullIndex` на тому самому repo: clone→INDEX і REFRESH. Обидва роблять `deleteAllForRepo` + insert.
- Тип: CODE (server). Файли: `server/src/modules/repo-intel/pipeline/incremental.ts`, `server/src/modules/repo-intel/service.ts`, `server/src/modules/repos/service.ts` (лише коментар).
- Зміни:
  1. `runIncremental(container, repository, payload, opts: { healIncomplete?: boolean } = {})`. Гілка (1b) виконується лише коли `opts.healIncomplete === true`. Без прапорця поведінка для не-`full` стану така сама, як до кроку 13 (slice / `sha_unchanged`, статус лишається не-`full`). Видалені файли (крок 13, п. 1) обробляються незалежно від прапорця.
  2. `RepoIntelService.resyncRepo` викликає `runIncremental(..., { repoId }, { healIncomplete: true })`. `refreshIndex` прапорець не передає.
  3. Оновити застарілі коментарі: шапка `incremental.ts` (прибрати згадку про polling hook, описати прапорець), коментар біля умови `clean && state.status === 'full'` (без прапорця вона знову має сенс) і коментар у `repos/service.ts` біля `REFRESH_JOB_KIND` (no-op на тому ж SHA, неповний індекс тут не лікується).
- Перевірка: `pnpm typecheck`, unit, depcruise, it. Тести, які test-writer оновлює чи додає: `indexer-incremental-heal.test.ts`. Перевіряє, що `partial` + виклик **з** `healIncomplete` на тому ж SHA дає повний прохід і `full`, а **без** прапорця на тому ж SHA дає `sha_unchanged` і статус лишається `partial`. Видалений файл лишає `full` в обох режимах.

## 5a. Демо-PR, перевірки перед демо і порядок виконання
Цей розділ додано за рішенням користувача від 2026-12-02. Кроків для implementer тут немає: демо-PR і resync робить головна сесія.

- **Демо-PR (P1: щонайменше 2 викликачі й 1 HTTP-ендпоінт).** Хелпер `server/src/modules/reviews/helpers.ts`, який пропонує PDF, для цього **не підходить**. Його викликають лише сервіси й репозиторії, а `routes.ts` у DevDigest дістають сервіси через `container.*` без імпорту. Тому індекс не бачить ребра route → service, і карта покаже 0 ендпоінтів навіть з BFS глибини 2. Демо будується на `getContext` у `server/src/modules/_shared/context.ts`: його напряму імпортують 11 файлів `*/routes.ts`, тож ендпоінти беруться з `file_facts` цих файлів. Демо-PR відкрито у форку `EugeneChechel/dev-digest` з гілки від `main`. Він не мерджиться.
- **Стан «немає викликачів»:** PR #3 (`demo/smart-diff-test`, новий файл `branch-name.ts` без імпортерів).
- **Стан «індекс неповний / немає даних»:** репо без клону (`acme/payments-api` → `no_data`) або вікно під час Resync.
- **Перед записом відео:**
  - Індекс форку має бути на актуальному `main`. Станом на 2026-12-02 він `full`, але на `92268dc`, тобто стартері до L01–L03, а `main` = `e8fba23`. Тому спершу `POST /repos/:id/resync`, потім `GET /repos/:id/index-state` → `status: full` і `lastIndexedSha` = head `main`.
  - Після кроку 6 `curl localhost:3001/pulls/<id демо-PR>/blast` має показати ≥ 2 викликачі `getContext` і ≥ 1 ендпоінт.
- **Порядок виконання — два проходи implementer:**
  - **Прохід A:** кроки 1–7, 11, 12 (spec, контракти, порт GitHub, фасад з BFS, модуль `blast`, MCP). Крок 5 (GraphQL для Prior PRs, P3) виконується останнім серед серверних, щоб його збій не блокував P1. Після проходу A роут і `get_blast_radius` перевіряються через curl і Claude Code.
  - **Прохід B:** кроки 8–10 (хуки, i18n, UI) і крок 13 (фікс incremental-індексатора, додано 2026-12-03).
  - Після кожного проходу головна сесія показує звіт користувачу. test-writer і рев'юери запускаються після проходу B на весь diff.

## 6. Тест-план
| Suite | Команда | Коли запускати | Що має покрити |
|---|---|---|---|
| server-unit | `cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'` + `nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err` | після кроків 4–7 | компіляція контрактів, порту, фасаду, модуля; `repo-intel-facade-degraded`; BFS фасаду на патченому репозиторії; onion-правила |
| server-integration | `cd server && pnpm exec vitest run .it.test` (Docker) | після кроків 6–7 | наявні suite (`repo-intel-symbol-clamp`, `smart-diff`, `conventions`, `reviews`); нові it-тести від test-writer, зокрема BFS по реальних `symbols`/`references`/`file_edges`/`file_rank`/`file_facts` |
| reviewer-core | `cd reviewer-core && npm run typecheck` | після кроків 4–5 | server-копія shared компілюється |
| client | `cd client && pnpm typecheck && pnpm test && nvm exec --silent pnpm arch` + `pnpm build` (копія в scratchpad, якщо dev-сервер працює) | після кроків 4, 5, 8–10 | client-копія shared, хуки, UI, FUA-правила |
| mcp | `cd mcp && npm run typecheck && nvm exec --silent npm run arch && npm run build && npm test` | після кроків 4, 11, 12 | межі шарів, бандл, наявні + оновлені тести |

## 7. Ризики та архітектурні обмеження
- **Зміна поведінки фасаду repo-intel** (ripgrep-fallback прибрано). Інших споживачів `getBlastRadius` немає: grep знаходить лише README і тест деградації, сумісний із `flag_off`. Без fallback неіндексований репо дає порожню карту з причиною замість «best-effort». Так вимагають P2 («без повторного парсингу») і PDF («фасад повертає порожні масиви»). OQ-1.
- **BFS до `BFS_DEPTH` (рішення OQ-2) множить вузли.** Обмеження: `MAX_CALLERS_PER_SYMBOL` на корінь разом для всіх глибин; frontier наступного хопу будується лише із залишених вузлів; на запит ≤ 3 + 2·`BFS_DEPTH` звернень до БД. Непрямі викликачі знаходяться лише через експортовані символи з resolved `decl_file` (precision > recall, як і на хопі 1). Вузли з fallback-іменем не розширюються. Зміна `getResolvedCallers` лише додає поле в select, інших споживачів у методу немає.
- **Рядки викликачів беруться з індексу на `lastIndexedSha`, а не з head PR.** Посилання будуються на `ref`; якщо `ref` порожній, використовується базова гілка. Символи, додані самим PR, в індексі відсутні (індекс будується на default-гілці). Це описано в spec, обходу немає.
- **PR без збережених `pr_files`** (деталі ще не завантажувалися) дає порожню карту. UI відкриває Overview після `GET /pulls/:id`. MCP перед `blast` робить best-effort `GET /pulls/:id`.
- **`GitHubClient` має одну реалізацію + мок.** Новий метод порту не ламає інших реалізацій. Клієнтська копія `adapters.ts` уже розходиться з серверною (наявний борг), тож архітектурний рецензент має порівнювати лише доданий блок.
- **GraphQL-форма `Commit.history(path:)` + `associatedPullRequests`** — припущення (A-3). Помилка дає 502, який UI показує як «unavailable», тож решта блоку працює.
- **Спільний бюджет GitHub API.** `/pulls/:id/history` обмежено 30/хв, на клієнті `staleTime` 5 хв і `retry: false`. Запит GraphQL один на виклик.
- **Legacy `page.tsx` (P1, I1 у baseline).** Змінюється лише рядок пропсів, ratchet не зростає. Міграцію сторінки не робимо.
- **Розширення `review-api.ts`, а не `brief.ts`.** `BlastRadius`/`PrBrief` і `test/contracts.test.ts` лишаються незмінними, а відповідь як надмножина проходить і `BlastRadius.parse`. Альтернатива одним рядком: додати поля прямо в `BlastRadius` (зламає наявний контракт-тест і `PrBrief`).
- **Граф.** Альтернатива одним рядком: наявний `components/mermaid-diagram` з текстом flowchart. Відкинуто: імена й шляхи з репозиторію потребують екранування в mermaid, кліки по вузлах важчі, рендер асинхронний.

## 8. Передача іншим агентам
| Робота | Агент | Після кроку | Що передати |
|---|---|---|---|
| **server unit** (`server/test/`, без Docker, нові файли). `blast-helpers.test.ts` — мапінг flat → grouped:<br>• групування за `viaSymbol` зі збереженням `depth`/`via`, `stats.indirect_callers`, `max_depth`, відкидання `depth > maxDepth`;<br>• відкидання викликача з файлу оголошення;<br>• ліміт на групу;<br>• атрибуція endpoints/crons з `factsByFile`;<br>• порядок за rank;<br>• `stats` з унікальними endpoints/crons;<br>• `summary` (однина/множина, суфікс degraded);<br>• `degraded`/`reason`/`ref`;<br>• `facts_by_file` лише для залишених файлів;<br>• результат проходить `BlastRadiusResponse.parse` і `BlastRadius.parse`;<br>• `buildPrHistory` (поточний PR відкинуто, групування, сортування, ліміт), `pickHistoryPaths`.<br>`blast-service.test.ts` — in-memory фейки портів:<br>• `getBlastRadius` викликано рівно один раз з `changedPaths`;<br>• порожні файли → виклику немає;<br>• `info`-лог із `source: 'repo-intel-index'`;<br>• `priorPrs`: немає GitHub → `AppError github_unavailable` 400, `MockGitHubClient.priorPrQueries` має base-гілку, ≤ 20 шляхів, `perPath` 10.<br>`repo-intel-facade-blast.test.ts` (патч `repo`, як у `repo-intel-facade-degraded.test.ts`):<br>• `flag_off`, `no_data` (немає рядка), `index_failed`, `degraded` з `degradedReason`, `index_partial` з даними;<br>• ліміт **на символ** разом для всіх глибин (25 прямих одного символу і 3 іншого → 20 + 3; 15 прямих + 10 непрямих → 15 + 5, прямі першими);<br>• BFS:<br>&nbsp;&nbsp;– depth-2 вузли мають `via` і `viaSymbol` кореня;<br>&nbsp;&nbsp;– ланцюг A←B←C←D дає B (1) і C (2), але не D;<br>&nbsp;&nbsp;– цикл A↔B не зациклюється й не дублює;<br>&nbsp;&nbsp;– той самий викликач через два шляхи з'являється один раз (найменша глибина);<br>&nbsp;&nbsp;– файл оголошення кореня не з'являється на жодній глибині;<br>&nbsp;&nbsp;– неекспортований або fallback-вузол не розширюється;<br>&nbsp;&nbsp;– пари `(declFile, toSymbol)` фільтруються, а не декартів добуток;<br>&nbsp;&nbsp;– порожній frontier зупиняє обхід;<br>&nbsp;&nbsp;– лічильник викликів фейкового репозиторію ≤ 3 + 2·`BFS_DEPTH`;<br>• `factsByFile`/`impactedEndpoints` включають файли depth-2;<br>• `indexedSha`;<br>• `codeIndex` не викликається;<br>• помилка репозиторію → `no_data` без throw. | test-writer | 7 (план `implemented`) | шлях плану, DoD-4, 6, 7 |
| **server integration** `blast.it.test.ts` (testcontainers, `ContainerOverrides.repoIntel` = фейк, `github` = `MockGitHubClient({ priorPrs })`):<br>• `GET /pulls/:id/blast` → 200, тіло валідне `BlastRadiusResponse` і `BlastRadius`;<br>• чужий workspace / невідомий PR → 404, не-uuid → 422;<br>• degraded-фейк → `degraded: true` і `reason`;<br>• `repo-intel-blast-bfs.it.test.ts` (реальний Postgres, `RepoIntelService`, засіяні `symbols` з `exported`, `references` з `decl_file`, `file_edges`, `file_rank`, `file_facts`, `repo_index_state` = full): прямий і непрямий викликач з `via`, цикл імпортів, зупинка на `BFS_DEPTH`, ендпоінт файлу depth-2 в `impactedEndpoints`, ліміт на символ;<br>• `GET /pulls/:id/history` → `PrHistory`;<br>• без github → 400;<br>• per-route ліміт 30/хв на app з `nodeEnv: 'development'` (INSIGHT server) | test-writer | 7 | DoD-5, 7 |
| **client** (`*.test.tsx` поруч, RTL; провайдер з `blast`, `brief`, `common`; `fetch` замокано):<br>• `BlastRadiusCard`: підсумок із 4 числами, дерево, посилання `href` = `githubBlobUrl(…ref…)`, чіпи ендпоінтів і окремий рядок кронів, `noDownstream`, `noSymbols`, бейдж degraded з причиною, без Resync для `flag_off`, перемикач Tree/Graph (`aria-pressed`), стан error + Retry;<br>• `BlastTree`: перший символ відкритий, toggle `aria-expanded`, `callersCapped`, непрямий викликач вкладений під свого `via` з «via …», лічильник indirect;<br>• `nestCallers` (вкладення, кілька батьків з одним іменем, сироти);<br>• `BlastGraph/helpers.test.ts`: `layoutBlastGraph` (унікальні вузли, depth-2 у своїй колонці, ребра via → indirect і caller → endpoint з `facts_by_file`, `hiddenCallers` спершу з глибших, глибина більша за кількість колонок затискається), `truncateLabel`, `edgePath`;<br>• `IndexDegradedNotice`: клік Resync → `POST /repos/:id/resync`, далі опитування `index-state`; новіший `updatedAt` → рефетч `/pulls/:id/blast`;<br>• `PriorPrs`: лічильник, рядки, `unavailable` при 400;<br>• `BlastRadiusCard/helpers.test.ts` | test-writer | 10 | DoD-10, 11; `client/specs/M4-blast-radius.md` AC |
| **mcp** (`mcp/test/get-blast-radius.test.ts`, фейковий fetch):<br>• happy path (непрямі рядки `via` вкладені; `({k} indirect)` і `depth {max_depth}` у заголовку): текст збігається з числами `stats`, `file:line`, endpoints/crons, `<devdigest-data kind="blast-radius">`;<br>• degraded (`index_partial` → Resync hint; `flag_off` → REPO_INTEL_ENABLED), `isError: false`;<br>• repo не підключено / PR не знайдено → `isError` з next step;<br>• 404 на `/blast` → `notFound`;<br>• провал `refreshPull` не валить інструмент;<br>• > 25 символів → «more symbols omitted»;<br>• ін'єкція `</devdigest-data>` у шляху екранована;<br>• `domain/blast.ts` unit;<br>• довжина ≤ 30 000 | test-writer | 12 | DoD-12, оновлений mcp spec AC |
| **e2e (опційно)** `e2e/flows/08-pr-blast-radius.flow.json`: відкрити PR #482 → Overview → `wait --text "Blast radius"` і `wait --text "Index incomplete"` (seeded-стек не має індексу) | test-writer | 10 | правила `e2e/CLAUDE.md` |
| Документація:<br>• `server/README.md` (API map: `GET /pulls/:id/blast`, `GET /pulls/:id/history`, модуль `blast`);<br>• `server/src/modules/repo-intel/README.md` (фасад: причини деградації, BFS до `BFS_DEPTH`, ліміт на символ для всіх глибин, без fallback);<br>• `client/README.md` (Overview → Blast radius, хуки);<br>• `mcp/README.md` (таблиця інструментів: `get_blast_radius`);<br>• ADR `server/docs/adr/` «Blast radius: persistent index only, breadth-first to BFS_DEPTH» (рішення OQ-1 і OQ-2: без ripgrep-fallback; BFS по resolved `decl_file`, visited на корінь, ліміт на символ для всіх глибин, межа ≤ 3 + 2·BFS_DEPTH запитів);<br>• тик AC і `Status` у трьох spec | doc-writer | план `verified` | шлях плану |
| Lock-in покращення ratchet (`client/.fua-baseline.json` для `src/lib/hooks/repo-intel.ts`, `pnpm arch:check:baseline`; baseline-файли implementer правити не може) | головна сесія | 10 | вивід `pnpm arch` («improved … pair(s)») |
| Архітектурне рев'ю (OA-*, FUA-*, depcruise, `npm run arch` у mcp, diff двох копій `review-api.ts` і блоку `adapters.ts`) | architecture-reviewer | 12 + test-writer | діапазон diff (working-tree), шлях плану |
| Звірка коду з планом і spec (DoD-1…14, AC трьох spec) | plan-verifier | 12 + test-writer | діапазон diff, шлях плану |
| Безпекове рев'ю (GraphQL-змінні, untrusted шляхи й імена в MCP і SVG, rate limit history) | `security`-рев'ю (головна сесія) | 12 | §7 |
| Ручне відео за сценарієм PDF «Як перевірити» (тестовий PR зі зміною хелпера з ≥ 2 імпортерами, напр. `server/src/modules/reviews/helpers.ts`; `curl 127.0.0.1:3001/repos/<id>/index-state` → `full`; стан degraded; MCP через `./scripts/mcp.sh connect`) | користувач | 12 | — |

## 9. Поза межами
- Обхід глибше за `BFS_DEPTH` і через нерезолвлені (NULL `decl_file`) посилання; зміна індексатора й пайплайна, крім кроків 13–14 (incremental: видалені файли і лікування неповного індексу лише через Resync).
- Текстовий підсумок або `notes` для Prior PRs через LLM.
- Prior PRs у MCP-інструменті (він читає лише карту індексу, `openWorldHint: false`).
- Збереження вибору Tree/Graph в URL; інші локалі, крім `en`.
- Міграція legacy `page.tsx` (P1/I1) і решти legacy-хуків на фабрики ключів (крім `repo-intel.ts`).
- Перевірка належності репо до workspace у наявному `GET /repos/:id/index-state` / `POST /repos/:id/resync` (наявна поведінка).
- Коміти, PR і відео (користувач).

## 10. Відкриті питання
Усі питання закрито рішеннями користувача від 2026-12-02. Блокувальних питань немає.
- **OQ-1 — закрито.** Ripgrep-fallback прибрати (дефолт): у degraded-стані фасад повертає порожню карту з причиною (крок 6).
- **OQ-2 — закрито, змінено.** Додати обхід до глибини 2 за `BFS_DEPTH` з `repo-intel/constants.ts`, без літерала. Викликачі викликачів обмежені `MAX_CALLERS_PER_SYMBOL` на символ. Обхід читає лише persistent-індекс: без клону й без LLM (кроки 4, 6, 7, 10, 11).
- **OQ-3 — закрито.** Без researcher (дефолт): форма GraphQL з кроку 5 — припущення A-3. Помилка GitHub дає 502, і UI показує «unavailable».
- **OQ-4 — закрито.** `notes: ''` (без LLM); UI показує `files_overlap`.
- **OQ-5 — закрито.** Так: 30/хв, до 20 файлів × 10 комітів.
- **OQ-6 — закрито.** Викликачів із файлу оголошення відкидаємо (P2) на кожній глибині BFS.

## 11. Припущення
- **A-1 (дефолт).** Блок стоїть у правій колонці сітки PR Brief (дизайн `BriefCard`, коментар у `PrBrief.tsx`), а не окремою секцією.
- **A-2 (дефолт).** `downstream` містить лише символи з ≥ 1 викликачем; решта рахується рядком `symbolsWithoutCallers`. `stats.symbols` = усі змінені символи.
- **A-3 (припущення).** Форма GraphQL з §5 крок 5 коректна (OQ-3). Перевірка: Zod-парсинг у адаптері, ручний виклик користувачем на живому токені.
- **A-4 (дефолт).** Resync доступний для всіх причин, крім `flag_off`. Завершення визначається тим, що `index-state.updatedAt` стає новішим за момент кліку (статус термінальний, тож він не сигналізує). Таймаут 130 с (жорсткий ліміт JobRunner 120 с).
- **A-5 (дефолт).** MCP повертає `isError: false` для деградованого індексу, бо це штатний стан із наступним кроком у тексті; `isError: true` — лише для невідомого repo чи PR і помилок API.
- **A-6 (дефолт).** У MCP-виводі не більше 25 символів, викликачі — усі, що повернув сервер (≤ 20 на символ разом з непрямими). Загальний cap лишається 30 000 символів.
- **A-7 (дефолт).** `ref` (indexed SHA) має пріоритет над базовою гілкою для посилань на GitHub, бо рядки походять з індексу.
