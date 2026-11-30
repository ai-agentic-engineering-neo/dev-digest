# ДЗ 3 (Smart Diff) — план доработки (этап 3)

## 0. Контекст

Первая реализация (`c7e52f2`, `55d920c`) сделана в спешке. Аудит (`docs/homework/hw3-audit.md`): 18/21, не выполнены №8, №16, №17; 8 дефектов, пробелы в тестах и документации. Этап 3 доводит код, тесты и документацию. №8 (PR, видео) и №16 (описание PR) — этапы 5–7; здесь только материал для них.

- Ветка `feat/hw3-smart-diff`, старт `55d920c`, база `feat/hw3-agents` (`5b86bab`). Дерево чистое.
- Читать перед работой: этот план, `hw3-smart-diff-brief.md` (чек-лист), `hw3-audit.md`, `insights.md` пакетов `server`, `client`, `e2e` и корня (через `engineering-insights`).
- Сокращения: `PR/` = `client/src/app/repos/[repoId]/pulls/[number]/`, `DT/` = `PR/_components/DiffTab/`, `DV/` = `client/src/components/diff-viewer/`, `REV/` = `server/src/modules/reviews/`.
- Контракт `SmartDiff` и обе копии `brief.ts` **не меняются**. Миграций нет. `reviewer-core` не меняется.

## 1. Решения

Утверждены пользователем:
1. «Последнее ревью» — одно правило для сервера и клиента Smart Diff с общей таблицей тестов: из списка newest-first берутся только `kind='review'`, по одному новейшему на агента; ревью без агента — одна группа (тоже новейшее) и показываются. Фильтра по статусу прогона нет. Список PR (`server/src/modules/pulls/findings.ts`) не меняется.
2. Знахідки видны по умолчанию, GitHub-комментарии скрыты; одна кнопка затем управляет обоими.
3. `package.json` → wiring.
4. Макет: счётчик справа перед «N files», красные точки, цветные квадраты, пояснения групп, переключатель порядка справа в нейтральном стиле. Без summary файлов и баннера большого PR.
5. Липкий заголовок: отступ по фактической высоте шапки PR, проверка в браузере.

Принято в плане:

| Вопрос | Решение и причина |
|---|---|
| Dismissed в «(N)» | **Считаются.** Их карточки остаются в diff, и кнопка их прячет; «(N)» = сколько элементов под кнопкой. Иначе после Dismiss всех кнопка исчезнет, а карточки останутся. Счётчики групп, точки и маркеры строк dismissed не считают (как сейчас) |
| Знахідки по файлам вне `pr.files` | Не входят в «(N)»: они нигде не рисуются |
| Подпись кнопки до первого клика | Что-то скрыто (есть GitHub-комментарии) → «Show comments (N)», клик показывает всё. Комментариев нет → «Hide comments (N)». Дальше обычное переключение. Так подпись всегда правдива |
| `db/migrations/meta/**` | **boilerplate**: файлы генерирует drizzle-kit. Паттерн `(^|/)db/migrations/meta/`; SQL-миграции остаются core. Отклонение от паттернов задания — строка в таблице тестов, spec и описании PR |
| Дефект 7 (клиент не берёт `finding_lines`) | Клиенту нужны полные записи (severity, текст), поэтому правило остаётся в двух местах, но под общей таблицей и с `kind`. `finding_lines` остаётся частью контракта |
| Дефект 8 | Раскрытие **групп** переживает переключение порядка (состояние в `DiffTab`). Состояние карточек файлов и черновик комментария — **отложено**: нужен управляемый `FileCard` в общем diff-viewer, вне критериев |
| Пилюля severity (макет) | Отложена: необязательна, №12 выполнен |
| Ключи `largeTitle`, `largeBody`, `findingLines`, `groupedByRole` | Оставить: первые есть в стартере и относятся к будущим функциям (`client/CLAUDE.md`: это не мёртвый код). Не использовать; перечислить в client spec с причиной |
| «Latest per agent» против «останнього рев'ю» в задании | Осознанное отклонение: назвать в spec и в описании PR вместе с отличием от списка PR (тот берёт последний `done`-прогон агента, пропускает agent-less и считает dismissed) |

## 2. Шаги

