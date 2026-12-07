## Development Plan: Blast radius, подшаг C (п.19 + M3 граф Tree/Graph, M2, п.20 Prior PRs)
Status: ready

Все пути даны от `/home/michael/project/dev-digest`. Сверено с кодом на HEAD `05680e9` (A = `211186c`, B = `05680e9`).

### Goal and acceptance criteria
На карточке Blast radius появляются переключатель Tree / Graph, граф на весь экран с подсветкой пути и секция «Prior PRs touching these files». Граф строится только из уже загруженного ответа `GET /pulls/:id/blast`. Prior PRs читаются из GitHub через отдельный роут `GET /pulls/:id/history` (только чтение). `BlastRadius` и MCP `get_blast_radius` не меняются.

- **AC-C1 (п.19).** В шапке карточки две кнопки с `aria-pressed`, подписи из `blast.view.tree` и `blast.view.graph`. По умолчанию выбран Tree, и дерево выглядит как в B.
- **AC-C2 (п.19, M3).** Вид Graph показывает 4 колонки: Changed → Callers → Endpoints → Crons. Заголовки колонок берутся из `blast.json`. Узлы строятся из того же ответа `/blast`. При переключении новых запросов к API нет, что проверяется по `mockApi.requests`.
- **AC-C3 (M3).** При hover или фокусе с клавиатуры на узле подсвечивается его путь: сам узел, связанные узлы и рёбра (`data-active="true"`). Остальное приглушено. Правило подсветки описано в шаге 9 и покрыто юнит-тестом.
- **AC-C4 (M3).** Кнопка `blast.view.fullscreen` открывает `Modal` из `@devdigest/ui` (`role="dialog"`) с тем же графом. Модалка закрывается кнопкой X и клавишей Escape.
- **AC-C5.** Если `downstream` пуст, вид Graph показывает `blast.graph.empty`. У SVG есть `aria-label` из `blast.graph.ariaLabel`.
- **AC-C6 (M2).** Имя функции-викликача стоит рядом с `file:line` в дереве (сделано в A, `BlastRadiusCard.tsx:214`, в C только закрепить тестом) и на узле-викликаче в графе. Узел-викликач — ссылка `callerHref(...)` с `target="_blank" rel="noopener noreferrer"`.
- **AC-C7 (п.20).** `GET /pulls/:id/history` отвечает 200 и `PrHistory` (`response: { 200: PrHistory }`). В ответе:
  - только смерженные PR, которые трогали changed files этого PR в истории ветки `base`;
  - текущий PR исключён;
  - `files_overlap` — отсортированное пересечение путей;
  - сортировка: по размеру пересечения по убыванию, затем по `merged_at` по убыванию;
  - не больше `MAX_PRIOR_PRS`;
  - `notes: ""`, потому что без LLM.
- **AC-C8.** Ошибки роута:
  - неизвестный uuid и PR чужого workspace → 404 `not_found`;
  - невалидный id → 422 `validation_error` (см. insight);
  - нет GitHub-токена → 400 `github_unavailable`;
  - любой другой сбой GitHub → 502 `external_service_error`, текст исходной ошибки в теле не передаётся;
  - пустой `pr_files` → `{ history: [] }`, GitHub не вызывается.
- **AC-C9.** На один запрос — один вызов нового метода порта GitHub, внутри него один GraphQL-запрос. Пути передаются только как GraphQL-переменные. На GitHub ничего не пишется. Тесты работают без сети.
- **AC-C10.** `GET /pulls/:id/blast` не вызывает GitHub. Контракт `BlastRadius` не меняется. Тесты `mcp-server` зелёные, код MCP не трогается.
- **AC-C11 (п.20, UI).** Секция «Prior PRs touching these files» внизу карточки:
  - по умолчанию свёрнута (`aria-expanded`), в шапке счётчик;
  - в развёрнутом виде у каждого PR: ссылка `#N title` на `githubPrUrl`, автор, дата merge, общие файлы;
  - отдельные тексты для пустого списка, отсутствия токена и недоступности GitHub (с Retry);
  - все строки лежат в `blast.json`.
- **AC-C12.** Слои соблюдены:
  - `check-layers.mjs --base 05680e9` без новых error;
  - `pnpm arch:check` → exit 0;
  - `architecture.test.ts` и `shared-imports.test.ts` зелёные;
  - новых npm-пакетов и миграций нет.

### Scope
**In:**
- server: в модуле `blast` новый use case `GetPrPriorPulls` и роут `/pulls/:id/history`;
- новый метод `GitHubClient.listPullsTouchingFiles` в обеих копиях `vendor/shared/adapters.ts`, реализация в Octokit и в Mock;
- client: хук, подкомпоненты карточки `BlastTree`, `BlastGraph`, `PriorPrs`, модалка, строки в `blast.json`;
- тесты;
- документация, включая ненаписанную документацию A/B (см. Risks).

**Out of scope:**
- изменения MCP (Prior PRs в `get_blast_radius` не добавляются);
- атрибуция ендпоінтів к конкретному викликачу (нужно поле в контракте, см. вопрос 2);
- LLM-поле `notes`;
- кэш истории в БД или `pr_brief`;
- запись в `pr_brief`;
- новые иконки в `vendor/ui`;
- миграции, сид, resync, импорт, push, PR.

**Сравнение источников для п.20 и рекомендация:**

