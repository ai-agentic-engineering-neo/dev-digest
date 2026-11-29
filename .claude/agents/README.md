# Subagents — карта набору

Чотири проєктні субагенти DevDigest. Це **карта**: хто що робить, що отримує й що
повертає. Повні правила — у файлах агентів (`<name>.md`); тут їх не дублюємо.

Субагенти не можуть запускати інших субагентів. Увесь ланцюжок веде **головна
сесія** (оркестратор): вона викликає агентів, перевіряє результати після кожної
хвилі, комітить і пушить.

## Огляд

| Агент | Відповідальність | Модель | Інструменти | Заборонено | Ліміт ходів |
|---|---|---|---|---|---|
| [`planner`](planner.md) | Перетворює запит/spec на хвильовий план задач | `opus`, effort `high` | Read, Grep, Glob, Skill | усе інше (немає Write/Edit/Bash) | 40 |
| [`implementer-backend`](implementer-backend.md) | Реалізує **одну** backend-задачу (`server/`, `reviewer-core/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`implementer-ui`](implementer-ui.md) | Реалізує **одну** frontend-задачу (`client/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`researcher`](researcher.md) | Read-only дослідження: репозиторій і/або зовнішні джерела | `sonnet` | Read, Grep, Glob, Bash, WebSearch, WebFetch, AskUserQuestion | Write, Edit, NotebookEdit, Skill, Agent | не задано |

## Потік роботи

```mermaid
flowchart LR
  U[Запит / spec] --> R{Потрібні факти?}
  R -- так --> RES[researcher]
  RES --> P
  R -- ні --> P[planner]
  P -->|план: хвилі, задачі| O[Головна сесія]
  O -->|задача track=backend| IB[implementer-backend]
  O -->|задача track=ui| IU[implementer-ui]
  IB -->|звіт| O
  IU -->|звіт| O
  O -->|після хвилі: перевірки + ревʼю| O
```

Хвиля 0 — спільні основи (Zod-контракти в обох копіях `vendor/shared`, міграції),
далі хвилі 1..N; задачі однієї хвилі йдуть паралельно й не ділять файли.

## Агенти

### planner
- **Відповідальність:** вивчає модулі, specs, `INSIGHTS.md` і проєктні skills; повертає план. Код і файли не пише.
- **Дозволи:** лише читання + `Skill` для архітектурних skills (`onion-architecture`, `frontend-architecture`, `postgresql-table-design`, `zod`, `security`, `mermaid-diagram`). Skills, що запускають команди чи пишуть файли (`pr-self-review`, `engineering-insights`), не вантажить.
- **Вхід:** запит природною мовою або spec (`docs/specs/<milestone>/SPEC.md`, `<package>/specs/**`).
- **Вихід:** текст у фінальній відповіді (файл не створюється). Розділи: Goal, Non-goals, Global constraints, Context & reuse, Insights, Skills audit, Contracts, Waves, Tasks (T1…), Orchestrator follow-ups, Risks, Open questions. Кожна задача: track, wave, files owned, skills, acceptance, verify.
- **Споживач:** головна сесія → `implementer-*`.

### implementer-backend / implementer-ui
- **Відповідальність:** рівно **одна** задача з затвердженого плану. Тест → реалізація → verify → фінальний регресійний прогін. Не планує, не комітить, не пушить.
- **Відмінності:** backend працює в `server/` і `reviewer-core/` (pnpm / npm, міграції, контракти у хвилі 0); UI — у `client/` (pnpm, додатково `lint`; спільні точки `messages/**`, `keys.ts`, `nav.ts` — тільки якщо задача ними володіє).
- **Дозволи:** запис лише у **Files owned**. Git-запис, інсталяції, `.env`/конфіги, субагенти — заборонені. Обмеження на Bash — **на рівні промпту**, hook-ів немає.
- **Вхід (обовʼязково в промпті):** ID задачі, goal, Files owned, read-only context, interfaces, steps, skills, acceptance, verify. Немає Files owned / Acceptance / Verify → `NEEDS_CONTEXT`.
- **Вихід:** короткий звіт зі статусом `DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`: змінені файли, застосовані insights, результати verify, `Decisions under ambiguity`, відхилення від плану, пропозиції для `INSIGHTS.md` (самі `INSIGHTS.md` не пишуть). UI додає `Where to check` (URL).
- **Артефакти на диску:** лише файли з Files owned.

### researcher
- **Відповідальність:** відповідає на питання про репозиторій (де/як/чому реалізовано) або зовнішній світ (docs, changelog, стандарти). Нічого не змінює.
- **Дозволи:** читання, `Bash` лише для read-only команд (`ls`, `grep`, `git log/show/blame/diff`, `jq`…; обмеження — на рівні промпту), `WebSearch`/`WebFetch`. Skills і субагенти заборонені. У зовнішніх запитах не використовує імʼя користувача, email, назву репо чи приватний код.
- **Вхід:** конкретне питання. Якщо питання розмите — спочатку **interview mode**: через `AskUserQuestion`, а як субагент — повертає блок `Need clarification before research` із запитаннями й дефолтом.
- **Вихід:** структурований звіт (текст). Тип A — `Repo research`, тип B — `External research`, змішаний — один звіт із двома блоками доказів. Завжди: TL;DR, conclusions з confidence і evidence (`file:line` / URL), `Not found / unverified`.

