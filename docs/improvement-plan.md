# DevDigest — план покращень (2026-11-29)

Аналіз усього репозиторію (`client/`, `server/`, `reviewer-core/`, `e2e/`, CI) за skills із `.claude/skills/`.
Кожна знахідка посилається на правило skill-а або на правило з `CLAUDE.md`. Скорочення skills:

| Скорочення | Skill |
|---|---|
| **FUA-xx** | `frontend-ui-architecture` |
| **REACT** | `react-best-practices` |
| **NEXT** | `next-best-practices` |
| **FASTIFY** | `fastify-best-practices` |
| **DRIZZLE** | `drizzle-orm-patterns` |
| **PG** | `postgresql-table-design` |
| **SEC** | `security` |

Рівні важливості: 🔴 високий (баг-ризик або порушення меж) · 🟠 середній (дрейф і підтримуваність) · 🟢 низький (чистота коду).

## 0. Стартовий стан

| Модуль | typecheck | тести |
|---|---|---|
| client | ✅ | ✅ 16 файлів / 58 тестів |
| server (unit) | ✅ | ✅ 21 файл / 178 тестів |
| reviewer-core | ✅ | ✅ 3 файли / 23 тести |
| server integration, e2e | не запускалось (потрібен Docker / стек) | — |

Загальний висновок:
- **reviewer-core** у доброму стані: він чистий, без I/O, і має чіткий публічний API.
- **server** має правильну основу: модулі-плагіни, DI-контейнер, `AppError`, Zod type provider. Але чотири модулі обходять шар service/repository, і в коді немає жодної транзакції.
- **client** добре колокований, але розійшовся з власними правилами (див. `frontend-ui-architecture` README). Лінтера немає ні в CI, ні в жодному пакеті.

---

## 1. Знахідки

### 1.1 Крос-модульні

| # | | Знахідка | Доказ | Правило |
|---|---|---|---|---|
| X1 | 🔴 | Дві копії `@devdigest/shared` розійшлися: відрізняються 5 файлів, 147 рядків diff. У client немає `sessionId`, провайдера `'openrouter'` в `LLMProvider.id`, `CommitFile` та ін. Серверна копія новіша | `diff -r server/src/vendor/shared client/src/vendor/shared` | CLAUDE.md «Zod contracts live in @devdigest/shared», FUA-C5 |
| X2 | 🟠 | Немає перевірки дрейфу контрактів у CI, тож розбіжність X1 ніхто не помічає | `.github/workflows/*` | — |
| X3 | 🟠 | Немає лінтера в жодному пакеті й у жодному CI-лейні. Правила з `CLAUDE.md` і skills перевіряються лише на рев'ю | `package.json` ×4, workflows | FUA boundaries.md |
| X4 | 🟢 | `.gitignore` містить застарілі правила для `agent-runner/dist`, хоча такої папки немає | `.gitignore` | — |

### 1.2 server