| Вариант | Плюсы | Минусы |
|---|---|---|
| **(1) GitHub GraphQL, рекомендую.** Один запрос `repository.ref(qualifiedName: refs/heads/<base>).target.history(path:$pN, first:$n){ nodes{ associatedPullRequests(first:3){ nodes{ number title mergedAt author{login} }}}}`, по алиасу `fN` на каждый файл | 1 запрос и около 1 очка из 5000/ч; полные данные; соответствует заданию («дані — з GitHub») | нужен токен; у fine-grained PAT должно быть право чтения PR (см. Risks) |
| (2) GitHub REST: `repos.listCommits({path})` на файл + `listPullRequestsAssociatedWithCommit` на коммит | только REST | N+1: до 20 + 200 запросов на один просмотр страницы, быстро съедает лимит 5000/ч |
| (3) Локальная БД: `pull_requests` + `pr_files` | без сети | нет `merged_at`; `pr_files` есть только у PR, чью страницу открывали; список содержит только последние 50 PR. Результат будет неполным и вводить в заблуждение |
| (4) Локальный клон: `GitClient.log(repo, path)` | без сети | клоны shallow (insight про shallow-клоны), номер PR пришлось бы угадывать по тексту коммита |

**Где отдавать данные.** Нужен отдельный роут `GET /pulls/:id/history`, а не поле в `BlastRadius`. Причины:
- blast должен оставаться «только индекс, без сети» (AC-11 и п.12 из A);
- поле в `BlastRadius` уронило бы весь blast при сбое GitHub, замедлило бы его и изменило бы MCP-ответ.

### Context used
- `docs/plans/2026-12-06-blast-radius.md`: эскиз C, «Решение пользователя» (C утверждён, отдельный коммит), проверки шагов 9, 12, 13.
- `docs/homework/hw4/brief.md`: п.19, п.20, M2, M3.
- `page-3.txt:9,34,44,76-77`: граф и Prior PRs необязательны; ключи `view.tree` и `view.graph`; источник `PrHistory`.
- `media-notes.md`:
  - рис. 2–3: граф changed → callers (имена функций) → endpoints, легенда;
  - видео 6:40–7:45: модалка, колонки Changed → Callers → Endpoints → Crons, hover подсвечивает путь;
  - Prior PRs — сворачиваемая секция со счётчиком.
- `stage-2.md`: запреты и команды проверок.
- `server/src/vendor/shared/contracts/brief.ts:81-94`: `PrHistoryItem{pr_number,title,merged_at,author,files_overlap,notes}` и `PrHistory`. Есть в обеих копиях, менять не нужно.
- `client/messages/en/blast.json`: `view.tree`, `view.graph`, `graph.empty`, `graph.ariaLabel`, `callerCount` уже есть. Нет `view.fullscreen`, `graph.column.*`, `prior.*`.
- `client/package.json`: библиотек для графов нет. `mermaid` используется в `components/mermaid-diagram`, но рендерит SVG через `innerHTML` и не умеет hover по пути. `recharts` для таких графов не подходит. `@testing-library/user-event` нет, поэтому в тестах `fireEvent`. Решение: SVG вручную с детерминированной раскладкой.
- `client/src/vendor/ui/kit/Modal.tsx`: пропсы `width`, `title`, `onClose`. `vendor/ui/icons.tsx:86-165`: есть `Workflow`, `Menu`, `GitPullRequest`, `History`; `Maximize` нет.
- `client/src/lib/github-urls.ts:16` (`githubPrUrl`), `:24` (`githubBlobUrl`). `client/src/lib/format.ts:73` (`formatDay`).
- `BlastRadiusCard/BlastRadiusCard.tsx`: 247 строк, M2 уже сделан (`:214`). `helpers.ts` (`callerHref`). `BlastRadiusCard.test.tsx`: 12 тестов.
- `client/src/lib/hooks/blast.ts` (`blastKeys`). `client/src/test/render.tsx:44`: неизвестный маршрут в `mockApi` отвечает 404.
- `server/src/adapters/github/octokit.ts`: PAT через `new Octokit({auth})`, вызовы обёрнуты `withRetry` и `withTimeout`. Метода «PR или коммиты по файлу» нет. `octokit` даёт `.graphql`.
- `server/src/platform/container.ts:127-133`: `github()` бросает `ConfigError`, если нет `GITHUB_TOKEN`. Есть `overrides.github`.
- `server/src/platform/resilience.ts:35-44`: повтор только при 429, 5xx и сетевых ошибках. 403 rate limit не повторяется.
- `server/src/vendor/shared/adapters.ts:143-179` и `client/src/vendor/shared/adapters.ts:122-150`: порт `GitHubClient`. В клиентской копии уже нет `commitFiles` и `findOpenPr`.
- `server/src/adapters/mocks.ts:122-289`: `MockGitHubClient`, `reads`. Реализации порта: Octokit, Mock и каст в `test/settings-test-connection.test.ts:71`.
- `server/src/db/schema/pulls.ts`: `merged_at` нет; есть `base`, `number`, `status`. `schema/repos.ts`: `owner`, `name`, `fullName`. `schema/reviews.ts:93` `pr_brief(json)`: целиком `PrBrief`, частичная запись нарушила бы контракт. Таблицы под history нет, миграция не нужна.
- `server/src/modules/blast/**`: кольца из A и B. `index.ts` принимает `{db, repoIntel, logger}`, `http/routes.ts` — образец роута.
- `server/src/modules/intent/index.ts:49-63` и `infrastructure/github-linked-source.fetcher.ts`: образец `github: () => Promise<GitHubClient>` в infrastructure и разбора ошибок по форме.
- `server/src/modules/pulls/routes.ts:334-349`: прецедент `AppError('github_unavailable', …)` при отсутствии токена. `kernel/errors.ts` (`ExternalServiceError`), `http/error-status.ts` (`github_unavailable: 400`, `external_service_error: 502`).
- `server/test/blast.it.test.ts:137-150`: `makeApp` с `MockGitHubClient` и `MockSecretsProvider`.
- Insights:
  - `server/insights.md`:
    - «an invalid `:id` answers 422» → в AC 422, а не 400;
    - «server unit tests that call `buildApp` write to the dev database» → `DATABASE_URL=…:1`;
    - «a zod response schema drops unknown fields…»;
    - «`adapters/mocks.ts` must not import npm-dependent server files»;
    - «a route plugin with a second parameter…»;
    - «`pnpm typecheck` does not type-check `server/test/**`»;
    - «a review … empty diff until the PR page was opened» (пустой `pr_files`);
    - «a new LLM step … real keys» (в it-тестах всегда `MockSecretsProvider` и `MockGitHubClient`).
  - `client/insights.md`:
    - «`Modal` listens for keys on `document`»;
    - «`src/test/render.tsx` lists message namespaces» (`blast` уже есть);
    - «Module not found './contracts/findings.js'»;
    - «border shorthand + borderColor»;
    - «`next build` clobbers `next dev`»;
    - «`vendor/shared` has drifted».
  - `e2e/insights.md`: с реальным токеном e2e ходит в GitHub и откатывается на данные из БД. Новый роут при сбое честно отдаёт ошибку, e2e его не трогает.
  - Корневой `insights.md`: «test-writer and doc-writer cannot write into a new package», «agent-guard blocks … `seed`», «`check-layers.mjs` exits 1 both for violations and for a crash».
  - `server/src/modules/repo-intel/insights.md`: «getBlastRadius caps callers per symbol…». repo-intel в C не меняется.
  - `mcp-server/insights.md`: в C не затрагивается.

