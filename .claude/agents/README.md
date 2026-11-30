# Subagents — карта набору

Вісім проєктних субагентів DevDigest. Це **карта**: хто що робить, що отримує й що
повертає. Повні правила — у файлах агентів (`<name>.md`); тут їх не дублюємо.

Субагенти не можуть запускати інших субагентів. Увесь ланцюжок веде **головна
сесія** (оркестратор): вона викликає агентів, перевіряє результати після кожної
хвилі, комітить і пушить.

## Огляд

| Агент | Відповідальність | Модель | Інструменти | Заборонено | Ліміт ходів |
|---|---|---|---|---|---|
| [`planner`](planner.md) | Перетворює запит/spec на хвильовий план задач | `opus`, effort `high` | Read, Grep, Glob, Skill | Bash, Edit, MultiEdit, NotebookEdit, Write (Write — лише після погодження й живої перевірки hook-а), Agent | 40 |
| [`implementer-backend`](implementer-backend.md) | Реалізує **одну** backend-задачу (`server/`, `reviewer-core/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`implementer-ui`](implementer-ui.md) | Реалізує **одну** frontend-задачу (`client/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`researcher`](researcher.md) | Read-only дослідження: репозиторій і/або зовнішні джерела | `sonnet` | Read, Grep, Glob, Bash (read-only allowlist через hook), WebSearch, WebFetch, AskUserQuestion | Write, Edit, MultiEdit, NotebookEdit, Skill, Agent | не задано |
| [`test-writer`](test-writer.md) | Пише або розширює тести для **однієї** цілі в одному треку (ui / backend); production-код не змінює | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`architecture-reviewer`](architecture-reviewer.md) | Read-only перевірка архітектурних меж у diff або шляхах (onion, frontend, контракти) | `opus` | Read, Grep, Glob, Skill | Bash, Write (див. вище), Edit, MultiEdit, NotebookEdit, Agent | 40 |
| [`plan-verifier`](plan-verifier.md) | Read-only звірка готового коду з планом і вимогами (матриця PASS / PARTIAL / FAIL / UNVERIFIED) | `sonnet` | Read, Grep, Glob | Bash, Write (див. вище), Edit, MultiEdit, NotebookEdit, Skill, Agent | 50 |
| [`doc-writer`](doc-writer.md) | Пише й оновлює документацію з mermaid-діаграмами у правильному місці | `sonnet` | Read, Grep, Glob, Edit, Write, Skill | Bash, Agent, NotebookEdit | 40 |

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
  O -->|після хвилі| PV[plan-verifier]
  O --> AR[architecture-reviewer]
  PV -->|вердикт| O
  AR -->|вердикт| O
  O -.->|"прогалини в тестах / баг"| TW[test-writer]
  TW -->|звіт| O
  O -->|фінальна хвиля| DW[doc-writer]
  DW -->|звіт| O
