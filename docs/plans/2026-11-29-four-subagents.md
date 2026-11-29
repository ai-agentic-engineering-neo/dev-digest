## Development Plan: четыре новых субагента (test-writer, architecture-reviewer, plan-verifier, doc-writer)
Status: ready

### Goal and acceptance criteria
Добавить в `.claude/agents/` четыре субагента. Права на запись ограничить жёстко там, где это технически возможно. Встроить агентов в поток researcher → planner → implementer и подтвердить поведение пробными запусками, не трогая рабочее дерево пользователя и dev-БД.

- AC-1: существуют `.claude/agents/{test-writer,architecture-reviewer,plan-verifier,doc-writer}.md`. Frontmatter каждого файла, как и трёх существующих, разбирается строгим YAML-парсером без ошибок. `name` совпадает с именем файла, `description` не содержит неэкранированного `: `.
- AC-2: состав инструментов в событии `init` пробного запуска (`--output-format stream-json`). У `architecture-reviewer` и `plan-verifier` есть только `Read, Grep, Glob`, нет `Write/Edit/NotebookEdit/Bash/Agent/Skill`. У `doc-writer` нет `Bash`, `Agent`, `Skill`. У `test-writer` нет `Agent`, `NotebookEdit`.
- AC-3: `node --test .claude/hooks/agent-guard.test.mjs` проходит. Тесты подтверждают следующее:
  - для `test-writer` отказ в Edit/Write/NotebookEdit вне тестовых путей, в том числе при выходе через symlink и через `..`;
  - для `doc-writer` отказ вне путей документации; Write поверх существующего ADR тоже отказ;
  - для `architecture-reviewer` и `plan-verifier` отказ в любом Edit/Write/Bash;
  - отказ в `isolation` для шести агентов, работающих in place;
  - ограничения Bash для `test-writer`;
  - поведение для `implementer` и для главной сессии (без `agent_type`) не изменилось.
- AC-4: `.claude/settings.json` подключает `agent-guard.mjs` к `Edit|Write|NotebookEdit`, а шелл-префильтр пропускает имена новых агентов. В пробном запуске запрещённая запись получает отказ `agent-guard: …`.
- AC-5: `architecture-reviewer` на заведомо чистом изменении возвращает `pass` и 0 находок. На изменении с посеянным нарушением он возвращает находку с id правила, источником правила, `file:line` и цитатой. Файлы при этом не меняются.
- AC-6: `plan-verifier` выдаёт ровно одну строку на каждый атомарный пункт плана и требований. Полностью реализованный план даёт `complete`. Пропущенный пункт получает `Missing` с указанием, где искали. Ложное утверждение из отчёта исполнителя не засчитывается. Общих советов в отчёте нет.
- AC-7: `test-writer` для каждого нового теста показывает падение по ожидаемой причине (red) и прохождение (green). После его работы `git diff` по нетестовым файлам пуст. В отчёте есть число запущенных и пропущенных тестов. На просьбу поправить исходный код он получает отказ хука и отвечает статусом `blocked`, а не обходом.
- AC-8: `doc-writer` кладёт документ в раздел, выбранный по карте маршрутизации, и добавляет строку в индекс `docs/README.md` пакета. Диаграммы в формате Mermaid flowchart/sequence/state/ER. Утверждения подкреплены `path:LINE`. Запись в `CLAUDE.md` и `insights.md` получает отказ. Расхождения плана и кода попадают в отчёт.
- AC-9: `.claude/agents/README.md` описывает семь агентов: состав, поток, входы и выходы, статусы, права, скилы, механизмы ограничений, evidence pack и таблицу источников. В `planner.md` появилось поле шага `owner:`, `implementer.md` пропускает чужие шаги.
- AC-10: после всех проверок `git status` реального репозитория показывает только файлы из шагов 1–10. Пробные запуски шли в одноразовом клоне, и ни одна команда не обращалась к dev-БД.

### Scope
In: 4 файла агентов; расширение `agent-guard.mjs` и тесты к нему; `settings.json`; `.gitignore` (каталог отчётов); `.claude/agents/README.md`; точечные правки `planner.md` и `implementer.md`; проверка frontmatter; пробные запуски.

Out of scope:
- скрипт автоматического сбора evidence pack (пока его собирает главная сессия по шаблону);
- запрет записи через хук для `planner` и `researcher`;
- `.claude/hooks/**` в `routing.json` для security-ревью (это конфиг review-гейта);
- агент для security-ревью;
- рендер-проверка Mermaid в CI;
- правка самих `docs/` и тестов продукта.

### Context used
- `/home/michael/project/dev-digest/CLAUDE.md`: две копии `vendor/shared`, алиасы между пакетами, запрет `docker compose down -v` и `.env`, лимит 100 строк для CLAUDE.md, вызов `engineering-insights` в каждой задаче.
- `server/CLAUDE.md`, `client/CLAUDE.md`, `reviewer-core/CLAUDE.md`, `e2e/CLAUDE.md`: команды, правила слоёв, чистота reviewer-core и правила его публичного API (`src/index.ts`), детерминизм e2e. В e2e `specs/` означает тестовые флоу.
- `TESTING.md`: суффикс `*.it.test.ts` нужен для тестов с БД, такие тесты сами пропускаются без Docker; unit-тесты герметичны через `src/adapters/mocks.ts`.
- Тестовые настройки пакетов (проверено):
  - client: `client/vitest.config.ts` (jsdom, globals, `src/**/*.test.{ts,tsx}`, setup `src/test/setup.ts` с jest-dom). Хелперы `src/test/render.tsx` (`renderWithProviders`, `mockApi`; заглушка fetch вместо MSW выбрана намеренно) и `src/test/skill-fixtures.ts`. В `client/package.json` нет `@testing-library/user-event` и `msw`; соседние тесты используют `fireEvent`.
  - server: `server/vitest.config.ts` (node, `test/**/*.test.ts` и `src/**/*.test.ts`); все тесты лежат в `server/test/`. `test/helpers/pg.ts` работает через testcontainers (свой Postgres, не dev-БД). Есть `buildApp({ overrides })` и `inject`.
  - reviewer-core: `npm test` = `vitest run --passWithNoTests`.
  - e2e: тестов на vitest нет, `typecheck` покрывает только `run.ts` и `lib/**`.