### Constraints
- Новый код server кладётся в кольца `modules/blast/{domain,application,infrastructure,http}`. Use case получает именованные порты, а не `Container`. Порты репозиториев принимают `workspaceId` первым аргументом. Handler вызывает ровно один use case. У роута есть `response`. Источник: skill onion-architecture, `server/CLAUDE.md`.
- `domain/` не импортирует `@devdigest/shared` и zod. Типы портов в `application/ports.ts` свои. `import type { GitHubClient }` допустим только в `infrastructure/` и `index.ts`. Источник: skill onion.
- Ошибки — только `AppError`, `NotFoundError`, `ExternalServiceError` с существующими кодами. Новых `ErrorCode` нет. Источник: `server/CLAUDE.md`.
- Изменение порта в `@devdigest/shared/adapters.ts` вносится в обе копии. Источник: корневой `CLAUDE.md`.
- `adapters/mocks.ts` не импортирует файлы с npm-зависимостями. Чистый билдер запроса лежит в отдельном файле без зависимостей. Источник: `server/insights.md`.
- Только чтение GitHub: GraphQL `query` без `mutation`. Пути передаются переменными, не подставляются в строку запроса. Источник: задача, security.
- Client:
  - без `fetch` в компонентах;
  - UI только из `@devdigest/ui`;
  - строки в `messages/en/blast.json`;
  - `@devdigest/shared` только через `import type`;
  - стили в `styles.ts` на CSS-переменных, только longhand;
  - подкомпоненты в `BlastRadiusCard/_components/<Name>/`;
  - константы в `CONSTANT_CASE`;
  - правила — чистые функции с тестами.
  Источник: `client/CLAUDE.md`, skill frontend-architecture.
- Запрещено:
  - установка пакетов, LLM, миграции, сид, resync, импорт, запись в dev-БД;
  - push, PR, запись на GitHub;
  - коммиты, смена ветки, worktree (делает оркестратор или пользователь);
  - `.env`, `server/clones/**`.
  Источник: задача, правила planner.
- Тесты `mcp-server/**` пишет implementer, не test-writer. Источник: корневой `insights.md`.

### Affected modules and contracts
- `@devdigest/shared` `adapters.ts`, обе копии:
  - новый тип `FilePullHistory { path: string; pulls: { number: number; title: string; author: string; merged_at: string | null }[] }`;
  - новый метод `GitHubClient.listPullsTouchingFiles(repo: RepoRef, ref: string, paths: string[], perFile: number): Promise<FilePullHistory[]>`.
  - Zod-контракты (`brief.ts`: `PrHistory`, `BlastRadius`) не меняются.
- `server/src/adapters/github`:
  - новый `path-history-query.ts` без зависимостей: `buildPathHistoryQuery`, `parsePathHistory`;
  - `octokit.ts` получает метод `listPullsTouchingFiles`.
- `server/src/adapters/mocks.ts`: `MockGitHubOptions.history`, новый вариант в `MockGitHubRead` и сам метод.
- `modules/blast`:
  - `domain/prior-pulls.ts`;
  - `application/ports.ts` (+2 порта);
  - `application/get-pr-prior-pulls.ts`;
  - `infrastructure/drizzle-pull-history-context.reader.ts`;
  - `infrastructure/github-prior-pulls.source.ts`;
  - `http/routes.ts` (+ роут), `http/dto.ts` (+ `toPrHistoryDto`);
  - `index.ts` (+ `github` в deps).
- `server/src/composition.ts`: `createBlastModule({ …, github: () => container.github() })`.
- client:
  - `lib/hooks/blast.ts`;
  - `messages/en/blast.json`;
  - `BlastRadiusCard/{BlastRadiusCard.tsx,styles.ts}`;
  - новые `BlastRadiusCard/_components/{BlastTree,BlastGraph,PriorPrs}/`.
- Не меняются: БД, миграции, repo-intel, `mcp-server`, `reviewer-core` (только перепроверить typecheck, потому что он компилируется против `server/src/vendor/shared`), e2e.