### S1. Красные тесты сервера и правила (test-writer)
Файлы:
- новый `server/test/fixtures/latest-review-cases.ts` — чистые данные без импортов: `{ name, reviews: [{ id, agentId: string|null, kind: 'review'|'summary' }] /* newest first */, picked: string[] }`. Случаи: новейшее на агента; два agent-less → только новее, и оно показано; более новый `summary` не вытесняет `review`; два агента + agent-less; пустой список.
- `server/test/smart-diff.test.ts`: `it.each` по таблице для `pickLatestReviews`; строки классификатора `CHANGELOG.md`→docs, `server/tests/a.ts`→tests, `yarn.lock`→boilerplate, `package.json` и `client/package.json`→wiring, `dist/package.json`→boilerplate, `server/src/db/migrations/meta/_journal.json`→boilerplate, `server/src/db/migrations/0001_x.sql`→core; в `GetSmartDiff` — agent-less и `summary`.
- `server/test/smart-diff.it.test.ts`: реальные ревью в БД — порядок по `createdAt`, новейшее на агента, agent-less попадает, `summary` нет, dismissed не даёт строки, ревью другого workspace по тому же `prId` не видно.
- `DT/helpers.test.ts`: `latestFindings` по той же таблице (импорт относительным путём `../../../../../../../../../server/test/fixtures/latest-review-cases`); старый случай «orphan пропускается» заменить.

Приёмка: новые тесты падают по ожидаемой причине (agent-less, `summary`, `package.json`, meta), остальные зелёные.

### S2. Правило и роли (implementer) → коммит C1
- новый `REV/domain/latest-reviews.ts`: `pickLatestReviews<T extends { agentId; kind }>(newestFirst)`; ключ группы `agentId ?? null`, `kind !== 'review'` отбрасывается до группировки.
- `REV/domain/smart-diff.ts`: `ReviewFindings.kind`; `buildSmartDiff` берёт ревью из `pickLatestReviews`; обновить комментарий.
- `REV/infrastructure/drizzle-smart-diff.reader.ts`: выбирать `kind` (фильтр только в domain).
- `REV/domain/constants.ts`: `/(^|\/)package\.json$/` в wiring; `/(^|\/)db\/migrations\/meta\//` в boilerplate.
- `DT/helpers.ts`: `latestFindings` по тому же правилу (`agent_id`), комментарий ссылается на таблицу.
- `.github/workflows/client.yml`: добавить `server/test/fixtures/latest-review-cases.ts` в оба `paths`.

Приёмка и проверки:
```
cd server && pnpm typecheck && DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'
cd server && pnpm exec vitest run smart-diff.it.test && pnpm arch:check
node .claude/skills/onion-architecture/scripts/check-layers.mjs --base 5b86bab
cd client && pnpm typecheck && pnpm test
```
Плюс типы изменённых тестов сервера: временный tsconfig в scratchpad с `include: ["src","test"]` (`server/insights.md`); смотреть только свои файлы.
Закрывает: дефекты 2, 7; №2, №9, №10, №19; пробелы тестов 4, 7.

### S3. Красные и недостающие тесты клиента (test-writer)
Новые тесты (красные до S4):
- `DT/DiffTab.test.tsx` (через `mockApi`, свой `NextIntlClientProvider` с `prReview` и `shell`):
  - empty state при `[]` и при одних `summary`;
  - по умолчанию карточки знахідок видны, GitHub-комментарии скрыты; подписи кнопки по таблице §1 (с комментариями и без); «(N)» с dismissed и без файлов вне PR; один клик прячет/показывает оба; маркеры строк остаются; после отправки комментария всё видно;
  - Smart order: пока `smart-diff` не ответил — скелет без списка файлов; ошибка → текст `smartDiff.groupError`, кнопка `smartDiff.retry`, плоский список; retry возвращает группы; в Original order скелета и ошибки нет;
  - переключатель: порядок GitHub ↔ группы; docs и boilerplate свёрнуты; раскрытие группы сохраняется после переключения туда и обратно;
  - новый набор `files` → повторный `GET …/smart-diff`.
- `SmartGroup.test.tsx`: управляемые `open`/`onToggle`, пояснение, квадрат цвета роли, красная точка, счётчик в DOM **перед** «N files».
- `PrDetailHeader`: на родителе выставлена `--pr-header-height` по высоте шапки, снимается при unmount.
- `DV/findings.test.tsx`: цвет точки `var(--crit)`.

Покрытие существующего поведения (должны быть зелёными сразу; чувствительность показать мутацией копии в scratchpad):
- `client/src/lib/hooks/reviews.test.tsx`: `useOnRunSettled` (зовётся, когда run исчез из списка, не зовётся при добавлении); `useFindingAction` инвалидирует `reviews` и `smart-diff`;
- `PR/page.test.tsx`: «finish run» → повторные `GET reviews` и `smart-diff` (`refreshAfterRun`);
- `DV/findings.test.tsx`: все dismissed → нет точки; старшая severity; привязка только к `RIGHT` (не к `LEFT` с тем же номером); файл без `patch` → блок «вне патча».