## Спільні угоди

- **Мова відповіді** = мова запиту; код, шляхи й ідентифікатори — англійською.
- **Нічого не вигадувати:** кожен модуль/файл/ключ існує або позначений `NEW`; кожен висновок має доказ.
- **Skills — це guidance**, а не привід мігрувати наявний код.
- **`INSIGHTS.md`** пише лише головна сесія (`engineering-insights`); паралельні агенти лише повертають інсайти у звіті.
- **Контракти** живуть у двох копіях (`server/src/vendor/shared`, `client/src/vendor/shared`), змінюються лише у хвилі 0; перевірка — `scripts/check-contracts.sh`.

## Джерела правил

Нижче — на чому ґрунтуються правила `planner` та `implementer-*`. Розділено на
**підтверджені в репозиторії** і **зовнішні/непідтверджені**.

### Підтверджені в репозиторії

| Джерело | Які правила з нього |
|---|---|
| [`AGENTS.md`](../../AGENTS.md) (корінь) | порядок читання (`AGENTS.md` пакета → `INSIGHTS.md`), два байт-ідентичні набори контрактів, `scripts/check-contracts.sh`, заборона чіпати `server/clones/**`, секрети лише через `LocalSecretsProvider`, команди з теки пакета (pnpm vs npm) |
| `<package>/AGENTS.md`, `<package>/CLAUDE.md` | обовʼязкове читання перед роботою; `Read` не розгортає `@AGENTS.md`, тому читаються обидва файли |
| [`TESTING.md`](../../TESTING.md) | planner читає його на кроці Orient; правила іменування/розміщення тестів |
| `<package>/INSIGHTS.md` | розділ «Insights lookup» у planner, «Insights to read» і поле `Plan-changing insight` у звіті implementer; superseded-записи не цитуються; «код важливіший за запис» |
| [`.claude/skills/*`](../skills/README.md) | колонка «Skills» у planner та обох implementer; правило «skills — guidance, не міграції» (задано в самих промптах агентів) |
| [`.claude/skills/pr-self-review/routing.json`](../skills/pr-self-review/routing.json) | planner, Step 2: єдине джерело відповідності skill ↔ файли (`groups.backend/ui/security`) |
| [`docs/specs/m2-skills/PLAN.md`](../../docs/specs/m2-skills/PLAN.md) | еталон стилю плану для planner |
| [`docs/improvement-plan.md`](../../docs/improvement-plan.md) | формат «Evidence / Do / Why» у планах і мінімальний footprint (адитивні зміни) |
| [`.claude/skills/engineering-insights`](../skills/engineering-insights) | чому implementer не пише `INSIGHTS.md` (append-only файл, паралельні записи конфліктують) |
| [`.claude/skills/pr-self-review`](../skills/pr-self-review/SKILL.md) і [`.claude/settings.json`](../settings.json) | чому implementer не комітить/не пушить: push гейтиться hook-ом і self-review, який запускає головна сесія |

### Зовнішні / непідтверджені

У файлах агентів посилань на зовнішні джерела **немає**, тож походження нижче —
припущення за збігом патернів, а не цитата. Перевірте й додайте посилання, якщо
вони були вихідними.

| Патерн у правилах | Імовірне походження |
|---|---|
| Фронтматер агентів (`tools`, `disallowedTools`, `model`, `effort`, `maxTurns`, `color`) | документація Claude Code про subagents (`code.claude.com/docs/en/sub-agents`) |
| Статуси `DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED`, один свіжий субагент на задачу, ревʼю після задачі у два вердикти (відповідність spec + якість коду) | практики subagent-driven development (плагін *superpowers*) |
| Плани без плейсхолдерів, TDD-порядок у задачі, точні шляхи й acceptance | практики writing-plans (плагін *superpowers*) |
| Хвилі з володінням файлами (кожен файл — одна задача в хвилі) | загальний підхід до паралельних агентів; у репо власного джерела немає |

## Як змінювати цей набір

- Змінили `tools`/`model`/статуси/формат звіту в агенті — оновіть відповідний рядок тут.
- Формат плану planner і формат вхідної задачі implementer — це **контракт**: правте обидва боки разом.
Створи README.md у .claude/agents/. Опиши наявних агентів, їхню відповідальність, дозволи, модель, вхідні та вихідні артефакти. Для planner та implementer додай джерела, на яких ґрунтуються їхні правила. Не дублюй повний текст агентів — README має бути картою набору.
