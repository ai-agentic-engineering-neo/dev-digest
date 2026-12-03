# Agents

Проєктні субагенти Claude Code для DevDigest. Цей файл описує, як вони пов'язані між собою: хто що робить, з якими правами, що отримує на вході й що повертає. Повні правила кожного агента лежать у його `<name>.md`, тут їх немає.

Скіли, на які посилаються агенти, перелічені в [../skills/README.md](../skills/README.md). Правила модулів описані в `<module>/CLAUDE.md`.

## Набір

| Агент | Статус | Відповідальність | Модель | Може писати? |
|---|---|---|---|---|
| [researcher](researcher.md) | активний | Знаходить і обґрунтовує відповідь на конкретне питання в репозиторії або в зовнішніх джерелах | `sonnet` | ні |
| [planner](planner.md) | активний | Готує структурований Development Plan із прив'язкою до модулів, скілів, INSIGHTS.md та архітектурних обмежень | `opus` | ні |
| [implementer](implementer.md) | активний | Виконує план у `client/`, `server/`, `reviewer-core/`, `mcp/`, запускає наявні перевірки й звіряє свої зміни з планом | `sonnet` | так |
| [test-writer](test-writer.md) | активний | Пише нові тести (client, server, reviewer-core, mcp, e2e-флоу) за вимогами плану чи spec, запускає suite і звітує «вимога → тест → доказ» | `sonnet` | лише тестові файли (хук) |
| [architecture-reviewer](architecture-reviewer.md) | активний | Перевіряє архітектурні межі diff за правилами `OA-*`/`FUA-*`/depcruise і дві копії shared; сам запускає `pnpm arch` і depcruise | `opus` | ні |
| [plan-verifier](plan-verifier.md) | активний | Звіряє код з усіма пунктами плану й spec, повертає матрицю PASS / PARTIAL / MISSING / UNVERIFIED і вердикт | `opus` | ні |
| [doc-writer](doc-writer.md) | активний | Документує реалізоване в README, `<module>/docs/` (ADR, deep dives), `TESTING.md` зі схемами Mermaid, звіряючи твердження з кодом | `sonnet` | лише документацію (хук) |

Кожен агент має одну відповідальність. Безпекове рев'ю лишається окремим (скіл `security`), агента для нього немає. Рецензенти працюють зі свіжим контекстом, без міркувань автора коду, і на іншій моделі (`opus`), ніж автор (`sonnet`).

## Потік

```mermaid
flowchart LR
  U[Задача / spec] --> R[researcher<br/>за потреби]
  R -->|звіт із джерелами| P[planner]
  U --> P
  P -->|Development Plan · draft| O{{головна сесія:<br/>погодження → approved}}
  O -->|шлях до плану| I[implementer]
  I -->|Implementation Report · план → implemented| TW[test-writer<br/>якщо план доручає тести]
  TW -->|Test Report| AR[architecture-reviewer]
  TW --> PV[plan-verifier]
  I -.->|тестів не доручено| AR
  I -.-> PV
  AR -->|Architecture Review| G{{головна сесія:<br/>показ знахідок → verified}}
  PV -->|Plan Verification| G
  G -.->|знахідки, рішення користувача| I
  G -->|шлях до плану · verified| DW[doc-writer]
  DW -->|Documentation Report| C[користувач: коміт / PR]
```

Агенти не викликають один одного. Між ними все передає головна сесія. Субагент починає роботу без історії розмови, тому план передається як файл або повний текст, а не переказом.

- `architecture-reviewer` і `plan-verifier` запускаються паралельно з однаковим діапазоном diff.
- Знахідки рецензентів автоматично не виправляються: головна сесія спершу показує їх користувачеві з доказами, виправлення йдуть назад через implementer.
- `verified` = plan-verifier `VERIFIED` **і** architecture-reviewer `PASS`.

## Контракт planner ↔ implementer: типи кроків

Planner планує **лише** кроки цих типів, бо саме їх уміє виконати implementer. Усе інше planner передає іншим агентам у розділі плану «Передача іншим агентам». Це єдине джерело контракту: обидва агенти читають цю таблицю, своїх копій не тримають. Скіли для кожного шляху задає таблиця «Path → skills map» у [../skills/README.md](../skills/README.md).

