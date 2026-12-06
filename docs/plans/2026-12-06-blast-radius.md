## Development Plan: Blast radius в DevDigest (ДЗ 4, этап 2)
Status: ready

Все пути даны от корня `/home/michael/project/dev-digest`. Сверено с кодом на HEAD `7adc9fd`.

### Goal and acceptance criteria
Блок Blast radius на вкладке Overview и рабочий `get_blast_radius` в devdigest-mcp. Оба читают один роут `GET /pulls/:id/blast`. Роут один раз вызывает фасад `repoIntel.getBlastRadius` и раскладывает его плоский ответ по символам. Модель не вызывается, AST не перестраивается.

**Шаг A (P1 + P2, обязательный, отдельный коммит)**
- AC-1 (п.1): на Overview под IntentCard есть секция «Blast radius» (`aria-label` из `blast.json`).
- AC-2 (п.2): сверху строка из 4 чисел: символы, викликачі, ендпоінти, крони. Подписи из `blast.stat.*`. Ниже строка `summary` с сервера.
- AC-3 (п.3): под каждым символом, у которого есть викликачі, стоят строки `file:line` с именем функции-викликача. Под ними чипы ендпоінтів, затем чипы кронів этого символа. Ендпоінти и крони группа берёт из `factsByFile` по файлам своих викликачів.
- AC-4 (п.4, предпосылка): фасад приписывает файлу-викликачу ендпоінти и крони файлов, которые импортируют его в пределах `BFS_DEPTH` (2) шагов. Цепочка `helper → findings.ts → service.ts → routes.ts` даёт ендпоінт. Проверка: unit-тест фасада и `curl` на dev-данных. Само доказательство на тестовом PR (≥2 викликачі, ≥1 ендпоінт) — на следующем этапе.
- AC-5 (п.5): `href` викликача равен `githubBlobUrl(repoFullName, indexed_sha ?? headSha, file, line)`, то есть ссылка на `/blob/<sha>/<file>#L<line>`, а не на diff.
- AC-6 (п.6, 15): при пустом `downstream` показывается текст `blast.noDownstream` (без пустых списков). Если `degraded: true`, рядом стоит отдельная позначка с причиной из `blast.degraded.reason.<reason>`. При `partial` фасад возвращает `degraded: true, reason: 'index_partial'`.
- AC-7 (п.7, 16): `get_blast_radius` вызывает тот же роут и возвращает тот же `downstream`, `summary`, `degraded` и `reason`, что видит блок. У инструмента `readOnlyHint: true`, `outputSchema`, короткое описание «когда вызывать». На неизвестный PR он отвечает списком известных номеров.
- AC-8 (п.9): на каждый запрос API пишет ровно одну строку `blast: read prebuilt repo-intel index` с полями `prId, repoId, changedFiles, symbols, callers, degraded, reason, indexedSha`. Строк индексации нет.
- AC-9 (п.10): у роута `response: { 200: BlastRadius }`. Интеграционный тест прогоняет тело ответа через `BlastRadius.parse`.
- AC-10 (п.11): мапинг плоских callers в сгруппированный `downstream` покрыт юнит-тестом домена.
- AC-11 (п.12): в модуле `blast` нет LLM. Unit-тест use case проверяет, что фасад вызван ровно один раз.
- AC-12 (п.13): файл, где объявлен символ, не попадает в его викликачі. Это проверяют тест домена и интеграционный тест.
- AC-13 (п.14): лимит 20 действует на каждый символ, а не на весь список. Лимит и глубина берутся только из `repo-intel/constants.ts`. В `client/` и `modules/blast/` числа не зашиты.
- AC-14 (п.24, бесплатно в A): все подписи блока лежат в `client/messages/en/blast.json`, `architecture.test` зелёный.
- AC-15: неизвестный uuid или PR чужого workspace дают 404 `{error:{code:'not_found'}}`. Невалидный id даёт 400.
- AC-16: onion соблюдён: `check-layers.mjs --base 7adc9fd` без новых error, `pnpm arch:check` exit 0.

**Шаг B (P3, отрезаемый, отдельный коммит после A, объём утверждает пользователь)**
- AC-B1 (п.21): крони идут отдельной подсекцией со своей подписью и цветом, отдельно от HTTP-ендпоінтів.
- AC-B2 (п.22): у каждого элемента `downstream` есть поле `rank`, равное максимальному rank его викликачів. Сервер сортирует `downstream` по нему по убыванию и тестирует это.
- AC-B3 (п.23): у позначки неполного индекса есть кнопка `POST /repos/:id/resync`. Когда `lastIndexedSha` или `updatedAt` сдвинулся, blast перечитывается.
- AC-B4 (п.18): символы сворачиваются и разворачиваются (`aria-expanded`), первый символ раскрыт.
- AC-B5 (M1): Intent и Blast стоят в двух колонках. У статов иконки, ендпоінти синие, крони оранжевые, у символа счётчик `blast.callerCount`.

**Подшаг C (только если останется время):** граф Tree/Graph на весь экран (п.19, M3) и Prior PRs (п.20). Ниже он только намечен.

### Scope
In:
- Новый onion-модуль `server/src/modules/blast/`.
- Правка фасада repo-intel (`service.ts`, `types.ts`): лимит на символ, глубина ендпоінтів, `partial`/`flag_off`/`index_failed`, `indexedSha`.
- Контракт `BlastRadius` в двух копиях `vendor/shared`.
- Клиент: хук, `BlastRadiusCard`, `OverviewTab`, `page.tsx`, `blast.json`, harness `src/test/render.tsx`.
- `mcp-server`: `get_blast_radius`, `api.ts`, `api-schemas.ts`, тесты, README и CLAUDE.md пакета.
- Документация пакетов server и client.

Out of scope:
- Тестовый PR в форке, импорт и индексация демо-данных, видео, push, PR и его описание, аудит `/context` (следующие этапы или пользователь).
- LLM-подсумок (п.12, «опційний»).
- Миграции и схема БД.
- Перенос плоского repo-intel в кольца.
- Копирование из `upstream/lesson-4-lab/mcp-finish`.
- Подшаг C, пока пользователь его не включил.

### Context used
- `docs/homework/hw4/stage-2.md`: объём, P3 только по решению пользователя, запреты, команды проверок.
- `brief.md`, раздел «Что уже есть» и ловушки:
  - `partial` отдаёт `degraded:false`;
  - лимит 20 применяется ко всему списку (`service.ts:386`);
  - `factsByFile` есть только в персистентной ветке;
  - флаг выключен → ответ `no_data` вместо `flag_off`.