Контракт имён для тестов: ключи `smartDiff.{coreHint,testsHint,wiringHint,docsHint,boilerplateHint,groupError,retry}`; `SmartGroup` props `label, hint, color, filesCount, findingFiles, open, onToggle`; константа `PR_HEADER_HEIGHT_VAR = "--pr-header-height"` в `PR/constants.ts`.

### S4. Клиент: поведение и вид (implementer) → коммит C2
Поведение:
- `DT/DiffTab.tsx`: одно состояние `visibility: boolean|null`; `showCards = visibility ?? true`, `showComments = visibility ?? false`; кнопка и «(N)» по §1 (`items` отфильтрованы по путям `files`); пустое состояние = `reviews` загружены и `latestFindings`-отбор ревью пуст (вынести отбор ревью в helper `latestReviews`, `latestFindings` строить на нём).
- Состояния Smart order: есть `data` → группы; `isPending` → `Skeleton`; ошибка без данных → note + Retry (`refetch`) + плоский список (дефект 5).
- Раскрытие групп: `openRoles` в `DiffTab`, по умолчанию `!COLLAPSED_ROLES.includes(role)` (дефект 8).
- `client/src/lib/hooks/reviews.ts`: `useSmartDiff(prId, filesKey)`, ключ `["smart-diff", prId, filesKey]` (`filesKey` — пути `files`); `placeholderData` только от того же `prId`. Существующие инвалидации по префиксу продолжают работать (дефект 6).

Вид:
- `DT/_components/SmartGroup/SmartGroup.tsx`: шеврон, квадрат, название, пояснение (с ellipsis), справа `● N` и «N files».
- `DT/constants.ts`: `ROLE_META` (label key, hint key, цвет): core `--accent`, tests `--role-tests`, wiring `--warn`, docs `--role-docs`, boilerplate `--info`. Новые токены (фиолетовый, бирюзовый) в обеих темах `client/src/vendor/ui/styles.css`.
- `client/messages/en/prReview.json`: пояснения «The substance of the change — review closely», «Test files and fixtures», «Hooks the core into the app», «Documentation and licensing», «Generated / mechanical — skim»; `groupError` «Couldn't group the files — showing the original order.», `retry` «Retry».
- `DT/styles.ts`, `DV/styles.ts`: точки группы и файла `var(--crit)`; переключатель в строке с `justify-content: flex-end`, активный сегмент нейтральный (`active`, без `segmentActive`).
- Липкий заголовок: новый `PR/_components/PrDetailHeader/usePublishHeight.ts` (ref + `ResizeObserver`, пишет `offsetHeight` в CSS-переменную на `parentElement`, т.е. на scroll-контейнер `main`, чистит при unmount); в `DT/styles.ts` `header.top = var(--pr-header-height, 0px)`, `zIndex` ниже шапки (2 < 5). Без чисел-констант высоты.
- Стили — только `borderWidth/Style/Color`, без смешения с shorthand (`client/insights.md`).

Приёмка: `cd client && pnpm typecheck && pnpm test` (включая `architecture.test.ts`, `shared-imports.test.ts`).
Закрывает: дефекты 1 (код), 3, 4, 5, 6, 8 (группы); №4, №5, №15, №17, №19–№21; пробелы тестов 1–3, 5, 6.

