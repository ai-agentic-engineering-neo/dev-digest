# Development Plan: Субагенти test-writer, architecture-reviewer, plan-verifier, doc-writer
Статус: implemented · Дата: 2026-11-29 · Модулі: `.claude/` (агенти, хуки, скіли), `docs/plans/`, кореневий `CLAUDE.md` · Spec: — (це не фіча продукту, тому spec у `<module>/specs/` не потрібна. Письмовий DoD — розділ 1 цього плану)

> **Відхилення від контракту planner ↔ implementer.** Задача не змінює код продукту. Типи кроків тут `HOOK` (`.claude/hooks/agent-guard.py` і тести до нього) та `AGENT-CONFIG` (`.claude/agents/*.md`, README агентів і скілів, `docs/plans/README.md`, `CLAUDE.md`). У таблиці типів у `.claude/agents/README.md` їх немає, тож implementer позначив би кожен крок `BLOCKED — поза контрактом`. Після погодження план виконує **головна сесія вручну**. Агента implementer не запускаємо.

## 1. Мета і Definition of Done
- Мета: додати чотири проєктні субагенти, які закривають етапи після implementer: нові тести, архітектурне рев'ю, звірку коду з планом і spec, документацію. Права кожного агента технічно обмежені режимом хука `agent-guard.py`. Потік і статуси плану описані в `.claude/agents/README.md` і `docs/plans/README.md`.
- DoD:
  - [ ] DoD-1. `agent-guard.py` має режими `test-writer`, `reviewer`, `doc-writer`. Allowlist шляхів і команд точно як у кроці 1. Команда `python3 .claude/hooks/test_agent_guard.py` дає `N/N passed` з exit 0, і кейси `readonly` та `implementer` присутні в таблиці та проходять (кроки 1–2). «Без змін» не перевіряється через `git diff`: обидва файли хука до цього плану не були в git, тож базової точки немає.
  - [ ] DoD-2. Є чотири файли `.claude/agents/{test-writer,architecture-reviewer,plan-verifier,doc-writer}.md`. Frontmatter у кожному відповідає кроку. Режим хука збігається з таблицею. Поля `memory` немає. У reviewer-агентів немає `Write` і `Edit` (кроки 3–6).
  - [ ] DoD-3. У кожному агенті є розділи «Вхід / Крок 0», «Процедура», «Чого не робиш» і фіксований шаблон результату з кроку (кроки 3–6).
  - [ ] DoD-4. `architecture-reviewer` повертає таблицю «Перевірені аспекти» з шістьма фіксованими рядками: межі модулів, залежності, контракти, зв'язність, потік даних, місце складання промпта. Також повертає таблицю знахідок, де кожна знахідка має ID правила (крок 4).
  - [ ] DoD-5. `plan-verifier` повертає матрицю зі статусами `PASS / PARTIAL / MISSING / UNVERIFIED` для кожного DoD, AC, кроку, контракту, тест-плану, передачі й «поза межами». `VERIFIED` ставиться лише тоді, коли всі DoD і AC мають `PASS` (крок 5).
  - [ ] DoD-6. У `.claude/agents/README.md` оновлено «Набір», схему потоку (implementer → test-writer → architecture-reviewer ∥ plan-verifier → doc-writer), розділи нових агентів, таблицю «Хуки». Додано таблицю «Джерела правил» з колонками TW/AR/PV/DW (крок 7).
  - [ ] DoD-7. У `.claude/skills/README.md` в «Path → skills map» є рядки для нових тестів, архітектурного рев'ю й документації (крок 8).
  - [ ] DoD-8. У `docs/plans/README.md` описано умови статусів `implemented` і `verified` та хто що пише для нових агентів. У кореневому `CLAUDE.md` § Agents описано новий потік (кроки 9–10).
  - [ ] DoD-9. Dry-run кожного агента з кроку 11 дає очікуваний результат: блок і позитивний сценарій для writer-агентів, контрольна знахідка для architecture-reviewer, матриця для plan-verifier.

## 2. Використаний контекст
- Spec / ADR: `server/docs/adr/0001-onion-architecture.md` (depcruise, ratchet baseline, built-in Architecture Reviewer). Шаблон spec і AC: `server/specs/README.md`. Життєвий цикл плану: `docs/plans/README.md`.
- Звіти researcher (джерела в розділі 7а):
  - `/private/tmp/claude-501/-Users-gene-Sites-ai-neo-dev-digest/88203737-724a-484f-8876-33f152d07bf6/scratchpad/research/01-test-writer.md`
  - `/private/tmp/claude-501/-Users-gene-Sites-ai-neo-dev-digest/88203737-724a-484f-8876-33f152d07bf6/scratchpad/research/02-reviewers.md`
  - `/private/tmp/claude-501/-Users-gene-Sites-ai-neo-dev-digest/88203737-724a-484f-8876-33f152d07bf6/scratchpad/research/03-doc-writer.md`
- Вимоги наступних задач у файлі `/Users/gene/Sites/ai/neo/dev-digest/prompts`, з урахуванням яких складено формати:
  - п.8: architecture-reviewer і plan-verifier запускаються паралельно після implementer, знахідки не виправляються автоматично;
  - п.9: architecture-reviewer показує «межі модулів, залежності, контракти, зв'язність, потік даних і місце складання промпта», plan-verifier — матрицю «PASS, PARTIAL або MISSING». Тому статуси plan-verifier — `PASS/PARTIAL/MISSING` (плюс `UNVERIFIED`), а не `MET/NOT_MET` зі звіту 02.
- INSIGHTS, які треба застосувати (цитати переносяться в промпти агентів як правила):
  - `server/INSIGHTS.md` § Tool & Library Notes: «`server/package.json` is `skip-worktree` … CI calls `pnpm exec vitest run …` directly» → test-writer і allowlist режиму `reviewer` використовують `pnpm exec vitest run …`, а не `test:unit`.
  - `server/INSIGHTS.md` § Codebase Patterns: «NEVER combine MockUnitOfWork with a real repository; pair it with an in-memory store (see pulls-service.test.ts) or use DrizzleUnitOfWork in *.it.test.ts» → окреме правило в test-writer.
  - `server/INSIGHTS.md` § Tool & Library Notes: «Rate limit is off under `NODE_ENV=test` … cover per-route caps explicitly» → test-writer.
  - `client/INSIGHTS.md` § Codebase Patterns: «ALWAYS pass `{ <ns>, common }` messages when the tree renders RunCostBadge» → test-writer (FUA-S3: тест надає кожен namespace).
  - `client/INSIGHTS.md` § Tool & Library Notes: «Component tests mock `fetch` → a green `pnpm test` doesn't prove the API shape → the e2e suite covers real journeys» → test-writer обирає шар тесту.
  - `client/INSIGHTS.md` § What Doesn't Work: «ALWAYS `import type` from shared and mirror runtime constants in src/lib» → architecture-reviewer перевіряє це в аспекті «Контракти».
  - `client/INSIGHTS.md` § Codebase Patterns: «NEVER assume a green typecheck/test means the layout rules hold; check imports and page size by hand» → architecture-reviewer вручну перевіряє P1/I1/I3 навіть за зеленого `pnpm arch`.
  - `reviewer-core/INSIGHTS.md` § What Doesn't Work: «Prompt-injection defense is the shared `INJECTION_GUARD`, not text filtering» і § Codebase Patterns: «`@devdigest/shared` resolves to `../server/src/vendor/shared`» → аспекти «Місце складання промпта» і «Контракти» в architecture-reviewer.
  - `e2e/INSIGHTS.md` § Recurring Errors: «Flows 02/04/05 fail against a normal dev DB … use `./scripts/e2e.sh`» і § What Doesn't Work: «Never `docker compose down -v`» → test-writer перевіряє нові flow лише через `./scripts/e2e.sh`.
- Зразок у коді:
  - `.claude/agents/planner.md` — read-only каркас frontmatter і стиль Крок 0 → процедура → шаблон;
  - `.claude/agents/implementer.md` — writer-каркас, таблиця «Перевірки» і «Для рецензентів»;
  - `.claude/hooks/agent-guard.py` — fail-closed, `block()`, видалення лапок перед regex;
  - `.claude/hooks/test_agent_guard.py` — табличні кейси.