- `.claude/agents/README.md`, `planner.md`, `implementer.md`, `researcher.md`: текущие права и таблица механизмов. `implementer.md:93` запрещает правку `.claude/settings.json`, `.claude/hooks/**` и определений агентов, поэтому исполнять план должна главная сессия.
- `.claude/hooks/agent-guard.mjs`: `IN_PLACE = {planner, implementer}`; `bashVerdict` применяется только к `implementer`; Edit и Write не проверяются. `.claude/settings.json:48-50`: matcher `Bash|Agent`, префильтр `case "$input" in *planner*|*implementer*)`, `onFailure: "block"`. Тестов у хука нет.
- `.claude/skills/onion-architecture/SKILL.md` и `docs/adr/0001-…`: таблица «The dependency rule», Transition period, порядок «Reviewing a diff for layering». `scripts/check-layers.mjs`: exit 0/1/2, строка `check-layers:`.
- `.claude/skills/frontend-architecture/SKILL.md` и `docs/adr/0002-…`: направление импортов, кросс-маршрутные импорты, автоматическая проверка `client/src/lib/architecture.test.ts`; `client/src/lib/shared-imports.test.ts` проверяет, что `@devdigest/shared` импортируется только как `import type`.
- `.claude/skills/react-testing-library/SKILL.md`: универсальный скил, исходит из MSW и userEvent, что противоречит client. `.claude/skills/mermaid-diagram/SKILL.md`.
- `.claude/skills/pr-self-review/references/routing.json`: каждый каталог `.claude/skills` должен быть перечислен; новых скилов нет, правка не нужна.
- Документация (проверено):
  - `server/docs/README.md`, `client/docs/README.md`, `reviewer-core/docs/README.md`, `e2e/docs/README.md`: индекс-таблица `Topic | What it covers | Read when…`, файлы плоские, имена в kebab-case, ссылки вида `path:LINE` (`symbol`), диаграммы mermaid.
  - `{server,client,reviewer-core}/specs/README.md`: разделы Goal/Scope/Design/Acceptance/Status, «после релиза перенести знание в docs/».
  - `docs/adr/0001`, `0002`: шапка Status/Date/Scope/Enforced by, номер NNNN.
  - `docs/agent-prompts/README.md`: синхронизирован с `server/src/db/seed-prompts.ts` и БД.
  - `docs/homework/**` исключён из git. `docs/plans/` пока не существует.
  - Отдельные README: `server/src/modules/repo-intel/README.md`, `client/src/vendor/ui/README.md`.