| Тип | Що входить | Сторона | Обов'язкова перевірка (крім стандартних для модуля) |
|---|---|---|---|
| `UI` | `client/src/app/**` (сторінки, `_components`), `src/components/**`, стилі Tailwind | frontend | `pnpm arch` |
| `UI-DATA` | `client/src/lib/api.ts`, хуки `src/lib/hooks/*`, query keys, константи `src/lib` | frontend | `pnpm arch` |
| `I18N` | ключі в `client/messages/<locale>/*.json`, для **кожної** локалі | frontend | `pnpm test` |
| `API` | `server/src/modules/<name>/` (routes, service, repository), реєстрація в `src/modules/index.ts`, новий модуль через `new-module.mjs` | backend | depcruise |
| `ADAPTER` | `server/src/adapters/*`, порт в `@devdigest/shared`, wiring у `src/platform/container.ts`, мок у `src/adapters/mocks.ts` | backend | depcruise, server unit |
| `DB` | Drizzle-схема в `server/src/db/`, міграція через `pnpm db:generate`, `seed.ts` | backend | server integration (за наявності Docker). `db:migrate` на dev-DB не запускається |
| `ENGINE` | `reviewer-core/src/**`, експорт у `src/index.ts`, промпт-слоти | backend | `pnpm typecheck` у `server/` |
| `MCP` | `mcp/src/**`, `mcp/package.json` + `package-lock.json`, `mcp/tsconfig.json`, `mcp/tsup.config.ts`, `mcp/vitest.config.ts`, `mcp/.dependency-cruiser.cjs`, `scripts/mcp.sh`, `.github/workflows/mcp.yml` | backend | `npm run typecheck`, `npm run arch` (через `nvm exec --silent`), `npm run build`, `npm test` у `mcp/` |
| `CONTRACT` | Zod-контракти `@devdigest/shared` в **обох** копіях: `server/src/vendor/shared` і `client/src/vendor/shared` | обидві | `diff` обох копій для змінених файлів, typecheck усіх споживачів, `pnpm build` у `client/` |
| `CONFIG` | налаштування й моделі (settings), env через `SecretsProvider`, нова залежність **лише якщо план називає пакет і версію** | обидві | typecheck |
| `SPEC` | запис `<module>/specs/M<N>-<feature>.md` з тексту, який дав план | — | — |
| `TEST-UPDATE` | зміна **наявного** тесту, коли план явно змінює поведінку, яку тест перевіряє | обидві | тест модуля |

Що planner **не** включає в кроки implementer, а передає далі:

| Робота | Кому |
|---|---|
| Нові unit/integration тести, нові e2e-флоу (`e2e/flows/*.flow.json`) | `test-writer` |
| README, `docs/`, ADR, діаграми | `doc-writer` |
| Архітектурне рев'ю, безпекове рев'ю, звірка коду з планом | `architecture-reviewer`, `security`-рев'ю, `plan-verifier` |
| Коміти, PR, застосування міграцій на dev-DB, зовнішні дослідження | користувач / головна сесія (`researcher`) |

## researcher

- **Вхід:** конкретне питання з типом дослідження (репозиторій, зовнішні джерела чи змішане), межами та критерієм готовності. Якщо питання нечітке, агент повертає лише блок «Потрібні уточнення».
- **Вихід:** звіт із розділами «Коротка відповідь», «Висновки» (з оцінкою впевненості), «Докази», «Джерела» або «Карта місць», «Припущення» та обов'язковий розділ «Не знайдено».
- **Дозволи:** `tools: Read, Grep, Glob, Bash, WebSearch, WebFetch`; `disallowedTools: Write, Edit, NotebookEdit, Skill`. Записні Bash-команди блокує хук `agent-guard.py readonly`.

## planner

