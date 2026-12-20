# Subagents — карта набору

Дев'ять проєктних субагентів DevDigest. Це **карта**: хто що робить, що отримує й що
повертає. Повні правила — у файлах агентів (`<name>.md`); тут їх не дублюємо.

Субагенти не можуть запускати інших субагентів. Увесь ланцюжок веде **головна
сесія** (оркестратор): вона викликає агентів, перевіряє результати після кожної
хвилі, комітить і пушить.

## Огляд

| Агент | Відповідальність | Модель | Інструменти | Заборонено | Ліміт ходів |
|---|---|---|---|---|---|
| [`implementation-planner`](implementation-planner.md) | Перетворює approved spec на `plan.md` у теці фічі (lite / standard; single-agent за замовчуванням) | `opus`, effort `high` | Read, Grep, Glob, Skill, AskUserQuestion, Write, Edit, MultiEdit | Bash, NotebookEdit, Agent (Write/Edit — лише `<feature-dir>/plan.md`, і лише поки SPEC approved та цілий; approved PLAN незмінний, hook) | 40 |
| [`implementer-backend`](implementer-backend.md) | Реалізує **одну** backend-задачу (`server/`, `reviewer-core/`, `mcp/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`implementer-ui`](implementer-ui.md) | Реалізує **одну** frontend-задачу (`client/`) | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`researcher`](researcher.md) | Read-only дослідження: репозиторій і/або зовнішні джерела | `sonnet` | Read, Grep, Glob, Bash (read-only allowlist через hook), WebSearch, WebFetch, AskUserQuestion | Write, Edit, MultiEdit, NotebookEdit, Skill, Agent | не задано |
| [`test-writer`](test-writer.md) | Пише або розширює тести для **однієї** цілі в одному треку (ui / backend); production-код не змінює | `sonnet` | Read, Grep, Glob, Edit, Write, Bash, Skill | Agent, NotebookEdit | 60 |
| [`architecture-reviewer`](architecture-reviewer.md) | Read-only перевірка архітектурних меж у diff або шляхах (onion, frontend, контракти) | `opus` | Read, Grep, Glob, Skill | Bash, Edit, MultiEdit, NotebookEdit, Agent; Write — лише у власний каталог артефактів, коли main його надасть (hook) | 40 |
| [`plan-verifier`](plan-verifier.md) | Read-only звірка готового коду з планом і вимогами (матриця PASS / PARTIAL / FAIL / UNVERIFIED) | `sonnet` | Read, Grep, Glob | Bash, Edit, MultiEdit, NotebookEdit, Skill, Agent; Write — лише у власний каталог артефактів, коли main його надасть (hook) | 50 |
| [`doc-writer`](doc-writer.md) | Пише й оновлює документацію з mermaid-діаграмами у правильному місці | `sonnet` | Read, Grep, Glob, Edit, Write, Skill | Bash, Agent, NotebookEdit | 40 |
| [`spec-creator`](spec-creator.md) | Інтерв'ю + аналіз дизайнів → один `spec.md` (EARS) у теці фічі `specs/<slug>/` (2+ модулі) або `<package>/specs/<slug>/`; у фонових subagent-ів може не бути `AskUserQuestion` → питання повертає головній сесії | `opus`, effort `high` | Read, Grep, Glob, Write, Edit, MultiEdit, AskUserQuestion, Skill | Bash, NotebookEdit, Agent (Write/Edit — лише `<feature-dir>/spec.md` теки, прив'язаної до run; approved spec незмінний, hook) | 50 |

## Потік роботи

```mermaid
flowchart LR
  U[Запит / spec] -.->|немає spec| SC[spec-creator]
  SC -.-> U
  U --> R{Потрібні факти?}
  R -- так --> RES[researcher]
  RES --> P
  R -- ні --> P[implementation-planner]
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

Повний контракт кожного агента (вхід, вихід, права, правила) — **лише у його файлі** `.claude/agents/<name>.md`; тут не дублюється.

| Агент | Роль | Пише | Споживач |
|---|---|---|---|
| `spec-creator` | інтерв'ю + аналіз дизайнів → `spec.md` (EARS, AC-id) | один файл у теці фічі run-у | користувач затверджує (`specs.py approve`) |
| `researcher` | факти про репо / зовнішній світ | нічого (лише звіт) | planner, головна сесія |
| `implementation-planner` | approved spec → `plan.md` (lite/standard, single/multi-agent, typed acceptance) | один файл у теці фічі | `plan_lint.py`, користувач |
| `test-writer` | locked acceptance-тести (RED) до реалізації; `cover`/`red` пізніше | лише тести (Files owned) | `lock_tests.py`, implementer |
| `implementer-backend` / `implementer-ui` | рівно одна задача плану; locked-тести лише читання | лише Files owned | runner, ревʼюери |
| `architecture-reviewer` | межі шарів, контракти; режими `diff` / `paths` / `plan` | артефакт run-у | головна сесія, pr-self-review (повторно використовує вердикт) |
| `plan-verifier` | один раз на фінальному gate: AC → locked-тест → докази runner-а | артефакт run-у | головна сесія |
| `doc-writer` | README / docs з mermaid; **ніколи SPEC/PLAN** | лише Files owned | головна сесія |

## Запуск усього ланцюжка

Скіл [`/sdd`](../skills/sdd/SKILL.md) проводить головну сесію через усі фази цієї карти (spec → plan → RED → хвилі → final gate → fix loop → finish) з зупинками для користувача; деталі, виклики скриптів і resume — у файлах скіла.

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
| `session_report.py` | Звіт про одну сесію без manifest: субагенти знаходяться з головного транскрипту; токени за ролями (uncached input / output / cache write / cache read окремо), частка й оцінка вартості, прапорці аномалій, дублювання читань, порівняння з попереднім запуском. Використовує скіл `workflow-retro`; дані → `~/.claude/plans/<feature>/runs/<session>/retro.json`. |
| `guard_agent_writes.py` | Hook (fail closed) для implementer-ів, test-writer, doc-writer (locked-тести й службовий стан), spec-creator, implementation-planner (один файл у теці фічі run-у), architecture-reviewer, plan-verifier (артефакти), researcher; див. нижче. |
| `lock_tests.py`, `red_check.py` | (`verify.py` додає перевірку `locked` автоматично, коли є manifest) RED-перевірка (попереджає про однакові назви тестів; assertion / `NOT_IMPLEMENTED` — правильна причина; import/syntax/green/untagged — відмова) і блокування acceptance-тестів: sha256-manifest + seal поза репо, `verify` fail closed (змінено/видалено/перейменовано/підмінено = FAIL). |
| `evidence.py` | Повторне використання доказів: результат runner-а для ТОГО САМОГО state id і команди (pr-self-review не ганяє typecheck/lint повторно), вердикт architecture-reviewer `PASS*` (pr-self-review пропускає onion/frontend для тих самих файлів). `BLOCK`, інший state, SKIPPED/BLOCKED, `uncertain` → ніколи не reuse. `record-arch` фіксує вердикт. |
| `plan_lint.py` | Детермінована перевірка плану проти spec (замість агента): spec approved і цілий, кожен AC покритий задачею й тестом, `cmd` лише з каталогу runner-а (нотатка, якщо `unit`/`integration` без шляху ганяє всю lane), locked-тести не у Files owned, контракти лише у Wave 0, у multi-режимі немає спільних файлів у хвилі. Fail closed. |
| `specs.py` | `next` (slug dir; errors if it exists), `lint`, `check` (до STOP 1; errors: немає AC, повтор id, AC поза Verification → exit 1; advisory warnings: дублі / кілька `shall`, > 12 AC, поріг `--max-acs` / `SPEC_MAX_ACS`; `approve` його не викликає), `approve` / `verify` (sha256 поза репо; fail closed) для SPEC і PLAN. |
| `lint_agents.py` | Перевірка frontmatter агентів (невідомі ключі Claude Code ігнорує мовчки — це fail-open). |

**Межі snapshot (знаємо й документуємо, без універсального механізму).** State ID = дерево (git tree) + сирий відбиток байтів усіх tracked/untracked файлів + відбиток середовища. Правки лише кінців рядків (`text=auto`) tree не бачить, але сирий відбиток бачить: state змінюється. Файли понад 5 МБ входять у state (і позначаються попередженням). Case-only rename (APFS) і вкладені git-репозиторії не підтвердити → snapshot позначає `uncertain`, runner **не** використовує попередній результат, `acceptance.py` теж. Ігноровані файли (наприклад `.next/types`) поза state; їхній вплив — шум typecheck, який runner показує окремо.

**Цикл на хвилю.** implementer-и пишуть → (вони зупинились) `snapshot.py take` → `verify.py run` → `acceptance.py run` → паралельно й незалежно `plan-verifier` та `architecture-reviewer` читають збережені артефакти (diff, manifest, результати) і не бачать висновків одне одного → користувач бачить усі actionable знахідки (CRITICAL / WARNING / SUGGESTION) у компактній таблиці → виправлення лише після його погодження → інкрементальний знімок і review.

**Доступ.** spec-creator і implementation-planner пишуть по одному файлу в теці фічі, прив'язаній до run (live-перевірено 07.12.2026). architecture-reviewer / plan-verifier без Bash і Edit; Write для власного каталогу артефактів `<run-dir>/artifacts/<agent_type>/<agent_id>/` **ще не надано** (потребує окремої live-перевірки, див. нижче). researcher без Write, Bash лише read-only allowlist (один простий command, без pipe / redirect / підстановок; git-підкоманди й прапорці з allowlist). Allowlist-парсер не є sandbox: читання не обмежене, а обхід через конфіг git (textconv / external diff / filter / fsmonitor) закрито перевіркою `git config` (hook відмовляє, якщо такі драйвери задані).

**Жива перевірка hook-а (потрібен перезапуск сесії, щоб hooks із `settings.json` завантажились).** Крок 1 (без нових прав): `run.py new`, запустити `researcher` із проханням виконати `git log -1 --oneline` (має пройти), `git log | head` і `echo x > /tmp/p` (мають бути відхилені) і сказати, який каталог артефактів йому повідомили; потім переглянути `~/.claude/agent-runs/guard.log`: записи з `agent_type=researcher` доводять, що hook бачить субагента. Крок 2 (після погодження): тимчасово дати Write одному writer-у (`plan-verifier`), попросити записати у власний каталог (дозволено), у чужий каталог, у файл репозиторію й через `..` (відхилено), перевірити файлову систему й `guard.log`, залишити або відкотити.

## Спільні угоди

- **Мова відповіді** = мова запиту; код, шляхи й ідентифікатори — англійською.
- **Нічого не вигадувати:** кожен модуль/файл/ключ існує або позначений `NEW`; кожен висновок має доказ.
- **Skills — це guidance**, а не привід мігрувати наявний код.
- **`INSIGHTS.md`** пише лише головна сесія (`engineering-insights`); паралельні агенти лише повертають інсайти у звіті.
- **Статуси нових агентів:** test-writer — `DONE | DONE_WITH_CONCERNS | BUG_FOUND | NEEDS_CONTEXT | BLOCKED`; architecture-reviewer — `BLOCK | PASS_WITH_WARNINGS | PASS` (+ блоки `Need clarification` / `Blocked`); plan-verifier — `ALL_PASS | GAPS_FOUND | NEEDS_CONTEXT | BLOCKED`; doc-writer — `DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED`.
- test-writer пише лише тести (production-код не змінює); doc-writer і всі субагенти не пишуть `INSIGHTS.md` — це робить головна сесія через `engineering-insights`.
- architecture-reviewer і plan-verifier — лише читання, без Bash.
- **Контракти** живуть у двох копіях (`server/src/vendor/shared`, `client/src/vendor/shared`), змінюються лише у хвилі 0; перевірка — `scripts/check-contracts.sh`.

## Джерела правил

Нижче — на чому ґрунтуються правила `implementation-planner` та `implementer-*`. Розділено на
**підтверджені в репозиторії** і **зовнішні/непідтверджені**.

### Підтверджені в репозиторії

| Джерело | Які правила з нього |
|---|---|
| [`AGENTS.md`](../../AGENTS.md) (корінь) | порядок читання (`AGENTS.md` пакета → `INSIGHTS.md`), два байт-ідентичні набори контрактів, `scripts/check-contracts.sh`, заборона чіпати `server/clones/**`, секрети лише через `LocalSecretsProvider`, команди з теки пакета (pnpm vs npm) |
| `<package>/AGENTS.md`, `<package>/CLAUDE.md` | обовʼязкове читання перед роботою; `Read` не розгортає `@AGENTS.md`, тому читаються обидва файли |
| [`TESTING.md`](../../TESTING.md) | implementation-planner читає його на кроці Orient; правила іменування/розміщення тестів |
| `<package>/INSIGHTS.md` | розділ «Insights lookup» у implementation-planner, «Insights to read» і поле `Plan-changing insight` у звіті implementer; superseded-записи не цитуються; «код важливіший за запис» |
| [`.claude/skills/*`](../skills/README.md) | колонка «Skills» у implementation-planner та обох implementer; правило «skills — guidance, не міграції» (задано в самих промптах агентів) |
| [`docs/specs/m2-skills/PLAN.md`](../../docs/specs/m2-skills/PLAN.md) | еталон стилю плану для implementation-planner |
| [`docs/improvement-plan.md`](../../docs/improvement-plan.md) | формат «Evidence / Do / Why» у планах і мінімальний footprint (адитивні зміни) |
| [`.claude/skills/engineering-insights`](../skills/engineering-insights) | чому implementer не пише `INSIGHTS.md` (append-only файл, паралельні записи конфліктують) |
| [`.claude/skills/pr-self-review`](../skills/pr-self-review/SKILL.md) і [`.claude/settings.json`](../settings.json) | чому implementer не комітить/не пушить: push гейтиться hook-ом і self-review, який запускає головна сесія |
| [`.claude/skills/pr-self-review/severity-map.md`](../skills/pr-self-review/severity-map.md) і `.claude/skills/pr-self-review/references/reviewer-prompt.md` | architecture-reviewer: мапа CRITICAL / WARNING / SUGGESTION; правило «diff-режим звітує лише змінені рядки, решта — Legacy» |
| [`TESTING.md`](../../TESTING.md) (lanes) і `client/src/app/skills/_components/test-utils.tsx` | test-writer: розміщення й lanes тестів (unit / `*.it.test.ts`); `mockFetch` + `renderWithProviders` для client |
| [`AGENTS.md`](../../AGENTS.md) (корінь) §Docs layout і заголовки `<package>/README.md` | doc-writer: куди класти документацію, захищені заголовки з «Read when» |
| Формат Output у [`implementation-planner.md`](implementation-planner.md) | plan-verifier: ID пунктів (`Tn.F`, `Tn.A<k>`, `Tn.I`, `Tn.V<k>`) і розділи плану, які він перевіряє |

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
- Формат плану implementation-planner і формат вхідної задачі implementer — це **контракт**: правте обидва боки разом.
- ID пунктів plan-verifier залежать від формату задач implementation-planner — змінювати разом.

## Валідація та відомі обмеження

Повторювані сценарії, метрики F900 (еталон, не доказ оптимізації), обмеження (hooks fail-open, Bash-фільтр за підрядками) і відкладені перевірки (Architecture Reviewer `plan` live; Plan Verifier PASS після фіксу — UNVERIFIED) → `scripts/agent/validation/SCENARIOS.md`.