| # | | Знахідка | Доказ | Правило |
|---|---|---|---|---|
| S1 | 🔴 | Маршрути напряму працюють з БД (`drizzle-orm` + `db/schema`) і бізнес-логікою, без service/repository. Так зроблено в модулях `pulls` (333 рядки), `settings`, `polling`, `workspace`. Модулі `agents`, `repos`, `reviews` уже мають `service.ts` + `repository.ts` | `modules/{pulls,settings,polling,workspace}/routes.ts` | FASTIFY routes.md / database.md, шарова архітектура модулів |
| S2 | 🔴 | Синхронізація PR з GitHub повторюється у двох місцях (`pulls/routes.ts` і `polling/routes.ts`). Обидва місця роблять upsert по одному рядку в циклі `for … await insert`, і копії вже розійшлися: `polling` не записує `openedAt` | там само | DRIZZLE (batch insert), DRY |
| S3 | 🔴 | **0 транзакцій** у всьому сервері. Кілька записів, які мають бути атомарними, виконуються окремо: `AgentsRepository.setSkills` (delete + insert), збереження review + findings, оновлення агента + `agent_versions`. Збій посередині лишить дані в напівзаписаному стані | `grep .transaction(` → 0; `agents/repository.ts setSkills`, `reviews/repository/review.repo.ts` | DRIZZLE transactions.md |
| S4 | 🟠 | `POST /pulls/:id/review` парсить body вручну через `RunRequest.parse(req.body ?? {})` | `modules/reviews/routes.ts` | server/CLAUDE.md «Don't hand-roll Schema.parse» |
| S5 | 🟠 | Жоден маршрут не має `schema.response`. Fastify не серіалізує й не фільтрує відповіді за схемою, тож зайві поля з рядків БД можуть потрапити в API | `grep "response:" modules/*/routes.ts` → 0 | FASTIFY schemas.md / serialization.md, SEC (data minimization) |
| S6 | 🟠 | Загальний error handler для невідомих помилок повертає `e.message` клієнту, тобто внутрішні повідомлення (SQL, шляхи) йдуть назовні | `app.ts` останній гілка `setErrorHandler` | FASTIFY error-handling.md, SEC A10 (mishandling exceptions) |
| S7 | 🟠 | FK без індексів: `reviews.pr_id`, `findings.review_id`, `agent_runs.pr_id`, `agent_runs.agent_id`, `pr_files.pr_id`, `pr_commits.pr_id`. Загалом 51 `references()` і лише 15 індексів. Postgres не індексує FK автоматично, тож страждають каскадні delete і списки за PR | `src/db/schema/{reviews,runs,pulls}.ts` | PG «index foreign keys» |
| S8 | 🟢 | Shim-файли `platform/{prompt,structured,grounding}.ts` лише реекспортують `@devdigest/reviewer-core` | `src/platform/*.ts` | — |
| S9 | 🟢 | `@fastify/autoload` лежить у dependencies, але не використовується, бо реєстрація статична | `package.json`, `modules/index.ts` | — |
| S10 | 🟢 | У `reviews/` поруч лежать `repository.ts` і папка `repository/`, тож неочевидно, куди йти | `modules/reviews/` | — |
| S11 | 🟢 | `app.ts` напряму створює `ReviewService` для очищення завислих runs на старті. Composition root знає про конкретний модуль; цю логіку варто перенести в `onReady` хук модуля `reviews` | `app.ts` | FASTIFY plugins.md (encapsulation) |
| S12 | 🟢 | Великі файли: `repo-intel/service.ts` (765), `repo-intel/repository.ts` (618), `adapters/astgrep/index.ts` (641), `reviews/run-executor.ts` (437) | `wc -l` | — |

### 1.3 client

| # | | Знахідка | Доказ | Правило |
|---|---|---|---|---|
| C1 | 🔴 | Query keys задані inline-масивами (35 місць). Сторінка PR сама викликає `useQueryClient().invalidateQueries` з рукописними ключами | `lib/hooks/*.ts`, `app/repos/[repoId]/pulls/[number]/page.tsx` | FUA-D2, FUA-D3 |
| C2 | 🔴 | Товсті клієнтські сторінки: `pulls/[number]/page.tsx` має 185 рядків, `pulls/page.tsx` 135, `agents/[id]/page.tsx` 124. У них оркестрація кількох query, URL-стан, skeleton/error-розмітка і `useParams` замість `await params` | ці файли | FUA-P1, FUA-N1, NEXT async-patterns |
| C3 | 🟠 | 56 глибоких відносних імпортів (`../../../../../lib`) і імпорти через barrel `@/lib/hooks` | `grep` | FUA-I1, FUA-I4 |
| C4 | 🟠 | Захардкоджений текст: error states сторінок (`"Couldn't load this pull request"`), `window.confirm(...)` (4 місця), crumbs (`"Pull Requests"`) | `pulls/[number]/page.tsx` та ін. | FUA-S3, client/CLAUDE.md |
| C5 | 🟠 | `ConfigTab` копіює props у state через `useEffect` (`setName(agent.name)…`) | `agents/[id]/_components/AgentEditor/_components/ConfigTab/ConfigTab.tsx` | REACT «Derive, don't store», useEffect rules |
| C6 | 🟠 | `FindingsPanel` скидає `focusIdx` через `useEffect` при зміні фільтра. Скидати треба в обробнику, який змінює фільтр | `FindingsPanel.tsx` | REACT useEffect rules |
| C7 | 🟠 | Немає `error.tsx`, `not-found.tsx`, `loading.tsx` ні на корені, ні на сегментах. Помилка рендеру кладе весь застосунок. Metadata є лише в 1 файлі | `find app -name error.tsx` → 0 | NEXT error-handling.md, metadata.md; REACT Error Boundaries |
| C8 | 🟠 | Стилі: 23 `styles.ts` + 94 `style={{}}` проти 29 `className`, хоча Tailwind-токени вже налаштовані | `grep` | FUA-S1, FUA-S2, REACT Tailwind |
| C9 | 🟢 | `key={i}` у списках, які можуть змінюватися (`tool_calls`, рядки prompt, `spec`). Для статичних skeleton це нормально | `TraceBody.tsx`, `PromptModalBody.tsx` | REACT Key Prop Patterns |
| C10 | 🟢 | `highlightLine()` повертає JSX з функції, тобто це render factory | `PromptModalBody.tsx` | REACT Render Factories |
| C11 | 🟢 | Немає ESLint (див. X3). Для client є готовий конфіг у skill | `.claude/skills/frontend-ui-architecture/references/boundaries.md` | FUA-I1–I4 |