- **Вхід:** опис фічі або задачі; шлях до spec у `<module>/specs/`, якщо вона є; звіт researcher, якщо треба було дослідити зовнішні практики.
- **Скіли:** передзавантажені `frontend-ui-architecture` і `onion-architecture`. Решту frontend- і backend-скілів читає через `Read` за картою «Path → skills map».
- **Читає сам:** кореневий і модульні `CLAUDE.md`, `README.md`, `docs/` (зокрема ADR), `specs/`, `<module>/INSIGHTS.md`, `TESTING.md`, `docs/plans/`, контракт типів кроків (вище).
- **Вихід:** Development Plan зі статусом `draft` і такими розділами: мета й Definition of Done, використаний контекст (spec, INSIGHTS із цитатами, ADR), зачеплені модулі та шари, контракти (`@devdigest/shared`, API, DB/міграції, UI-маршрути), пронумеровані кроки (тип кроку, файли, скіл і конкретне правило, команда перевірки), тест-план із наявних suite, ризики, передача іншим агентам, поза межами, відкриті питання. Головна сесія зберігає план у `docs/plans/` (правила в [../../docs/plans/README.md](../../docs/plans/README.md)) і після погодження ставить статус `approved`.
- **Дозволи:** тільки читання. `tools: Read, Grep, Glob, Bash`; `disallowedTools: Write, Edit, NotebookEdit, Skill, Agent`; `permissionMode: plan`; хук `agent-guard.py readonly`. Поле `memory` навмисно не задано, бо воно автоматично вмикає Write і Edit.

## implementer

- **Вхід:** шлях до Development Plan зі статусом `approved` і, за потреби, номери кроків, які треба виконати.
- **Скіли:** передзавантажені `engineering-insights`, `frontend-ui-architecture` і `onion-architecture`. Решту frontend- і backend-скілів викликає через `Skill` за кроком плану або за картою «Path → skills map».
- **Робота:** виконує кроки всіх типів із контракту вище, як frontend, так і backend. Перед роботою читає `INSIGHTS.md` модуля. Після кожного кроку запускає перевірки модуля (`typecheck`, unit, `pnpm arch` або depcruise) і обов'язкову перевірку типу кроку. Integration запускає лише за наявності Docker і змін у DB. Крок поза контрактом позначає `BLOCKED`.
- **Вихід:** Implementation Report: статус кожного кроку (DONE, PARTIAL, BLOCKED), змінені файли, кожна виконана команда з exit code і хвостом виводу, відхилення від плану з причиною, що не зроблено, файли, на які рецензентам варто подивитися, записані інсайти.
- **Дозволи:** `tools: Read, Grep, Glob, Edit, Write, Bash, Skill`; `disallowedTools: Agent, WebSearch, WebFetch, NotebookEdit`; `permissionMode: acceptEdits`; `skills: engineering-insights` передзавантажено. Промпт забороняє `git commit` і `git push`, `docker compose down -v`, e2e на dev-DB та зміни поза файлами з плану. Більшість заборон технічно блокує хук `agent-guard.py implementer`: коміти й push, руйнівні git- і docker-команди, e2e на dev-стеку, правки baseline-файлів і `INSIGHTS.md`. Onion-перевірку правок робить проєктний `PostToolUse`-хук `onion-check.sh`.

## test-writer

- **Вхід:** шлях до плану зі статусом `implemented` і рядки «Передача іншим агентам», адресовані test-writer, або явний перелік поведінки з критерієм «готово». Інакше — «Потрібні уточнення».
- **Скіли:** передзавантажені `engineering-insights` і `react-testing-library`. `fastify-best-practices`, `drizzle-orm-patterns`, `zod`, `typescript-expert` викликає через `Skill` за картою; `onion-architecture/references/testing.md` (OA-T1) читає через `Read`.
- **Робота:** обирає шар тесту (OA-T1, RTL, e2e), пише тест, запускає suite модуля, для кожного тесту називає регресію, яку він ловить. Червоний тест через дефект продукту лишає червоним і звітує, а не послаблює. Продукт, моки, конфіги, i18n не змінює → `BLOCKED`.
- **Вихід:** Test Report: покриття вимог (вимога → тест → шар → регресія → статус GREEN / RED / SKIPPED / BLOCKED), записані файли, перевірки з exit code, дефекти продукту, не покрито, інсайти.
- **Дозволи:** `tools: Read, Grep, Glob, Edit, Write, Bash, Skill`; `disallowedTools: Agent, WebSearch, WebFetch, NotebookEdit`; `permissionMode: acceptEdits`; `maxTurns: 60`; хук `agent-guard.py test-writer`: правила implementer + Edit/Write лише на тестових шляхах + заборона shell-запису файлів, встановлення пакетів, `npx`, міграцій, `vitest -u`, inline-коду.

## architecture-reviewer