### Steps
1. **Server-тесты до кода.** Каждый файл должен падать по указанной причине.
   - `server/test/prior-pulls-domain.test.ts` (new), функция `mergePriorPulls(histories, { currentNumber })`:
     - PR без `merged_at` отбрасываются, текущий номер исключается;
     - один PR через два файла даёт один элемент с `files_overlap` из двух путей, отсортированных;
     - сортировка: overlap по убыванию, затем `merged_at` по убыванию, затем номер по убыванию;
     - срез `MAX_PRIOR_PRS`, автор `null` заменяется на `'unknown'`.
     Ожидаемое падение: `Cannot find module '../src/modules/blast/domain/prior-pulls.js'`.
   - `server/test/prior-pulls-use-case.test.ts` (new), `GetPrPriorPulls` с фейками портов:
     - нет PR → `NotFoundError`, источник не вызван;
     - пустые `files` → `[]`, источник не вызван;
     - иначе ровно один вызов с `ref = base`, первыми `MAX_HISTORY_FILES` путями по алфавиту и `perFile = COMMITS_PER_FILE`;
     - ровно один `logger.info(…, 'blast: prior PRs read from GitHub')` с полями `prId, repoId, files, prs`, без заголовков PR.
     Ожидаемое падение: модуль не найден.
   - `server/test/github-path-history-query.test.ts` (new):
     - `buildPathHistoryQuery(['a.ts','b"){x}'], 10)` возвращает `query` с алиасами `f0`, `f1` и переменными `$p0`, `$p1`; путь `b"){x}` есть только в `variables`, в тексте `query` его нет; в `query` нет слова `mutation`;
     - `parsePathHistory(data, paths)` раскладывает алиасы обратно в пути; `ref: null` → `[]`; `author: null` → `'unknown'`.
     Ожидаемое падение: модуль `../src/adapters/github/path-history-query.js` не найден.
   - `server/test/prior-pulls-source.test.ts` (new), `GithubPriorPullsSource` с фейковой фабрикой GitHub:
     - фабрика бросает `ConfigError` → `AppError` с `code: 'github_unavailable'`;
     - метод бросает `{status:403, message:'secret-ish'}` → `code: 'external_service_error'`, в сообщении нет `secret-ish`;
     - успех проходит насквозь.
     Ожидаемое падение: модуль не найден.
   - `server/test/prior-pulls.it.test.ts` (new, Docker), образец `blast.it.test.ts:137-150`:
     - данные: repo, PR #7 (`base: 'main'`) с `pr_files` `src/a.ts`, `src/b.ts`;
     - `MockGitHubClient({ history: { 'src/a.ts': [#3 merged, #7 merged, #5 unmerged], 'src/b.ts': [#3] } })`;
     - `GET /pulls/:id/history` → 200, `PrHistory.parse(body)` проходит, в ответе один #3 с `files_overlap: ['src/a.ts','src/b.ts']`, `notes: ''`;
     - в `reads` ровно один `listPullsTouchingFiles` с `ref: 'main'`;
     - случайный uuid → 404; PR другого workspace → 404; `id=abc` → 422;
     - без override `github`, но с `MockSecretsProvider()` → 400 `github_unavailable`;
     - `GET /pulls/:id/blast` на том же приложении не добавляет записей `listPullsTouchingFiles` в `reads` (AC-C10).
     Ожидаемое падение: 404 от Fastify, потому что роут не зарегистрирован.
   owner: test-writer
   files: пять файлов выше, все new. it-тест с `seed` создавать через Write, не через Bash.
   skills: onion-architecture (тест в своём кольце), fastify-best-practices (inject), zod
   insights: `server/insights.md` — «an invalid `:id` answers 422», «server unit tests that call `buildApp` write to the dev database», «a new LLM step in the review run makes integration suites use the developer's real keys»; корневой `insights.md` — «agent-guard blocks a Bash command that merely contains … `seed`»
   covers: AC-C7, AC-C8, AC-C9, AC-C10
   verify: `cd server && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/prior-pulls-domain.test.ts test/prior-pulls-use-case.test.ts test/github-path-history-query.test.ts test/prior-pulls-source.test.ts` → падают по указанным причинам; `pnpm exec vitest run test/prior-pulls.it.test.ts` → 404 вместо 200. Остальные тесты не тронуты.
   depends on: none