- `page-3.txt`: форма `BlastRadius`; клик ведёт в GitHub, а не в diff; «ліміт 20 на символ і глибина 2»; `partial` — рабочий сценарий.
- `media-notes.md`: макеты M1–M3; простой вариант (рис. 4) засчитывается.
- `evidence/1/tools.md` §5 и `boundaries.md` §1, строка «Позже, ДЗ 4»: стык `fetchBlast`, onion-модуль `blast/` с `response: BlastRadius`, адаптер ничего не считает.
- `server/src/modules/repo-intel/service.ts:220-391`:
  - `getBlastRadius` и `tryPersistentBlast`;
  - `callers.sort` по rank, затем `slice(0, MAX_CALLERS_PER_SYMBOL)` на весь список;
  - `degraded:false` и при `partial`;
  - в ripgrep-ветке всегда `reason:'no_data'`, файл объявления отсекается (`:273`).
- `repo-intel/repository.ts`:
  - `:503` `getResolvedCallers` (inner join `file_rank`, `decl_file IN changedFiles`);
  - `:400` `resolveReferences`: `decl_file` выводится по import-рёбрам, поэтому вызов из собственного файла в персистентном пути маловероятен;
  - `:432` `getEdges` уже есть: обход вверх по графу не требует нового SQL;
  - `:534` `getFileFacts`;
  - `:205` `tryGetIndexState`: `partial` даёт `degraded: undefined`.
- `repo-intel/constants.ts:30` `MAX_CALLERS_PER_SYMBOL=20`, `:49` `BFS_DEPTH=2`. Сейчас `BFS_DEPTH` использует только `getCriticalPaths`, blast его не использует.
- `repo-intel/types.ts:74` `BlastResult`.
- `server/src/composition.ts`: `composeModules(container, logger, overrides)`, `overrides.repoIntel` подменяет фасад.
- `server/src/modules/intent/**` как образец колец:
  - `infrastructure/drizzle-pull-evidence.reader.ts`: PR со скоупом workspace плюс `pr_files`;
  - `application/get-pr-intent.ts`: `NotFoundError`;
  - `http/routes.ts`: `IdParams`, контракт из `@devdigest/shared` в `response`.
- `server/src/kernel/errors.ts`, `kernel/ports.ts:11` (`Logger`), `http/error-status.ts:9` (`not_found: 404`).
- `server/src/vendor/shared/contracts/brief.ts:17-44` и клиентская копия: в `BlastRadius` нет `degraded`, `reason`, sha, `rank`. Крони отдельно уже есть (`crons_affected`). `PrBrief` включает `BlastRadius`. `server/test/contracts.test.ts:73` парсит его без новых полей.
- `server/test/repo-intel-facade-degraded.test.ts`: приём с подменой `svc.repo`. `server/test/repo-intel-routes.it.test.ts`: образец it-теста (`startPg`, `seed`, `buildApp`).
- Клиент:
  - `page.tsx:38-48,103-106,161`: есть `detailUpdatedAt`, `repoFullName`, `pr.head_sha`;
  - `OverviewTab.tsx`; `IntentCard.tsx` как образец карточки;
  - `lib/hooks/intent.ts` (`enabled` по `prUpdatedAt > 0`), `lib/hooks/repo-intel.ts`;
  - `lib/github-urls.ts:24`; `messages/en/blast.json` (ключей мало);
  - `i18n/request.ts` подхватывает файл автоматически;
  - `src/test/render.tsx`: `blast` в списке сообщений harness нет.
- mcp-server: `src/tools/get-blast-radius.ts` (заглушка `fetchBlast`), `api.ts`, `api-schemas.ts`, `errors.ts`, `tools/shared.ts` (`ok`/`fail`/`READ_ONLY`), `test/tools.test.ts:79` и `:302-316`.
- Insights:
  - `server/insights.md`:
    - «server unit tests that call `buildApp` write to the dev database» → тесты HTTP только в `*.it.test.ts`, unit-тесты запускать с `DATABASE_URL=…:1`;
    - «a zod response schema drops unknown fields and 500s» → схема должна покрывать каждое поле, это ассертится в it-тесте;
    - «a route plugin with a second parameter…» → `routes: async (app) => routes(app, useCases)`;
    - «`pnpm typecheck` does not type-check `server/test/**`»;
    - «a review of a PR whose base is not in the clone has an empty diff until the PR page was opened» → `pr_files` заполняет `GET /pulls/:id`, поэтому MCP сначала вызывает `getPull`;
    - «PR list syncs on GET» → id PR для `curl` ищем без `GET /repos/:id/pulls`.
  - `client/insights.md`:
    - «Module not found './contracts/findings.js'» → `@devdigest/shared` только через `import type`, причины — локальный литерал `as const satisfies`;
    - «`react-best-practices` contradicts client conventions» → стили в `styles.ts` и CSS-переменные.
  - `insights.md` (корень):
    - «test-writer and doc-writer cannot write into a new package» → тесты и доки `mcp-server` делает implementer;
    - «agent-guard blocks a Bash command that merely contains `seed`» → it-тест с `seed` писать через Write.
  - `server/src/modules/repo-intel/insights.md`: `vendor/` не индексируется. Для blast это неважно.
  - `mcp-server/insights.md`: SDK 1.32.2 принимает raw shapes zod 3.

### Constraints
- Новый модуль = кольца `domain/application/infrastructure/http` + `index.ts` + одна запись в `composition.ts`. Плоских файлов нет (`legacy-flat-module-file`). Источник: skill `onion-architecture`, `server/CLAUDE.md`.
- `domain/` не импортирует `@devdigest/shared`, `zod`, repo-intel и I/O. `application/` не видит Drizzle и `Container`. Источник: skill onion, таблица колец.
- Другой модуль доступен только через его `index.ts` из `index.ts`/`composition.ts`. Фасад передаётся портом, типы порта свои. Источник: skill onion.
- Каждый запрос ограничен `workspaceId`. Ошибки бросаются как `NotFoundError`, без HTTP-статуса в коде. Источник: `server/CLAUDE.md`.
- В legacy-файлах repo-intel не добавлять новых вызовов `db.*`, `container.db`, `new XService(container)`. Источник: `check-layers.mjs`.
- Изменение контракта вносится в обе копии `vendor/shared`, новые поля `optional`, чтобы не сломать `PrBrief`/`contracts.test`. Источник: корневой `CLAUDE.md`.
- В клиенте нет `fetch` в компонентах, UI берётся только из `@devdigest/ui`, тексты из `messages/en`, `@devdigest/shared` только через `import type`. Источник: `client/CLAUDE.md`, `architecture.test.ts`, `shared-imports.test.ts`.
- MCP: stdout только JSON-RPC, свои zod-схемы, без импорта `server/src` и `vendor/shared`, никаких вычислений. Источник: `mcp-server/CLAUDE.md`.
- Тесты `mcp-server/test/**`, `mcp-server/README.md` и `CLAUDE.md` пишет implementer. Источник: корневой `insights.md`, `agent-guard.mjs:26,39`.
- Запрещено: установка пакетов, LLM-вызовы, миграции, сид, resync, импорт PR, запись в dev-БД, `.env`, `server/clones/**`, применённые миграции, коммиты, push, смена ветки, worktree. Источник: `stage-2.md`, правила planner.