- **Вхід:** діапазон `<base>...<head>` або `working-tree`; опційно план/spec і Implementation Report («Перевірки», «Для рецензентів»).
- **Скіли:** передзавантажені `onion-architecture` і `frontend-ui-architecture` — джерело ID правил і severity.
- **Робота:** спершу автоматичні перевірки як факти (`pnpm arch`, depcruise), далі вручну лише правила, яких автоматика не бачить; diff двох копій shared для змінених файлів (5 файлів, що вже розходяться, — «наявний борг»); кожна CRITICAL/HIGH кандидатна знахідка проходить верифікацію `CONFIRMED`/`REJECTED` (introduced чи pre_existing, baseline, `fua-allow`).
- **Вихід:** Architecture Review: вердикт PASS / FAIL / INCOMPLETE, автоматичні перевірки (хто запустив), таблиця шести аспектів (межі модулів, залежності, контракти, зв'язність, потік даних, місце складання промпта), лише CONFIRMED знахідки з ID правила, `файл:рядок` і цитатою, контракти shared, REJECTED, спостереження, не перевірено.
- **Дозволи:** `tools: Read, Grep, Glob, Bash`; `disallowedTools: Write, Edit, NotebookEdit, Skill, Agent, WebSearch, WebFetch`; `permissionMode: plan`; хук `agent-guard.py reviewer`.

## plan-verifier

- **Вхід:** шлях до плану зі статусом `implemented`, діапазон diff; spec — з шапки плану; опційно Implementation/Test Report як підказки.
- **Скіли:** не передзавантажує — правила беруться з плану й spec, щоб не підміняти звірку загальними порадами.
- **Робота:** розкладає план і spec на `DoD-n`, `AC-n`, `S-n`, `C-n`, `T-n`, `H-n`, `O-n`; для кожного шукає доказ у коді або у виводі дозволеної перевірки; двонапрямна трасованість (файли поза планом, дефекти самого плану).
- **Вихід:** Plan Verification: вердикт VERIFIED (лише коли всі DoD і AC — `PASS`) / NOT VERIFIED з переліком блокуючих ID, матриця, файли поза планом, «поза межами», передачі, дефекти плану, не перевірено.
- **Дозволи:** як у architecture-reviewer, без `skills`; хук `agent-guard.py reviewer`.

## doc-writer

- **Вхід:** шлях до матеріалу (бажано план зі статусом `verified`), модулі, очікуваний результат.
- **Скіли:** передзавантажений `mermaid-diagram`; `Skill` вимкнено.
- **Робота:** інвентар тверджень із доказами `шлях:рядок`, класифікація за Diátaxis, мапа «матеріал → куди» (README модуля, ADR, deep dive, `TESTING.md`, specs — лише статус і галочки AC), мінімальна зміна наявного розділу, діаграми в стилі проєкту, самоперевірка посилань і імен.
- **Вихід:** Documentation Report: записані файли, твердження і докази, діаграми (як перевірено), розбіжності план ↔ код, не задокументовано, пропозиції поза зоною (CLAUDE.md, README агентів, інсайти).
- **Дозволи:** `tools: Read, Grep, Glob, Edit, Write, Bash`; `disallowedTools: Agent, WebSearch, WebFetch, NotebookEdit, Skill`; `permissionMode: acceptEdits`; хук `agent-guard.py doc-writer`: Bash як readonly, Edit/Write лише на документаційних шляхах, ніколи `CLAUDE.md`, `INSIGHTS.md`, `docs/plans/`, `.claude/`.

## Джерела правил planner та implementer

Позначки в колонках: P — planner, I — implementer.

| # | Джерело | Що взято | P | I |
|---|---|---|---|---|
| 1 | [Create custom subagents](https://code.claude.com/docs/en/sub-agents) | Поля frontmatter; порядок застосування `disallowedTools` і `tools`; успадкування `permissionMode`; `skills` як повне передзавантаження; `memory` вмикає запис; субагент починає без історії розмови; вкладені агенти; `isolation: worktree` відгалужується від default-гілки | ✓ | ✓ |
| 2 | [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | Обмеження через `tools` діє примусово, а не лише як прохання в промпті; «give Claude a check to run»; вимагати доказ (команду та її вивід); spec або план як письмовий Definition of Done; рецензент зі свіжим контекстом | ✓ | ✓ |
| 3 | [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | description пояснює, що робить агент і коли його викликати; суворий шаблон для строгого формату виходу; одне рекомендоване рішення замість переліку варіантів | ✓ | ✓ |
| 4 | [Extend Claude with skills](https://code.claude.com/docs/en/skills) | Скіли викликаються через `Skill` за description; preload не обмежує доступу до інших скілів | ✓ | ✓ |
| 5 | [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | Найпростіша схема, що працює; ускладнювати лише за потреби; ланцюжок кроків із перевіркою на кожному кроці | ✓ | ✓ |
| 6 | [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | «Right altitude» для системного промпту; субагент повертає стислий підсумок; секції в промпті розділені заголовками | ✓ | ✓ |
| 7 | [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) | Progressive disclosure: агент читає SKILL.md лише для модуля, який зачіпає крок | ✓ | ✓ |
| 8 | [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | Кожному агентові потрібні мета, формат виходу, вказівки щодо інструментів і чіткі межі; паралельних задач у коді менше, ніж у дослідженні | ✓ | ✓ |

## Джерела правил test-writer, architecture-reviewer, plan-verifier, doc-writer

Позначки: TW — test-writer, AR — architecture-reviewer, PV — plan-verifier, DW — doc-writer. Повне обґрунтування — у плані [docs/plans/2026-11-29-review-test-doc-agents.md](../../docs/plans/2026-11-29-review-test-doc-agents.md).

| # | Джерело | Що взято | TW | AR | PV | DW |
|---|---|---|---|---|---|---|
| 1 | [Create custom subagents](https://code.claude.com/docs/en/sub-agents) | Свіжий контекст; `disallowedTools` першим; `skills` — повний preload; `memory` вмикає запис; `maxTurns`; `isolation: worktree` не бачить незакомічених змін; у frontmatter немає allowlist шляхів | ✓ | ✓ | ✓ | ✓ |
| 2 | [Hooks](https://code.claude.com/docs/en/hooks) | PreToolUse у frontmatter; `tool_input.file_path` і `cwd`; exit 2 блокує, stderr — агенту; Edit\|Write не покриває Bash-запис | ✓ | ✓ | ✓ | ✓ |
| 3 | [Permissions](https://code.claude.com/docs/en/permissions) | `Edit(...)` у settings діє на всю сесію → для одного агента — режим хука | ✓ | | | ✓ |
| 4 | [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | «Give Claude a check to run»; failing test first; доказ = команда і вивід; `tools` «enforced by Claude Code»; рецензент «skip style»; «check every requirement is implemented» | ✓ | ✓ | ✓ | ✓ |
| 5 | [Code review (local)](https://code.claude.com/docs/en/code-review-local) | Рецензент у форку «isn't swayed by the reasoning that produced the code»; знахідка = місце + речення + категорія, ліміт 32 | | ✓ | ✓ | |
| 6 | [Extend Claude with skills](https://code.claude.com/docs/en/skills) | Preload без `disable-model-invocation`; решта — через `Skill` | ✓ | | | ✓ |
| 7 | [Testing Library — Guiding principles](https://testing-library.com/docs/guiding-principles/) | Тести схожі на використання: role/text, `userEvent` | ✓ | | | |
| 8 | [Fastify — Testing](https://fastify.dev/docs/latest/Guides/Testing/) | `build()` окремо від `listen`, `inject()`, `close()` | ✓ | | | |
| 9 | [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | Evaluator бере «ground truth from the environment» → рецензент сам запускає перевірки | | ✓ | ✓ | |
| 10 | [Multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | Бриф: мета, формат, інструменти, межі; одна рубрика pass/fail | ✓ | ✓ | ✓ | ✓ |
| 11 | [claude-code-security-review](https://github.com/anthropics/claude-code-security-review) | Фільтр «false positive prone findings» → CONFIRMED / REJECTED | | ✓ | | |
| 12 | [MT-Bench / LLM-as-a-judge](https://arxiv.org/pdf/2306.05685) | Упередження судді → модель рецензента ≠ модель автора (інтерпретація) | | ✓ | ✓ | |
| 13 | [Checkmarx](https://checkmarx.com/zero-post/bypassing-claude-code-how-easy-is-it-to-trick-an-ai-security-reviewer/), [ProjectDiscovery](https://projectdiscovery.io/blog/ai-code-review-vs-neo) (вторинні) | AI-рецензент має і хибні спрацьовування, і пропуски → автоматика обов'язкова | | ✓ | | |
| 14 | [Building Evolutionary Architectures, ch.2](https://oreilly.com/library/view/building-evolutionary-architectures/9781492097532/ch02.html), [Thoughtworks Radar](https://www.thoughtworks.com/radar/techniques/architectural-fitness-function) | Fitness function — об'єктивна перевірка → вивід depcruise / `pnpm arch` як факт | | ✓ | | |
| 15 | [dependency-cruiser rules](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | Знахідка посилається на назву правила | | ✓ | | |
| 16 | [NASA SWEHB SWE-052](https://swehb.nasa.gov/display/SWEHBVB/SWE-052+-+Bidirectional+Traceability+Between+Higher+Level+Requirements+and+Software+Requirements) | Двонапрямна трасованість → файли поза планом, дефекти плану | | | ✓ | |
| 17 | [Scrum.org — Definition of Done](https://www.scrum.org/resources/what-definition-done) | DoD — формальний опис стану → `VERIFIED` лише за всіх DoD `PASS` | | | ✓ | |
| 18 | [Diátaxis](https://diataxis.fr/) | Чотири типи, не змішувати; start small | | | | ✓ |
| 19 | [Nygard ADR](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) | Context / Decision / Consequences; superseded замість переписування | | | | ✓ |
| 20 | [MADR](https://adr.github.io/madr/) | Нумерація `NNNN-`; «Considered options» лише з альтернативами | | | | ✓ |
| 21 | [C4 model](https://c4model.com/diagrams) | Зазвичай досить Context і Container | | | | ✓ |
| 22 | [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations) | Твердження з доказом, непідтверджене видаляти | | | | ✓ |
| 23 | [Docs as Code](https://www.writethedocs.org/guide/docs-as-code/) | Документація поряд із кодом, той самий процес | | | | ✓ |
| 24 | [Google developer style](https://developers.google.com/style/highlights) | you, активний стан, sentence case | | | | ✓ |
| 25 | [mermaid-cli](https://github.com/mermaid-js/mermaid-cli) | `mmdc` недоступний → «не перевірено рендером» | | | | ✓ |
| — | Репозиторій: `TESTING.md`, OA-T1, `react-testing-library` | «Typological, not exhaustive»; вибір шару тесту | ✓ | | | |
| — | Репозиторій: `.claude/skills/pr-self-review/PLAN.md` | Верифікація introduced CRITICAL/HIGH | | ✓ | | |
| — | Рекомендація дослідника (офіційного формулювання не знайдено) | Тест має падати без фічі; не змінювати продукт заради зеленого тесту | ✓ | | | |

Промпти агентів посилань не містять, щоб не витрачати контекст. Яке правило з якого джерела реалізоване в якому полі чи розділі, видно з колонок цієї таблиці та з розділів «Дозволи» вище.

## Хуки

| Файл | Подія | Де підключено | Що робить |
|---|---|---|---|
| [../hooks/agent-guard.py](../hooks/agent-guard.py) | `PreToolUse` | frontmatter `researcher`, `planner` (`readonly`), `implementer` (`implementer`), `test-writer` (`test-writer`), `architecture-reviewer`, `plan-verifier` (`reviewer`), `doc-writer` (`doc-writer`) | Блокує (exit 2) заборонені команди й правки; на помилці теж блокує. Writer-агенти мають allowlist шляхів (`TEST_PATHS`, `DOC_PATHS`), `reviewer` — readonly плюс точний allowlist команд перевірки за модулем (`REVIEWER_CMDS`; дозволено префікс `nvm exec` без версії — Node з кореневого `.nvmrc`), а з кореня ще й тест самого хука. Зміна структури тестів чи docs потребує правки цих списків. Тести: `python3 .claude/hooks/test_agent_guard.py` |
| [../hooks/onion-check.sh](../hooks/onion-check.sh) | `PostToolUse` | `.claude/settings.json` (уся сесія) | depcruise на відредагованому файлі в `server/src`, `reviewer-core/src` |

Хуки у frontmatter проєктних агентів спрацьовують лише після того, як робочу папку схвалено в діалозі довіри. Хук — це огорожа, а не пісочниця, тому заборони лишаються і в промптах.

## Додавання агента

1. Одна відповідальність, явні межі («чого не робить») і фіксований формат виходу.
2. Мінімальні `tools`. Агентові без права запису додатково задати `disallowedTools: Write, Edit, NotebookEdit` і не вмикати `memory`.
3. У `description` написати, коли викликати агента, від третьої особи.
4. Додати рядок у таблицю «Набір» і, якщо агент бере участь у потоці, у схему.