2. **Client-тесты до кода.**
   - `.../BlastRadiusCard/_components/BlastGraph/helpers.test.ts` (new):
     - `buildBlastGraph(blast)` даёт колонки `changed`, `callers`, `endpoints`, `crons`;
     - викликач с тем же `file:line` под двумя символами — один узел с двумя рёбрами;
     - id узлов: `sym:`, `caller:<file>:<line>`, `ep:`, `cron:`;
     - рёбра: символ → викликач, символ → ендпоінт, символ → крон;
     - `layoutGraph` даёт детерминированные `x` и `y` (колонка × `COLUMN_GAP`, индекс × `ROW_HEIGHT`), высота = максимум колонки × `ROW_HEIGHT`;
     - `activePath(graph, id)` (правило в шаге 9) для символа, викликача и ендпоінта; `null` даёт пустое множество;
     - пустой `downstream` даёт пустые колонки.
   - `.../BlastGraph/BlastGraph.test.tsx` (new):
     - 4 заголовка колонок из `blast.graph.column.*`;
     - текст узлов выводится как текст; у викликача видны имя (M2) и `file:line`, ссылка на `/blob/<sha>/…#L<line>` с `rel` `noopener`;
     - `mouseEnter` на символе → его викликачі и ендпоінти `data-active="true"`, чужой символ `data-active="false"`;
     - `focus` даёт то же; `mouseLeave` снимает подсветку;
     - пустой `downstream` → `graph.empty`.
   - `.../BlastRadiusCard/BlastRadiusCard.test.tsx` (existing, дописать):
     - кнопки `view.tree` и `view.graph` с `aria-pressed`, по умолчанию Tree;
     - клик по Graph → `role="img"` с `aria-label` `graph.ariaLabel`, и `GET /pulls/p1/blast` отправлен ровно 1 раз;
     - кнопка `view.fullscreen` → `role="dialog"` с графом; X и Escape закрывают;
     - M2: имя викликача рядом с `file:line` в дереве;
     - в существующих тестах при необходимости добавить в `mockApi` маршрут `GET /pulls/p1/history` → `{history:[]}`. Без него `mockApi` отвечает 404, и секция Prior PRs показывает «unavailable».
   - `.../BlastRadiusCard/_components/PriorPrs/PriorPrs.test.tsx` (new):
     - секция свёрнута, в шапке `prior.title` и счётчик 2; разворот через `aria-expanded`;
     - ссылка `#3 …` на `https://github.com/o/r/pull/3`, `target="_blank"`, `rel` `noopener`; видны автор, дата и общие файлы;
     - пустой список → `prior.empty`;
     - ответ 400 `github_unavailable` → `prior.noToken`;
     - ответ 502 → `prior.unavailable` и Retry, который делает повторный GET;
     - заголовки PR выводятся как текст.
   - `client/src/lib/hooks/blast.test.tsx` (existing, дописать): `usePrPriorPulls` при `prUpdatedAt=0` не отправляет запрос, при `>0` отправляет один `GET /pulls/p1/history`.
   Ожидаемые падения: модули не найдены (`./helpers`, `./BlastGraph`, `./PriorPrs`), `usePrPriorPulls is not a function`, кнопок `view.*` нет.
   owner: test-writer
   files: перечисленные выше. Папка: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/`.
   skills: react-testing-library (`fireEvent`, user-event не установлен), frontend-architecture
   insights: `client/insights.md` — «`Modal` listens for keys on `document`», «`src/test/render.tsx` lists message namespaces explicitly»
   covers: AC-C1–AC-C6, AC-C11
   verify: `cd client && pnpm test src/lib/hooks/blast.test.tsx 'src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab'` → падают новые тесты по указанным причинам, прежние тесты B зелёные.
   depends on: none

3. **Порт GitHub, адаптер и мок.**
   - В обеих копиях `vendor/shared/adapters.ts` добавить `FilePullHistory` и `listPullsTouchingFiles` с JSDoc: «read-only; merged and unmerged PRs associated with the last `perFile` commits touching each path on `ref`».
   - `server/src/adapters/github/path-history-query.ts` (new, без импортов):
     - `buildPathHistoryQuery(paths, perFile) → { query, variables }`: переменные `$owner`, `$name`, `$ref`, `$n` и `$p0…$pN`, алиасы `fN`, `associatedPullRequests(first: 3)`;
     - `parsePathHistory(data, paths): FilePullHistory[]`.
   - `octokit.ts`: метод `listPullsTouchingFiles`. При пустом `paths` возвращает `[]`. Иначе вызывает `withRetry(() => withTimeout(this.octokit.graphql(query, { owner, name, ref: 'refs/heads/' + ref, n: perFile, ...pathVars }), TIMEOUT))` и передаёт результат в `parsePathHistory`.
   - `mocks.ts`:
     - `MockGitHubOptions.history?: Record<string, FilePullHistory['pulls']>`;
     - вариант `{ method: 'listPullsTouchingFiles'; repo; ref; paths }` в `MockGitHubRead`;
     - метод пишет в `reads` и отдаёт `history[path] ?? []`;
     - импортов из файлов с npm-зависимостями нет.
   files: `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts` (existing); `server/src/adapters/github/path-history-query.ts` (new)
   skills: typescript-expert не нужен; onion-architecture (adapters)
   insights: `server/insights.md` — «`adapters/mocks.ts` must not import npm-dependent server files»; `client/insights.md` — «`vendor/shared` has drifted from the server copy»
   covers: AC-C9
   verify: `cd server && pnpm typecheck` → exit 0; `DATABASE_URL=…:1 pnpm exec vitest run test/github-path-history-query.test.ts` → зелёный; `cd client && pnpm typecheck` → exit 0; `cd reviewer-core && npm run typecheck` → exit 0.
   depends on: 1

4. **Domain.** Файл `modules/blast/domain/prior-pulls.ts` содержит:
   - константы `MAX_HISTORY_FILES = 20`, `COMMITS_PER_FILE = 10`, `MAX_PRIOR_PRS = 10`;
   - собственные типы `FileHistory` и `PriorPull { number, title, author, mergedAt, filesOverlap }`;
   - `selectHistoryPaths(files)`: сортировка и срез;
   - `mergePriorPulls(histories, { currentNumber })` по правилам шага 1.
   files: `server/src/modules/blast/domain/prior-pulls.ts` (new)
   skills: onion-architecture
   insights: none
   covers: AC-C7
   verify: `cd server && DATABASE_URL=…:1 pnpm exec vitest run test/prior-pulls-domain.test.ts` → зелёный.
   depends on: 1

5. **Application.**
   - `application/ports.ts`:
     - `PullHistoryContextReader.load(workspaceId, prId): Promise<{ repoId; owner; name; number; base; files: string[] } | null>`;
     - `PriorPullsSource.list(repo: { owner; name }, ref: string, paths: string[], perFile: number): Promise<FileHistory[]>`.
   - `application/get-pr-prior-pulls.ts`, класс `GetPrPriorPulls({ pulls, source, logger })`:
     - `load` → при отсутствии `NotFoundError('Pull request not found')`;
     - `selectHistoryPaths`, при пустом списке `[]`;
     - один вызов `source.list`;
     - `mergePriorPulls`;
     - один `logger.info`.
   files: `server/src/modules/blast/application/ports.ts` (existing), `server/src/modules/blast/application/get-pr-prior-pulls.ts` (new)
   skills: onion-architecture
   insights: none
   covers: AC-C7, AC-C8
   verify: `cd server && DATABASE_URL=…:1 pnpm exec vitest run test/prior-pulls-use-case.test.ts` → зелёный.
   depends on: 4

6. **Infrastructure.**
   - `drizzle-pull-history-context.reader.ts`: `pull_requests` по `(workspaceId, id)` inner join `repos` по `repos.id = pr.repoId AND repos.workspaceId = workspaceId`; пути `pr_files` по алфавиту. Образец — `drizzle-pull-changed-files.reader.ts`.
   - `github-prior-pulls.source.ts`: `GithubPriorPullsSource(github: () => Promise<GitHubClient>)`. Ошибки разбираются по форме, как в `github-linked-source.fetcher.ts:15`:
     - `ConfigError` при получении клиента → `new AppError('github_unavailable', 'Connect a GitHub token to read prior PRs.')`;
     - любая другая ошибка → `new ExternalServiceError('GitHub PR history is unavailable')` без `details` и без текста исходной ошибки;
     - маппинг `FilePullHistory` → `FileHistory`.
   files: `server/src/modules/blast/infrastructure/drizzle-pull-history-context.reader.ts`, `server/src/modules/blast/infrastructure/github-prior-pulls.source.ts` (new)
   skills: onion-architecture, drizzle-orm-patterns
   insights: `server/insights.md` — «a review of a PR whose base is not in the clone has an empty diff until the PR page was opened»
   covers: AC-C8, AC-C9
   verify: `cd server && DATABASE_URL=…:1 pnpm exec vitest run test/prior-pulls-source.test.ts` → зелёный; `pnpm typecheck` → exit 0.
   depends on: 3, 5

7. **HTTP, `index.ts`, `composition.ts`.**
   - `http/dto.ts`: `toPrHistoryDto(list): PrHistory` (`import type`), поля `pr_number, title, merged_at, author, files_overlap, notes: ''`.
   - `http/routes.ts`: `app.get('/pulls/:id/history', { schema: { params: IdParams, response: { 200: PrHistory } } }, …)` → `getContext` → один `getPrPriorPulls.execute` → DTO. `BlastUseCases` получает `getPrPriorPulls`.
   - `index.ts`: `deps.github: () => Promise<GitHubClient>`, сборка `GetPrPriorPulls`.
   - `composition.ts:77`: добавить `github: () => container.github()`.
   files: `server/src/modules/blast/http/dto.ts`, `server/src/modules/blast/http/routes.ts`, `server/src/modules/blast/index.ts`, `server/src/composition.ts` (existing)
   skills: onion-architecture, fastify-best-practices, zod
   insights: `server/insights.md` — «a route plugin with a second parameter is not a `FastifyPluginAsync`», «a zod response schema drops unknown fields and 500s on a type mismatch»
   covers: AC-C7, AC-C8, AC-C10
   verify: `cd server && pnpm exec vitest run test/prior-pulls.it.test.ts test/blast.it.test.ts` (Docker) → зелёные.
   depends on: 6

8. **Проверки server целиком** (как шаг 9 плана A).
   - `cd server && pnpm typecheck` → exit 0.
   - `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'` → всё зелёное, число записать.
   - `pnpm exec vitest run .it.test` (testcontainers, том `devdigest_pgdata` не трогается) → зелёные.
   - `pnpm arch:check` → exit 0.
   - Из корня `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base 05680e9` → нет новых error.
   - `cd reviewer-core && npm run typecheck && npm test` → exit 0.
   files: нет
   insights: `server/insights.md` — «`pnpm typecheck` does not type-check `server/test/**`»; корневой — «`check-layers.mjs` exits 1 both for violations and for a crash»
   covers: AC-C10, AC-C12
   depends on: 7