### 1.4 reviewer-core, e2e

| # | | Знахідка | Правило |
|---|---|---|---|
| R1 | 🟢 | Порушень не знайдено. Модуль залежить від серверної копії shared через path alias, тож після X1 він автоматично узгоджений | reviewer-core/CLAUDE.md |
| E1 | 🟢 | Після C2 перевірити, що flows 02/04/05 (PR list → detail → findings/diff) не залежать від змінених DOM/текстів. Це регресійний захист рефакторингу | e2e/CLAUDE.md |

---

## 2. План робіт (фази)

Принцип: **кожен крок — окремий PR з зеленими лейнами** (typecheck + unit; для server також `*.it.test.ts`; для сторінок client також `./scripts/e2e.sh`). Поведінка й API не змінюються, якщо в кроці не сказано інше.

### Фаза 0 — Запобіжники (без зміни поведінки)
| Крок | Що | Закриває | Перевірка |
|---|---|---|---|
| 0.1 | Синхронізувати `client/src/vendor/shared` із серверною (новішою) копією. Виправити typecheck у client, якщо зламається | X1 | `diff -r` порожній; client typecheck + test |
| 0.2 | Скрипт `scripts/check-shared-drift.sh` і крок у `client.yml`/`server-unit.yml`, який падає при розбіжності копій | X2 | CI червоний на штучній розбіжності |
| 0.3 | *(потрібне рішення, бо додає devDependencies)* ESLint у client з конфігом з `frontend-ui-architecture/references/boundaries.md`, спершу в режимі `warn` | X3, C11 | `pnpm lint` у CI |

### Фаза 1 — server: шари й цілісність даних
| Крок | Що | Закриває |
|---|---|---|
| 1.1 | Error handler для невідомих помилок повертає `"Internal error"`, а деталі пише лише в лог. Додати тест у `routes-smoke` | S6 |
| 1.2 | Транзакції: `setSkills`, збереження review + findings, оновлення агента + версії (`db.transaction(async (tx) => …)`, репозиторії приймають `tx`). Додати integration-тест на відкат при помилці | S3 |
| 1.3 | `PullSyncService` + `PullsRepository` у `modules/pulls/`: одна реалізація sync з **batch upsert** (`insert(values[]).onConflictDoUpdate`), яку використовують `pulls` і `polling`. Маршрути стають тонкими | S1, S2 |
|  | ✅ **2026-11-29:** зроблено. `modules/pulls` має `service` + `repository` + `ports`, а `polling` злито в `pulls` (`POST /repos/:id/poll`), тож sync тепер один. Транзакції: `container.uow` + `agents-atomic.it.test.ts` (пункт 1.2 для агентів). Batch upsert ще не зроблено |  |
| 1.4 | Те саме для `settings` і `workspace` (service + repository, маршрути без `drizzle-orm`) | S1 |
| 1.5 | `RunRequest` перенести в `schema.body` маршруту `POST /pulls/:id/review` | S4 |
| 1.6 | Міграція з індексами на FK (S7) через `pnpm db:generate`. Міграції не застосовуються на старті, тому їх треба явно описати в PR | S7 |
| 1.7 | `schema.response` поступово, починаючи з маршрутів, що віддають рядки БД (`/pulls/:id`, `/agents/:id`, `/reviews`). Схеми брати з `@devdigest/shared` | S5 |
| 1.8 | Прибирання: видалити shim-и `platform/{prompt,structured,grounding}.ts` (імпорти прямо з `@devdigest/reviewer-core`), прибрати `@fastify/autoload`, перейменувати `reviews/repository/` або злити його з `repository.ts`, перенести reaper в `onReady` хук модуля `reviews` | S8–S11 |
| 1.9 | *(опційно, окремою ініціативою)* Розбити `repo-intel/service.ts` за пайплайнами | S12 |