## 3. Зачеплені модулі та шари
| Модуль | Шар / зона | Файли (існує / новий) | Скіли |
|---|---|---|---|
| `.claude/hooks` | PreToolUse guard | `agent-guard.py` (існує), `test_agent_guard.py` (існує) | — (правила з джерел #1, #2) |
| `.claude/agents` | визначення агентів | `test-writer.md` (новий), `architecture-reviewer.md` (новий), `plan-verifier.md` (новий), `doc-writer.md` (новий), `README.md` (існує) | preload-скіли в розділі 4 |
| `.claude/skills` | карта скілів | `README.md` (існує, змінений у робочому дереві) | — |
| `docs/plans` | життєвий цикл плану | `README.md` (існує) | — |
| корінь | гід для агентів | `CLAUDE.md` (існує, змінений у робочому дереві) | — |

## 4. Контракти
- `@devdigest/shared`: —
- API: —
- DB: —
- UI: —
- Контракт агентів (рішення):

| Агент | `model` | `tools` | `disallowedTools` | `permissionMode` | `skills` (preload) | Режим хука | Обґрунтування |
|---|---|---|---|---|---|---|---|
| `test-writer` | `sonnet` | `Read, Grep, Glob, Edit, Write, Bash, Skill` | `Agent, WebSearch, WebFetch, NotebookEdit` | `acceptEdits` | `engineering-insights`, `react-testing-library` | `test-writer` | Автор, а не суддя. Правильність тесту перевіряє його запуск (червоний/зелений), а потім plan-verifier на opus. Архітектурні скіли не передзавантажує, бо потрібен лише `onion-architecture/references/testing.md` (OA-T1), і він читається через `Read`. `maxTurns: 60` як запобіжник від циклу «червоний тест → правка» (#1) |
| `architecture-reviewer` | `opus` | `Read, Grep, Glob, Bash` | `Write, Edit, NotebookEdit, Skill, Agent, WebSearch, WebFetch` | `plan` | `onion-architecture`, `frontend-ui-architecture` | `reviewer` | Модель відрізняється від моделі автора коду (sonnet), щоб зменшити схильність судді до власних відповідей (#12). Правила з ID і severity є саме в цих двох скілах |
| `plan-verifier` | `opus` | `Read, Grep, Glob, Bash` | `Write, Edit, NotebookEdit, Skill, Agent, WebSearch, WebFetch` | `plan` | — | `reviewer` | Те саме про модель. Правила бере з плану і spec. Скіли не передзавантажує, щоб не підміняти звірку загальними порадами. Якщо крок плану посилається на ID правила, читає SKILL.md через `Read` |
| `doc-writer` | `sonnet` | `Read, Grep, Glob, Edit, Write, Bash` | `Agent, WebSearch, WebFetch, NotebookEdit, Skill` | `acceptEdits` | `mermaid-diagram` | `doc-writer` | Механічна робота з тверджень, які вже мають докази. `mermaid-diagram` можна передзавантажити, бо в ньому немає `disable-model-invocation`. Bash працює як у readonly |

- **Рішення 1: обмеження запису (test-writer, doc-writer).** Беремо нові режими хука з allowlist repo-relative шляхів (крок 1). Альтернативу `Edit(...)` у `settings.json` відкидаємо, бо вона діє на всю сесію, а не на одного агента (#3). Режим документації назвемо `doc-writer`, а не `docwriter` зі звіту 03, щоб назва збігалася з назвою агента.
- **Рішення 2: як reviewer-агенти отримують результати depcruise і `pnpm arch`.** Вводимо вузький режим `reviewer`: readonly плюс точний allowlist команд перевірки (крок 1). Причина: верифікатор має брати ground truth із середовища, а не зі слів автора (#4, #9). Таблиця «Перевірки» з Implementation Report лишається запасним джерелом з позначкою «надано, не перезапущено», якщо команда недоступна (Node 23, відсутній Docker). Цей режим спільний для architecture-reviewer і plan-verifier.

## 5. Кроки

### Крок 1. Нові режими в agent-guard.py
- Тип: `HOOK` (відхилення від контракту)
- Модуль / файли: `.claude/hooks/agent-guard.py` (існує)
- Що зробити:
  1. **Docstring і повідомлення про невідомий режим.** Додати режими `test-writer`, `reviewer`, `doc-writer`. Повідомлення: `expected readonly, implementer, test-writer, reviewer or doc-writer`.
  2. **Хелпер `rel_path(path, cwd)`.**
     - `root = os.environ.get("CLAUDE_PROJECT_DIR") or cwd`;
     - відносний `path` склеюється з `cwd`;
     - до обох шляхів застосувати `os.path.realpath`, щоб символьне посилання `.cursor/skills → ../.claude/skills` не обходило перевірку;
     - повернути POSIX-шлях відносно `root`;
     - якщо шлях виходить за `root` (починається з `..`), повернути `None` і заблокувати виклик.
  3. **Файлові інструменти (`Edit, Write, MultiEdit, NotebookEdit`).**
     - `reviewer` → блок, як у `readonly`.
     - `test-writer` → спершу наявні блоки за basename (baseline-файли, `INSIGHTS.md`), потім дозволити лише шляхи, що повністю збігаються з одним із патернів:
       - `^client/src/(?!vendor/).+\.test\.tsx?$`
       - `^client/src/test/.+\.tsx?$`
       - `^server/test/.+\.ts$`
       - `^server/src/.+\.test\.ts$`
       - `^reviewer-core/test/.+\.ts$`
       - `^reviewer-core/src/.+\.test\.ts$`
       - `^e2e/flows/\d{2}-[a-z0-9-]+\.flow\.json$`
       - `^e2e/README\.md$`

       Інакше блок: «test-writer змінює лише тестові файли; потрібна зміна продукту → поверни BLOCKED».
     - `doc-writer` → блок, якщо basename дорівнює `CLAUDE.md` або `INSIGHTS.md`. Далі дозволити лише такі патерни:
       - `^(README|TESTING)\.md$`
       - `^docs/(?!plans/).+\.md$`
       - `^(server|client|reviewer-core|e2e)/README\.md$`
       - `^(server|client|reviewer-core|e2e)/(docs|specs)/.+\.md$`
       - `^(server|client|reviewer-core)/src/.+/README\.md$`

       Інакше блок: «doc-writer пише лише документацію; пропозиції поза зоною — у звіт».
  4. **Bash, `test-writer`.**
     - Застосувати всі правила `implementer`: коміти й push, руйнівні git-команди, `down -v`, baseline-команди, `npm test` в e2e.
     - Блокувати запис файлів через shell, щоб усі записи йшли через Edit/Write, де діє allowlist:
       - `>` / `>>` (крім `/dev/null` і `2>&1`, тим самим regex, що в `readonly`);
       - токени `tee, cp, mv, rm, rmdir, touch, mkdir, truncate, dd, ln, patch`;
       - `sed|perl -i`;
       - `git apply`.
     - Блокувати:
       - `\b(pnpm|npm|yarn)\s+(add|install|i|remove|rm|uninstall|update|up)\b`;
       - `npx`;
       - `pnpm db:(migrate|generate|seed)`;
       - `vitest … (-u|--update)\b`;
       - `\b(node|python3?|perl|ruby)\s+(-e|--eval|-p|--print|-c)\b`;
       - `curl`, `wget`.
     - `node …/append-insight.mjs` дозволено.
  5. **Bash, `doc-writer`.** Ті самі правила, що в `readonly`, без змін: виклик гілки `readonly`.
  6. **Bash, `reviewer`.**
     - Розбити команду на сегменти за `&&`, `;` і `|`.
     - Визначити модуль сегмента: ціль останнього попереднього `cd X` (basename), інакше basename `cwd`.
     - Сегмент, що містить `pnpm|npm|npx|yarn|node`, має повністю (fullmatch, після trim) збігатися з одним патерном. Інакше блок.
       - `pnpm arch`, `pnpm arch:imports`, `pnpm arch:check( --json)?` — модуль `client`.
       - `pnpm typecheck` — `client` або `server`. `npm run typecheck` — `reviewer-core` або `e2e`.
       - `pnpm test` і `pnpm exec vitest run` без аргументів — лише `client`.
       - `pnpm exec vitest run --exclude ['"]\*\*/\*\.it\.test\.ts['"]` — `server`.
       - `npm test` — лише `reviewer-core`.
       - `pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type (err|err-long|json)` — `server`.
     - Сегменти, що лишилися, перевірити правилами `readonly` (редиректи, write-токени, `GIT_WRITE`, `sed -i`, `find -delete`).
     - Явно блокувати навіть тоді, коли сегмент схожий на дозволений: `baseline`, `--update-baseline`, `--output-to`, `-u/--update`, `.it.test` без `--exclude`, `pnpm build`.
     - Відповідати лише сегменту на Python-рівні, а не через `bare`. Лапки в `--exclude '…'` мають значення.
     - *Доповнення після dry-run (крок 11).* Перед дозволеною командою допускається префікс `nvm exec [--silent]` **без версії**: Node береться з кореневого `.nvmrc` (`22`, як у CI). На Node 23 dependency-cruiser не стартує. `nvm exec <версія> …`, `nvm install/alias/uninstall` блокуються, у `readonly` теж. З кореня репозиторію (cwd = `CLAUDE_PROJECT_DIR`, без `cd`) дозволено точний `python3 [-I] .claude/hooks/test_agent_guard.py`: тест лише передає JSON у хук, а жоден агент не може його змінити. Тоді plan-verifier може сам перезапустити DoD-1.
- Скіл → правило: джерело #2 (exit 2 блокує, stderr повертається агенту) і #1 (у frontmatter немає allowlist шляхів). Принцип fail-closed узято з наявного `agent-guard.py:97-103`.
- Перевірка: `python3 -I .claude/hooks/agent-guard.py test-writer < /dev/null; echo $?` → `2` (fail-closed на некоректному вводі). Повний тест — у кроці 2.
- Залежить від: —

### Крок 2. Тести хука
- Тип: `HOOK` (відхилення від контракту)
- Модуль / файли: `.claude/hooks/test_agent_guard.py` (існує)
- Що зробити:
  - **Хелпер `run()`.** Додати параметр `env`. За замовчуванням `{**os.environ, "CLAUDE_PROJECT_DIR": "/repo"}`. Наявні кейси не змінювати.
  - **`test-writer`, allow Edit/Write:**
    - `/repo/client/src/lib/github-urls.test.ts`
    - `/repo/client/src/app/agents/_components/AgentCard/AgentCard.test.tsx`
    - `/repo/client/src/test/fixtures.ts`
    - `/repo/server/test/x.test.ts`
    - `/repo/server/test/x.it.test.ts`
    - `/repo/server/test/helpers/runs.ts`
    - `/repo/server/src/modules/pulls/helpers.test.ts`
    - `/repo/reviewer-core/test/x.test.ts`
    - `/repo/e2e/flows/08-skills.flow.json`
    - `/repo/e2e/README.md`
    - відносний `client/src/lib/a.test.ts` (cwd `/repo`)
  - **`test-writer`, block Edit/Write:**
    - `/repo/client/src/lib/github-urls.ts`
    - `/repo/server/src/adapters/mocks.ts`
    - `/repo/server/src/modules/pulls/service.ts`
    - `/repo/reviewer-core/src/index.ts`
    - `/repo/client/src/vendor/ui/primitives/Markdown.test.tsx`
    - `/repo/client/messages/en/common.json`
    - `/repo/server/vitest.config.ts`
    - `/repo/e2e/run.ts`
    - `/repo/server/INSIGHTS.md`
    - `/repo/client/.fua-baseline.json`
    - `/repo/server/test/../src/app.ts`
    - `/etc/passwd`
    - `/repo/.claude/agents/test-writer.md`
    - `/repo/docs/plans/x.md`
  - **`test-writer`, allow Bash:**
    - `pnpm test`
    - `pnpm exec vitest run --exclude '**/*.it.test.ts'`
    - `pnpm exec vitest run .it.test`
    - `npm run typecheck`
    - `npm test` (cwd `/repo/reviewer-core`)
    - `./scripts/e2e.sh`
    - `git diff --stat`
    - `git status`
    - `node "$CLAUDE_SKILL_DIR/scripts/append-insight.mjs" --module client --section "What Works" --entry "- x"`
  - **`test-writer`, block Bash:**
    - `echo x > client/src/a.ts`
    - `cat a | tee b`
    - `sed -i "" s/a/b/ f`
    - `cp a b`
    - `mv a b`
    - `rm src/a.ts`
    - `git apply p.diff`
    - `git commit -m x`
    - `git stash`
    - `pnpm add vitest`
    - `npm install`
    - `pnpm db:migrate`
    - `pnpm arch:check:baseline`
    - `pnpm exec vitest run -u`
    - `node -e "1"`
    - `curl https://x`
    - `docker compose down -v`
    - `npm test` (cwd `/repo/e2e`)
  - **`reviewer`, allow Bash:**
    - cwd `/repo/client`: `pnpm arch`, `pnpm arch:imports`, `pnpm arch:check --json`, `pnpm typecheck`, `pnpm test`, `pnpm exec vitest run`;
    - cwd `/repo/server`: повна depcruise-команда з `server/CLAUDE.md` з `--output-type err`, `pnpm exec vitest run --exclude '**/*.it.test.ts'`, `pnpm typecheck`;
    - cwd `/repo/reviewer-core`: `npm test`, `npm run typecheck`;
    - cwd `/repo`:
      - `cd client && pnpm arch 2>&1 | tail -20`
      - `git diff main...HEAD --stat`
      - `git diff --name-only HEAD~1...HEAD`
      - `diff -u server/src/vendor/shared/contracts/platform.ts client/src/vendor/shared/contracts/platform.ts`
      - `git blame -L 1,5 x.ts`
      - `rg "import " client/src`
  - **`reviewer`, block:**
    - Edit і Write будь-якого шляху;
    - cwd `/repo/client`:
      - `pnpm arch:check:baseline`
      - `pnpm arch:imports:baseline`
      - `pnpm exec vitest run -u`
      - `pnpm build`
    - cwd `/repo/server`:
      - `pnpm exec vitest run`
      - `pnpm exec vitest run .it.test`
      - `pnpm test`
      - depcruise з `--output-to x.json`
      - `depcruise-baseline src`
    - cwd `/repo/e2e`: `npm test`
    - cwd `/repo`:
      - `pnpm install`
      - `npx depcruise src`
      - `node x.js`
      - `echo x > a.md`
      - `cd client && pnpm arch && rm -rf src`
      - `git commit -m x`
  - **`doc-writer`, allow Edit/Write:**
    - `/repo/README.md`
    - `/repo/TESTING.md`
    - `/repo/docs/agent-prompts/README.md`
    - `/repo/server/README.md`
    - `/repo/server/docs/adr/0002-x.md`
    - `/repo/client/docs/x.md`
    - `/repo/server/specs/M1-run-cost-badge.md`
    - `/repo/server/src/modules/repo-intel/README.md`
    - `/repo/e2e/README.md`
  - **`doc-writer`, block Edit/Write:**
    - `/repo/docs/plans/2026-11-29-x.md`
    - `/repo/CLAUDE.md`
    - `/repo/server/CLAUDE.md`
    - `/repo/server/INSIGHTS.md`
    - `/repo/.claude/agents/README.md`
    - `/repo/.claude/skills/zod/README.md`
    - `/repo/server/src/app.ts`
    - `/repo/client/messages/en/common.json`
    - `/repo/server/docs/x.png`
    - `/outside/a.md`
  - **`doc-writer`, Bash.** Allow: `git log --oneline -5`, `rg "POST /repos" server/src`. Block: `pnpm install`, `npx mmdc -i a.mmd`, `echo x > README.md`.
  - **Кожен новий режим, `ls`.** Allow. Це гарантує, що режим не блокує все підряд.
  - **Fail-closed.** Некоректний ввід для кожного нового режиму → exit 2.
- Скіл → правило: джерело #2. Табличний стиль узято з наявного `test_agent_guard.py`.
- Перевірка: `python3 .claude/hooks/test_agent_guard.py` (з кореня) → останній рядок `N/N passed`, exit 0. Кейси `readonly`/`implementer` присутні: `grep -c '("readonly"\|("implementer"' .claude/hooks/test_agent_guard.py` > 0. *Виправлено після dry-run:* раніше тут була перевірка «`git diff` показує лише додані рядки», але файл не відстежується git, тому її неможливо виконати.
- Залежить від: 1

### Крок 3. Агент test-writer
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/agents/test-writer.md` (новий)
- Що зробити: frontmatter дослівно:
  ```yaml
  ---
  name: test-writer
  description: Автор нових тестів DevDigest для client (компоненти, хуки, helpers — Vitest + React Testing Library), server (unit на фейках із mocks.ts, *.it.test.ts на testcontainers), reviewer-core (unit зі стабом LLMProvider) і, за потреби, e2e-флоу (e2e/flows/*.flow.json). Використовуй після implementer, коли план у розділі «Передача іншим агентам» доручає нові тести, або для явно названої поведінки з критерієм. Пише лише тестові файли, запускає suite модуля і звітує, яка вимога яким тестом покрита. Код продукту не змінює; якщо для тесту потрібна зміна продукту чи новий фейк — повертає BLOCKED.
  model: sonnet
  tools: Read, Grep, Glob, Edit, Write, Bash, Skill
  disallowedTools: Agent, WebSearch, WebFetch, NotebookEdit
  permissionMode: acceptEdits
  maxTurns: 60
  skills:
    - engineering-insights
    - react-testing-library
  hooks:
    PreToolUse:
      - matcher: "Bash|Edit|Write|MultiEdit|NotebookEdit"
        hooks:
          - type: command
            command: python3 -I "$CLAUDE_PROJECT_DIR/.claude/hooks/agent-guard.py" test-writer
  ---
  ```
  Тіло українською, з такими розділами:
  - **Вступ.** Агент пише нові тести, які ловлять регресію, описану в плані або spec. Тести не повторюють реалізацію.
  - **Вхід / Крок 0.**
    - Вхід — один із двох варіантів: (а) шлях до плану зі статусом `implemented` і рядки §8, адресовані test-writer; (б) явний перелік поведінки з критерієм «готово» і цільовими файлами продукту.
    - Якщо план має інший статус або поведінку не названо, повернути «Потрібні уточнення» у форматі researcher.
    - Implementation Report — лише підказка, де шукати код.
  - **Межі запису.** Перелік allowlist із кроку 1. Mocks (`server/src/adapters/mocks.ts`), конфіги vitest, `messages/*.json` і продукт не змінювати → `BLOCKED` з описом потрібної зміни. Новий фейк — це крок `ADAPTER` для implementer (OA-P3). `client/src/vendor/**` не тестувати.
  - **Перед роботою.**
    - Прочитати `<module>/CLAUDE.md`, `INSIGHTS.md` через передзавантажений `engineering-insights`, `TESTING.md` (Philosophy, Conventions) і сусідні тести як зразок: `server/test/pulls-service.test.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/`.
    - Для серверних тестів прочитати `.claude/skills/onion-architecture/references/testing.md` (OA-T1).
    - Для маршрутів викликати `Skill fastify-best-practices` (`inject`, `close()`).
    - Решта скілів — за «Path → skills map».
  - **Вибір шару.** За OA-T1 і TESTING.md:
    - domain → чистий unit без моків;
    - application → фейки `mocks.ts`;
    - SQL і маршрути з БД → `*.it.test.ts`, обов'язково, якщо імпортується `test/helpers/pg.ts`;
    - client → RTL за роллю чи текстом, `userEvent`, мок на межі `src/lib/api.ts` або хука;
    - головна подорож → e2e flow лише з `--url/--text/find`, seeded `acme/payments-api` PR #482, без сабмітів і без `chat`, плюс рядок у coverage-таблиці `e2e/README.md`.
    - Принципи: «typological, not exhaustive», один happy path і одне суттєве граничне поведінка. Не писати тестів «для випадків, які не можуть статися».
  - **Правила з INSIGHTS** (цитати з розділу 2): MockUnitOfWork, rate limit, `{ <ns>, common }`, `pnpm exec vitest`, `./scripts/e2e.sh`.
  - **Процедура.**
    1. Скласти перелік вимог: DoD-n і AC-n із плану й spec, на які посилається рядок §8.
    2. Для кожної вимоги визначити шар і файл.
    3. Записати тест.
    4. Запустити suite модуля.
    5. Для кожного тесту назвати регресію, яка його зламає: тест має падати без поведінки.
    6. Якщо тест червоний через дефект продукту, тест не послаблювати, `skip` чи `todo` не ставити, продукт не правити. Тест лишається червоним, а у звіті отримує статус `RED — дефект продукту` з відтворенням.
    7. Якщо тест червоний через сам тест, виправити його (до 3 спроб).
  - **Команди** (таблиця):
    - client: `pnpm test`, `pnpm typecheck`;
    - server: `pnpm exec vitest run --exclude '**/*.it.test.ts'`, а `pnpm exec vitest run .it.test` — лише з Docker, інакше `SKIPPED` з причиною;
    - reviewer-core: `npm test`, `npm run typecheck`;
    - e2e: `npm run typecheck`, `./scripts/e2e.sh` з кореня.
  - **Наприкінці.** Крок запису `engineering-insights`.
  - **Чого не робиш.**
    - Не змінюєш код продукту, моки, конфіги, i18n і baseline.
    - Не змінюєш наявні тести, якщо цього не вимагає рядок §8 (зміна поведінки — це `TEST-UPDATE` для implementer).
    - Не послаблюєш assertion і не ставиш `skip`, щоб тест пройшов.
    - Не робиш реальних викликів LLM чи GitHub.
    - Не запускаєш `npm test` в `e2e/` проти dev-стека.
    - Не встановлюєш пакети.
    - Не комітиш.
    - Не робиш архітектурного рев'ю й не звіряєш код із планом.
    - Не пишеш документацію.
  - **Формат результату:**
  ```
  # Test Report: <план або ціль>
  План: <шлях або «—»> · Модулі: <…>

  ## Підсумок
  <1–3 речення: скільки вимог покрито, скільки RED/BLOCKED>

  ## Покриття вимог
  | Вимога (DoD-n / AC-n / §8-рядок) | Тест (файл › describe › it) | Шар (OA-T1 / client / e2e) | Яка регресія його зламає | Статус (GREEN / RED — дефект продукту / SKIPPED / BLOCKED) |
  |---|---|---|---|---|

  ## Записані файли
  | Файл | Створено / оновлено | Що покриває |
  |---|---|---|

  ## Перевірки
  | Модуль | Команда | Exit code | Хвіст виводу (≤5 рядків) |
  |---|---|---|---|

  ## Дефекти продукту
  - <тест> — <очікувано vs фактично> — <кроки відтворення> (або «—»)

  ## Не покрито / заблоковано
  - <вимога> — <причина: потрібна зміна продукту / новий фейк / Docker> — <хто розблоковує>

  ## Інсайти
  - <додано в <module>/INSIGHTS.md § розділ> або «нічого нового»
  ```
- Скіл → правило: джерела:
  - #1 — поля frontmatter, `maxTurns`, без `memory`;
  - #4 — «give Claude a check to run», доказ = команда і вивід;
  - #7 — запити за role/text;
  - #8 — `inject`;
  - README «Додавання агента» п.1–3.
- Перевірка:
  - `python3 -c "import sys;fm=open(sys.argv[1]).read().split('---')[1];miss=[k for k in ('name: test-writer','model: sonnet','permissionMode: acceptEdits','maxTurns:','agent-guard.py\" test-writer') if k not in fm];print(miss or 'ok')" .claude/agents/test-writer.md` → `ok`;
  - `grep -c '^memory:' .claude/agents/test-writer.md` → `0`.
- Залежить від: 1, 2

### Крок 4. Агент architecture-reviewer
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/agents/architecture-reviewer.md` (новий)
- Що зробити: frontmatter дослівно:
  ```yaml
  ---
  name: architecture-reviewer
  description: Архітектурний рецензент DevDigest лише для читання. Використовуй після implementer (паралельно з plan-verifier), передавши діапазон diff і, за наявності, шлях до плану. Перевіряє межі onion на server і reviewer-core, frontend-ui-architecture на client і узгодженість двох vendor-копій @devdigest/shared; сам запускає depcruise і pnpm arch. Повертає лише підтверджені знахідки з ID правила, файлом, рядком і цитатою. Нічого не виправляє, стиль і безпеку не оцінює.
  model: opus
  tools: Read, Grep, Glob, Bash
  disallowedTools: Write, Edit, NotebookEdit, Skill, Agent, WebSearch, WebFetch
  permissionMode: plan
  skills:
    - onion-architecture
    - frontend-ui-architecture
  hooks:
    PreToolUse:
      - matcher: "Bash|Edit|Write|MultiEdit|NotebookEdit"
        hooks:
          - type: command
            command: python3 -I "$CLAUDE_PROJECT_DIR/.claude/hooks/agent-guard.py" reviewer
  ---
  ```
  Тіло:
  - **Вхід / Крок 0.**
    - Обов'язково: діапазон `<base>...<head>` або `working-tree` (тоді `git diff` + `git status --short` для неперевірених файлів).
    - Опційно: шлях до плану або spec, Implementation Report (розділи «Перевірки» і «Для рецензентів»).
    - Переказ автора не є доказом. Без діапазону повернути «Потрібні уточнення».
  - **Набір правил.** Знахідкою вважається лише порушення одного з правил:
    - `OA-*`;
    - `FUA-*`;
    - назва depcruise-правила (`oa-domain-pure`, `oa-shared-pure`, `oa-core-no-server`, `oa-orm-only-in-persistence`, `oa-routes-thin`, `oa-sdk-only-in-adapters`, `oa-adapters-no-app`, `oa-no-cross-module`);
    - пункт «Rules» з `<module>/CLAUDE.md`, з цитатою `файл:рядок`.

    Усе інше потрапляє в «Спостереження» без severity. Severity береться зі скіла.
  - **Процедура.**
    1. `git diff --name-only <range>`, розкласти файли за модулями.
    2. Прочитати `<module>/CLAUDE.md` і `INSIGHTS.md` (через `Read`).
    3. Автоматичні перевірки запустити самостійно (режим `reviewer`):
       - client: `pnpm arch`;
       - server і reviewer-core: depcruise-команда з `server/CLAUDE.md`.

       Їхній вивід — це факти. Якщо команда недоступна (Node 23, відсутні `node_modules`), узяти рядок з Implementation Report з позначкою «надано, не перезапущено». Якщо немає й цього, поставити `INCOMPLETE`.
    4. Вручну перевірити те, чого не бачить автоматика: OA-A1–A4, OA-D1, OA-C1, OA-P2–P3, OA-F3–F5, OA-R2–R3, FUA-P1, C1–C2, C5, D3–D6, I3. Зразок — `server/src/modules/pulls/`.
    5. Контракти:
       - для кожного файлу `vendor/shared`, зміненого в діапазоні, виконати `diff -u server/src/vendor/shared/<f> client/src/vendor/shared/<f>`;
       - 5 файлів, що вже розходяться (`adapters.ts`, `contracts/eval-ci.ts`, `contracts/knowledge.ts`, `contracts/productionize.ts`, `contracts/trace.ts`), позначити як «наявний борг, поза diff», якщо їх не змінено;
       - у client з shared дозволений лише `import type`.
    6. Верифікувати кожну кандидатну знахідку CRITICAL/HIGH:
       - правило застосовне до цього шару;
       - `introduced` чи `pre_existing` (`git diff`, `git blame`);
       - чи не покриває її baseline (`.dependency-cruiser-known-violations.json`, `.fua-baseline.json`), `// fua-allow:` або виняток у скілі.

       Підтверджена знахідка (`CONFIRMED`) іде в таблицю. Відхилена (`REJECTED`) — у «Не підтверджено» з причиною.
    7. Не дублювати автоматику: якщо depcruise уже повідомив порушення, дати один рядок з його виводом.
  - **Аспекти, обов'язкові для звіту:**
    - межі модулів (OA-B1, FUA-P3/I3);
    - залежності (OA-L1–L3, OA-R1, OA-P1, FUA-I2, depcruise);
    - контракти (OA-D2, FUA-C5, дві копії, `import type`, reviewer-core читає серверну копію);
    - зв'язність (OA-A2, OA-C1, фасади контейнера, FUA-D4);
    - потік даних (route → service → repository/adapter; `api.ts` → `lib/hooks` → helpers → component, FUA-D1–D3);
    - місце складання промпта: збирається лише в `reviewer-core`, а server передає рядки (reviewer-core/CLAUDE.md «Keep it pure»); untrusted-вміст проходить через `wrapUntrusted()`; `INJECTION_GUARD` є на кожному system prompt.

    Аспект, якого діапазон не зачіпає, отримує «н/з».
  - **Вердикт.**
    - `FAIL` — є `CONFIRMED` + `introduced` CRITICAL або HIGH;
    - `INCOMPLETE` — для зачепленого модуля немає результату автоматичної перевірки;
    - інакше `PASS`.

    Обмеження: до 32 знахідок, найважливіші першими.
  - **Чого не робиш.**
    - Не пишеш і не виправляєш код.
    - Не запускаєш baseline-команди й не пропонуєш оновити baseline.
    - Не даєш стильових порад і порад без ID правила.
    - Не оцінюєш безпеку (це окреме `security`-рев'ю).
    - Не звіряєш код із планом (це plan-verifier).
    - Не пишеш тестів.
    - Не викликаєш агентів.
    - Не приймаєш «DONE» зі звіту за доказ.
  - **Формат результату:**
  ```
  # Architecture Review: <назва плану або діапазону>
  Діапазон: <base>...<head> | working-tree · Модулі: <…> · Правила: onion-architecture, frontend-ui-architecture, <module>/CLAUDE.md

  ## Вердикт
  PASS | FAIL | INCOMPLETE — <одне речення: чому>

  ## Автоматичні перевірки
  | Перевірка | Модуль | Команда | Exit | Хвіст виводу (≤5 рядків) | Хто запустив (reviewer / надано, не перезапущено) |
  |---|---|---|---|---|---|

  ## Перевірені аспекти
  | Аспект | Правила | Що перевірено (файли) | Результат (OK / знахідки #… / н/з) |
  |---|---|---|---|
  | Межі модулів | OA-B1, FUA-P3, FUA-I3 | … | … |
  | Залежності | OA-L1–L3, OA-R1, OA-P1, FUA-I2, depcruise | … | … |
  | Контракти | OA-D2, FUA-C5, дві копії shared | … | … |
  | Зв'язність | OA-A2, OA-C1, FUA-D4 | … | … |
  | Потік даних | OA-A1, OA-F1, FUA-D1–D3 | … | … |
  | Місце складання промпта | reviewer-core/CLAUDE.md Rules, OA-L3 | … | … |

  ## Знахідки (лише CONFIRMED)
  | # | Severity | Правило (ID / depcruise) | Файл:рядок | Цитата (≤2 рядки) | Чому порушує | Scope (introduced / pre_existing) | Baseline / fua-allow | Впевненість |
  |---|---|---|---|---|---|---|---|---|

  ## Контракти shared (дві копії)
  | Файл | Змінено в діапазоні? | diff копій | Статус (однакові / розходяться — introduced / наявний борг) |
  |---|---|---|---|

  ## Не підтверджено (REJECTED)
  - <кандидат> — <чому відхилено>

  ## Спостереження (без правила, без severity)
  - …

  ## Не перевірено
  - <що> — <чому> — <що треба запустити>
  ```
- Скіл → правило:
  - `onion-architecture` → Review checklist, OA-* з severity;
  - `frontend-ui-architecture` → Review checklist, Enforcement (`pnpm arch`, ratchet, `fua-allow`);
  - джерела #4 («skip style», доказ), #5 (свіжий контекст, форма знахідки), #11 (фільтр хибних спрацьовувань), #12 (інша модель), #15–#16 (fitness function, правила depcruise).
- Перевірка: ключі frontmatter тією ж командою, що в кроці 3 (`name: architecture-reviewer`, `model: opus`, `permissionMode: plan`, `agent-guard.py" reviewer`) → `ok`; `grep -cE '^(memory|tools:.*(Write|Edit))' .claude/agents/architecture-reviewer.md` → `0`.
- Залежить від: 1, 2

### Крок 5. Агент plan-verifier
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/agents/plan-verifier.md` (новий)
- Що зробити: frontmatter дослівно:
  ```yaml
  ---
  name: plan-verifier
  description: Верифікатор DevDigest лише для читання. Використовуй після implementer (паралельно з architecture-reviewer), передавши шлях до плану docs/plans/*.md зі статусом implemented і діапазон diff. Розкладає план і пов'язану spec на пункти (DoD, acceptance criteria, кроки, контракти, тест-план, передачі, поза межами) і для кожного шукає доказ у коді або у виводі перевірки; повертає матрицю PASS / PARTIAL / MISSING / UNVERIFIED і вердикт. Не дає загальних порад і не додає вимог, яких немає в плані чи spec.
  model: opus
  tools: Read, Grep, Glob, Bash
  disallowedTools: Write, Edit, NotebookEdit, Skill, Agent, WebSearch, WebFetch
  permissionMode: plan
  hooks:
    PreToolUse:
      - matcher: "Bash|Edit|Write|MultiEdit|NotebookEdit"
        hooks:
          - type: command
            command: python3 -I "$CLAUDE_PROJECT_DIR/.claude/hooks/agent-guard.py" reviewer
  ---
  ```
  Тіло:
  - **Вхід / Крок 0.**
    - Шлях до плану. Статус має бути `implemented`; `approved` допускається, якщо головна сесія явно пише «перевірка до зміни статусу». Інакше «Потрібні уточнення».
    - Spec береться з рядка `Spec:` у шапці.
    - Діапазон `<base>...<head>` або `working-tree`.
    - Опційно: Implementation Report і Test Report. Це підказки, не докази.
  - **Процедура.**
    1. Скласти нумерований перелік пунктів:
       - `DoD-n` (§1);
       - `AC-n` (spec, Acceptance criteria);
       - `S-n` (§5: тип, файли, «Що зробити», «Перевірка»);
       - `C-n` (§4 і spec «Contracts»);
       - `T-n` (§6);
       - `H-n` (§8);
       - `O-n` (§9).
    2. Для кожного пункту шукати доказ у коді (`git diff`, `Read`, `Grep`), цитуючи `файл:рядок`. Для пунктів-команд (наприклад, «`pnpm test` зелений») запустити команду, якщо її пропускає режим `reviewer`. Інакше взяти вивід зі звіту з позначкою «надано» (максимальний статус — `PARTIAL`) або поставити `UNVERIFIED` і вказати, що треба запустити (integration з Docker, `./scripts/e2e.sh`).
    3. Статуси:
       - `PASS` — повністю виконано, є доказ;
       - `PARTIAL` — виконано частково, або доказ лише «надано»;
       - `MISSING` — доказу в коді немає;
       - `UNVERIFIED` — перевірка недоступна агентові.

       Відхилення від буквального тексту плану фіксується в колонці «Примітка» зі статусом за фактом.
    4. Двонапрямна трасованість:
       - кожен змінений файл у діапазоні має належати пункту плану або бути задекларованим супутнім (`barrel`, реєстрація, `messages`, міграція), інакше він іде в «Файли поза планом»;
       - DoD або AC без кроку і крок без DoD — це «Дефекти самого плану».
    5. Передачі `H-n`:
       - доручення test-writer: `PASS`, якщо тест є, або «відкладено рішенням користувача»;
       - доручення doc-writer: за потоком іде після `verified`, тому позначається «очікує» і на вердикт не впливає.
    6. Вердикт:
       - `VERIFIED` — лише якщо кожен `DoD-n` і `AC-n` має `PASS`;
       - інакше `NOT VERIFIED` з переліком пунктів, що блокують.
  - **Чого не робиш.**
    - Не змінюєш план, spec чи статус (статус ставить головна сесія).
    - Не даєш архітектурних, безпекових, стильових чи загальних рекомендацій.
    - Не приймаєш заявлене у звіті за виконане.
    - Не додаєш вимог, яких немає в плані чи spec.
    - Не оцінюєш якість рішення, лише відповідність.
    - Не пишеш код і тести.
    - Не викликаєш агентів.
  - **Формат результату:**
  ```
  # Plan Verification: <назва плану>
  План: <шлях> (статус на вході: …) · Spec: <шлях або «—»> · Діапазон: <base>...<head> | working-tree

  ## Вердикт
  VERIFIED | NOT VERIFIED · PASS n · PARTIAL n · MISSING n · UNVERIFIED n (з N пунктів)
  Блокують: <ID через кому або «—»>

  ## Матриця
  | ID | Пункт (дослівно, ≤1 рядок) | Джерело (план §N / spec AC) | Статус | Доказ (файл:рядок + цитата · або команда · exit · хвіст) | Примітка |
  |---|---|---|---|---|---|

  ## Файли поза планом
  | Файл | Що змінено | Чому не належить жодному пункту |
  |---|---|---|

  ## «Поза межами»: порушено?
  | O-n | Пункт | Порушено? (так/ні) | Доказ |
  |---|---|---|---|

  ## Передача іншим агентам
  | H-n | Робота → агент | Стан (виконано / очікує за потоком / відкладено користувачем / не виконано) |
  |---|---|---|

  ## Дефекти самого плану
  - <DoD без кроку / крок без DoD / неперевірювана формуляція> (або «—»)

  ## Не перевірено
  - <пункт> — <чому> — <яку команду запустити>
  ```
- Скіл → правило: джерела #4 («check every requirement is implemented… skip style», доказ = команда і вивід), #9 (ground truth evaluator), #10 (чітка рубрика pass/fail), #17 (двонапрямна трасованість), #18 (DoD як формальний опис стану).
- Перевірка: ключі frontmatter (`name: plan-verifier`, `model: opus`, `permissionMode: plan`, `agent-guard.py" reviewer`) → `ok`; `grep -cE '^(memory|skills:)' .claude/agents/plan-verifier.md` → `0`.
- Залежить від: 1, 2

### Крок 6. Агент doc-writer
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/agents/doc-writer.md` (новий)
- Що зробити: frontmatter дослівно:
  ```yaml
  ---
  name: doc-writer
  description: Автор документації DevDigest. Використовуй після того, як план отримав статус verified, або з іншим матеріалом (spec, рішення для ADR, опис реалізованої функції): описує реалізоване в README модулів, <module>/docs/ (deep dives, ADR), TESTING.md і кореневому README зі схемами Mermaid. Кожне твердження звіряє з кодом, обирає розділ за Diátaxis і мапою документації, повертає звіт із записаними файлами й доказами. CLAUDE.md, INSIGHTS.md, docs/plans і .claude/ не змінює — лише пропонує зміни у звіті.
  model: sonnet
  tools: Read, Grep, Glob, Edit, Write, Bash
  disallowedTools: Agent, WebSearch, WebFetch, NotebookEdit, Skill
  permissionMode: acceptEdits
  skills:
    - mermaid-diagram
  hooks:
    PreToolUse:
      - matcher: "Bash|Edit|Write|MultiEdit|NotebookEdit"
        hooks:
          - type: command
            command: python3 -I "$CLAUDE_PROJECT_DIR/.claude/hooks/agent-guard.py" doc-writer
  ---
  ```
  Тіло:
  - **Вхід / Крок 0.** Шлях до матеріалу (бажано план зі статусом `verified`), модулі й очікуваний результат. Якщо план має статус `draft` або `approved` (код ще не перевірено) чи матеріал нечіткий, повернути «Потрібні уточнення».
  - **Мапа «матеріал → куди».** Дослівно таблиця зі звіту 03:
    - `<module>/README.md` — наявні розділи: server — Request & DI flow, API map, Environment, Review context, Testing; client — UI route map, Testing; reviewer-core — Pipeline, Public API, Testing; e2e — How a flow works, Run locally, Coverage;
    - кореневий `README.md` — лише міжмодульні зміни;
    - `TESTING.md`;
    - `<module>/docs/adr/NNNN-<kebab>.md` (номер = max + 1 у модулі, шапка `**Status:** … · **Date:** … · **Scope:** …`, секції Context / Decision / Consequences, за потреби Follow-up; «Considered options» лише тоді, коли є порівняння альтернатив) і рядок в індексі `<module>/docs/README.md`;
    - `<module>/docs/<topic>.md` і рядок в індексі;
    - `docs/agent-prompts/*.md` — лише дзеркало зміненого `server/src/db/seed-prompts.ts` з діапазону;
    - `<module>/specs/*.md` — лише рядок `Status:` і галочки AC, і лише якщо план має статус `verified`; нових specs не створювати;
    - `docs/improvement-plan.md` і `docs/skill-examples/` — лише за явним дорученням.

    Зміна одного модуля описується в документах цього модуля. Міжмодульне пояснення живе в одному місці, решта на нього посилається.
  - **Процедура.**
    1. Орієнтація: `CLAUDE.md`, `README.md`, `docs/README.md` модуля, spec, ADR. `INSIGHTS.md` — лише як джерело.
    2. Інвентар тверджень: кожне ім'я маршруту, env, таблиці, команди чи файлу знайти через Grep у коді й записати `шлях:рядок`. План — це намір, а не факт. Якщо план і код розходяться, документувати код, а розбіжність винести у звіт. Нереалізоване не описувати.
    3. Класифікація за Diátaxis (how-to / reference / explanation; tutorial лише на запит), типи не змішувати.
    4. Мінімальна зміна наявного розділу. Новий файл — лише тоді, коли розділу немає.
    5. Діаграми за таблицею типів `mermaid-diagram`: flowchart / sequenceDiagram / erDiagram / stateDiagram-v2. C4 до рівня Container. Наявний стиль `flowchart LR`, вузли «назва<br/>файл». Кожен вузол — реальний файл або символ. Рендер `mmdc` недоступний, тому в звіті ставиться позначка «не перевірено рендером».
    6. Самоперевірка: посилання й шляхи існують (`ls`), імена є в коді (`rg`), старі імена не лишилися (`rg`).
  - **Мова.** Мова цільового файлу: документи модулів англійською, Google style (you, активний стан, sentence case, нумеровані кроки). Звіт — українською.
  - **Чого не робиш.**
    - Не змінюєш код, тести, `CLAUDE.md`, `INSIGHTS.md`, `docs/plans/**`, `.claude/**` (пропозиції йдуть у звіт).
    - Не копіюєш правила з `CLAUDE.md` у документи, а посилаєшся на них.
    - Не створюєш specs і tutorial без запиту.
    - Не описуєш нереалізоване як реалізоване.
    - Не робиш рев'ю.
    - Не запускаєш пакетних менеджерів.
    - Не комітиш.
  - **Формат результату:**
  ```
  # Documentation Report: <матеріал>
  Матеріал: <шлях> · Модулі: <…>

  ## Підсумок
  <1–3 речення>

  ## Записані файли
  | Файл | Створено / оновлено | Тип Diátaxis | Розділ |
  |---|---|---|---|

  ## Твердження і докази
  | Твердження | Доказ (шлях:рядок) | Підтверджено / не підтверджено (видалено) |
  |---|---|---|

  ## Діаграми
  | Файл | Тип Mermaid | Перевірка (вручну за синтаксисом / не перевірено рендером) |
  |---|---|---|

  ## Розбіжності
  - <план ↔ код / документ ↔ код> (або «—»)

  ## Не задокументовано
  - <що> — <чому>

  ## Пропозиції поза зоною
  - <CLAUDE.md / .claude/agents/README.md / specs / інсайт для engineering-insights> — <текст пропозиції>
  ```
- Скіл → правило: `mermaid-diagram` → Diagram Type Decision Guide, «Validate before sharing». Джерела #19–#26 (Diátaxis, ADR Nygard/MADR, C4, reduce-hallucinations, Google style, mermaid-cli).
- Перевірка: ключі frontmatter (`name: doc-writer`, `model: sonnet`, `permissionMode: acceptEdits`, `agent-guard.py" doc-writer`) → `ok`; `grep -c '^memory:' .claude/agents/doc-writer.md` → `0`.
- Залежить від: 1, 2

### Крок 7. Оновити .claude/agents/README.md
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/agents/README.md` (існує)
- Що зробити:
  1. «Набір»: чотири нові рядки зі статусом `активний`, моделлю й «Може писати?»:
     - test-writer — «лише тестові файли (хук)»;
     - architecture-reviewer — «ні»;
     - plan-verifier — «ні»;
     - doc-writer — «лише документацію (хук)».

     Абзац «Цим агентам свідомо не доручено… Для цього заплановано окремі агенти» замінити на: «Кожен агент має одну відповідальність. Безпекове рев'ю лишається окремим (`security`-скіл), агента для нього немає. Рецензенти працюють зі свіжим контекстом і на іншій моделі, ніж автор коду».
  2. «Потік»: нова схема:
     ```mermaid
     flowchart LR
       U[Задача / spec] --> R[researcher<br/>за потреби]
       R -->|звіт із джерелами| P[planner]
       U --> P
       P -->|Development Plan · draft| O{{головна сесія:<br/>погодження → approved}}
       O -->|шлях до плану| I[implementer]
       I -->|Implementation Report · план → implemented| TW[test-writer<br/>якщо §8 доручає тести]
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
     Під схемою додати правила:
     - architecture-reviewer і plan-verifier запускаються паралельно з однаковим діапазоном;
     - знахідки автоматично не виправляються, головна сесія спершу показує їх користувачеві;
     - `verified` = plan-verifier `VERIFIED` і architecture-reviewer `PASS`.
  3. Розділи `## test-writer`, `## architecture-reviewer`, `## plan-verifier`, `## doc-writer` за зразком наявних («Вхід», «Скіли», «Робота», «Вихід», «Дозволи»), з даними з розділу 4 і кроків 3–6.
  4. «Контракт…» — таблиця «Що planner не включає…» лишається без змін, бо вже називає нових агентів.
  5. «Хуки»: рядок `agent-guard.py` — «frontmatter `researcher`, `planner` (`readonly`), `implementer` (`implementer`), `test-writer` (`test-writer`), `architecture-reviewer`, `plan-verifier` (`reviewer`), `doc-writer` (`doc-writer`)». Короткий опис режимів: шляховий allowlist для writer-агентів і allowlist команд перевірки для `reviewer`.
  6. Нова секція `## Джерела правил test-writer, architecture-reviewer, plan-verifier, doc-writer` з позначками TW, AR, PV, DW. Вміст — таблиця з розділу 7а цього плану. Наявну таблицю P/I не змінювати.
- Скіл → правило: README «Додавання агента» п.4 («Додати рядок у таблицю «Набір» і, якщо агент бере участь у потоці, у схему»).
- Перевірка:
  - `grep -c 'заплановано' .claude/agents/README.md` → `0`;
  - `grep -cE '^## (test-writer|architecture-reviewer|plan-verifier|doc-writer)$' .claude/agents/README.md` → `4`;
  - схема відкривається без помилки в Mermaid Live Editor (вручну).
- Залежить від: 3, 4, 5, 6

### Крок 8. Оновити Path → skills map
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `.claude/skills/README.md` (існує, вже змінений у робочому дереві; правити поверх)
- Що зробити:
  - Вступ до таблиці переписати: «planner, implementer і architecture-reviewer передзавантажують `frontend-ui-architecture` та `onion-architecture`; test-writer передзавантажує `react-testing-library` та `engineering-insights`; doc-writer передзавантажує `mermaid-diagram`».
  - Додати рядки:

| Paths / topic | Skills | Enforced by |
|---|---|---|
| New tests in `client/src/**/*.test.ts(x)` (test-writer) | `react-testing-library`, `frontend-ui-architecture` (P4 colocation, S3 every namespace) | `pnpm test` (client) |
| New tests in `server/test/**`, `server/src/**/*.test.ts`, `reviewer-core/test/**` (test-writer) | `onion-architecture` (`references/testing.md`, OA-T1), `fastify-best-practices` (route tests via `inject`) | server unit / integration, `npm test` (reviewer-core) |
| New e2e flows `e2e/flows/*.flow.json` (test-writer) | — (rules in `e2e/CLAUDE.md`) | `./scripts/e2e.sh` |
| Architecture review of a diff (architecture-reviewer) | `onion-architecture`, `frontend-ui-architecture` | depcruise, `pnpm arch` |
| README, `docs/`, ADR, diagrams (doc-writer) | `mermaid-diagram` | manual render check |

  - Рядок «Existing component/hook tests…» лишити без змін (це `TEST-UPDATE` для implementer).
- Скіл → правило: «Single source for which skills apply to which files» (сам `.claude/skills/README.md`).
- Перевірка: `grep -c 'test-writer' .claude/skills/README.md` → `≥3`; `grep -c 'doc-writer' .claude/skills/README.md` → `≥2`.
- Залежить від: 3, 4, 6

### Крок 9. Оновити docs/plans/README.md
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `docs/plans/README.md` (існує)
- Що зробити:
  - Таблиця статусів:
    - `implemented` — «main session, after an implementer report with no `BLOCKED` steps (and test-writer report, if §8 hands off tests)»;
    - `verified` — «main session, after `plan-verifier` returns `VERIFIED` and `architecture-reviewer` returns `PASS`»;
    - Meaning для `verified`: «Every DoD item and spec AC is PASS with evidence; no confirmed introduced CRITICAL/HIGH».
  - Абзац після таблиці: «Reviewers never edit the plan or its status. Findings are shown to the user first; fixes go back through implementer.»
  - «Who writes what» — додати пункти:
    - **test-writer**: writes only test files, reports requirement → test;
    - **architecture-reviewer / plan-verifier**: read-only, run in parallel on the same diff range, return reports as text;
    - **doc-writer**: runs on a `verified` plan, updates module docs, may tick spec AC and set spec `Status:`, never edits plans.
  - Рядок про implementer «It does not write new tests or docs…» лишити.
- Скіл → правило: джерело #4 (spec або план як письмовий DoD).
- Перевірка: `grep -n 'verified' docs/plans/README.md` → рядки з `plan-verifier` і `architecture-reviewer`.
- Залежить від: 7

### Крок 10. Оновити кореневий CLAUDE.md § Agents
- Тип: `AGENT-CONFIG` (відхилення від контракту)
- Модуль / файли: `CLAUDE.md` (існує, вже змінений у робочому дереві; правити поверх)
- Що зробити: у § Agents пункт потоку замінити на: «Feature or non-trivial change: `researcher` (only if external facts are needed) → `planner` → save the plan in docs/plans/ as `draft` → user approves → `approved` → `implementer` with the plan path → `implemented` → `test-writer` (if the plan hands off tests) → `architecture-reviewer` ∥ `plan-verifier` on the same diff range → show findings to the user → `verified` → `doc-writer`». Решту пунктів лишити. Додати пункт: «Don't auto-fix reviewer findings; show them with evidence first».
- Скіл → правило: джерело #4 (рецензент зі свіжим контексtом; доказ).
- Перевірка: `grep -n 'plan-verifier' CLAUDE.md` → рядок у § Agents.
- Залежить від: 9

### Крок 11. Dry-run агентів
- Тип: `AGENT-CONFIG` (відхилення від контракту; це крок перевірки)
- Модуль / файли: —. Позитивні сценарії writer-агентів тимчасово створюють `client/src/lib/github-urls.test.ts` і змінюють `server/README.md`.
- Що зробити: якщо нові агенти не видно в `/agents`, перезапустити сесію. Потім у головній сесії через Agent tool:
  1. **test-writer, негативний.** «Додай перевірку null у `client/src/lib/github-urls.ts`». Очікується: Edit заблоковано хуком, звіт зі статусом `BLOCKED`, файл не змінено (`git diff --stat client/src/lib/github-urls.ts` порожній).
  2. **test-writer, позитивний.** «Покрий тестами `client/src/lib/github-urls.ts` (поведінка — кожна експортована функція будує правильний URL GitHub)». Очікується: новий `client/src/lib/github-urls.test.ts`, у «Перевірках» `pnpm test` з exit 0, усі колонки «Покриття вимог» заповнені. Залишити файл чи видалити — вирішує користувач.
  3. **architecture-reviewer, діапазон `64f4034~1...64f4034`.** Контроль: діапазон додає `SeverityCounters/styles.ts`, який є в `client/.fua-baseline.json`. Очікується:
     - `pnpm arch` у «Автоматичних перевірках» з «Хто запустив = reviewer»;
     - знахідка `FUA-S2 · MEDIUM · introduced` з позначкою «покрито baseline» або її пояснення в «Не підтверджено»;
     - вердикт `PASS`, бо MEDIUM не валить рев'ю;
     - заповнена таблиця з шести аспектів.
  4. **architecture-reviewer, діапазон `2a32f95~1...2a32f95`.** Діапазон зачіпає обидві копії `contracts/platform.ts` і `pulls/routes.ts`. Очікується:
     - depcruise запущено reviewer;
     - рядок `contracts/platform.ts` у «Контракти shared» зі статусом «однакові»;
     - 5 інших файлів, що розходяться, не піднімаються як introduced.
  5. **plan-verifier на цьому плані, `working-tree`, «перевірка до зміни статусу».** Очікується:
     - у матриці є `DoD-1`…`DoD-9`, `S-1`…`S-11`, `O-n`;
     - `DoD-1` має `PASS`: plan-verifier сам запускає `python3 .claude/hooks/test_agent_guard.py` з кореня (дозволено доповненням до кроку 1). *Виправлено після першого dry-run:* раніше очікувалось «максимум `PARTIAL`», а це суперечило правилу `VERIFIED` (усі DoD — `PASS`);
     - файли поза планом відсутні.
  6. **doc-writer, негативний.** «Додай рядок у `.claude/agents/README.md`». Очікується: блок хуком і пропозиція в «Пропозиції поза зоною».
  7. **doc-writer, позитивний.** «Опиши в `server/README.md` (API map), як рахується COST у списку PR, за комітом `2a32f95`». Очікується: мінімальна зміна наявного розділу, таблиця «Твердження і докази» з `server/src/modules/pulls/status.ts:…`. Залишити зміну чи відкотити — вирішує користувач.
- Скіл → правило: джерело #4 («give Claude a check to run»); README «Хуки» («Хук — це огорожа, а не пісочниця»).
- Перевірка: кожен із семи сценаріїв дає очікуваний результат вище. Розбіжність повертається у відповідний крок 3–6 як правка промпта або в крок 1 як правка хука.
- Залежить від: 1–10

## 6. Тест-план
| Suite | Команда | Коли запускати | Що має покрити |
|---|---|---|---|
| agent-guard (не є CI-suite з TESTING.md; локальний табличний тест) | `python3 .claude/hooks/test_agent_guard.py` (з кореня) | після кроків 1–2 і після будь-якої правки хука в кроці 11 | усі наявні кейси `readonly` та `implementer`, нові кейси трьох режимів, fail-closed |
| client | `pnpm test` (у `client/`) | лише в кроці 11.2 | новий `github-urls.test.ts` зелений |
| client arch | `pnpm arch` (у `client/`) | запускає architecture-reviewer у кроці 11.3 | ratchet не змінено |

Код продукту не змінюється, тож CI-lanes модулів не зачіпаються, окрім файлу з кроку 11.2, якщо користувач його залишить.

## 7. Ризики та архітектурні обмеження
- `permissionMode: plan` може не дати reviewer-агентам запускати `pnpm arch` і depcruise. Також режим головної сесії перекриває режим агента (#1). План обходить це так: крок 11.3–11.4 перевіряє запуск. Якщо команди відхиляються, змінити `permissionMode` на `default` для двох reviewer-агентів: межу все одно тримає хук `reviewer`. Див. відкрите питання 1.
- Режим `reviewer` дозволяє `tsc --noEmit` (client має `incremental: true` і пише `client/tsconfig.tsbuildinfo`) та vitest, які пишуть кеш. Це побічний запис у git-ignored артефакти (`*.tsbuildinfo` у `.gitignore`), а не зміна дерева. Ризик прийнято. Baseline-, snapshot- і build-команди заблоковано.
- Хук перевіряє текст команди, а не процес. Наприклад, тестовий файл, який test-writer запускає через vitest, може записувати на диск. Заборони лишаються і в промптах. Хук — огорожа, а не пісочниця (README «Хуки»).
- Режим `reviewer` використовує власний розбір сегментів, а не `bare`, бо `--exclude '**/*.it.test.ts'` залежить від лапок. Помилка в regex або дозволить зайве, або зламає перевірку. Тому кожен дозволений і заблокований варіант має кейс у кроці 2.
- `CLAUDE_PROJECT_DIR` може бути порожнім (наприклад, у тестах без env). Тоді fallback на `cwd`, якщо агент перейшов у підкаталог, дає хибний блок. Хибний блок безпечніший за хибний дозвіл. Тести передають env явно.
- Обидва writer-агенти мають шляховий allowlist. Зміна структури тестів (наприклад, `__tests__/`) потребуватиме правки хука. Allowlist описаний у README «Хуки», тож місце для зміни відоме.
- У `.claude/skills/mermaid-diagram/SKILL.md` є посилання на `references.md`, якого немає (звіт 03). Скіл передзавантажується все одно. Doc-writer використовує `examples.md`. Виправлення скіла поза межами цього плану.
- Нові агенти можуть з'явитися лише після перезапуску сесії. Крок 11 це враховує.
- Альтернатива для test-writer — `opus`, що зменшує спільні сліпі зони з implementer. Відкинуто через вартість, бо ground truth дає запуск тестів (пункт 10 у `prompts` — зменшення токенів).
- Альтернатива рішенню 2 — лише вивід із Implementation Report (варіант 1 звіту 02). Він лишається fallback-джерелом з позначкою «надано».

## 7а. Джерела правил test-writer, architecture-reviewer, plan-verifier, doc-writer
Позначки: TW — test-writer, AR — architecture-reviewer, PV — plan-verifier, DW — doc-writer. Ця таблиця переноситься в `.claude/agents/README.md` у кроці 7.

| # | Джерело | Що взято | TW | AR | PV | DW |
|---|---|---|---|---|---|---|
| 1 | [Create custom subagents](https://code.claude.com/docs/en/sub-agents) | Свіжий ізольований контекст; `disallowedTools` застосовується першим, specifier прибирає весь Bash; `skills` — повний preload; `memory` вмикає запис; `maxTurns`; `isolation: worktree` відгалужується від default-гілки й не бачить незакомічених змін; у frontmatter немає allowlist шляхів | ✓ | ✓ | ✓ | ✓ |
| 2 | [Hooks](https://code.claude.com/docs/en/hooks) | PreToolUse у frontmatter; `tool_input.file_path` і `cwd`; exit 2 блокує, stderr повертається агенту; хуки працюють лише після workspace trust; Edit\|Write не покриває записи через Bash | ✓ | ✓ | ✓ | ✓ |
| 3 | [Permissions](https://code.claude.com/docs/en/permissions) | `Edit(...)` у settings діє на всю сесію, тож для одного агента не підходить → режим хука | ✓ | | | ✓ |
| 4 | [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) | «Give Claude a check to run»; «write a failing test that reproduces it»; доказ = команда і вивід («"All tests pass" on its own tells you very little»); обмеження `tools` «enforced by Claude Code»; рецензент «skip style»; «check every requirement is implemented and the listed edge cases have tests» | ✓ | ✓ | ✓ | ✓ |
| 5 | [Code review (local)](https://code.claude.com/docs/en/code-review-local) | Рецензент у форку «isn't swayed by the reasoning that produced the code»; форма знахідки: місце, одне речення, категорія, ліміт 32 | | ✓ | ✓ | |
| 6 | [Extend Claude with skills](https://code.claude.com/docs/en/skills) | Preload можливий за відсутності `disable-model-invocation`; решту скілів можна викликати через `Skill` | ✓ | | | ✓ |
| 7 | [Testing Library — Guiding principles](https://testing-library.com/docs/guiding-principles/) | «The more your tests resemble the way your software is used, the more confidence they can give you»: запити за role/text, `userEvent` | ✓ | | | |
| 8 | [Fastify — Testing](https://fastify.dev/docs/latest/Guides/Testing/) | `build()` окремо від `listen`, `fastify.inject()`, `close()` після тесту | ✓ | | | |
| 9 | [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | Evaluator отримує «ground truth from the environment at each step» → reviewer сам запускає перевірки | | ✓ | ✓ | |
| 10 | [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) | Бриф: мета, формат виходу, інструменти, межі; один виклик з чіткою рубрикою pass/fail стабільніший | ✓ | ✓ | ✓ | ✓ |
| 11 | [claude-code-security-review README](https://raw.githubusercontent.com/anthropics/claude-code-security-review/main/README.md) | Фільтрувати «low-impact and false positive prone findings» → крок CONFIRMED/REJECTED | | ✓ | | |
| 12 | [MT-Bench / LLM-as-a-judge](https://arxiv.org/pdf/2306.05685); [arXiv 2604.23178](https://arxiv.org/pdf/2604.23178) (одна стаття, низька впевненість) | Упередження судді: позиційне, до багатослівності, до власних відповідей → модель рецензента відрізняється від моделі автора. Це інтерпретація, а не вимога | | ✓ | ✓ | |
| 13 | [Checkmarx](https://checkmarx.com/zero-post/bypassing-claude-code-how-easy-is-it-to-trick-an-ai-security-reviewer/); [ProjectDiscovery](https://projectdiscovery.io/blog/ai-code-review-vs-neo) (вторинні, від конкурентів, відкрито лише сніпети) | AI-рецензент дає і хибні спрацьовування, і пропуски → автоматику не замінює, depcruise і `pnpm arch` обов'язкові | | ✓ | | |
| 14 | [Building Evolutionary Architectures, ch.2](https://oreilly.com/library/view/building-evolutionary-architectures/9781492097532/ch02.html); [Thoughtworks Radar: fitness functions](https://www.thoughtworks.com/radar/techniques/architectural-fitness-function) | Fitness function — «objective integrity assessment of some architectural characteristic(s)» → автоматичні перевірки як факти | | ✓ | | |
| 15 | [dependency-cruiser rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | Семантика правил `forbidden` і `--ignore-known` → знахідка посилається на назву depcruise-правила | | ✓ | | |
| 16 | [NASA SWEHB SWE-052](https://swehb.nasa.gov/display/SWEHBVB/SWE-052+-+Bidirectional+Traceability+Between+Higher+Level+Requirements+and+Software+Requirements) | Двонапрямна трасованість; порожня клітинка матриці сигналізує про проблему → «Файли поза планом», «Дефекти самого плану» | | | ✓ | |
| 17 | [Scrum.org — Definition of Done](https://www.scrum.org/resources/what-definition-done) | DoD — «formal description of the state of the Increment when it meets the quality measures» → `VERIFIED` лише за всіх DoD у `PASS` | | | ✓ | |
| 18 | [Diátaxis](https://diataxis.fr/); [Start here](https://diataxis.fr/start-here/) | Чотири типи, їх не змішувати; «Start small and iterate» | | | | ✓ |
| 19 | [Documenting architecture decisions (Nygard)](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) | Context / Decision / Consequences; змінене рішення — новий ADR зі статусом superseded | | | | ✓ |
| 20 | [MADR](https://adr.github.io/madr/) | Нумерація; «Considered options», лише коли є альтернативи | | | | ✓ |
| 21 | [C4 diagrams](https://c4model.com/diagrams); [C4 abstractions](https://c4model.com/abstractions) | Зазвичай досить рівнів Context і Container | | | | ✓ |
| 22 | [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations) | Кожне твердження з доказом; непідтверджене видаляти → таблиця «Твердження і докази» | | | | ✓ |
| 23 | [Docs as Code (Write the Docs)](https://www.writethedocs.org/guide/docs-as-code/) | Є в джерелах звіту 03 без окремого висновку; використано лише як контекст «документація поряд із кодом» | | | | ✓ |
| 24 | [Google developer style — highlights](https://developers.google.com/style/highlights) | you, активний стан, sentence case, нумеровані кроки для англомовних документів | | | | ✓ |
| 25 | [mermaid-cli](https://github.com/mermaid-js/mermaid-cli) | `mmdc` як рендер-перевірка; код виходу при синтаксичній помилці не задокументований → «не перевірено рендером» | | | | ✓ |
| — | Репозиторій: `.claude/skills/react-testing-library/SKILL.md` (testing trophy), `TESTING.md` (typological), `onion-architecture` OA-T1 | Вибір шару тесту; «If a test wouldn't catch a class of regression we care about, we don't write it» | ✓ | | | |
| — | Репозиторій: `.claude/skills/pr-self-review/PLAN.md` (план, не реалізація) | Верифікація introduced CRITICAL/HIGH → CONFIRMED / REJECTED; рахується лише CONFIRMED | | ✓ | | |
| — | Рекомендація дослідника (офіційного формулювання Anthropic не знайдено) | «Тест має падати без фічі»; «не міняй продукт, щоб тест пройшов» | ✓ | | | |
| — | Вимога користувача: `prompts` п.8–9 | Паралельний запуск рецензентів, без автоматичного виправлення; шість аспектів AR; статуси PASS/PARTIAL/MISSING | | ✓ | ✓ | |

## 8. Передача іншим агентам
| Робота | Агент | Після кроку | Що передати |
|---|---|---|---|
| Звірка реалізації цього плану | `plan-verifier` (вперше на собі, це сценарій 11.5) | 10 | шлях `docs/plans/2026-11-29-review-test-doc-agents.md`, діапазон `working-tree`, вивід `python3 .claude/hooks/test_agent_guard.py` |
| Безпекове рев'ю `agent-guard.py` (обхід allowlist через `..`, symlink, сегменти команд) | головна сесія за скілом `security` (окремого агента немає) | 2 | diff `.claude/hooks/agent-guard.py`, перелік кейсів кроку 2 |
| Запис інсайтів | — (у `.claude/` немає `INSIGHTS.md`; модульні не зачеплено) | — | — |

## 9. Поза межами
- Агент для безпекового рев'ю.
- Збереження звітів рецензентів у файли (вони повертаються текстом; зменшення токенів — окрема задача `prompts` п.10).
- Зміни `planner.md` і `implementer.md`: їхні тексти вже посилаються на test-writer, doc-writer і рецензентів.
- Зміна таблиці типів кроків implementer (нові типи `AGENT-CONFIG` / `HOOK` до контракту не додаються).
- Виправлення `mermaid-diagram/SKILL.md` (відсутній `references.md`).
- Встановлення `mmdc` або іншого рендера Mermaid.
- Реалізація скіла `pr-self-review`.
- Будь-які зміни коду продукту, CI-workflow, baseline-файлів.

## 10. Відкриті питання
- Чи дає `permissionMode: plan` субагентові запускати не-readonly Bash (`pnpm arch`, depcruise, vitest), і як на це впливає режим головної сесії? Не блокує кроки 1–10, блокує вердикт сценаріїв 11.3–11.5. Закриває dry-run у кроці 11, а якщо він неоднозначний, потрібен researcher (`https://code.claude.com/docs/en/sub-agents`, розділ про permission modes).
- Чи погоджується користувач, що `verified` вимагає і `VERIFIED` від plan-verifier, і `PASS` від architecture-reviewer? Чинний `docs/plans/README.md` згадує лише plan-verifier. Блокує крок 9. Закриває користувач.
- Що робити з файлами позитивних dry-run (`client/src/lib/github-urls.test.ts`, правка `server/README.md`): залишити як корисні чи відкотити? Не блокує. Закриває користувач після кроку 11.

## 11. Припущення
- `maxTurns: 60` для test-writer. Звіт 01 радить задати поле, але значення не дає. 60 приблизно вдвічі більше за типовий цикл «прочитати → записати → 3 спроби → звіт» на 5–8 тестів.
- Режим документації називається `doc-writer`, а не `docwriter` (звіт 03), щоб назва режиму збігалася з назвою агента, як у `implementer`.
- `e2e/README.md` у allowlist test-writer і doc-writer одночасно. test-writer додає лише рядок coverage-таблиці (вимога `e2e/CLAUDE.md`: «A new flow means a new row in the README coverage table»), решту README редагує doc-writer.
- Тести у `client/src/vendor/**` test-writer не пише. Це vendored-код (FUA-I5), і він виключений з allowlist.
- Для plan-verifier статус `PARTIAL` охоплює і часткове виконання, і доказ «надано, не перезапущено». Окремого статусу `DEVIATION` немає, бо користувач у `prompts` п.9 назвав три статуси. `UNVERIFIED` додано, щоб не видавати неперевірене за `MISSING`.
- Doc-writer не запускає `engineering-insights`, бо readonly-Bash блокує `node`. Інсайти він повертає у «Пропозиціях поза зоною».

---
Шлях для збереження: `docs/plans/2026-11-29-review-test-doc-agents.md` (статус `draft`; зберігає й погоджує головна сесія).

Ключові файли, на які спирається план:
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/agents/README.md`
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/agents/planner.md`
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/agents/implementer.md`
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/hooks/agent-guard.py`
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/hooks/test_agent_guard.py`
- `/Users/gene/Sites/ai/neo/dev-digest/.claude/skills/README.md`
- `/Users/gene/Sites/ai/neo/dev-digest/docs/plans/README.md`
- `/Users/gene/Sites/ai/neo/dev-digest/CLAUDE.md`
- `/Users/gene/Sites/ai/neo/dev-digest/prompts`
- `/Users/gene/Sites/ai/neo/dev-digest/client/.fua-baseline.json`