9. **Client: строки, хук, граф.**
   - `messages/en/blast.json`, существующие ключи не трогать. Добавить:
     - `view.label` «View»;
     - `view.fullscreen` «Full screen»;
     - `graph.title` «Blast radius graph»;
     - `graph.column.{changed,callers,endpoints,crons}` «Changed», «Callers», «Endpoints», «Crons»;
     - `prior.title` «Prior PRs touching these files»;
     - `prior.loading`;
     - `prior.empty` «No merged PRs touched these files.»;
     - `prior.noToken` «Connect a GitHub token in Settings to see prior PRs.»;
     - `prior.unavailable` «Could not read PR history from GitHub.»;
     - `prior.retry`;
     - `prior.meta` «{author} · merged {date}»;
     - `prior.overlap` «{count, plural, one {# file} other {# files}} in common».
   - `lib/hooks/blast.ts`: `blastKeys.history(prId)` и `usePrPriorPulls(prId, prUpdatedAt)` через `api.get<PrHistory>` с `enabled: prId != null && prUpdatedAt > 0`, `retry: false`, `staleTime: 5 * 60_000`, `refetchOnWindowFocus: false`, `meta: { silent: true }`.
   - `_components/BlastGraph/`:
     - `constants.ts`: `COLUMN_GAP`, `NODE_WIDTH`, `ROW_HEIGHT`, `COLUMNS` с `as const`;
     - `helpers.ts`: `buildBlastGraph`, `layoutGraph`, `activePath`. Правило подсветки:
       - символ → он сам, его викликачі, ендпоінти и крони;
       - викликач → он сам, его символы, ендпоінти и крони этих символов;
       - ендпоінт или крон → он сам, символы, у которых он есть, и викликачі этих символов;
       - ребро активно, если активны оба конца;
     - `BlastGraph.tsx` (`'use client'`): SVG (`role="img"`, `aria-label`), заголовки колонок, узлы как `<g tabIndex={0} data-active>` с `<title>` полного текста, викликач внутри `<a href={callerHref} target="_blank" rel="noopener noreferrer">`, рёбра — кубические `path`. Состояние `active` через `useState`, подсветка вычисляется на лету без effect;
     - `styles.ts`; `index.ts` с именованным реэкспортом.
   files: `client/messages/en/blast.json`, `client/src/lib/hooks/blast.ts` (existing); `.../BlastRadiusCard/_components/BlastGraph/{BlastGraph.tsx,helpers.ts,constants.ts,styles.ts,index.ts}` (new)
   skills: frontend-architecture, react-best-practices, next-best-practices (`'use client'`)
   insights: `client/insights.md` — «Module not found './contracts/findings.js'», «mixing `border` shorthand with `borderColor`», «`react-best-practices` skill contradicts client conventions in places»
   covers: AC-C2, AC-C3, AC-C5, AC-C6
   verify: `cd client && pnpm test src/lib/hooks/blast.test.tsx '.../BlastRadiusCard/_components/BlastGraph'` → зелёные.
   depends on: 2

10. **Client: Prior PRs, разбиение карточки, переключатель и модалка.**
    - `_components/PriorPrs/PriorPrs.tsx` и `styles.ts`, `index.ts`:
      - пропсы `prId`, `prUpdatedAt`, `repoFullName`;
      - шапка-кнопка с `aria-expanded` (по умолчанию закрыта) и `Badge` со счётчиком, когда данные есть;
      - в развёрнутом виде: загрузка, `prior.empty`, при ошибке `ApiError.code === 'github_unavailable'` → `prior.noToken`, иначе `prior.unavailable` и Retry (`refetch`);
      - список: ссылка `githubPrUrl` (без `repoFullName` — текст), `prior.meta` с `formatDay(merged_at)`, `prior.overlap` и пути моноширинным текстом;
      - для ошибки не использовать `role="alert"`, чтобы не путать её с ошибкой самого blast.
    - `_components/BlastTree/BlastTree.tsx`: перенести из карточки без изменения поведения `SymbolGroup`, `ChipGroup` и состояние сворачивания. Карточка сейчас 247 строк, лимит skill — 200.
    - `BlastRadiusCard.tsx`:
      - `view: 'tree' | 'graph'` через `useState`;
      - `role="group"` с `aria-label` `view.label`, две `Button` с `aria-pressed` (иконки `Menu` и `Workflow`);
      - при Graph — `<BlastGraph>` и кнопка `view.fullscreen`, которая ставит `fullscreen: true` → `<Modal width={1200} title={t('graph.title')} onClose>` с `<BlastGraph>`;
      - `<PriorPrs>` внизу `Card`, независимо от состояния blast;
      - статы, позначка degraded и Re-index остаются на месте.
    - `styles.ts`: стиль переключателя.
    files: `.../BlastRadiusCard/{BlastRadiusCard.tsx,styles.ts}` (existing); `.../BlastRadiusCard/_components/{BlastTree,PriorPrs}/*` (new)
    skills: frontend-architecture, react-best-practices, react-testing-library
    insights: `client/insights.md` — «`Modal` listens for keys on `document`»
    covers: AC-C1, AC-C4, AC-C6, AC-C11
    verify: `cd client && pnpm test 'src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab'` → все зелёные.
    depends on: 9

11. **Проверки client целиком** (как шаг 12 плана A): `cd client && pnpm typecheck` → exit 0; `pnpm test` → всё зелёное, включая `src/lib/architecture.test.ts` и `src/lib/shared-imports.test.ts`, число записать. `next build` не запускать.
    files: нет
    insights: `client/insights.md` — «`next build` in client/ clobbers a running `next dev`»
    covers: AC-C12
    depends on: 10

12. **Совместимость MCP** (как шаг 13 плана A, кода нет): `cd mcp-server && npm run typecheck && npm run build && npm test` → exit 0, число тестов совпадает с B; `git diff --stat 05680e9 -- mcp-server` → пусто.
    files: нет
    covers: AC-C10
    depends on: 8

13. **Живая проверка** (только чтение; GitHub читается токеном пользователя; API :3001 перезапускается через `tsx watch`).
    - `curl -s http://localhost:3001/pulls/<prId>/history` на PR `mshcherb/dev-digest` из шага 14 плана A → форма `PrHistory`, сохранить в `docs/homework/hw4/evidence/2/history-curl.json`.
    - `curl …/pulls/<prId>/blast` → тело совпадает с ответом до C, кроме порядка.
    - В логе одна строка `blast: prior PRs read from GitHub`.
    - Скриншоты Tree, Graph, модалки и Prior PRs во встроенном браузере делает оркестратор.
    files: только `evidence/2/*`
    insights: `server/insights.md` — «PR list syncs on GET»
    covers: AC-C2, AC-C4, AC-C7, AC-C11
    verify: код 200, форма валидна, строка в логе.
    depends on: 8, 11, 12

14. **Документация.** Документации A/B нет: grep `pulls/:id/blast` по `*.md` находит только MCP и план. Поэтому дописываются A, B и C вместе.
    - `server/README.md`: в карту API добавить `GET /pulls/:id/blast` и `GET /pulls/:id/history`.
    - `server/docs/blast-radius.md` (new): поток blast; Prior PRs — один GraphQL-запрос, лимиты из `domain/prior-pulls.ts`, ошибки 400/502, почему не БД и не клон.
    - `server/specs/blast-radius.md` и `client/specs/blast-radius.md` (new): AC A/B/C и что отложено.
    - `client/README.md`: Overview использует `/pulls/:id/blast` и `/pulls/:id/history`.
    - `client/docs/pr-page-data-flow.md`: хуки `usePrBlastRadius`, `usePrPriorPulls` и момент включения.
    - `client/docs/i18n-and-severity.md:30`: `blast` теперь используется.
    - `TESTING.md`: наборы `blast*` и `prior-pulls*`.
    - `server/src/modules/repo-intel/README.md`: строка `getBlastRadius` (лимит на символ, `BFS_DEPTH`, `degraded` и `reason`), если её не обновили в A.
    owner: doc-writer
    files: перечисленные. `CLAUDE.md` и `insights.md` не трогать.
    insights: корневой — «test-writer and doc-writer cannot write into a new package» (MCP-доки не трогаются)
    covers: AC-C7, AC-C11
    verify: каждый упомянутый путь и роут существует (Grep); команды совпадают с `package.json`.
    depends on: 13

### Test plan
- **Существующие наборы:**
  - server unit (`DATABASE_URL=…:1`) и integration (`.it.test`, Docker и testcontainers), в том числе `blast.it.test.ts` и `contracts.test.ts`;
  - client `pnpm test`, включая `architecture.test.ts`, `shared-imports.test.ts` и 12 тестов B в `BlastRadiusCard.test.tsx`;
  - `mcp-server` `npm test`;
  - `reviewer-core` typecheck и test, потому что изменилась `server/src/vendor/shared/adapters.ts`.
- **Новые тесты и зачем:**
  - `prior-pulls-domain`: правила слияния и сортировки (п.20);
  - `prior-pulls-use-case`: 404, один вызов источника, лог, пустые файлы;
  - `github-path-history-query`: защита от инъекции через путь и разбор ответа без сети;
  - `prior-pulls-source`: перевод ошибок GitHub в коды без утечки текста;
  - `prior-pulls.it`: роут на реальном Postgres, `PrHistory.parse`, workspace, 404/422/400, blast не вызывает GitHub. Нужен Docker;
  - client: `BlastGraph/helpers` (раскладка и правило подсветки), `BlastGraph` (hover и focus), `BlastRadiusCard` (переключатель, модалка, M2), `PriorPrs` (состояния), хук.
- Сети в тестах нет: GitHub подменяют `MockGitHubClient` или фейк порта, `fetch` подменяет `mockApi`.

### Risks, assumptions, open questions
- **Вопросы пользователю.** Ответ по умолчанию не блокирует старт.
  1. Источник Prior PRs: GraphQL (по умолчанию), REST N+1 или локальная БД. Сравнение в Scope.
  2. Рёбра графа к ендпоінтам и кронам идут от символа, а не от викликача. Контракт даёт ендпоінти только на группу, и связь викликач → ендпоінт была бы ложной. Если нужны рёбра от викликача, придётся добавить в `BlastCaller` поля `endpoints` и `crons` (optional, обе копии, MCP-схема их срежет) — это расширение контракта. По умолчанию нет.
  3. Prior PRs грузятся сразу при открытии страницы, чтобы был счётчик в свёрнутой шапке: один GraphQL-запрос на просмотр, при `staleTime` 5 мин. Альтернатива — запрос только при разворачивании, без счётчика. По умолчанию сразу.
- **Права токена (допущение).** GraphQL `associatedPullRequests` требует у fine-grained PAT права чтения Pull requests и Contents. Если права нет, роут отдаёт 502, а UI показывает `prior.unavailable`. Живая проверка в шаге 13 это покажет. Тесты от этого не зависят.
- **История ветки `base`.** Коммиты считаются с `refs/heads/<base>`. Если base удалена, `ref: null` даёт пустой список. Squash и merge находятся через `associatedPullRequests`. Rebase-merge может не дать связи с PR — тогда PR не будет показан.
- **Лимит GraphQL по узлам**: 20 файлов × 10 коммитов × 3 PR = 600 узлов, это намного ниже лимита GitHub. Не измерено.
- **Разбиение `BlastRadiusCard`** переносит код в `BlastTree`. Тесты B должны остаться зелёными без правок, кроме маршрута `history` в `mockApi`.
- **Граф с большим числом узлов** (до 20 викликачів на символ) растёт по высоте. Модалка прокручивается, сжатия нет.
- **Иконки**: `Maximize` нет, у кнопки full screen остаётся текст. `vendor/ui/icons.tsx` не меняется.
- **Документация A/B не написана** (шаг 15 плана A не выполнен). Шаг 14 закрывает её вместе с C. Если её пишут отдельно, шаг 14 сокращается до C.
- **Кандидаты в insights** (записывает оркестратор через `engineering-insights`):
  - server: «`GitHubClient` has no per-file history; GraphQL `history(path:)` + `associatedPullRequests` gives it in one call; pass paths as variables»;
  - server: «`pull_requests` has no `merged_at`; local data cannot answer "prior merged PRs"»;
  - client: «`mockApi` answers 404 for unlisted routes: a new query inside an existing card changes old tests' DOM».

### For reviewers
- **architecture:**
  - новый код в кольцах `modules/blast`, `domain/prior-pulls.ts` без shared и zod;
  - порты со своими типами и `workspaceId`;
  - один use case на handler, `response: PrHistory`;
  - перевод ошибок GitHub в `infrastructure/` существующими кодами;
  - `GitHubClient` изменён в обеих копиях `adapters.ts`;
  - `mocks.ts` без npm-зависимостей;
  - `/blast` не зависит от GitHub;
  - client: подкомпоненты в `BlastRadiusCard/_components/`, правила графа в `helpers.ts` с тестами, хук в `lib/hooks/blast.ts`, `Modal` из `@devdigest/ui`, без новых пакетов.
- **security:**
  - роут ограничен `workspaceId`: join `repos` тоже по `workspaceId`;
  - GraphQL только `query`, пути, ветка и имена только переменными;
  - текст ошибок GitHub и токен не попадают в ответ и лог; в логе только счётчики и id;
  - заголовки, авторы и пути из GitHub выводятся как текст;
  - ссылки собираются через `githubPrUrl` и `githubBlobUrl` с `rel="noopener noreferrer"`;
  - на GitHub ничего не пишется;
  - внешние вызовы ограничены `TIMEOUT` и `withRetry` (без повторов на 403).
### Решения оркестратора по вопросам (2026-12-06)
Пользователь утвердил весь объём C («Можем реализовать все пункты…»). По трём вопросам приняты варианты планера по умолчанию: (1) GraphQL; (2) рёбра графа к ендпоінтам/кронам от символа, контракт не расширяется; (3) Prior PRs грузятся сразу (staleTime 5 мин). Пользователь может переиграть до коммита C.