### Affected modules and contracts
- `@devdigest/shared` `contracts/brief.ts` (обе копии):
  - новый `BlastDegradedReason = z.enum(['flag_off','index_failed','index_partial','repo_too_large','no_data'])`;
  - `BlastRadius` получает `degraded: z.boolean().optional()`, `reason: BlastDegradedReason.optional()`, `indexed_sha: z.string().nullable().optional()`;
  - в B `DownstreamImpact` получает `rank: z.number().optional()`.
  Остальной контракт уже подходит: крони отдельно есть, имя викликача есть (`BlastCaller.name`).
- `modules/repo-intel` (фасад):
  - `BlastResult` получает `indexedSha?: string`;
  - смысл `factsByFile` расширяется: факты файла-викликача плюс файлов, которые импортируют его в пределах `BFS_DEPTH`;
  - лимит на символ;
  - честные `degraded`/`reason`.
  Других потребителей у `getBlastRadius` нет (проверено grep).
- `modules/blast` (новый): роут `GET /pulls/:id/blast`. Читает таблицы `pull_requests` и `pr_files` (read model).
- `client`: `lib/hooks/blast.ts` (новый), `OverviewTab/_components/BlastRadiusCard/` (новый), `OverviewTab.tsx`, `page.tsx`, `messages/en/blast.json`, `src/test/render.tsx`.
- `mcp-server`: `get_blast_radius` с `outputSchema`, `DevDigestApi.getBlast`, `BlastSchema`.
- БД, миграции, `reviewer-core`, `e2e`: без изменений.

### Steps

**Шаг A: P1 + P2**

1. **Server-тесты до кода.** Каждый файл должен падать по указанной причине.
   - `server/test/blast-domain.test.ts` (new). Чистый маппер `mapBlast`:
     - группировка по `viaSymbol` с сохранением порядка фасада;
     - `name` викликача берётся из поля `symbol`;
     - вызов из файла, где объявлен тот же символ, исключается (в т.ч. когда имя объявлено в двух changed files);
     - дубли `(file, line)` схлопываются;
     - ендпоінти и крони группы — уникальное объединение `factsByFile[caller.file]` её викликачів;
     - без `factsByFile` (ripgrep-путь) списки пустые;
     - символ без викликачів в `downstream` не попадает, но есть в `changedSymbols`;
     - `summary` строго `"3 changed symbols · 5 callers · 2 endpoints · 1 cron"`, единственное число склоняется;
     - `degraded`, `reason`, `indexedSha` проходят насквозь, `degraded` по умолчанию false.
     Ожидаемое падение: `Cannot find module '../src/modules/blast/domain/blast-map.js'`.
   - `server/test/blast-use-case.test.ts` (new). `GetPrBlastRadius` с фейками портов:
     - неизвестный или чужой PR → `NotFoundError`, фасад не вызван;
     - известный PR → ровно один `getBlastRadius(repoId, files)`;
     - ровно один `logger.info` с сообщением `blast: read prebuilt repo-intel index` и полями из AC-8;
     - пустой `pr_files` → фасад всё равно вызван один раз с `[]`.
     Ожидаемое падение: модуль не найден.
   - `server/test/blast-dto.test.ts` (new). `toBlastDto(map)` переводит в snake_case, и `BlastRadius.parse(dto)` сохраняет `degraded`, `reason`, `indexed_sha`.
     Ожидаемое падение: модуль не найден. После создания модуля, пока контракт не изменён, падает потому, что `parse` срезает новые поля.
   - `server/test/repo-intel-blast-facade.test.ts` (new). Приём как в `repo-intel-facade-degraded.test.ts:18-41`: подменённый `svc.repo` (`tryGetIndexState`, `getSymbolRows`, `getResolvedCallers`, `getFileFacts`, `getEdges`, `getRepoBasics`) и `container.config.repoIntelEnabled`:
     - 25 викликачів у `A` и 3 у `B` → 20 + 3 (сейчас 20 на всех);
     - `status:'partial'` → `degraded:true, reason:'index_partial'`, данные не пустые;
     - `full` → `degraded:false`, `indexedSha === lastIndexedSha`;
     - ребро `routes.ts → service.ts → caller.ts` и факты у `routes.ts` → `factsByFile['caller.ts'].endpoints` содержит ендпоінт; ребро на глубине 3 не учитывается;
     - флаг выключен → `reason:'flag_off'`;
     - `status:'failed'` → `reason:'index_failed'`.
     Ожидаемое падение: assertions (глобальный slice, `degraded:false`, `no_data`, нет `indexedSha`).
   - `server/test/blast.it.test.ts` (new, Docker). Образец: `repo-intel-routes.it.test.ts:14-38`.
     - Данные: `startPg`, `seed`; вставить repo, PR, `pr_files` (`src/helpers.ts`), `repo_index_state` (`full`, `lastIndexedSha:'abc'`), `symbols` (`helper` в `src/helpers.ts`, exported), `references` (`src/a.ts` и `src/b.ts` → `helper`, `decl_file='src/helpers.ts'`), `file_rank` для `a`/`b`, `file_facts` (`src/a.ts`: `GET /x`, крон `nightly`).
     - `GET /pulls/:id/blast` → 200, `BlastRadius.parse(body)` проходит, два викликача с `line`, `endpoints_affected:['GET /x']`, `crons_affected:['nightly']`, `indexed_sha:'abc'`, `helpers.ts` среди викликачів нет.
     - Обновить `status` на `partial` → `degraded:true, reason:'index_partial'`. Это автоматическое воспроизведение неполного индекса без dev-БД.
     - Случайный uuid → 404 `not_found`. PR, вставленный в другой workspace → 404. `id=abc` → 400.
     - `buildApp({ overrides: { repoIntel: counting fake } })` → фейк вызван ровно один раз.
     Ожидаемое падение: 404 от Fastify (роут не зарегистрирован), тела `{error:{code:'not_found'}}` для известного PR нет.
   owner: test-writer
   files: `server/test/blast-domain.test.ts`, `server/test/blast-use-case.test.ts`, `server/test/blast-dto.test.ts`, `server/test/repo-intel-blast-facade.test.ts`, `server/test/blast.it.test.ts` (все new). Файлы с `seed` создавать через Write, не через Bash.
   skills: onion-architecture (тест в своём кольце), fastify-best-practices (inject), zod
   insights: `server/insights.md` — «server unit tests that call `buildApp` write to the dev database», «a zod response schema drops unknown fields and 500s on a type mismatch»; корневой `insights.md` — «agent-guard blocks a Bash command that merely contains the word `db:seed` or `seed`»
   covers: AC-3, AC-4, AC-6, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-15
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/blast-domain.test.ts test/blast-use-case.test.ts test/blast-dto.test.ts test/repo-intel-blast-facade.test.ts` → падения ровно по указанным причинам; `pnpm exec vitest run test/blast.it.test.ts` → падает на 404. Остальные тесты не тронуты.
   depends on: none

2. **Client-тесты до кода.**
   - `client/src/lib/hooks/blast.test.tsx` (new), стиль `intent.test.tsx`:
     - при `prUpdatedAt=0` запроса нет;
     - при `>0` уходит один `GET /pulls/p1/blast` и данные возвращаются.
     Ожидаемое падение: `Cannot find module './blast'`.
   - `.../OverviewTab/_components/BlastRadiusCard/helpers.test.ts` (new):
     - `blastStats(blast)` считает символы (`changed_symbols.length`), викликачів (сумма), уникальные ендпоінти и уникальные крони, числа те же, что в серверном тесте;
     - `linkSha(blast, headSha)` берёт `indexed_sha`, при null — `headSha`;
     - `callerHref(repoFullName, sha, caller)` возвращает `https://github.com/o/r/blob/<sha>/src/a.ts#L12` или null без `repoFullName`.
     Ожидаемое падение: модуль не найден.
   - `.../BlastRadiusCard/BlastRadiusCard.test.tsx` (new), `mockApi` + `renderWithProviders`:
     - статы с подписями из `blast.json`, `summary`;
     - символ → ссылка `src/a.ts:12` с точным `href` на `/blob/abc/…#L12`, `target="_blank"`, `rel` содержит `noopener`;
     - чипы `GET /x` и `nightly`;
     - пустой `downstream` → текст `noDownstream` с числом символов и без списка;
     - `degraded` + `index_partial` → позначка с текстом причины;
     - 500 → ошибка и кнопка Retry.
     Ожидаемое падение: модуль не найден.
   - `client/src/test/render.tsx` (existing): добавить `blast` из `messages/en/blast.json` в `messages` провайдера.
   owner: test-writer
   files: перечисленные выше. Папка компонента: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/`.
   skills: react-testing-library, frontend-architecture
   insights: `client/insights.md` — «`Module not found: Can't resolve './contracts/findings.js'` in Next dev»
   covers: AC-1, AC-2, AC-3, AC-5, AC-6, AC-14
   verify: `cd client && pnpm test src/lib/hooks/blast.test.tsx 'src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab'` → падают новые файлы по указанным причинам, `IntentCard` зелёный.
   depends on: none