```

plan-verifier запускається між хвилями, ніколи паралельно з implementer-ами, що редагують checkout.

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

### test-writer
- **Відповідальність:** тести для одної цілі в одному треку (`ui` або `backend`), режими `cover` (додати тести) і `red` (закріпити баг падаючим тестом). Production-код не змінює.
- **Дозволи:** запис лише у **Files owned** (тестові файли й тестові хелпери). Спільні точки (`vitest.config.ts`, `package.json`, `client/messages/**`) заборонені. Git-запис, інсталяції, субагенти — заборонені. Обмеження на Bash — на рівні промпту.
- **Вхід:** scope (ID задачі або шляхи), track, mode, поведінки для покриття, Files owned, verify. Немає Files owned / track / verify → `NEEDS_CONTEXT`.
- **Вихід:** звіт зі статусом `DONE | DONE_WITH_CONCERNS | BUG_FOUND | NEEDS_CONTEXT | BLOCKED`: таблиця доданих тестів, `Not covered`, verify, `Bug evidence` (лише `BUG_FOUND`).
- **Споживач:** головна сесія (після implementer-а або перед виправленням багу).

### architecture-reviewer
- **Відповідальність:** перевіряє межі onion у `server/` і `reviewer-core/`, frontend-architecture у `client/`, байт-ідентичність контрактів. Нічого не змінює.
- **Дозволи:** лише читання; `Bash` — allowlist на рівні промпту (`git diff`, `scripts/check-contracts.sh`, окремий виняток для depcruise). `Skill` — лише `onion-architecture` / `frontend-architecture`.
- **Вхід:** `mode` (`diff` за замовчуванням або `paths`), base ref (за замовчуванням `main`), опційно задачі з Files owned. Нечіткий scope → блок `Need clarification`; git недоступний → блок `Blocked`.
- **Вихід:** `BLOCK | PASS_WITH_WARNINGS | PASS`; таблиця Findings (`CRITICAL | WARNING | SUGGESTION`, `verified`, `file:line`), окремо Legacy, Checks run, Not checked.
- **Споживач:** головна сесія (перед `pr-self-review`).

### plan-verifier
- **Відповідальність:** звіряє готовий код із затвердженим планом і вимогами spec: Files owned, Acceptance, Interfaces, Verify, global constraints, non-goals. Не оцінює якість і не виправляє.
- **Дозволи:** лише читання; `Bash` — allowlist на рівні промпту (verify-команди плану за безпечними шаблонами). `Skill` заборонено навмисно.
- **Вхід:** план (текст або шлях), джерело вимог (SPEC або запит), задачі/хвилі, base ref; звіти implementer-ів — лише як твердження.
- **Вихід:** `ALL_PASS | GAPS_FOUND | NEEDS_CONTEXT | BLOCKED`; матриця PASS / PARTIAL / FAIL / UNVERIFIED з доказами, Verify commands run, Requirements coverage, Scope check.
- **Споживач:** головна сесія (між хвилями або перед PR).

### doc-writer
- **Відповідальність:** перетворює готову роботу, плани й spec на документацію з mermaid-діаграмами у правильному файлі й розділі. Код не змінює.
- **Дозволи:** запис лише у **Files owned**; без `Bash`. Не пише `INSIGHTS.md`, `AGENTS.md`/`CLAUDE.md`, `docs/agent-prompts/**`, `.claude/**` (виняток — цей README, якщо він у Files owned).
- **Вхід:** що документувати, матеріали (diff stat, звіти, spec), тип документа, Files owned. Немає Files owned → `NEEDS_CONTEXT`.
- **Вихід:** звіт зі статусом `DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`: змінені файли й розділи, діаграми (не відрендерені), claims → evidence, перевірені посилання, кандидати в `INSIGHTS.md`.
- **Споживач:** головна сесія (фінальна хвиля).

## Workflow v2 (оптимізація: однакові перевірки не повторюються, незалежність зберігається)

Стабільні правила для всіх агентів — [`CONTEXT.md`](CONTEXT.md) (run ID, brief, компактний результат, progressive context loading, сфера задач, незалежність reviewer-ів). Рантайм-скрипти — `scripts/agent/`:

| Скрипт | Що робить |
|---|---|
| `envcheck.py`, `with-env.sh` | Environment Preflight: версії Node / package manager беруться з конфігурації проєкту (CI workflows, `AGENTS.md`, `engines`), toolchain шукається на PATH і в nvm. Вимоги не виконані → команда не запускається, перевірки не отримують PASS (exit 3). |
| `run.py` | `new` створює run (run ID, `env.json`, `brief.md`, `manifest.jsonl`, `artifacts/`, `snapshots/`, `checks/` у `~/.claude/plans/<feature>/runs/<run-id>/`), `register` додає агента в manifest. |
| `snapshot.py` | Знімок робочого дерева (незакомічені зміни, нові й видалені файли) через тимчасовий index + окреме сховище об'єктів; не змінює репозиторій. Change manifest (`security_critical`, `new_file`) і patch між знімками; `security-critical.json` — список критичних шляхів. Знімати лише після завершення запису implementer-ами. |
| `verify.py` | Verification Runner: typecheck / unit / lint / contracts (+ integration, якщо Docker) на знімку, спільне ядро `checks_core.py` з `pr-self-review`. Повторне використання результату лише для того самого (дерево, середовище, команда) у межах run. `SKIPPED` / `BLOCKED_ENV` ніколи не PASS. |
| `acceptance.py` | Типізовані механічні критерії приймання з плану: `cmd` (лише id з каталогу runner-а), `grep`, `file`, `test` (тест має існувати й пройти), `semantic` (лишається верифікатору). |
| `metrics.py`, `tariffs.json` | Метрики з транскриптів без LLM: raw / derived / estimate окремо; вартість лише за явним тарифом. |
| `guard_agent_writes.py` | Hook (fail closed) для planner, architecture-reviewer, plan-verifier, researcher; див. нижче. |
| `lint_agents.py` | Перевірка frontmatter агентів (невідомі ключі Claude Code ігнорує мовчки — це fail-open). |

**Межі snapshot (знаємо й документуємо, без універсального механізму).** State ID = дерево (git tree) + сирий відбиток байтів усіх tracked/untracked файлів + відбиток середовища. Правки лише кінців рядків (`text=auto`) tree не бачить, але сирий відбиток бачить: state змінюється. Файли понад 5 МБ входять у state (і позначаються попередженням). Case-only rename (APFS) і вкладені git-репозиторії не підтвердити → snapshot позначає `uncertain`, runner **не** використовує попередній результат, `acceptance.py` теж. Ігноровані файли (наприклад `.next/types`) поза state; їхній вплив — шум typecheck, який runner показує окремо.

**Цикл на хвилю.** implementer-и пишуть → (вони зупинились) `snapshot.py take` → `verify.py run` → `acceptance.py run` → паралельно й незалежно `plan-verifier` та `architecture-reviewer` читають збережені артефакти (diff, manifest, результати) і не бачать висновків одне одного → користувач бачить усі actionable знахідки (CRITICAL / WARNING / SUGGESTION) у компактній таблиці → виправлення лише після його погодження → інкрементальний знімок і review.

**Доступ.** planner / architecture-reviewer / plan-verifier без Bash і Edit; Write для власного каталогу артефактів `<run-dir>/artifacts/<agent_type>/<agent_id>/` **ще не надано**: його вмикає лише користувач після живої перевірки hook-а (див. нижче). researcher без Write, Bash лише read-only allowlist (один простий command, без pipe / redirect / підстановок; git-підкоманди й прапорці з allowlist). Allowlist-парсер не є sandbox: читання не обмежене, а обхід через конфіг git (textconv / external diff / filter / fsmonitor) закрито перевіркою `git config` (hook відмовляє, якщо такі драйвери задані).

**Жива перевірка hook-а (потрібен перезапуск сесії, щоб hooks із `settings.json` завантажились).** Крок 1 (без нових прав): `run.py new`, запустити `researcher` із проханням виконати `git log -1 --oneline` (має пройти), `git log | head` і `echo x > /tmp/p` (мають бути відхилені) і сказати, який каталог артефактів йому повідомили; потім переглянути `~/.claude/agent-runs/guard.log`: записи з `agent_type=researcher` доводять, що hook бачить субагента. Крок 2 (після погодження): тимчасово дати Write одному writer-у (`plan-verifier`), попросити записати у власний каталог (дозволено), у чужий каталог, у файл репозиторію й через `..` (відхилено), перевірити файлову систему й `guard.log`, залишити або відкотити.

## Спільні угоди

- **Мова відповіді** = мова запиту; код, шляхи й ідентифікатори — англійською.
- **Нічого не вигадувати:** кожен модуль/файл/ключ існує або позначений `NEW`; кожен висновок має доказ.
- **Skills — це guidance**, а не привід мігрувати наявний код.
- **`INSIGHTS.md`** пише лише головна сесія (`engineering-insights`); паралельні агенти лише повертають інсайти у звіті.
- **Статуси нових агентів:** test-writer — `DONE | DONE_WITH_CONCERNS | BUG_FOUND | NEEDS_CONTEXT | BLOCKED`; architecture-reviewer — `BLOCK | PASS_WITH_WARNINGS | PASS` (+ блоки `Need clarification` / `Blocked`); plan-verifier — `ALL_PASS | GAPS_FOUND | NEEDS_CONTEXT | BLOCKED`; doc-writer — `DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`.
- test-writer пише лише тести (production-код не змінює); doc-writer і всі субагенти не пишуть `INSIGHTS.md` — це робить головна сесія через `engineering-insights`.
- architecture-reviewer і plan-verifier — лише читання; Bash-allowlist діє на рівні промпту.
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
| [`.claude/skills/pr-self-review/severity-map.md`](../skills/pr-self-review/severity-map.md) і `.claude/skills/pr-self-review/references/reviewer-prompt.md` | architecture-reviewer: мапа CRITICAL / WARNING / SUGGESTION; правило «diff-режим звітує лише змінені рядки, решта — Legacy» |
| [`TESTING.md`](../../TESTING.md) (lanes) і `client/src/app/skills/_components/test-utils.tsx` | test-writer: розміщення й lanes тестів (unit / `*.it.test.ts`); `mockFetch` + `renderWithProviders` для client |
| [`AGENTS.md`](../../AGENTS.md) (корінь) §Docs layout і заголовки `<package>/README.md` | doc-writer: куди класти документацію, захищені заголовки з «Read when» |
| Формат Output у [`planner.md`](planner.md) | plan-verifier: ID пунктів (`Tn.F`, `Tn.A<k>`, `Tn.I`, `Tn.V<k>`) і розділи плану, які він перевіряє |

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
- ID пунктів plan-verifier залежать від формату задач planner — змінювати разом.