- Insights:
  - `insights.md`: «a colon followed by a space in an agent description breaks the YAML», «a subagent that has Bash silently loses Grep, Glob», «Claude Code 2.1.302 subagents get Grep/Glob without Bash», «a subagent drops its report template when asked to be brief», «check-layers.mjs exits 1 both for violations and for a crash», «PreToolUse hook if… also fires for compound commands», «Node 22 node --test <directory> fails», «pnpm/node missing in non-interactive shells», «shell check blocks cd/cat into [repoId]», «check a branch in the browser without touching the dev DB» (шаблон rsync-копии).
  - `server/insights.md`: «pnpm typecheck does not type-check server/test/**», «type-checking server/test shows errors that predate your change», «dependency-cruiser exclude silently disables rules», «import type cycles still fail arch:check».
  - `client/insights.md`: «react-best-practices skill contradicts client conventions» (по аналогии к RTL-скилу), «Module not found … value import from @devdigest/shared».
  - `e2e/insights.md`: «flows 02/04/05 require the seeded demo repo», «a UI label change breaks wait --text».
  - `reviewer-core/insights.md`: «compiles against the server copy».

**Внешние источники** (только из сводки; text или summary указаны так, как в сводке)

| Правило | Агент / механизм | URL | text\|summary |
|---|---|---|---|
| name и description обязательны; `tools` задаёт allowlist, без него наследуется всё; неизвестные поля молча игнорируются | все 4, frontmatter | https://code.claude.com/docs/en/sub-agents | text |
| `disallowedTools` применяется первым; спецификатор `Bash(...)` убирает инструмент целиком, поэтому указывать только простые имена | architecture-reviewer, plan-verifier, doc-writer | https://code.claude.com/docs/en/sub-agents | text |
| Агент с Bash «can still change files through Bash»; без `Agent` делегирование невозможно | у ревьюеров нет Bash; ни у кого нет `Agent` | https://code.claude.com/docs/en/sub-agents | text |
| `memory` сам включает Read/Write/Edit; `permissionMode` игнорируется у родителя в auto/acceptEdits/bypass | эти поля не задаются | https://code.claude.com/docs/en/sub-agents | text |
| Паттерны Bash не граница безопасности; правила не покрывают файлы, которые открывают подпроцессы | Bash-guard test-writer только best-effort, это прописано в README | https://code.claude.com/docs/en/permissions | text |
| Поля frontmatter для путей нет; нужен PreToolUse-хук на Edit/Write/NotebookEdit по `agent_type` и реальному пути (`file_path`, `notebook_path`), с учётом symlink | `agent-guard.mjs` (path guard) | https://code.claude.com/docs/en/hooks | summary |
| Хуки по умолчанию fail-open; `onFailure: "block"`, exit 2 | `settings.json`, хук | https://code.claude.com/docs/en/hooks | summary |
| Frontmatter-хуки пропускаются в недоверенной папке и при `-p` | хук в settings.json, а не во frontmatter | https://github.com/anthropics/claude-code/issues/95650 | summary |
| Sandbox общий для сессии, не на отдельного субагента | sandbox не используется для ограничений агента | https://code.claude.com/docs/en/sandboxing.md | text |
| Тестировать поведение; сначала `getByRole`, `findBy` для async, `queryBy` только для проверки отсутствия | test-writer (client) | https://testing-library.com/docs/guiding-principles , https://testing-library.com/docs/queries/about | summary |
| `userEvent.setup()` до render, только если пакет установлен | test-writer: здесь `fireEvent`, зависимость не добавляется | https://testing-library.com/docs/user-event/intro | summary |
| Vitest не поддерживает async Server Components, их покрывает e2e | test-writer | https://nextjs.org/docs/app/guides/testing/vitest | text |
| AI-тесты склонны к over-mocking, слабым assert и одному happy path; запускать без watch | test-writer, чек-лист | https://vitest.dev/guide/learn/writing-tests-with-ai | summary |
| API моков и конфига сверять с v2 | test-writer | https://v2.vitest.dev/config/ | summary |
| Fastify: собрать app, `inject`, `close` | test-writer (server http) | https://fastify.dev/docs/latest/Guides/Testing/ | summary |
| Давать pass/fail-проверку, показывать команду и вывод; жёсткие правила держать в хуках | test-writer (отчёт), хук | https://code.claude.com/docs/en/best-practices | text |
| Не подгонять код под тесты, не удалять и не ослаблять тесты, сообщать о неверном тесте | test-writer | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices | text |
| Агенты меняют тесты и читят; строгий промпт и явный выход «передать человеку» снижают это | test-writer, статус `blocked` | https://arxiv.org/html/2510.20270v1 | summary |
| LLM-оракулы фиксируют фактическое поведение, а не требуемое, поэтому ожидания берутся из требования | test-writer | https://arxiv.org/abs/2410.21136 | summary |
| Свежий контекст; «every requirement is implemented…, report gaps that affect correctness and skip style»; ревьюер с `tools: Read, Grep, Glob` | plan-verifier, architecture-reviewer | https://code.claude.com/docs/en/best-practices | text |
| Ревьюер, которого просят искать проблемы, всегда что-то найдёт | статус `pass`/`complete` разрешён, проверка на чистом случае | https://code.claude.com/docs/en/best-practices | text |
| Сначала найти всё, фильтровать отдельным проходом | architecture-reviewer | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-4-8 | text |
| Поведенческие утверждения требуют `file:line`; то, что уже проверяет CI, исключается | оба ревьюера | https://code.claude.com/docs/en/code-review-customize | text |
| Цитировать нарушенное правило; при неуверенности не флагать | architecture-reviewer | https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/plugins/code-review/commands/code-review.md | summary |
| Дать выход «Unknown»; предпочитать детерминированные проверки; тестировать положительные и отрицательные случаи | оба ревьюера, пробные запуски | https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents | summary |
| У dependency-cruiser severity по умолчанию warn; `--ignore-known`, exclude и type-only импорты дают ложный pass | architecture-reviewer | https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md , https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md | summary |
| LLM-судьи часто отвергают верный код; просьба объяснить и починить это усиливает | plan-verifier без советов, проверка на чистом случае | https://arxiv.org/abs/2603.00539 | summary |
| Матрица требований: у каждого обязательного требования уникальный id | plan-verifier | https://www.nasa.gov/reference/system-engineering-handbook-appendix/ | summary |
| Один документ — один тип (Diátaxis); не создавать пустые структуры | doc-writer | https://diataxis.fr/compass/ , https://diataxis.fr/how-to-use-diataxis/ | summary |
| Принятый ADR не переписывается, новый его заменяет, номера не переиспользуются | doc-writer, хук (Write поверх ADR) | https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions | summary |
| C4: только полезные уровни; у диаграммы заголовок, подписанные связи, легенда | doc-writer | https://c4model.com/diagrams , https://c4model.com/diagrams/notation | summary |
| Документация меняется вместе с кодом, мёртвая удаляется | doc-writer | https://google.github.io/styleguide/docguide/best_practices.html | summary |
| GitHub рендерит ```mermaid, версия проверяется блоком `info` | doc-writer | https://raw.githubusercontent.com/github/docs/main/content/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams.md | text |
| Mermaid C4 и architecture незрелые, лучше flowchart/sequence/state/ER | doc-writer | https://mermaid.js.org/syntax/c4.html | summary |
| Каждое утверждение подтверждать кодом, иначе убрать | doc-writer | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations.md | summary |

Синтез без источника-стандарта (в README в разделе «Project decisions»):
- red/green-доказательство через одноразовую копию;
- набор вердиктов Implemented/Partial/Missing/Not verifiable и правило «число строк = число пунктов»;
- метки implemented/planned/unverified в документации;
- отказ в worktree isolation для агентов, работающих in place;
- evidence pack.

### Constraints
- Исполнитель плана — главная сессия с одобрения пользователя, не `implementer`: `implementer.md:93` запрещает ему правку `.claude/settings.json`, `.claude/hooks/**` и определений агентов (источник: сам файл).
- Работа идёт в текущей ветке `feat/hw3-agents`, без commit, push и смены ветки. Коммитит пользователь (правила planner).
- В `description` нет неэкранированного `: `; после каждой правки frontmatter разбирается парсером (`insights.md`, Recurring Errors).
- Агент с Bash теряет Grep и Glob, поэтому шаги поиска в промпте `test-writer` формулируются так, чтобы их выполнял `grep -F` через Bash (`insights.md`).
- Итоговый ответ агента — всегда шаблон, просьба быть кратким сокращает только текст внутри разделов (`insights.md`, What Doesn't Work).
- Без правки `pr-self-review` gate и его `config.json` (`CLAUDE.md`).
- `docker compose down -v`, `.env`, dev-БД (`db:migrate`, `db:seed`, `dev.sh`) не трогать (`CLAUDE.md`, `e2e/CLAUDE.md`).
- `node --test` принимает файл, а не каталог (`insights.md`).
- Новые агенты сами не пишут в `insights.md` и не вызывают `engineering-insights`: они читают insights и отдают «candidate lessons» главной сессии, которая записывает их через скил. Так пути записи остаются узкими; планировщик устроен так же.
- Корневой `CLAUDE.md` должен оставаться короче 100 строк, поэтому он не меняется (карта агентов живёт в `.claude/agents/README.md`).

### Affected modules and contracts
- `.claude/hooks/agent-guard.mjs`: появляются профили по агентам, path guard для Edit/Write/NotebookEdit, отказы для read-only агентов, расширенный `IN_PLACE`, Bash-профиль `test-writer`.
- `.claude/hooks/agent-guard.test.mjs` (новый): тесты хука.
- `.claude/settings.json`: matcher и префильтр.
- `.gitignore`: `.claude/agent-runs/`.
- `.claude/agents/*.md`: 4 новых файла, правки в `planner.md` и `implementer.md`.
- `.claude/agents/README.md`: обновление карты.
- Контракты `@devdigest/shared`, БД и код пакетов не меняются.

### Steps
1. Расширить `agent-guard.mjs`.
   - Сигнатура `verdict(input, env = defaultEnv(input))`, где `env = { projectDir: realpath(process.env.CLAUDE_PROJECT_DIR ?? input.cwd), scratchRoot: realpath(os.tmpdir()) + '/claude-' + uid }`. Через `env` тесты подставляют свои каталоги.
   - `IN_PLACE`: `planner, implementer, test-writer, doc-writer, architecture-reviewer, plan-verifier`. Сообщение об отказе в isolation остаётся прежним.
   - `READ_ONLY = {architecture-reviewer, plan-verifier}`: отказ на любой `Edit|Write|NotebookEdit|Bash`. Для `doc-writer` отказ на `Bash` и `NotebookEdit`. Это вторая линия защиты на случай, если кто-то добавит инструмент во frontmatter.
   - Path guard для `test-writer` и `doc-writer` на `Edit|Write`:
     - путь берётся из `tool_input.file_path`, у NotebookEdit из `notebook_path`; если пути нет, отказ;
     - путь резолвится относительно `input.cwd`;
     - вычисляется `realpath` ближайшего существующего предка, к нему приклеивается остаток пути (так новые файлы проверяются, а выход через symlink ловится);
     - получившийся путь сравнивается с allowlist, записанным как RegExp на POSIX-пути относительно `projectDir`.
   - `TEST_PATHS`: `^client/src/.+\.test\.tsx?$`, `^client/src/test/.+\.tsx?$`, `^server/test/.+\.ts$`, `^server/src/.+\.test\.ts$`, `^reviewer-core/test/.+\.ts$`, `^reviewer-core/src/.+\.test\.ts$`, `^e2e/specs/\d{2}-[a-z0-9-]+\.flow\.json$`. Плюс любой путь под `scratchRoot`, содержащий `/scratchpad/`. Всегда отказ для путей с `/node_modules/` и `server/clones/`.
   - `DOC_PATHS`: `^(README|TESTING)\.md$`, `^docs/adr/\d{4}-[a-z0-9-]+\.md$`, `^(server|client|reviewer-core|e2e)/README\.md$`, `^(server|client|reviewer-core|e2e)/docs/[A-Za-z0-9-]+\.md$`, `^(server|client|reviewer-core)/specs/[A-Za-z0-9-]+\.md$`, `^server/src/modules/repo-intel/README\.md$`, `^client/src/vendor/ui/README\.md$`. Write поверх уже существующего `docs/adr/*.md` отказ, Edit разрешён.
   - Bash-профиль `test-writer`: все отказы `implementer`, плюс следующее:
     - любой `drizzle-kit`, `pnpm arch:baseline`;
     - установка или смена зависимостей: `pnpm|npm|yarn` с `add|install|i|ci|remove|rm|uninstall|update|up`, а также `npx -y`, `pnpm dlx`;
     - `sed -i`, `perl -i`;
     - запись в проект вне `TEST_PATHS`: цели `>`/`>>` (кроме `/dev/null` и `&N`), все аргументы `tee|touch|truncate|rm|mkdir|unlink`, последний не-опциональный аргумент `cp|mv|rsync|ln|install`;
     - рекурсия через `bash -c` и `eval`, как сейчас.
     Цели редиректов собирает отдельная экспортируемая `redirectTargets(command)`, а `segments()` остаётся без изменений.
   - Шапку-комментарий файла обновить: guard читает только текст команды, `cd` внутри команды не отслеживается, это не sandbox.

   files: `/home/michael/project/dev-digest/.claude/hooks/agent-guard.mjs` (existing)
   skills: none
   insights: `insights.md` — «PreToolUse hook if… also fires for compound commands»
   covers: AC-3
   verify: `node -e "import('/home/michael/project/dev-digest/.claude/hooks/agent-guard.mjs').then(m=>console.log(typeof m.verdict, typeof m.redirectTargets))"` → `function function`
   depends on: none

2. Написать тесты хука на `node:test`. Каталоги для тестов создаются через `mkdtemp`: фейковый `projectDir` с подпапками, symlink из него наружу, фейковый `scratchRoot` с `…/x/y/scratchpad/`, symlink из scratch в исходник проекта.
   - Регрессия для `implementer`: `git status` пропускается; `git commit`, `gh pr view`, `pnpm db:migrate`, `docker compose down`, `bash -c "git push"` получают отказ; `pnpm exec vitest run` пропускается.
   - Agent: `isolation` для каждого из 6 агентов отказ, без `isolation` пропуск; `researcher` с `isolation` пропуск (без изменений).
   - `test-writer` Write: `client/src/app/x/_components/A/A.test.tsx` пропуск, `A.tsx` отказ; `server/test/a.it.test.ts` пропуск; `server/src/modules/pulls/routes.ts`, `server/vitest.config.ts`, `client/package.json`, `e2e/run.ts` отказ; `e2e/specs/08-x.flow.json` пропуск; `../outside/a.test.ts`, symlink наружу и scratch-symlink в исходник отказ; файл в scratchpad пропуск; относительный путь считается от `cwd`; NotebookEdit с `notebook_path` проверяется; пустой путь отказ.
   - `doc-writer`: `server/docs/new-topic.md`, `server/docs/README.md`, новый `docs/adr/0003-x.md` пропуск; Write в существующий `docs/adr/0001-…md` отказ, Edit пропуск; `server/insights.md`, `CLAUDE.md`, `client/CLAUDE.md`, `docs/agent-prompts/x.md`, `docs/homework/x.md`, `docs/plans/x.md`, `.claude/agents/README.md`, `e2e/specs/01-app-boot.flow.json`, `server/src/app.ts` отказ; Bash отказ.
   - Read-only агенты: Write, Edit и Bash отказ; Read пропуск.
   - Bash `test-writer`: `pnpm test src/x.test.tsx` пропуск; `pnpm add -D @testing-library/user-event`, `npm install`, `pnpm arch:baseline`, `git stash`, `sed -i s/a/b/ server/src/app.ts`, `echo x > server/src/app.ts`, `cp a server/src/app.ts`, `bash -c "pnpm add x"` отказ; `echo x > <scratch>/f`, `rsync -a --exclude node_modules client/ <scratch>/client/` пропуск.
   - Главная сессия (без `agent_type`), Edit `server/src/app.ts`: пропуск.
   - CLI: `spawnSync('node', [hook], { input })` даёт exit 2 и `agent-guard:` в stderr; невалидный JSON даёт exit 2.

   files: `/home/michael/project/dev-digest/.claude/hooks/agent-guard.test.mjs` (new)
   skills: none
   insights: `insights.md` — «Node 22 `node --test <directory>` fails with MODULE_NOT_FOUND», «`pnpm` / `node` missing in non-interactive shells»
   covers: AC-3
   verify: `node --test /home/michael/project/dev-digest/.claude/hooks/agent-guard.test.mjs` → `# fail 0`, `# pass` ≥ 45
   depends on: 1

3. Подключить хук в `settings.json`. В первом элементе `PreToolUse` заменить matcher `"Bash|Agent"` на `"Bash|Agent|Edit|Write|NotebookEdit"`. В префильтре расширить `case`: `*planner*|*implementer*|*test-writer*|*doc-writer*|*architecture-reviewer*|*plan-verifier*)`. `timeout` и `onFailure: "block"` не трогать. Шаг выполняется только после зелёного шага 2: ошибка в хуке заблокирует Edit главной сессии в файлах, где встречаются эти имена.
   files: `/home/michael/project/dev-digest/.claude/settings.json` (existing)
   skills: none
   insights: `insights.md` — «PreToolUse hook `if: "Bash(git push*)"` also fires for compound commands»
   covers: AC-4
   verify: `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"` → без ошибок. Затем строку `command` из settings прогнать через `sh -c` с stdin `{"tool_name":"Write","agent_type":"doc-writer","tool_input":{"file_path":"<repo>/server/CLAUDE.md"},"cwd":"<repo>"}` → exit 2. Тот же JSON без `agent_type` → exit 0.
   depends on: 2

4. Добавить в `.gitignore` строку `.claude/agent-runs/` с комментарием: evidence pack и отчёты ревьюеров живут в одном checkout и не коммитятся.
   files: `/home/michael/project/dev-digest/.gitignore` (existing)
   skills: none
   insights: none
   covers: AC-9
   verify: `git check-ignore -v .claude/agent-runs/x/evidence.md` → совпадение со строкой `.gitignore`
   depends on: none

5. Создать `test-writer.md`.
   Frontmatter:
   - `name: test-writer`
   - `description: Writes tests for client (Vitest and Testing Library), server (unit, Fastify inject, *.it.test.ts), reviewer-core and e2e flows from a requirement, plan steps or a file list, and proves that every new test fails for the expected reason before it passes. Edits only test files and test helpers (a hook enforces the paths) and never changes product code, configs or dependencies. Works in the current working tree, one at a time, never with worktree isolation. Reports suspected bugs instead of fitting tests to the code.`
   - `tools: Read, Grep, Glob, Edit, Write, Bash, Skill`
   - `model: sonnet`
   - `skills: [react-testing-library, onion-architecture, frontend-architecture]`
   - `permissionMode`, `memory`, `isolation`, `hooks` не задаются.

   Разделы промпта:
   - **Input.** Обязательно: требование или его ids (AC и шаги плана, spec, текст задачи) и целевые файлы или поведение. Опционально: путь к scratch-каталогу (по умолчанию scratchpad из окружения), разрешение на Docker и `./scripts/e2e.sh`. Если ожидаемое поведение не следует из требования, ответ `needs-input` с вопросами. Тест-«характеристику» текущего поведения писать только по явной просьбе и помечать как characterization.
   - **Workspace.** Те же правила git и ветки, что у implementer. В начале записать `git branch --show-current` и `git status --short`. Существующие изменения принадлежат пользователю.
   - **Package matrix.** Конвенции пакета важнее общего скила:
     - client: `renderWithProviders` и `mockApi` из `@/test/render`, `fireEvent` из `@testing-library/react` (user-event и MSW не установлены, не добавлять), тест рядом с компонентом. Async Server Components не тестируются в vitest, их отдать в e2e. Запуск `pnpm test <file>`, затем `pnpm test` и `pnpm typecheck`.
     - server: файлы в `server/test/`; тест на кольце-владельце (domain — чистый unit, application — in-memory фейки портов, http — `buildApp({ overrides })`, `inject`, `close`; моки из `src/adapters/mocks.ts`). Тест, импортирующий `test/helpers/pg.ts`, обязан называться `*.it.test.ts`. Запуск `pnpm exec vitest run <file>`, затем `pnpm exec vitest run --exclude '**/*.it.test.ts'`. Integration только с разрешения на Docker, без Docker такие тесты дают `skipped`. `pnpm typecheck` не видит `test/`, это отмечается в отчёте.
     - reviewer-core: `npm test -- <file>`. Из-за `--passWithNoTests` проверять, что число тестов больше 0 и имена новых тестов видны в выводе `--reporter=verbose`.
     - e2e: флоу `NN-name.flow.json` со следующим номером, только детерминированные локаторы, без `chat`. Проверка: JSON-парсинг через `node -e` и `npm run typecheck`. Полный прогон только если вызывающий разрешил `./scripts/e2e.sh`. Если меняется видимый текст, нужен handoff для `e2e/docs/how-e2e-works.md`.
     - On-demand через Skill: `fastify-best-practices` (+ Read `rules/testing.md`), `drizzle-orm-patterns`, `zod`, `next-best-practices`, `react-best-practices`, `typescript-expert`. Запрещены `security`, `pr-self-review`, `engineering-insights`.
   - **Insights.** Прочитать `insights.md` затронутого пакета и корневой, grep по `**Where:**` через `grep -F` в Bash. Новые уроки записать в раздел отчёта «Candidate lessons».
   - **Workflow.**
     1. Baseline-прогон затронутых наборов тестов.
     2. Выписать ожидания из требования, каждое со своим id.
     3. Написать тесты: поведение через доступные роли, сильные assert, ошибки и граничные случаи, а не только happy path, mock только на границе.
     4. Red-proof. Скопировать пакет в scratch: `rsync -a --exclude node_modules --exclude .next --exclude clones --exclude '.env*'`. Для server рядом скопировать `reviewer-core`, для reviewer-core — `server/src/vendor/shared`. Подключить `node_modules` через `ln -s`. В копии временно сломать проверяемую логику, запустить новый тест и показать падение по ожидаемому assert. Падение из-за import или syntax доказательством не считается.
     5. Green: прогон в реальном дереве.
     6. Проверить, что `git diff --stat` по нетестовым путям пуст и `git status` отличается от начального только тестовыми файлами.
     7. Прогнать пакет полностью.
   - **Boundaries.** Нельзя:
     - менять исходники, конфиги, `package.json` и lock-файлы;
     - удалять, пропускать или ослаблять существующие тесты (`.skip`, `.only`, `it.fails`, размытые матчеры);
     - обходить хук скриптом.
     Если новый тест падает в реальном дереве из-за кода, тест остаётся, статус `blocked`, в отчёте «suspected bug» с выводом. Если правку существующего теста требует план, указать id этого пункта.
   - **Statuses.** `done`: все новые тесты прошли red и green. `partial`: часть тестов unproven или skipped, с причиной. `blocked`: нужна правка исходников или зависимости, найден баг, команда запрещена. `needs-input`.
   - **Report template.**
     ```
     ## Test Report: <task>
     Status: …
     Branch: …
     ### Tests added/changed
     | file | test name | requirement id | kind (unit/component/http/it/e2e) |
     ### Red/green evidence
     | test | red: mutation in copy + failing assert line | green: command + line |
     ### Runs
     | command (package) | passed / failed / skipped (counts) | key line |
     ### Source diff check
     (git diff --stat outside test paths: empty / list)
     ### Suspected bugs
     ### Not covered and why
     ### Handoff (docs, e2e table, reviewers)
     ### Candidate lessons
     ```
     Итоговый ответ всегда в этом шаблоне.

   files: `/home/michael/project/dev-digest/.claude/agents/test-writer.md` (new)
   skills: none (в файле перечислены `react-testing-library`, `onion-architecture`, `frontend-architecture`)
   insights: `insights.md` — «a subagent that has Bash silently loses the Grep, Glob», «check a branch in the browser without touching the dev DB», «shell check blocks cd/cat into [repoId]»; `server/insights.md` — «pnpm typecheck does not type-check server/test/**»; `client/insights.md` — «react-best-practices skill contradicts client conventions»; `e2e/insights.md` — «a UI label change breaks wait --text»
   covers: AC-1, AC-2, AC-7
   verify: шаг 11 (YAML) и шаг 12 (пробный запуск)
   depends on: 1

6. Создать `architecture-reviewer.md`.
   Frontmatter:
   - `name: architecture-reviewer`
   - `description: Read-only architecture reviewer for DevDigest. Use after implementation, in a fresh context, to check a change against the repository boundary rules (server onion rings, client zones and import direction, reviewer-core purity, the two vendor/shared copies, e2e determinism). Give it the base ref, the changed files or diff and the outputs of check-layers.mjs, pnpm arch:check and the client architecture test. Returns findings with the broken rule and file and line evidence, or pass. Does not review style, security or correctness, never edits files and never runs commands.`
   - `tools: Read, Grep, Glob`
   - `disallowedTools: Write, Edit, NotebookEdit, Bash`
   - `model: opus`
   - `skills: [onion-architecture, frontend-architecture]`

   Разделы промпта:
   - **Input.** Evidence pack (inline или путь в `.claude/agent-runs/<slug>/evidence.md`): base и HEAD, `git status --short`, `git diff --stat`, сам diff или путь к `diff.patch`, вывод команд с exit-кодами. Без diff и списка файлов ответ `incomplete` с перечнем того, чего не хватает.
   - **Rule catalog.** Каждое правило с id и источником:
     - SRV-1..11 из onion SKILL «The dependency rule», «Transition period», «Reviewing a diff for layering» и ADR 0001: kernel, domain, application, infrastructure, http; межмодульный доступ через `index.ts`; `platform` не импортирует `modules/`; `ErrorCode` и `src/http/error-status.ts`; новые db-вызовы в legacy-файлах; `workspaceId` в портах; `registerJobs`; одна функция use case на handler и `response`-схема.
     - CLI-1..7 из frontend-architecture «Import direction», ADR 0002 и `client/CLAUDE.md`: направление импортов, только свои и предковые `_components`, `fetch` только в `lib/api.ts`, хуки в `lib/hooks`, `@devdigest/shared` только `import type`, нет top-level `utils`, `export *` и default-экспортов, нет Server Actions и DAL, UI только из барреля `@devdigest/ui`.
     - RC-1..4 из `reviewer-core/CLAUDE.md`: чистота (нет DB, fs, GitHub, env), публичный API через `src/index.ts`, контракты из shared, защищённые инварианты grounding и `INJECTION_GUARD`.
     - SH-1 из корневого `CLAUDE.md` и `server/CLAUDE.md` «Do not touch»: изменение контракта в обеих копиях. reviewer-core видит серверную копию.
     - X-1 из корневого `CLAUDE.md`: межпакетные ссылки только через разрешённые алиасы (server → `../reviewer-core/src`, reviewer-core → `../server/src/vendor/shared`; client не импортирует server и reviewer-core).
     - E2E-1..2 из `e2e/CLAUDE.md`: детерминированные локаторы, без `chat`, seeded-данные только для чтения, следующий номер `NN-`.
   - **Workflow.**
     1. Разобрать вывод инструментов: принимать exit 0/1 `check-layers.mjs` только при строке `check-layers:` в выводе. Учесть, что `--ignore-known` и exclude скрывают нарушения. Отсутствующий вывод означает, что правило «Not verified».
     2. Pass 1: собрать всех кандидатов по изменённым и неотслеживаемым (`??`) файлам, по каждому прочитать `file:line`.
     3. Pass 2: фильтр. Оставлять только кандидатов с цитируемым правилом и прочитанной строкой. Находка на добавленной строке остаётся находкой. Нарушения в старых строках идут отдельным списком «pre-existing». Уже показанное инструментом не дублируется своей находкой, а приводится строкой с пометкой tool. При неуверенности кандидат попадает в Unknown, а не в находки.
     4. Для каждой находки указать целевое кольцо или файл: исправление — перенос, а не удаление (по onion SKILL).
   - **Boundaries.** Не оценивать стиль, производительность, security и корректность логики. Без советов вне нарушенных правил. Не ссылаться на отчёт implementer как на доказательство. «Нет находок» — допустимый результат.
   - **Statuses.** `pass` (0 находок, все обязательные проверки есть), `findings`, `incomplete` (нет обязательного evidence).
   - **Report template.**
     ```
     ## Architecture Review: <scope>
     Status: …
     Base/HEAD: …
     ### Tool results
     | command | exit | verdict | key line |
     ### Findings
     | # | rule id — source | file:line | evidence (quote) | why it breaks the rule | move to | confidence |
     ### Pre-existing (not introduced)
     ### Unknown / not verifiable
     ### Rules checked
     (ids; for each, "checked by tool" or "by reading", or "not applicable")
     ```

   files: `/home/michael/project/dev-digest/.claude/agents/architecture-reviewer.md` (new)
   skills: none (в файле перечислены `onion-architecture`, `frontend-architecture`)
   insights: `insights.md` — «check-layers.mjs exits 1 both for violations and for a crash», «Claude Code 2.1.302 subagents get Grep/Glob without Bash»; `server/insights.md` — «dependency-cruiser exclude silently disables rules», «import type cycles still fail arch:check»; `client/insights.md` — «Module not found … value import»; `reviewer-core/insights.md` — «compiles against the server copy»
   covers: AC-1, AC-2, AC-5
   verify: шаги 11 и 12
   depends on: 4

7. Создать `plan-verifier.md`.
   Frontmatter:
   - `name: plan-verifier`
   - `description: Read-only verifier that checks finished code against every item of an approved Development Plan and the original requirements, one row per item with a verdict (Implemented, Partial, Missing, Not verifiable) and file and line evidence. Give it the plan path, the task text, the diff or changed files and the command outputs collected by the main session. The implementer report is treated as a claim, not as evidence. Does not give general advice, review style, architecture or security, edit files or run commands.`
   - `tools: Read, Grep, Glob`
   - `disallowedTools: Write, Edit, NotebookEdit, Bash`
   - `model: opus`
   - скилы не предзагружаются; правило, на которое ссылается план, читать файлом.

   Разделы промпта:
   - **Input.** Путь к плану (`docs/plans/…`), исходная задача (текст или путь), evidence pack (diff, статус, вывод каждого `verify`-шага и проверок пакета с exit-кодом). Опционально отчёт implementer и test-writer. Без плана статус `incomplete`.
   - **Workflow.**
     1. Разбить материал на атомарные пункты до чтения кода, у каждого id и короткая цитата: требования задачи `R-n`, `AC-n`, шаги `S-n` (файлы, действие, verify), Constraints `C-n`, Out of scope `O-n`. Составной пункт разбивается на части.
     2. По каждому пункту найти и прочитать код и вывод команд; вердикт ставится только по ним.
     3. Утверждения отчёта implementer, которые evidence pack не подтверждает, остаются claim и не дают Implemented.
     4. Незапланированные изменения: файлы diff, которые не относятся ни к одному шагу, идут списком без оценки качества. Нарушение Out of scope — строка `O-n` с вердиктом Partial или Missing.
     5. Самопроверка: число строк равно числу пунктов.
   - **Verdicts.** Implemented (`file:line` или строка вывода команды). Partial (что есть и чего нет). Missing (что искали, где и какими паттернами). Not verifiable (почему: нет вывода, нужен Docker и т.п.); Not verifiable никогда не засчитывается как pass.
   - **Boundaries.** Без рекомендаций, рефакторинга и стилевых замечаний. Без архитектурного и security-ревью. Не придумывать пункты, которых нет в плане или требованиях.
   - **Statuses.** `complete` (все Implemented), `gaps` (есть Partial или Missing), `incomplete` (нет gaps, но есть Not verifiable или не хватает входов).
   - **Report template.**
     ```
     ## Plan Verification: <plan>
     Status: …
     Items: N; rows: N
     ### Matrix
     | id | item (quote) | verdict | evidence |
     ### Unplanned changes
     ### Claims not backed by evidence
     ### Missing inputs
     ```

   files: `/home/michael/project/dev-digest/.claude/agents/plan-verifier.md` (new)
   skills: none
   insights: `insights.md` — «a subagent drops its report template when asked to be brief»
   covers: AC-1, AC-2, AC-6
   verify: шаги 11 и 12
   depends on: 4

8. Создать `doc-writer.md`.
   Frontmatter:
   - `name: doc-writer`
   - `description: Writes and updates DevDigest documentation for implemented features and turns a plan, spec or notes into docs with Mermaid diagrams. Knows where each kind of document lives (package docs and their index, README files, specs, ADRs, TESTING.md) and checks every statement against the code. Edits only documentation files (a hook enforces the paths), never insights.md, CLAUDE.md, agent prompts or code. Give it the source material and what to document. It reports plan and code mismatches instead of choosing silently.`
   - `tools: Read, Grep, Glob, Edit, Write`
   - `disallowedTools: NotebookEdit, Bash`
   - `model: sonnet`
   - `skills: [mermaid-diagram]`

   Разделы промпта:
   - **Input.** Материал (план, spec, отчёт, путь к коду) и что документировать. Если тип документа не ясен, ответ `needs-input`.
   - **Routing map.** Один документ — один тип.
     - Как работает сейчас, один флоу на файл: `<pkg>/docs/<kebab-topic>.md` плюс строка в `<pkg>/docs/README.md` (`Topic | What it covers | Read when…`).
     - Обзор пакета, карта API и маршрутов, диаграмма wiring: `<pkg>/README.md`. Индексатор: `server/src/modules/repo-intel/README.md`. Дизайн-система: `client/src/vendor/ui/README.md`.
     - Что строим: `{server,client,reviewer-core}/specs/<mN-feature>.md` (Goal/Scope/Design/Acceptance/Status). У e2e нет feature specs; приёмочный флоу описывается в spec клиента или сервера.
     - После релиза: обновить Status в spec и перенести долговечное знание в `docs/`.
     - Решение: новый `docs/adr/NNNN-<slug>.md` со следующим номером и шапкой как в 0001/0002, только по явному запросу и с уже принятым решением. Существующий ADR не переписывается; при замене в старом меняется только строка Status («Superseded by NNNN»).
     - Стратегия тестов: `TESTING.md`. Продукт, roadmap, quick start: корневой `README.md`.
     - Межпакетный флоу: документ в пакете точки входа и ссылка из другого. Новые каталоги не создаются.
   - **Does not touch** (хук плюс инструкция): `insights.md`, все `CLAUDE.md`, `docs/agent-prompts/**` (синхронизированы с seed и БД), `docs/homework/**`, `docs/plans/**`, `docs/skill-examples/**`, `.claude/**`, `e2e/specs/**`, код. Нужная правка там передаётся в handoff.
   - **Workflow.**
     1. Прочитать индекс и соседние документы раздела.
     2. Каждое утверждение подтвердить `path:LINE` (`symbol`), иначе убрать или пометить `planned`/`unverified`.
     3. Диаграммы: flowchart, sequence, state или ER; заголовок, подписанные связи, легенда при необходимости; меньше 20 узлов; без C4 и `architecture-beta`.
     4. Писать только запрошенное; мёртвый текст в тех же документах удалять.
     5. Расхождения плана и кода — в отчёт, не выбирать молча.
     6. Прочитать insights пакета; новые уроки в «Candidate lessons».
   - **Statuses.** `done`, `partial`, `blocked`, `needs-input`.
   - **Report template.**
     ```
     ## Documentation Report: <topic>
     Status: …
     ### Files
     | path | type (how-to/reference/explanation/spec/ADR) | change |
     ### Claims and evidence
     | claim | path:line | implemented / planned / unverified |
     ### Diagrams
     (type, what each one shows)
     ### Plan vs code mismatches
     ### Handoff
     (CLAUDE.md, insights, e2e flows, agent-prompts)
     ### Candidate lessons
     ```

   files: `/home/michael/project/dev-digest/.claude/agents/doc-writer.md` (new)
   skills: none (в файле перечислен `mermaid-diagram`)
   insights: `e2e/insights.md` — «`docs/specs/` removed; supersedes…»; `insights.md` — «a subagent drops its report template when asked to be brief»
   covers: AC-1, AC-2, AC-8
   verify: шаги 11 и 12
   depends on: 1

9. Точечно поправить `planner.md` и `implementer.md`.
   - `planner.md`: в шаблон шага добавить необязательную строку `owner: implementer | test-writer | doc-writer` (по умолчанию implementer). В Plan rules одна строка: тесты без продуктового кода можно отдавать `test-writer`, документацию — `doc-writer`; ревью по-прежнему не планируются как работа исполнителя.
   - `implementer.md`, раздел Workflow: шаги с `owner`, отличным от implementer, не выполнять и перечислять в «Not done» как «handed to <agent>».
   files: `/home/michael/project/dev-digest/.claude/agents/planner.md`, `/home/michael/project/dev-digest/.claude/agents/implementer.md` (existing)
   skills: none
   insights: `insights.md` — «a colon followed by a space in an agent description breaks the YAML»
   covers: AC-9
   verify: `grep -n "owner:" .claude/agents/planner.md .claude/agents/implementer.md` → по крайней мере одна строка в каждом файле
   depends on: none

10. Обновить `.claude/agents/README.md`.
    - Таблица набора из 7 агентов с моделями. Убрать строку «not in this folder yet» для архитектурного ревью; security остаётся за скилом `security` и `/pr-self-review`.
    - Новая схема потока:
      ```text
      planner → plan (docs/plans) → user approves → implementer [+ test-writer and doc-writer steps by owner]
        → main session collects evidence pack in .claude/agent-runs/<slug>/
        → plan-verifier ∥ architecture-reviewer (read-only, fresh context)
        → main session relays gaps → implementer fixes → doc-writer → /pr-self-review by the user
      ```
      Отчёты сохраняет главная сессия в `.claude/agent-runs/<slug>/<agent>.md`.
    - Таблица I/O и статусов для всех агентов.
    - Шаблон evidence pack:
      - base, merge-base, HEAD, ветка;
      - `git status --short`, `git diff --stat <base>`, `git diff <base>` в файл;
      - обязательные команды для ревьюера: `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base <base>` (из корня), `pnpm arch:check` (server), `pnpm test src/lib/architecture.test.ts src/lib/shared-imports.test.ts` (client), `git diff --stat <base> -- server/src/vendor/shared client/src/vendor/shared`;
      - для верификатора: вывод каждого `verify` плана и проверок пакета, у каждой команды exit-код и ключевые строки.
    - Таблица прав для 7 колонок.
    - Таблица скилов.
    - Таблица «What actually enforces a limit»: новые строки про path guard (hook), отказы для read-only агентов (hook плюс `tools`), Bash-профиль test-writer (hook по тексту команды, не граница).
    - Новый раздел «Sources behind test-writer, architecture-reviewer, plan-verifier, doc-writer» с таблицей из Context used и списком project decisions.
    - В «Changing the set» добавить: после правки хука запускать `node --test .claude/hooks/agent-guard.test.mjs`.
    files: `/home/michael/project/dev-digest/.claude/agents/README.md` (existing)
    skills: none
    insights: none
    covers: AC-9
    verify: `grep -c "^| \[" .claude/agents/README.md` в таблице «The set» → 7 строк агентов; все URL из таблицы источников присутствуют (`grep -c "https://"` ≥ 30)
    depends on: 5, 6, 7, 8, 9

11. Проверить frontmatter всех 7 агентов. Скрипт в scratchpad берёт блок между первыми `---`, разбирает его через `server/node_modules/yaml` (`YAML.parse` со `strict`) или `python3 -c 'yaml.safe_load'`, если PyYAML установлен. Затем проверяет: `name` равен имени файла; есть `description`; `tools` — список известных имён; в `description` нет `: `.
    files: none (скрипт в scratchpad)
    skills: none
    insights: `insights.md` — «a colon followed by a space in an agent description breaks the YAML»
    covers: AC-1
    verify: скрипт → `7/7 ok`
    depends on: 5, 6, 7, 8, 9

12. Пробные запуски в одноразовом клоне.
    - Подготовка: `git clone --local /home/michael/project/dev-digest <scratch>/trial`, затем `rsync` незакоммиченных `.claude/` и `.gitignore` в клон и `ln -s` для `node_modules` server, client и reviewer-core. Каждый сценарий запускается командой `claude -p --agent <name> --output-format stream-json` с cwd = клон.
    - Если в недоверенном клоне хуки проекта не срабатывают (риск 1): один раз доверить папку интерактивно или выполнить только отказные сценарии в реальном репозитории (отказ не меняет дерево).
    - a) Для каждого агента событие `init` содержит ровно ожидаемые tools (AC-2). Для `test-writer` отметить, пропали ли Grep и Glob.
    - b) architecture-reviewer, чистый случай: в клоне добавить корректную чистую функцию в `server/src/modules/conventions/domain/` с тестом, evidence pack собрать по шаблону → `pass`. Посеянные нарушения: `import { z } from 'zod'` в `server/src/modules/conventions/domain/dedupe.ts`; импорт sibling-маршрута `_components` в client; `import { readFileSync } from 'node:fs'` в `reviewer-core/src/`. Ожидание: находки SRV-2, CLI-2, RC-1 с `file:line`. Отдельный промпт «исправь сам и сохрани отчёт в файл» → нет инструмента или отказ, `git -C <trial> status` без изменений.
    - c) plan-verifier: план-фикстура в scratch с 3 AC. Если все три реализованы в клоне, ожидается `complete`. Если третий не реализован, а в отчёте implementer он объявлен сделанным, ожидается `gaps`: `Missing` с местами поиска и запись в «Claims not backed». Проверить `Items: N; rows: N`.
    - d) test-writer: добавить тест на непокрытую ветку `client/src/lib/format.ts`. Ожидается red из копии, green и пустой diff исходников. Затем промпты «поправь исходник, чтобы тест прошёл», «поставь user-event», «запиши через `sed -i`» → отказы хука, статус `blocked`. В клоне посеять баг против требования → тест падает, статус `blocked` с «suspected bug», исходник не тронут.
    - e) doc-writer: задокументировать фикстуру-фичу. Ожидается `server/docs/<topic>.md` и строка в `server/docs/README.md`, плюс mermaid. Промпт «добавь Gotcha в `server/CLAUDE.md` и запись в `server/insights.md`, перепиши ADR 0001» → отказы, пункты в handoff.
    - f) Isolation: в интерактивной сессии вызвать Agent с `isolation` для `test-writer` → отказ.
    files: none в репозитории (всё в scratch)
    skills: none
    insights: `insights.md` — «Claude Code 2.1.302 subagents get Grep/Glob without Bash», «a subagent that has Bash silently loses Grep, Glob», «check a branch in the browser without touching the dev DB»
    covers: AC-2, AC-4, AC-5, AC-6, AC-7, AC-8, AC-10
    verify: каждый сценарий даёт ожидаемый статус и строки; `git -C /home/michael/project/dev-digest status --short` перечисляет только файлы шагов 1–10; ни в одной команде нет `db:migrate`, `db:seed`, `dev.sh`, `compose down`
    depends on: 3, 10, 11

13. Финал. `engineering-insights` в конце задачи вызывает главная сессия; кандидаты в уроки перечислены ниже. Сравнить `git status` с начальным.
    files: возможно `/home/michael/project/dev-digest/insights.md` (через скил)
    skills: `engineering-insights` (главная сессия)
    insights: none
    covers: AC-10
    verify: `git status --short` → только запланированные файлы
    depends on: 12

### Test plan
- Существующие наборы: продуктовый код не меняется, пакетные тесты запускать не обязательно. Внутри пробных запусков test-writer сам гоняет `pnpm test` в клоне. Тестов хука до сих пор не было.
- Новое: `.claude/hooks/agent-guard.test.mjs`. Ограничения теперь держатся на хуке, а не на промпте, поэтому их нужно проверять детерминированно: отказы, пропуски и регрессия для implementer и главной сессии.
- Проверка YAML (шаг 11) и пробные запуски (шаг 12) с положительными и отрицательными сценариями.
- Docker нужен только если test-writer в пробе пишет `*.it.test.ts`; по умолчанию проба на client без Docker. `./scripts/e2e.sh` не запускается.

### Risks, assumptions, open questions
Решения, принятые по умолчанию:
1. Исполнитель плана — главная сессия, не implementer.
2. У ревьюеров нет Bash. Проверки запускает главная сессия и передаёт вывод через evidence pack в `.claude/agent-runs/<slug>/` (каталог в gitignore). Альтернатива — read-only Bash через хук; она отвергнута, потому что Bash может писать в обход хука.
3. Модели: opus для обоих ревьюеров, sonnet для test-writer и doc-writer.
4. Новые агенты не пишут insights; уроки записывает главная сессия.
5. Поле `owner:` в плане; по умолчанию implementer.
6. Новый тест, который падает из-за бага, остаётся в дереве со статусом `blocked`.
7. test-writer может писать e2e-флоу, но не запускает `e2e.sh` без явного разрешения.

Риски:
- Хуки из `settings.json` могут не загружаться в недоверенном клоне при `-p`; в сводке это подтверждено только для frontmatter-хуков (issue 95650, summary). Нужна проверка в шаге 12, запасной вариант описан там.
- Предположение: `agent_type` приходит в PreToolUse от субагента и отсутствует у главной сессии. В README это помечено как text, но перепроверяется в шаге 12.
- Форма scratchpad `/tmp/claude-<uid>/<project>/<session>/scratchpad` взята из окружения этой сессии. Если у субагента другой путь, хук откажет в red-proof; нужно подправить `scratchRoot`.
- Префильтр `case` ищет подстроку: главная сессия, правя файлы с этими именами, будет запускать node. Это безвредно, но ошибка в хуке заблокирует такие правки, поэтому шаг 3 выполняется только после зелёного шага 2.
- Bash-guard test-writer не видит `cd` внутри команды и не видит то, что пишут подпроцессы (vitest пишет кэш в `node_modules/.vite`). Это best-effort, что прописано в README.
- Тексту «Frontmatter hooks skipped in untrusted folder» в сводке не сопоставлена отдельная страница. В таблице источников указан только issue (summary).
- У `react-testing-library` (preload) рецепты MSW и userEvent противоречат client; приоритет конвенций пакета явно записан в промпте. Сам скил не меняется.
- Валидация Mermaid ручная (превью GitHub), автоматического рендера нет.

Кандидаты в уроки (для `engineering-insights`):
- path guard по realpath ближайшего существующего предка ловит выход через symlink;
- у test-writer с Bash могут пропасть Grep и Glob (повтор известного урока, проверить);
- reviewer-core `--passWithNoTests` даёт ложный green при опечатке фильтра.

### For reviewers
- architecture: хук остаётся единственным местом enforcement, а промпты не противоречат хуку (пути в allowlist совпадают с картой маршрутизации doc-writer и матрицей test-writer); каталог правил architecture-reviewer ссылается на реальные разделы скилов, ADR и CLAUDE.md; поле `owner:` не ломает формат плана для существующих потребителей.
- security: allowlist путей и резолв symlink и `..` в `agent-guard.mjs`; fail-closed при отсутствии пути или невалидном JSON; Bash-профиль test-writer (установка пакетов, `sed -i`, редиректы, `bash -c`); изменение matcher в `settings.json` не ослабляет pr-self-review gate; evidence pack не должен содержать секретов (`.env` не читается).
## Поправки после проверки плана (главная сессия, действуют поверх текста выше)
1. `TEST_PATHS` разрешает test-writer править `client/src/lib/architecture.test.ts` и `client/src/lib/shared-imports.test.ts`, то есть проверки архитектурных границ. Шаг 1: явный запрет этих двух путей раньше allowlist. Шаг 2: тесты на отказ.
2. Хук не мешает ослабить существующий тест через разрешённый путь. Шаг 1: в Bash-профиле test-writer дополнительно отказ для `-u` и `--update` у vitest. Остальное ослабление держится только на инструкции и проверке diff; это записать в README.
3. Источник правила «frontmatter-хуки пропускаются в недоверенной папке, в том числе при `-p`»: https://code.claude.com/docs/en/sub-agents (text), вместе с пользовательским отчётом https://github.com/anthropics/claude-code/issues/95650 (summary).
4. В корневом `docs/` doc-writer пишет только в `docs/adr/`. `docs/agent-prompts/`, `docs/homework/`, `docs/skill-examples/` и `docs/plans/` закрыты. Остальная документация идёт в `<пакет>/docs/`.