3. **Контракт.** В обеих копиях `contracts/brief.ts`:
   - добавить `BlastDegradedReason`;
   - в `BlastRadius` добавить `degraded: z.boolean().optional()`, `reason: BlastDegradedReason.optional()`, `indexed_sha: z.string().nullable().optional()` с комментарием «filled by GET /pulls/:id/blast; optional so PrBrief stays valid».
   Копии должны совпадать. Если `vendor/shared/index.ts` перечисляет экспорты явно, туда тоже добавить.
   files: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts` (existing)
   skills: zod
   insights: `client/insights.md` — «`vendor/shared` has drifted from the server copy»
   covers: AC-6, AC-9
   verify: `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` → пусто; `cd server && pnpm typecheck` и `cd client && pnpm typecheck` → exit 0; `server/test/contracts.test.ts` зелёный.
   depends on: none

4. **Фасад repo-intel: честный ответ.** Без нового SQL: используются только существующие методы `this.repo.*`.
   - `types.ts`: в `BlastResult` добавить `indexedSha?: string`. Обновить комментарий `factsByFile`: факты файла-викликача и файлов, которые импортируют его в пределах `BFS_DEPTH` шагов.
   - `service.ts`, `getBlastRadius`: читать `tryGetIndexState` один раз и передавать в `tryPersistentBlast`. Причина в ripgrep-пути:
     - `!config.repoIntelEnabled` → `'flag_off'`;
     - состояние `failed`/`degraded` → `state.degradedReason ?? 'index_failed'`;
     - иначе `'no_data'`.
   - `tryPersistentBlast`:
     - (a) после сортировки по rank убрать `slice(0, MAX_CALLERS_PER_SYMBOL)` на весь список, вместо него держать не больше `MAX_CALLERS_PER_SYMBOL` строк на каждый `viaSymbol`;
     - (b) `getEdges(repoId)` → обратная смежность `toFile → fromFile[]` → BFS от каждого оставшегося файла-викликача до `BFS_DEPTH` шагов → один `getFileFacts` по объединению достигнутых файлов → `factsByFile[callerFile]` = уникальное объединение фактов (собственные первыми). `impactedEndpoints` = объединение;
     - (c) `degraded: state.status === 'partial'`, при этом `reason: 'index_partial'`;
     - (d) `indexedSha: state.lastIndexedSha`, в том числе в раннем `return` при пустом `nameSet`.
   - Обновить шапочные комментарии `service.ts:6-8` и `types.ts:53-54`, они устарели.
   files: `server/src/modules/repo-intel/types.ts`, `server/src/modules/repo-intel/service.ts` (existing)
   skills: onion-architecture (legacy-файл: без новых `db.*`), typescript-expert не нужен
   insights: `server/src/modules/repo-intel/insights.md` — записей о `service.ts` нет; бриф, ловушки «лимит 20» и «partial»
   covers: AC-4, AC-6, AC-13
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/repo-intel-blast-facade.test.ts test/repo-intel-facade-degraded.test.ts` → зелёные; `pnpm typecheck` → exit 0.
   depends on: 1