### S5. E2E-сценарий (test-writer пишет, оркестратор запускает) → коммит C3
- новый `e2e/specs/08-smart-diff.flow.json`, только read-only seed (PR #482; seed не меняется): Files changed → тексты «Core», «Boilerplate», «4 files», пояснение core; карточка «Hardcoded Stripe secret key in commit» (seed-ревью без агента — проверяет решение 1) и «Findings outside this diff»; «Hide comments (2)» → клик → «Show comments (2)»; Original order → проверка `aria-pressed`/отсутствия групп детерминированной командой agent-browser (проверить, что команда есть в 0.45.0) → Smart order.
- Красный прогон: сценарий на копии `55d920c` (`git worktree` не создавать: `git archive 55d920c` в scratchpad + новый flow) должен упасть на карточке знахідки. Зелёный: на текущем дереве 8/8.

Запуск (из корня; копия вне checkout, чтобы не трогать `client/.next` dev-сервера, и без ключей — иначе открытие PR #482 сделает платный `POST …/intent`):
```bash
S=<scratchpad>/e2e; mkdir -p $S/home $S/repo
rsync -a --exclude node_modules --exclude .next --exclude .git --exclude clones --exclude '.env' --exclude '.env.local' --exclude docs/homework ./ $S/repo/
for p in server client reviewer-core e2e; do ln -sfn "$PWD/$p/node_modules" "$S/repo/$p/node_modules"; done
ln -sfn "$HOME/.agent-browser" $S/home/.agent-browser
export PATH=$HOME/.nvm/versions/node/v22.23.5/bin:$PATH
(cd $S/repo && env -i HOME=$S/home PATH="$PATH" ./scripts/e2e.sh)
```
Приёмка: `cd e2e && npm run typecheck` и `e2e.sh` exit 0, 8/8; в логе нет вызовов модели. Закрывает пробел тестов 8.

### S6. Проверка в браузере (оркестратор, встроенный браузер)
Изолированный стек из той же копии (`insights.md` корня, 2026-11-29): Postgres :5433, migrate, seed, API :3101, web :3100, пустой HOME. Только в **изолированной** БД: длинные `patch` для seed-файлов, строки `pr_files` для docs- и lock-файла, ещё одно ревью с `agent_id` со знахідками в двух файлах. Dev-стек :3000 и dev-БД не трогать. Окно 1440×900.

| № | Проверка | Доказательство |
|---|---|---|
| B1 | Прокрутка: заголовок группы прилипает ровно под шапкой PR, `elementFromPoint` в его центре — он сам, зазор/наложение ≤1px; то же при узком окне (шапка выше) и на merged/closed PR с баннером | rect'ы + скриншоты |
| B2 | Квадраты, пояснения, счётчик справа перед «N files», красные точки, переключатель справа, нейтральный; тёмная и светлая темы | скриншоты, computed color |
| B3 | Пять групп, docs и boilerplate свёрнуты, lock-файл в boilerplate | скриншот |
| B4 | Seed-ревью без агента и ревью с агентом видны вместе; «● N» совпадает с БД | SQL + скриншот |
| B5 | Карточки видны сразу; Hide/Show; Accept и Dismiss меняют карточку, точки, счётчик; «(N)» не уменьшается | скриншоты, SQL |
| B6 | Переключение порядка сохраняет раскрытые группы; нет мигания плоского списка при открытии; при остановленном `smart-diff` (подменить `fetch` на 500) — note и Retry | записи |
| B7 | PR без ревью (добавить в изолированной БД) — empty state | скриншот |
| B8 | В консоли нет новых ошибок и предупреждений о стилях | лог консоли |

Находки исправляет implementer (один заход), затем повтор тестов и затронутых проверок → правки в C2-fix. Стек остановить и удалить. Записать `hw3-evidence/stage3/browser-notes.md` + `screens/`. Закрывает №17, дефект 1, пробел 9.

### S7. Документация (doc-writer) → коммит C4
- новые `server/specs/m3-smart-diff.md` (роли и порядок правил, отклонения: meta, `package.json`; правило «последнего ревью» и отличие от списка PR; маршрут; `split_suggestion`; без модели; acceptance; ограничение: GitHub отдаёт первые 100 файлов PR) и `client/specs/m3-smart-diff.md` (поведение UI, §1, отложенное, неиспользуемые ключи, acceptance-flow 08). Status: implemented in branch, не «merged».
- новый `server/docs/smart-diff.md` + строка в `server/docs/README.md`.
- `client/docs/pr-page-data-flow.md` (query `smart-diff`, инвалидации после прогона, Accept/Dismiss, смены файлов; поправить сдвинувшиеся `path:LINE`), `client/docs/i18n-and-severity.md` (подписи severity в `shell.json`, `smartDiff` в `prReview.json`).
- `README.md:84` (Smart Diff built), `server/README.md` (убрать из «не реализовано», карта API), `client/README.md` (маршрут в диаграмме).
- `e2e/README.md` (таблица покрытия), `e2e/docs/how-e2e-works.md` (зависимости flow 08 от seed), `TESTING.md` если перечисляет затронутое.
- Оркестратор (не doc-writer): копия этого плана в `docs/plans/2026-11-30-smart-diff-rework.md`, в тот же коммит.

Приёмка: `grep -rn "not built yet" README.md` пусто для Smart Diff; каждая новая ссылка `path:LINE` проверена; расхождения плана и кода из отчёта doc-writer разобраны.

### S8. Финал (оркестратор)
1. Все команды на HEAD, сырой вывод с exit code в `docs/homework/hw3-evidence/stage3/`: server typecheck, unit, `.it.test`, `arch:check`, `check-layers --base 5b86bab`; client typecheck, test; reviewer-core typecheck, test; e2e typecheck, `e2e.sh`; `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` (пусто); `exit-codes.txt`.
2. `engineering-insights` (кандидаты: вложенный sticky и высота `PrDetailHeader`; seed-ревью без `agent_id` и агрегаты «по агенту»; открытие PR без intent делает платный вызов). Коммит с кодом шага, к которому относится, или C4.
3. `hw3-evidence/stage3/subagents.md`: кто что сделал, что не сошлось (материал для №16).
4. `git status` чистый. **Push — только после «да» пользователя.** Хук-гейт не обходить; если требует review — просить `/pr-self-review`.

## 3. Порядок субагентов, коммиты, время

По одному, без worktree; коммитит оркестратор и только свои файлы.

| # | Кто | Шаг | Коммит | ~мин |
|---|---|---|---|---|
| 1 | test-writer (Docker разрешён) | S1 | — | 15 |
| 2 | implementer | S2 | C1 `fix(reviews): share the latest-review rule and refine Smart Diff roles` | 15 |
| 3 | test-writer | S3 | — | 25 |
| 4 | implementer | S4 | C2 `feat(client): finish the Smart Diff view on Files changed` | 30 |
| 5 | test-writer + оркестратор | S5 | C3 `test(e2e): cover Smart Diff` | 15 |
| 6 | оркестратор (+ implementer на правки) | S6 | `fix(client): …`, если есть | 20 |
| 7 | doc-writer | S7 | C4 `docs: document Smart Diff` | 20 |
| 8 | оркестратор | S8 | — | 10 |

Итого ≈ 2,5 ч. Тесты шага коммитятся вместе с кодом: каждый коммит зелёный. В сообщениях коммитов — строка `Co-Authored-By` из инструкций сессии. Если время вышло за 2,5 ч, первым откладывается сохранение раскрытия групп (дефект 8), с записью причины; остальное не режется.

## 4. Платные прогоны и dev-БД

**Не нужны.** Этап 3 не запускает Run review, не открывает PR на dev-стеке и не меняет dev-БД. Всё — на Testcontainers и изолированном стеке без ключей. Если что-то потребует платного прогона или dev-БД — остановиться и спросить пользователя. GitHub-комментарии в браузере не проверить (нет токена): поведение покрыто `DiffTab.test.tsx`.
Не делать: `docker compose down -v`, правки применённых миграций и `.env`, правки гейта self-review.

## 5. Покрытие

| Чек-лист | Где |
|---|---|
| №1, №3, №6, №7, №13, №18 (выполнены) | регрессия: тесты S3, e2e S5, B3, B5 |
| №2, №9, №10, №11 | S1, S2 (таблица, it-тест; `GetSmartDiff` по-прежнему зависит только от reader) |
| №4, №5 | S4, B2, B4 |
| №12, №14 | S3 (diff-viewer), S5 |
| №15 | S3, S4, B5 |
| №17 | S4, B1 |
| №19, №20 | S1–S4, B7 |
| №21 | S4 |
| №8, №16 | вне этапа 3 (этапы 5–7); материал — S8.3 |

| Дефект аудита | Итог |
|---|---|
| 1 | S4 + B1 |
| 2 | S1–S2, flow 08 |
| 3 | S4 |
| 4 | S4 |
| 5 | S4 |
| 6 | S4 |
| 7 | S2: общая таблица и `kind`; дублирование оставлено (§1) |
| 8 | S4: группы; файлы и черновик отложены (§1) |

| Пробел в тестах | Шаг | | Пробел в тестах | Шаг |
|---|---|---|---|---|
| 1 обновление после прогона | S3 | | 6 diff-viewer | S3 |
| 2 переключатель порядка | S3 | | 7 строки классификатора | S1 |
| 3 `DiffTab` целиком | S3 | | 8 e2e | S5 |
| 4 reader с БД | S1 | | 9 sticky | S6 B1 |
| 5 инвалидация Accept/Dismiss | S3 | | | |

Документация аудита: README ×2 и `client/README.md`, spec ×2, `client/docs` ×2, `server/docs`, `docs/plans`, неиспользуемые ключи — S7. Вне объёма: пагинация файлов PR в `octokit.ts` (follow-up).

## 6. Что передать этапу 4

- Этот план, бриф с чек-листом (текст задания для plan-verifier), `git diff 5b86bab...HEAD`, список коммитов.
- `hw3-evidence/stage3/`: сырые выводы с exit code (включая `check-layers`, `arch:check`, client architecture test), красные и зелёные прогоны тестов и flow 08, `browser-notes.md` и скриншоты B1–B8, `subagents.md`.
- Список отклонений и отложенного из §1 и всё, что разошлось по ходу.
- Ожидаемо Partial/Missing только №8 и №16.