Після 1.1–1.5 варто записати в `server/docs/` ADR «route → service → repository; маршрути не імпортують `drizzle-orm`». Це також база для запланованого skill Onion Architecture.

### Фаза 2 — client: архітектура (`frontend-ui-architecture`)
| Крок | Що | Закриває |
|---|---|---|
| 2.1 | Фабрики `<domain>Keys` у кожному `lib/hooks/<domain>.ts` з тими самими рядковими префіксами, щоб кеш лишився сумісним. Invalidation переноситься в хуки (`useRunSettled(prId)`) | C1 |
| 2.2 | Codemod імпортів на `@/…` і прямі імпорти `@/lib/hooks/<domain>`, видалити barrel `lib/hooks/index.ts` | C3 |
| 2.3 | Тонкі сторінки: `PrDetailView`, `PullsListView`, `AgentDetailView` у `_components/`. `page.tsx` стає Server Component з `await params` | C2 |
| 2.4 | i18n для всіх рядків зі сторінок і `window.confirm` (namespace `prReview`, `agents`, `common`) | C4 |
| 2.5 | React-фікси: `ConfigTab` перемонтовувати через `key={agent.id}` замість effect-синку; `FindingsPanel` скидати focus в обробнику; стабільні `key` для `tool_calls`; `highlightLine` зробити компонентом `<HighlightedLine/>` | C5, C6, C9, C10 |
| 2.6 | `app/error.tsx`, `app/not-found.tsx`, `app/global-error.tsx`, `loading.tsx` на `repos/[repoId]`. `metadata`/`generateMetadata` для основних маршрутів | C7 |
| 2.7 | Tailwind: pilot на `FindingsPanel` (видалити `styles.ts`), далі за правилом S2 (переводити компонент, коли його змінюєш), без «великого вибуху» | C8 |

Перевірка кожного кроку: `pnpm typecheck && pnpm test`, а для 2.3–2.4 також `./scripts/e2e.sh` (E1).

### Фаза 3 — Репозиторій
| Крок | Що | Закриває |
|---|---|---|
| 3.1 | Почистити `.gitignore` (agent-runner) | X4 |
| 3.2 | Підключити lint (0.3) як обов'язковий у CI після того, як фаза 2 прибере попередження | X3 |

---

## 3. Пріоритет і порядок

1. **Спершу:** 0.1, 1.1, 1.2. Це найбільший ризик (дані й контракти) і невеликий обсяг роботи.
2. **Далі:** 1.3–1.5, 2.1–2.3. Це структурні зміни, які розблоковують наступні фічі (Skills, Memory, Eval): нові модулі одразу будуються за правилами.
3. **Потім:** 1.6–1.8, 2.4–2.7, фаза 3.

## 4. Рішення, потрібні від команди
- **0.3 / 3.2:** додаємо ESLint (+ `eslint-plugin-import`) у client? Пізніше, можливо, і в server.
- **1.6:** індекси на FK робимо зараз чи разом з наступною зміною схеми?
- **1.7:** `schema.response` вводимо для всіх маршрутів чи лише для нових і змінених?