5. **Domain `blast`.** `domain/blast-map.ts` содержит собственные типы (`ChangedSymbol`, `CallerRow`, `FlatBlast`, `DegradedReason`, `Downstream`, `BlastMap`), `mapBlast(flat): BlastMap` и `formatBlastSummary(counts)` по правилам шага 1. Импортов вне `domain/` и `kernel/` нет.
   files: `server/src/modules/blast/domain/blast-map.ts` (new)
   skills: onion-architecture
   insights: none
   covers: AC-2, AC-3, AC-10, AC-11, AC-12
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/blast-domain.test.ts` → зелёный.
   depends on: 1

6. **Application.**
   - `application/ports.ts`:
     - `PullChangedFilesReader.load(workspaceId, prId): Promise<{ repoId: string; files: string[] } | null>`;
     - `BlastIndex.getBlastRadius(repoId, files): Promise<FlatBlast>` (структурно совместим с фасадом, repo-intel не импортируется);
     - `Logger` из `kernel/ports`.
   - `application/get-pr-blast-radius.ts`: класс `GetPrBlastRadius({ pulls, index, logger })`. Порядок: `load` → `NotFoundError('Pull request not found')` → один вызов `index.getBlastRadius` → `mapBlast` → один `logger.info({...}, 'blast: read prebuilt repo-intel index')` → return.
   files: `server/src/modules/blast/application/ports.ts`, `server/src/modules/blast/application/get-pr-blast-radius.ts` (new)
   skills: onion-architecture
   insights: none
   covers: AC-8, AC-11, AC-15
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/blast-use-case.test.ts` → зелёный.
   depends on: 5

7. **Infrastructure.** `infrastructure/drizzle-pull-changed-files.reader.ts`: `DrizzlePullChangedFilesReader implements PullChangedFilesReader`. Читает `pull_requests` по `(workspaceId, id)` → `repoId`, затем пути `pr_files` по `prId` с `ORDER BY path`. Образец: `intent/infrastructure/drizzle-pull-evidence.reader.ts:11-44`.
   files: `server/src/modules/blast/infrastructure/drizzle-pull-changed-files.reader.ts` (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: `server/insights.md` — «a review of a PR whose base is not in the clone has an empty diff until the PR page was opened» (пустой `pr_files` — штатный случай)
   covers: AC-15
   verify: `cd server && pnpm typecheck` → exit 0 (поведение проверяет it-тест в шаге 9).
   depends on: 6

8. **HTTP, `index.ts`, `composition.ts`.**
   - `http/dto.ts`: `toBlastDto(map): BlastRadius` (`import type` из `@devdigest/shared`).
   - `http/routes.ts`: `blastRoutes(app, { getPrBlastRadius })`, `app.get('/pulls/:id/blast', { schema: { params: IdParams, response: { 200: BlastRadius } } }, …)` → `getContext` → один `execute` → `toBlastDto`.
   - `index.ts`: `createBlastModule({ db, repoIntel: BlastIndex, logger })` → `{ routes: async (app) => blastRoutes(app, useCases) }`.
   - `composition.ts`: `const blast = createBlastModule({ db: container.db, repoIntel: repoIntel.facade, logger })`, `blast.routes` в `routes` после `repoIntel.routes`. Обновить JSDoc `ModuleOverrides.repoIntel`: подмена теперь касается и blast.
   files: `server/src/modules/blast/http/dto.ts`, `server/src/modules/blast/http/routes.ts`, `server/src/modules/blast/index.ts` (new); `server/src/composition.ts` (existing)
   skills: onion-architecture, fastify-best-practices, zod
   insights: `server/insights.md` — «a route plugin with a second parameter is not a `FastifyPluginAsync`», «a zod response schema drops unknown fields and 500s on a type mismatch»
   covers: AC-9, AC-15, AC-16
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/blast-dto.test.ts` → зелёный; `pnpm exec vitest run test/blast.it.test.ts` → зелёный.
   depends on: 3, 4, 6, 7

9. **Проверки server целиком.**
   verify:
   - `cd server && pnpm typecheck` → exit 0;
   - `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'` → все зелёные, число записать;
   - `pnpm exec vitest run .it.test` (Docker, testcontainers; том `devdigest_pgdata` не трогается) → зелёные;
   - `pnpm arch:check` → exit 0;
   - из корня `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base 7adc9fd` → строка `check-layers:` без новых error. Предупреждения о legacy-файле `repo-intel/service.ts` существовали до изменения.
   - Типы тестов, по желанию: временный `tsconfig` с `include: ["src","test"]` в scratchpad. Смотреть только на новые файлы `test/blast*`.
   files: нет
   insights: `server/insights.md` — «`pnpm typecheck` does not type-check `server/test/**`», «type-checking `server/test` shows errors that predate your change»; корневой — «`check-layers.mjs` exits 1 both for violations and for a crash»
   covers: AC-9, AC-10, AC-16
   depends on: 8

10. **Client: подписи и хук.**
    - `messages/en/blast.json`: существующие ключи не трогать. Добавить:
      - `title` «Blast radius»;
      - `loading`, `error`, `retry`;
      - `noSymbols` «No symbols are declared in this PR's changed files.»;
      - `endpoints`, `crons`;
      - `callerLink` (aria, `{file}:{line}`);
      - `degraded.label` «Index incomplete»;
      - `degraded.reason.{flag_off,index_failed,index_partial,repo_too_large,no_data}`: короткое объяснение, что callers могут отсутствовать.
    - `lib/hooks/blast.ts`: `blastKeys.detail(prId)`, `usePrBlastRadius(prId, prUpdatedAt)` через `api.get<BlastRadius>` (`import type`), `enabled: prId != null && prUpdatedAt > 0`, `meta: { silent: true }`. В barrel `lib/hooks/index.ts` не добавлять.
    files: `client/messages/en/blast.json` (existing), `client/src/lib/hooks/blast.ts` (new)
    skills: frontend-architecture, next-best-practices (`'use client'`)
    insights: `client/insights.md` — «`Module not found: Can't resolve './contracts/findings.js'` in Next dev»
    covers: AC-1, AC-14
    verify: `cd client && pnpm test src/lib/hooks/blast.test.tsx` → зелёный.
    depends on: 2, 3

11. **Client: карточка и подключение.**
    - `BlastRadiusCard/helpers.ts`:
      - `blastStats`, `linkSha`, `callerHref`;
      - `DEGRADED_REASONS = [...] as const satisfies readonly BlastDegradedReason[]` (тип через `import type`).
    - `BlastRadiusCard/BlastRadiusCard.tsx`, `'use client'`: `SectionLabel` + `Card`, `Badge`, `Chip`, `Skeleton`, `Button`, `Icon` из `@devdigest/ui`. Порядок:
      - позначка degraded (`role="status"`) с причиной;
      - строка статов;
      - `summary`;
      - для каждого `downstream`: символ, список `<a href={callerHref} target="_blank" rel="noopener noreferrer">file:line</a>` с именем викликача рядом (без `repoFullName` — простой текст), чипы ендпоінтів и кронов;
      - пусто: `noDownstream` (`count = changed_symbols.length`) или `noSymbols`;
      - ошибка: Retry.
      Весь текст из данных выводится как текст.
    - `styles.ts`, `index.ts` с именованным реэкспортом.
    - `OverviewTab.tsx`: новые пропсы `prUpdatedAt`, `repoFullName`, `headSha`; `<BlastRadiusCard …/>` под `IntentCard`.
    - `page.tsx:161`: передать `prUpdatedAt={detailUpdatedAt}`, `repoFullName`, `headSha={pr.head_sha}`.
    files: `.../OverviewTab/_components/BlastRadiusCard/{BlastRadiusCard.tsx,helpers.ts,styles.ts,index.ts}` (new), `.../OverviewTab/OverviewTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` (existing)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: `client/insights.md` — «mixing `border` shorthand with `borderColor` in inline styles» (в `styles.ts` только longhand), «`react-best-practices` skill contradicts client conventions in places»
    covers: AC-1, AC-2, AC-3, AC-5, AC-6, AC-14
    verify: `cd client && pnpm test 'src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab'` → зелёные.
    depends on: 10

12. **Проверки client целиком.**
    verify: `cd client && pnpm typecheck` → exit 0; `pnpm test` → все зелёные, включая `src/lib/architecture.test.ts` и `src/lib/shared-imports.test.ts`, число записать. `next build` не запускать: он ломает работающий `next dev`.
    files: нет
    insights: `client/insights.md` — «`next build` in client/ clobbers a running `next dev`»
    covers: AC-14, AC-16
    depends on: 11

13. **MCP `get_blast_radius`** (код, тесты, документация пакета — всё implementer).
    - `api-schemas.ts`: `BlastSchema`, своя zod-схема полей роута (`changed_symbols`, `downstream`, `summary`, `degraded?`, `reason?`, `indexed_sha?`).
    - `api.ts`: `getBlast(prId)` → `GET /pulls/${prId}/blast`.
    - `tools/get-blast-radius.ts`:
      - `fetchBlast(api, prId)`: best-effort `api.getPull(prId)` (ошибку игнорировать, нужно для `pr_files`), затем `api.getBlast(prId)`;
      - ответ `{ repo, pr, summary, degraded, reason: string|null, indexed_sha: string|null, changed_symbols (не больше BLAST_SYMBOLS_MAX=50, константа в config.ts), downstream (как пришёл, без пересчёта), truncated, next_step }`;
      - `next_step`: при `degraded` «The code index is <reason>: callers may be missing. Re-index the repo in DevDigest, then call again.», иначе null;
      - `outputSchema` объявлен, `annotations: READ_ONLY`;
      - описание: «Get the blast radius of a pull request from DevDigest's prebuilt code index: changed symbols, their callers (file:line) and the HTTP endpoints and cron jobs that depend on them. Use to judge what else a PR can break before review or merge. Reads the index only (no LLM); returns { summary, downstream[], degraded, reason }.»;
      - `ApiError` 404 от роута → `ToolError` «PR #N is no longer in DevDigest for <repo>. Check the number with gh pr list or the GitHub MCP and call again.».
    - `test/tools.test.ts`: `outputSchema` у blast определён; успех — `structuredContent.downstream` совпадает с телом роута из fetch-double; `GET /pulls/p3` вызван раньше `/blast`; degraded даёт `next_step`; неизвестный PR даёт `Known PRs`; 404 даёт подсказку.
    - `test/api.test.ts`: `getBlast` и неожиданная форма ответа.
    - `README.md`: строка в таблице инструментов, убрать «stub/later».
    - `CLAUDE.md`: строки 4 и 33, «stub» → описание.
    files: `mcp-server/src/api.ts`, `mcp-server/src/api-schemas.ts`, `mcp-server/src/config.ts`, `mcp-server/src/tools/get-blast-radius.ts`, `mcp-server/test/tools.test.ts`, `mcp-server/test/api.test.ts`, `mcp-server/README.md`, `mcp-server/CLAUDE.md` (existing)
    skills: zod
    insights: `mcp-server/insights.md` — «SDK 1.32.2 `registerTool` accepts zod 3.25.76 raw shapes directly»; корневой — «test-writer and doc-writer cannot write into a new package»
    covers: AC-7
    verify: `cd mcp-server && npm run typecheck && npm run build && npm test` → exit 0, число тестов записать. `grep -rn "console.log" mcp-server/src` → пусто. `wc -l mcp-server/CLAUDE.md` → меньше 100.
    depends on: 8

14. **Живая проверка на существующих данных** (только чтение, API :3001 запущен через `tsx watch`, при необходимости перезапустить на хосте).
    - repo id: `curl -s http://localhost:3001/repos`, взять `id` у `mshcherb/dev-digest`. Затем `curl -s http://localhost:3001/repos/<repoId>/index-state` → `status: full`.
    - id PR без `GET /repos/:id/pulls` (тот пишет при GET): `docker exec devdigest-postgres psql -U devdigest -d devdigest -c "select p.id, p.number, count(f.id) files from pull_requests p join repos r on r.id=p.repo_id left join pr_files f on f.pr_id=p.id where r.full_name='mshcherb/dev-digest' group by p.id, p.number order by p.number"`. Взять PR с `files > 0`.
    - `curl -s http://localhost:3001/pulls/<prId>/blast` → ответ в форме `BlastRadius` с `indexed_sha`. Сохранить в `docs/homework/hw4/evidence/2/blast-curl.json`. `curl -s -o /dev/null -w '%{http_code}' http://localhost:3001/pulls/00000000-0000-4000-8000-000000000000/blast` → 404.
    - В логе API одна строка `blast: read prebuilt repo-intel index`, строк `repo-intel-index`/`refresh` нет → `evidence/2/api-log.txt`.
    - `cd mcp-server && npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name get_blast_radius --tool-arg repo=mshcherb/dev-digest --tool-arg pr=<number>` (синтаксис сверить по `--help`) → `downstream` совпадает с `curl`.
    - Скриншот блока на `localhost:3000/repos/<repoId>/pulls/<number>` во встроенном браузере делает оркестратор → `evidence/2/`.
    files: только `evidence/2/*` (вне git)
    insights: `server/insights.md` — «PR list syncs on GET; `/poll` has no client caller»
    covers: AC-1, AC-2, AC-3, AC-5, AC-7, AC-8
    verify: код 200 и валидная форма; 404 для чужого uuid; строка в логе; MCP-ответ совпадает с `curl`.
    depends on: 9, 12, 13

15. **Документация пакетов server и client.**
    - `server/README.md`: в карту API добавить `GET /pulls/:id/blast`.
    - `server/src/modules/repo-intel/README.md`, строка 41 `getBlastRadius`: лимит на символ, глубина `BFS_DEPTH` для фактов, `indexedSha`, когда бывает `degraded`/`reason` (`partial`, `flag_off`, `index_failed`, `no_data`).
    - `server/docs/blast-radius.md` (new): поток роут → use case → фасад → маппер; почему без LLM и без повторного парсинга; ripgrep-фолбэк при выключенном или неготовом индексе.
    - `server/specs/blast-radius.md` и `client/specs/blast-radius.md` (new): что построено, AC, что отложено в B/C.
    - `client/README.md`: Overview использует `/pulls/:id/blast`.
    - `client/docs/pr-page-data-flow.md`: хук `usePrBlastRadius` и момент включения (`prUpdatedAt > 0`).
    - `client/docs/i18n-and-severity.md:30`: `blast` теперь используется.
    - `TESTING.md`: новые наборы `blast*`.
    owner: doc-writer
    files: перечисленные (`DOC_PATHS` разрешают их; `CLAUDE.md`/`insights.md` не трогать)
    insights: none
    covers: AC-8, AC-13
    verify: каждый упомянутый путь и роут существует (Grep); команды совпадают с `package.json`.
    depends on: 14

**Шаг B: P3** (только после утверждения пользователем и коммита A; каждый пункт отрезается отдельно)

16. **Тесты B до кода.**
    - Домен: `downstream` отсортирован по `rank` (максимальный rank викликачів) по убыванию, при равенстве по имени; поле `rank` в DTO.
    - Карточка:
      - подсекция кронов отдельно от ендпоінтів (B1);
      - кнопка resync шлёт `POST /repos/r1/resync`, после смены `lastIndexedSha` в `GET /repos/r1/index-state` уходит повторный `GET /pulls/p1/blast` (B3);
      - шеврон с `aria-expanded` сворачивает и разворачивает список (B4);
      - счётчик `callerCount` у символа (B5).
    Ожидаемые падения: assertions и элементы не найдены.
    owner: test-writer
    files: `server/test/blast-domain.test.ts`, `server/test/blast-dto.test.ts`, `.../BlastRadiusCard/BlastRadiusCard.test.tsx` (existing после A)
    skills: react-testing-library
    insights: none
    covers: AC-B1–AC-B5
    verify: новые тесты падают по указанным причинам.
    depends on: 15

17. **B2 (п.22):**
    - контракт: `DownstreamImpact.rank: z.number().optional()` в обеих копиях;
    - домен: `rank` = максимум rank группы, сортировка;
    - DTO;
    - MCP: схема пропускает `rank`.
    files: обе копии `contracts/brief.ts`, `server/src/modules/blast/domain/blast-map.ts`, `server/src/modules/blast/http/dto.ts`, `mcp-server/src/api-schemas.ts`
    skills: zod, onion-architecture
    insights: none
    covers: AC-B2
    verify: server-тесты домена и DTO зелёные, копии контракта совпадают.
    depends on: 16

18. **B1, B4, B5 в UI (п.21, 18, M1).**
    - Отдельная подсекция кронов, цвета через CSS-переменные `@devdigest/ui` (проверить, что переменные info/warn есть, иначе использовать `--warn`).
    - Сворачивание: `useState<Set<string>>` в карточке.
    - Счётчик `t('callerCount', {count})`.
    - Иконки статов.
    - `OverviewTab/styles.ts`: grid из двух колонок Intent | Blast с переносом на узкой ширине.
    files: `.../BlastRadiusCard/{BlastRadiusCard.tsx,styles.ts}`, `.../OverviewTab/{OverviewTab.tsx,styles.ts}`, `client/messages/en/blast.json`
    skills: frontend-architecture, react-best-practices
    insights: `client/insights.md` — «mixing `border` shorthand with `borderColor` in inline styles»
    covers: AC-B1, AC-B4, AC-B5
    verify: `cd client && pnpm typecheck && pnpm test` → зелёные; скриншот в браузере.
    depends on: 16

19. **B3 (п.23):** кнопка `Re-index` у позначки. Тот же паттерн, что в `useResyncRepoIntel(repoId)` + `useRepoIntelStatus(repoId, poll)`. При изменении `lastIndexedSha`/`updatedAt` — `invalidateQueries(blastKeys.detail(prId))`. `repoId` прокинуть из `page.tsx` через `OverviewTab`. На dev-стеке кнопку не нажимать: resync запрещён без вопроса пользователю.
    files: `.../BlastRadiusCard/BlastRadiusCard.tsx`, `.../OverviewTab/OverviewTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`, `client/messages/en/blast.json`
    skills: frontend-architecture
    insights: none
    covers: AC-B3
    verify: `cd client && pnpm test` → зелёный; в браузере видна кнопка (без клика).
    depends on: 16, 18

20. **Проверки и документация B:** повторить проверки шагов 9, 12, 13. doc-writer добавляет в `client/specs/blast-radius.md` и `server/specs/blast-radius.md` закрытые пункты.
    owner: doc-writer (документы); проверки делает implementer
    files: `client/specs/blast-radius.md`, `server/specs/blast-radius.md`
    insights: none
    covers: AC-B1–AC-B5
    verify: все команды exit 0.
    depends on: 17, 18, 19

**Подшаг C (только если останется время, отдельный план по запросу):**
- п.19 и M3: переключатель `view.tree`/`view.graph`, модалка `Modal` из `@devdigest/ui` с колонками Changed → Callers → Endpoints → Crons на данных того же ответа, без нового API.
- п.20: Prior PRs. Нужен новый use case в `blast` (или `pulls`) и порт к `GitHubClient` по `PrHistory`. Это новый I/O и сеть, поэтому перед стартом нужен отдельный план.

### Test plan
- **Существующие наборы:**
  - server unit — все, с `DATABASE_URL=…:1`, чтобы не трогать dev-БД. Обязательно `contracts.test.ts` и `repo-intel-facade-degraded.test.ts`.
  - server integration `pnpm exec vitest run .it.test` — нужен Docker (testcontainers, отдельный временный Postgres).
  - client `pnpm test` вместе с `architecture.test.ts` и `shared-imports.test.ts`.
  - mcp-server `npm test`.
  - `reviewer-core` не меняется: его тесты не нужны, а `server-unit` и так запускаем.
- **Новые тесты и зачем:**
  - `blast-domain.test.ts`: п.11 и п.13, главный мапинг;
  - `blast-use-case.test.ts`: п.12, ровно один вызов и 404, плюс лог п.9;
  - `blast-dto.test.ts`: п.10 на уровне кольца `http`;
  - `repo-intel-blast-facade.test.ts`: ловушки брифа (лимит на символ, `partial`, `flag_off`, глубина ендпоінтів);
  - `blast.it.test.ts`: роут целиком на реальном Postgres, валидация контрактом, workspace-скоуп, воспроизведение `partial` без dev-БД. Нужен Docker;
  - client: `blast.test.tsx` (хук), `helpers.test.ts`, `BlastRadiusCard.test.tsx` (п.1–3, 5, 6, 24);
  - MCP: `tools.test.ts`, `api.test.ts` (п.7, 16).
- **Неполный индекс:** доказательства дают `blast.it.test.ts` (реальный `partial` в контейнере), `repo-intel-blast-facade.test.ts` и `BlastRadiusCard.test.tsx` (позначка с причиной). На живом стеке все три репо проиндексированы `full`. Позначку вживую можно показать только так:
  - (а) перезапустить API с `REPO_INTEL_ENABLED=false`: причина `flag_off`, БД не меняется, но временно отключается обогащение ревью. Нужно OK пользователя;
  - (б) обратимый `UPDATE repo_index_state SET status='partial'` для одного репо. Это запись в dev-БД, только с явного разрешения на этапе демо.
  По умолчанию на этом этапе живого `partial` нет.
- **Скриншот** блока на `localhost:3000` делает оркестратор во встроенном браузере.

### Risks, assumptions, open questions
- **Правка фасада repo-intel (шаг 4)** отходит от правила «Do not edit other modules for it» (`server/CLAUDE.md`). Без неё нельзя закрыть п.13–15 и п.4: ловушки сидят в фасаде, а `getBlastRadius` других потребителей не имеет. Альтернатива — вычислять `partial` в `blast` через `getIndexState`. Она отвергнута: лимит на символ так не починить, и логика `degraded` разошлась бы на два модуля.
- **Глубина 2 (допущение).** Сейчас фасад даёт только прямых викликачів, а `BFS_DEPTH` в blast не используется. План применяет `BFS_DEPTH` к атрибуции ендпоінтів и кронов: от файла-викликача вверх по import-рёбрам `getEdges`. Сами викликачі остаются прямыми. Без этого кандидат для тестового PR `findingRowToDto` (`reviews/helpers.ts` → `findings.ts` → `service.ts` → `routes.ts`) не даст ни одного ендпоінта (п.4). Если пользователь против, шаг 4(b) снимается, и тестовый PR нужно подобрать так, чтобы хелпер вызывался прямо из файла с роутами.
- **Цена `getEdges`:** на каждый запрос читаются все рёбра репо. Для ≤5000 файлов допустимо, но не измерено.
- **sha ссылок:** строки взяты из индекса на `lastIndexedSha` дефолтной ветки, поэтому ссылка ведёт на `indexed_sha`, а не на head PR. В ripgrep-фолбэке `indexed_sha` нет, используется `head_sha`, и строка может не совпасть. Позначка degraded там всё равно видна.
- **`viaSymbol` — только имя.** Одинаковые имена в двух changed files сливаются в одну группу. Файлы объявления исключаются по всем объявлениям имени.
- **ripgrep-фолбэк** (флаг выключен или индекса нет) парсит клон, и `factsByFile` там нет. Ендпоінти по символам будут пустыми, плоский `impactedEndpoints` в группах не виден. Лог честно пишет `degraded`/`reason`.
- **Пустой `pr_files`** (страница PR не открывалась) даёт `reason:'no_data'`. UI включает запрос только после `GET /pulls/:id`, MCP вызывает `getPull` перед blast. Блок обновляется при перезагрузке страницы, а не на каждое обновление PR.
- **`readOnlyHint: true`** у `get_blast_radius` формально неточен: поиск PR синхронизирует список, `getPull` пишет `pr_files`. Оговорка уже есть в README MCP.
- **Счётчики** сервер (`summary`) и клиент (`blastStats`) считают по одному правилу дважды. Расхождение ловят оба теста на одной фикстуре. Альтернатива — поле `stats` в контракте; отвергнута ради минимальной правки контракта.
- **Вопросы пользователю при утверждении:**
  1. объём B (по умолчанию все пять дешёвых пунктов) и C (по умолчанию нет);
  2. оставить ли глубину 2 в шаге 4(b) (по умолчанию да);
  3. способ показать неполный индекс вживую (по умолчанию не показывать на этом этапе, решить на этапе демо).
- **Кандидаты в insights** (записывает оркестратор через `engineering-insights`):
  - repo-intel: «`getBlastRadius` capped callers globally and hid `partial`; blast is its only consumer»;
  - repo-intel: «`BFS_DEPTH` was unused by blast; endpoint attribution needs reverse import edges»;
  - client: «`src/test/render.tsx` lists message namespaces explicitly; a new namespace must be added there».

### For reviewers
- **architecture:**
  - `modules/blast/` разложен по кольцам, плоских файлов нет;
  - `domain/` без `@devdigest/shared` и zod;
  - порты своими типами, repo-intel не импортируется вне `composition.ts`;
  - handler вызывает один use case, у роута есть `response: BlastRadius`;
  - `toBlastDto` лежит в `http/`;
  - правка legacy `repo-intel/service.ts` без новых `db.*` и оправдана ловушками;
  - лимиты только в `constants.ts`;
  - контракт совпадает в двух копиях, поля optional;
  - клиент: карточка colocated в `OverviewTab/_components`, хук в `lib/hooks/blast.ts`, нет `fetch` и value-импорта shared;
  - MCP ничего не вычисляет, кроме усечения `changed_symbols`.
- **security:**
  - роут ограничен `workspaceId`, PR чужого workspace даёт 404 без утечки, `IdParams` проверяет uuid;
  - пути и имена из индекса выводятся как текст;
  - `href` собирается через `githubBlobUrl` (`encodeURIComponent` по сегментам), ссылки с `target="_blank" rel="noopener noreferrer"`;
  - `repoFullName` берётся из API, а не из данных индекса;
  - нет LLM и сети в основном пути;
  - лог не пишет содержимое файлов, только счётчики, id и sha;
  - MCP: loopback-only `DEVDIGEST_API_URL` не ослаблен, stdout только JSON-RPC, ошибки без стектрейсов.

### Решение пользователя (2026-12-06)
Цитата: «Можем реализовать все пункты. У нас достаточно времени, и мы никуда не спешим.»
- Объём: шаг A (P1+P2), шаг B (21, 22, 23, 18, M1) и подшаг C (19 + M3 граф Tree/Graph, 20 Prior PRs). Каждый — отдельным коммитом; для C — отдельный план от planner после коммита B.
- Глубина 2 для атрибуции ендпоінтів/кронів (шаг 4b): принята по умолчанию планера (пользователь не возражал).
- Живой `partial`/`flag_off` на dev-стеке на этом этапе не показываем: доказательство — тесты; способ для демо — следующий этап.
- Поправка после реализации (оркестратор): AC-15 и шаг 1 — невалидный id даёт **422 `validation_error`**, а не 400 (конвенция всего API: глобальный handler `server/src/app.ts`, `server/src/http/error-status.ts`); глобальный handler не меняли.
