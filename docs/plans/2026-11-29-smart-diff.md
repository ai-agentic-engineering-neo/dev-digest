# Development Plan: Smart Diff (L03 homework)
Статус: implemented · Дата: 2026-11-29 · Модулі: server, client, shared (обидві копії) · Spec: створюються в кроках 1–2 (`server/specs/M4-smart-diff.md`, `client/specs/M4-smart-diff.md`)

> Блокувальних питань немає. Три неблокувальні рішення, що потребують підтвердження користувача під час погодження, описано в §10 (OQ-1…OQ-3). Для кожного обрано дефолт, його записано в §11.

## 1. Мета і Definition of Done
- Мета: на вкладці Files changed сторінки PR файли групуються за роллю (core → tests → wiring → docs → boilerplate). Групи docs і boilerplate на старті згорнуті. Перемикач повертає порядок GitHub. Результати рев'ю (усі findings усіх рев'ю PR) видно просто в diff: лічильник файлів із findings у заголовку групи, крапка severity на картці файла, коментар-finding під рядком із кольоровою смугою та міткою, окремий блок для findings поза patch. Сервер віддає групування через `GET /pulls/:id/smart-diff` і ніколи не викликає LLM.
- DoD:
  - [ ] DoD-1. `SmartDiffRole` = `['core','tests','wiring','docs','boilerplate']` в обох копіях `contracts/brief.ts`, а `diff` двох копій `brief.ts` порожній. Крок 3.
  - [ ] DoD-2. `classifyFile(path)` — чиста функція в `server/src/modules/smart-diff/helpers.ts`. `ROLE_ORDER`, порядок правил і всі патерни лежать в одному файлі `server/src/modules/smart-diff/constants.ts`. Три edge cases дають `boilerplate` / `wiring` / `tests`. Depcruise `oa-domain-pure` зелений. Крок 4 (тести передаються test-writer).
  - [ ] DoD-3. `buildSmartDiff(files, findings)` повертає `SmartDiff`: усі 5 груп у фіксованому порядку (порожні теж), файли в порядку GitHub, `finding_lines` — відсортовані унікальні `start_line` недисмісених findings, `split_suggestion = { too_big: false, total_lines: Σ(additions+deletions), proposed_splits: [] }`. Крок 4.
  - [ ] DoD-4. `GET /pulls/:id/smart-diff` повертає тіло, валідне за `SmartDiffResponse` (response-схема маршруту). Використовує persisted файли PR і findings усіх рев'ю. Не має LLM-залежності й працює до першого рев'ю. Чужий або невідомий PR дає 404. Кроки 5–6.
  - [ ] DoD-5. Клієнт має `useSmartDiff(prId)` із фабрикою `smartDiffKeys`. Smart-diff інвалідовується разом з `["reviews", prId]` у мутаціях accept/dismiss/delete та при завершенні run, коли відкрита вкладка Files changed. На вкладці Files changed дані оновлюються без перезавантаження сторінки. Кроки 7–8.
  - [ ] DoD-6. У режимі Smart order видно 5 заголовків груп у порядку core → tests → wiring → docs → boilerplate, кожен із міткою і «N files». docs і boilerplate згорнуті на старті. Решта груп відкрита, а файли в них підкоряються `AUTO_EXPAND_MAX_LINES`. Заголовок групи sticky. Кроки 11–12.
  - [ ] DoD-7. Коли рев'ю є, заголовок групи показує крапку і число файлів із недисмісеними findings (саме файлів, а не findings). Картка файла показує крапку найвищої severity. Коли рев'ю немає, замість лічильників показано empty state «review not run yet». Кроки 10–12.
  - [ ] DoD-8. Під рядком `RIGHT:${start_line}` рендериться `FindingCard` (severity, title, rationale, suggestion, робочі Accept/Dismiss), а рядок отримує смугу зліва й мітку blocker/warning/suggestion. Картку можна згорнути в один рядок. Findings поза patch показуються блоком наприкінці файла. Дисмісені findings рендеряться приглушено й не рахуються. Show/Hide comments ховає й finding-коментарі. Кроки 10, 12.
  - [ ] DoD-9. «Original order» рендерить пласкі файли в порядку GitHub без заголовків груп, через той самий `DiffViewer`. Без `findings`-API `DiffViewer` поводиться так само, як до змін. Кроки 10, 12.
  - [ ] DoD-10. Увесь новий і зачеплений текст DiffTab іде через `next-intl` (`prReview`, `shell`). Нові стилі — Tailwind token-класи. Єдиний новий `style={…}` — runtime sticky-offset із `fua-allow`. Кроки 9–12.
  - [ ] DoD-11. Вкладка Agent runs не змінена: `FindingsTab`, `FindingsPanel`, `FindingCard`, `ReviewRunAccordion` не редагуються. `page.tsx` не росте за кількістю непорожніх рядків. Кроки 8, 12.
  - [ ] DoD-12. Зелені `server`: `pnpm typecheck`, unit, depcruise; integration там, де є Docker. Зелені `reviewer-core`: `npm run typecheck`. Зелені `client`: `pnpm typecheck`, `pnpm test`, `pnpm arch`; `pnpm build` — якщо dev-сервер не запущений. Усі кроки.
  - [ ] DoD-13. Обидві spec записані й додані в індекси `server/specs/README.md` і `client/specs/README.md`. Кроки 1–2.

## 2. Використаний контекст
- Spec / ADR: spec немає (кроки 1–2), шаблон `server/specs/README.md`. ADR: `server/docs/adr/0001-onion-architecture.md`. Roadmap у `README.md` ставить «Smart Diff» в M3, але користувач задав імена файлів `M4-smart-diff.md`. Використовуємо M4, розбіжність описано в §7.
- INSIGHTS, які треба застосувати:
  - `server/INSIGHTS.md` § What Doesn't Work: «Building a service + repository inside routes.ts → fails depcruise oa-routes-thin … ALWAYS wire services as a Container getter (container.pulls)». Тому з'являється getter `container.smartDiff`, а `routes.ts` викликає лише `service.forPull`.
  - `server/INSIGHTS.md` § Codebase Patterns: «`@devdigest/shared` exists twice … reviewer-core reads the **server** copy → … update both and diff them». Крок 3 змінює обидві копії, перевіряє `diff` і typecheck reviewer-core.
  - `server/INSIGHTS.md` § Tool & Library Notes: «Run depcruise via nvm exec + root .nvmrc … ALWAYS run `nvm exec --silent pnpm exec depcruise …` / `pnpm arch`». Усі depcruise і `pnpm arch` у плані запускаються через `nvm exec --silent`.
  - `server/INSIGHTS.md` § Tool & Library Notes: «MockUnitOfWork passes a dummy {} TxHandle … NEVER combine MockUnitOfWork with a real repository». Сервісу smart-diff UoW не потрібен (лише читання). Для test-writer: service-тест використовує in-memory фейки портів, а не реальний репозиторій.
  - `server/INSIGHTS.md` § Tool & Library Notes: «`server/package.json` is `skip-worktree` … CI calls `pnpm exec vitest run …` directly». Тому в перевірках `pnpm exec vitest run --exclude '**/*.it.test.ts'`.
  - `client/INSIGHTS.md` § What Doesn't Work: «Value imports from @devdigest/shared break `pnpm build` only → ALWAYS `import type` … mirror runtime constants in src/lib». Порядок ролей дзеркалиться в `client/src/lib/smart-diff.ts`, з shared імпортуються лише типи.
  - `client/INSIGHTS.md` § What Doesn't Work: «`pnpm build` while `pnpm dev` is running breaks the dev server». Обов'язковий `pnpm build` у кроці 3 запускається лише тоді, коли dev-сервер не працює (перевірка: `lsof -i :3000`). Інакше крок отримує PARTIAL, і `pnpm build` передається користувачеві.
  - `client/INSIGHTS.md` § Codebase Patterns: «Design tokens are already Tailwind utilities … ALWAYS style new/touched components with token classes». Нові компоненти пишуться лише на `className` (`bg-crit`, `border-l-crit`, `text-text-muted`…).
  - `client/INSIGHTS.md` § Codebase Patterns: «Shared RunCostBadge reads the `common` i18n namespace …» разом із FUA-S3 «Tests must provide every namespace the tree reads». Для test-writer: дерево DiffTab читає `prReview` і `shell`.
  - `client/INSIGHTS.md` § Codebase Patterns: «client has no ESLint config … pulls/[number]/page.tsx ~185 lines». `page.tsx` має baseline FUA-P1 = 130 зайвих рядків, ратчет рахує непорожні рядки. У кроці 12 змінюються лише props DiffTab, без додавання рядків.
  - `client/INSIGHTS.md` § Tool & Library Notes: «Component tests mock `fetch` → a green `pnpm test` doesn't prove the API shape». Форму API на сервері доводить integration-тест маршруту (test-writer).
- Зразок у коді:
  - `server/src/modules/intent/` — найсвіжіший модуль: порт `PrSnapshotReader` поверх фасаду `container.pulls.persistedDetail`, тонкий `routes.ts`, getter у `container.ts`. Звідси копіюємо форму модуля `smart-diff` (без власної таблиці й repository).
  - `server/src/modules/pulls/service.ts` `persistedDetail` — джерело `files[]` (ті самі persisted `pr_files`, які `GET /pulls/:id` оновлює через `replaceDetail`); воно ж перевіряє workspace scope (404).
  - `server/src/modules/reviews/repository/review.repo.ts` `reviewsForPull` — зразок запиту reviews→findings за `prId`.
  - `client/src/lib/hooks/intent.ts` — фабрика ключів `intentKeys`, hook і мутація з інвалідацією всередині.
  - `client/src/components/diff-viewer/comments.ts` — `DiffCommentApi`, `keysForLine`, `partitionThreads` (зразок для findings-API і розбиття на matched/off-patch). `OutdatedComments` — зразок блока наприкінці файла.
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx` — як рендерити `FindingCard` з `useFindingAction().mutate({ findingId, action, prId })`.

## 3. Зачеплені модулі та шари
| Модуль | Шар / зона | Файли (існує / новий) | Скіли |
|---|---|---|---|
| server | specs | `server/specs/M4-smart-diff.md` (новий), `server/specs/README.md` (існує) | — |
| client | specs | `client/specs/M4-smart-diff.md` (новий), `client/specs/README.md` (існує) | — |
| shared ×2 | Domain contract | `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts` (існують) | `zod`, `onion-architecture` (OA-D2), `frontend-ui-architecture` (FUA-C5) |
| server | Domain | `src/modules/smart-diff/{types,constants,helpers}.ts` (нові) | `onion-architecture` (OA-L2, OA-D1) |
| server | Infra (driven) | `src/modules/reviews/repository/review.repo.ts`, `src/modules/reviews/repository.ts` (існують) | `onion-architecture` (OA-R2, OA-D2), `drizzle-orm-patterns` |
| server | Ports / Application / Infra (driving) / Composition root | `src/modules/smart-diff/{ports,service,routes}.ts` (нові), `src/platform/container.ts`, `src/modules/index.ts` (існують) | `onion-architecture` (OA-A1, A2, F1, F2, B1, C1), `fastify-best-practices` |
| client | lib (config + data) | `src/lib/smart-diff.ts` (новий), `src/lib/hooks/smart-diff.ts` (новий), `src/lib/hooks/reviews.ts` (існує) | `frontend-ui-architecture` (C4, D1–D3, I2) |
| client | i18n | `messages/en/prReview.json`, `messages/en/shell.json` (існують) | `frontend-ui-architecture` (S3) |
| client | shared component | `src/components/diff-viewer/{findings.ts (новий), helpers.ts, constants.ts, index.ts, DiffViewer/DiffViewer.tsx, FileCard/FileCard.tsx, CodeLine/CodeLine.tsx}`, `OffPatchFindings/{OffPatchFindings.tsx,index.ts}` (нові) | `frontend-ui-architecture` (C1, C2, P4, S1, S2, I2), `react-best-practices` |
| client | route `_components` | `pulls/[number]/_components/DiffTab/{DiffTab.tsx (існує), constants.ts, helpers.ts, use-sticky-top.ts (нові)}`, `DiffTab/_components/SmartDiffGroup/{SmartDiffGroup.tsx,index.ts}` (нові), `PrDetailHeader/PrDetailHeader.tsx` (існує, 1 атрибут), `pulls/[number]/page.tsx` (існує, лише props DiffTab) | `frontend-ui-architecture` (P2, P5, P6, C1, C2, D3, S1–S3, I3), `react-best-practices`, `next-best-practices` |

## 4. Контракти
- `@devdigest/shared`: у `contracts/brief.ts` (обидві копії) `SmartDiffRole = z.enum(['core','tests','wiring','docs','boilerplate'])`. Більше нічого не змінюється: `SmartDiffFile`, `SmartDiffGroup`, `SmartDiff` і `SmartDiffResponse` (`review-api.ts`) уже існують.
- API: `GET /pulls/:id/smart-diff` — params `IdParams` (`{ id: uuid }`), body немає, response `200: SmartDiffResponse`. Помилки: 422 для невалідного uuid, 404 `Pull request not found` для невідомого або чужого PR (через `NotFoundError` у `PullsService.persistedDetail`). LLM, GitHub і запису немає.
- DB: змін немає. Новий метод читання `findingAnchorsForPull(prId)` у `ReviewRepository` (join `findings` × `reviews` за `reviews.pr_id`), міграції немає.
- UI: маршрут той самий (`/repos/:repoId/pulls/:number?tab=diff`). Нові компоненти: `SmartDiffGroup` (route-private), `OffPatchFindings` (diff-viewer). Новий API `DiffFindingApi` для `DiffViewer`. Ключі i18n:
  - `prReview.smartDiff`: `testsLabel`, `docsLabel`, `smartOrder`, `originalOrder`, `orderToggle`, `filesWithFindings`, `noReviewsYet`, `unavailable`.
  - `prReview.diffTab`: `title`, `showComments`, `hideComments`, `postFailed`.
  - `shell.diffViewer`: `findingLabel.{CRITICAL,WARNING,SUGGESTION}`, `findingDot`, `offPatchTitle`.

## 5. Кроки

### Крок 1. Spec сервера
- Тип: SPEC
- Модуль / файли: `server/specs/M4-smart-diff.md` (новий), `server/specs/README.md` (існує)
- Що зробити: записати файл дослівно з тексту нижче. У розділ `## Index` файла `server/specs/README.md` додати після рядка M2 рядок:
  `- [M4 — Smart Diff](M4-smart-diff.md) — file-role classifier + \`GET /pulls/:id/smart-diff\` (groups, finding lines), never calls a model`

  Текст `server/specs/M4-smart-diff.md`:

  ````markdown
  # M4 — Smart Diff

  Status: draft

  ## Goal

  Reviewers read a PR faster when the files that carry the change come first and
  generated or lock files get out of the way. Smart Diff classifies every changed
  file by **role** and returns the PR's files grouped in a fixed order, with the
  lines that carry review findings. The server derives this deterministically from
  data it already has. It never calls a model, so it works before the first review.

  ## Scope

  - New onion module `src/modules/smart-diff/` (owns no table):
    - `constants.ts`: `ROLE_ORDER` (display order) and `ROLE_RULES` (classifier
      patterns in match order). This is the only place the patterns live.
    - `helpers.ts`: pure `classifyFile(path)` and `buildSmartDiff(files, findings)`.
      They have no HTTP, DB or model dependency, so a later milestone (L08) can
      reuse the classifier as a prompt pre-filter.
    - `ports.ts` / `service.ts` / `routes.ts`, wired as `container.smartDiff`.
  - `reviews` repository: a read method `findingAnchorsForPull(prId)` (file,
    start line, dismissed flag of every finding of every review of the PR).
  - Contract: `SmartDiffRole` gains `tests` and `docs` in both vendored copies of
    `@devdigest/shared`.
  - Client side: [client/specs/M4-smart-diff.md](../../client/specs/M4-smart-diff.md).

  ## Contracts

  ### `@devdigest/shared`

  `contracts/brief.ts`: `SmartDiffRole = z.enum(['core','tests','wiring','docs','boilerplate'])`.
  `SmartDiffFile`, `SmartDiffGroup`, `SmartDiff` and `SmartDiffResponse`
  (`contracts/review-api.ts`) are unchanged. Both copies (`server/src/vendor/shared`,
  `client/src/vendor/shared`) stay identical for `brief.ts`.

  ### API

  `GET /pulls/:id/smart-diff` → `200 SmartDiffResponse` (declared as the route's
  response schema).

  - Files: the PR's persisted files, the same `pr_files` rows `GET /pulls/:id`
    serves and refreshes. Smart Diff itself never calls GitHub.
  - Findings: all findings of all reviews of the PR (every run of every agent).
  - `422` for a non-uuid id; `404` for an unknown PR or a PR outside the workspace.
  - No model call, no write.

  ### Classifier (first match wins)

  Paths are repo-relative with `/` separators. Glob semantics: a pattern without
  `/` matches the file's basename at any depth; a pattern starting with `**/`
  matches at any depth; any other pattern containing `/` is anchored at the repo
  root. Matching is case-sensitive.

  | # | Role | Patterns |
  |---|------|----------|
  | 1 | boilerplate | `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js` |
  | 2 | tests | `**/*.test.ts`, `**/*.test.tsx`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**` |
  | 3 | wiring | `index.ts` / `index.js` barrels, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**` |
  | 4 | docs | `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE` |
  | 5 | core | everything else |

  Required edge cases: `src/__tests__/__snapshots__/x.snap` → boilerplate;
  `.claude/skills/security/SKILL.md` → wiring; `e2e/README.md` → tests.

  ### Grouping (`buildSmartDiff`)

  - `groups`: always five, in `ROLE_ORDER` = core → tests → wiring → docs →
    boilerplate. Empty groups are included with `files: []`.
  - Files keep the GitHub order inside a group.
  - `SmartDiffFile`: `path`, `additions`, `deletions`, `finding_lines` = the sorted,
    de-duplicated `start_line` values of the file's **non-dismissed** findings
    (accepted findings count). `pseudocode_summary` is not set.
  - `split_suggestion = { too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`.

  ## Acceptance criteria

  P1
  - [ ] The response has five groups in the order core → tests → wiring → docs → boilerplate.
  - [ ] A lock file (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`) is in boilerplate.
  - [ ] After a review run, a file with a non-dismissed finding has that finding's `start_line` in `finding_lines`.

  P2
  - [ ] Patterns and role order live in one constants file (`smart-diff/constants.ts`), covered by a table test (path → role) that includes the three edge cases.
  - [ ] The route body parses with `SmartDiffResponse`; `SmartDiffRole` is extended identically in both vendored copies.
  - [ ] Viewing Smart Diff never calls a model: the service has no LLM dependency, and the route test asserts the mock provider recorded no calls.
  - [ ] Dismissed findings are excluded from `finding_lines`; `total_lines` is the sum of additions + deletions; empty groups are present.
  - [ ] The route works for a PR with no reviews (all `finding_lines` empty) and returns 404 for an unknown PR.

  ## Out of scope

  - Real `split_suggestion` logic (`too_big` is always `false`, no proposed splits).
  - `pseudocode_summary`.
  - Any change to `reviewer-core` or to the review run.
  ````
- Скіл → правило: — (тип SPEC; форма за шаблоном `server/specs/README.md`)
- Перевірка: `test -f specs/M4-smart-diff.md && grep -n "M4-smart-diff" specs/README.md` (у `server/`) → файл існує, у індексі один рядок
- Залежить від: —

### Крок 2. Spec клієнта
- Тип: SPEC
- Модуль / файли: `client/specs/M4-smart-diff.md` (новий), `client/specs/README.md` (існує)
- Що зробити: записати файл дослівно з тексту нижче. У `## Index` файла `client/specs/README.md` додати після рядка M2 рядок:
  `- [M4 — Smart Diff](M4-smart-diff.md) — Files changed grouped by role, finding markers and inline finding comments`

  Текст `client/specs/M4-smart-diff.md`:

  ````markdown
  # M4 — Smart Diff

  Status: draft

  ## Goal

  On the PR page, the **Files changed** tab lists files in GitHub order and agent
  findings are only visible on the Agent runs tab. Smart Diff groups the files by
  role so the change itself comes first, and shows review results inside the
  diff: which groups and files have findings, and each finding right under the
  line it is about.

  ## Scope

  - `DiffTab` (`src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`):
    Smart order / Original order toggle, role groups (`_components/SmartDiffGroup`),
    the "review not run yet" empty state, finding comments wired to the route's
    `FindingCard` and `useFindingAction()`.
  - `src/components/diff-viewer/`: an optional `findings` API next to `commenting`
    (file severity dot, finding comments under lines, severity stripe and label,
    off-patch block). Without it the viewer behaves exactly as before.
  - Data: `src/lib/hooks/smart-diff.ts` (`useSmartDiff`, `smartDiffKeys`); the
    reviews hooks invalidate smart-diff together with `["reviews", prId]`.
  - Server side: [server/specs/M4-smart-diff.md](../../server/specs/M4-smart-diff.md).

  ## Contracts

  - API: `GET /pulls/:id/smart-diff` → `SmartDiffResponse`; `GET /pulls/:id/reviews`
    → `ReviewRecord[]` (findings of all reviews, all runs of all agents).
  - Types (type-only imports): `SmartDiff`, `SmartDiffRole`, `FindingRecord`,
    `Severity`, `PrDetail`, `PrFile` from `@devdigest/shared`. The role order is
    mirrored at runtime in `src/lib/smart-diff.ts`.
  - UI route: `/repos/:repoId/pulls/:number?tab=diff` (unchanged).
  - i18n: `prReview.smartDiff.*`, `prReview.diffTab.*`, `shell.diffViewer.*`.

  ## Behaviour

  - **Smart order** (default): five group headers in the order Core → Tests →
    Wiring → Docs → Boilerplate. Each shows the role label and "N files"; when the
    PR has reviews, a dot and a number before "N files" (the number of files in
    the group with at least one non-dismissed finding; the dot has the group's
    highest severity, muted at 0). Docs and Boilerplate start collapsed; files in
    open groups follow `AUTO_EXPAND_MAX_LINES`. Group headers are sticky below the
    PR header. A file the smart-diff response doesn't list goes into Core.
  - **Original order**: the flat GitHub-ordered list, as before Smart Diff, with
    no group headers. Finding markers and comments still apply.
  - **File card**: a dot (no number) before the path, coloured by the file's
    highest non-dismissed severity, separate from the GitHub comment counter.
  - **Finding comment**: under the code line `RIGHT:${start_line}`, the Agent-runs
    `FindingCard` (severity, title, rationale, suggestion, Accept/Dismiss), expanded
    by default; clicking its header collapses it to one line. The line gets a left
    stripe and a right-hand label: CRITICAL → "blocker", WARNING → "warning",
    SUGGESTION → "suggestion", with colours from the `SEV` tokens (`crit`, `warn`,
    `sugg`). Findings whose start line is not in the patch go in a block at the end
    of the file. Dismissed findings render muted and don't count.
  - **Show/Hide comments** (existing toggle, starts hidden) hides GitHub threads
    and finding comments alike; dots, counters, stripes and labels stay visible.
  - **No reviews**: "Review not run yet" replaces the counters.
  - **Live update**: after a run finishes, counters, dots and comments update
    without a page reload.

  ## Acceptance criteria

  P1
  - [ ] Five group headers render in order, each with its label and file count.
  - [ ] A lock file is listed in the Boilerplate group.
  - [ ] Docs and Boilerplate are collapsed when the tab opens; the other groups are open.
  - [ ] After Run review, each group header shows the number of files with findings (files, not findings).
  - [ ] A file with findings shows a severity dot next to its path.
  - [ ] A finding comment (severity, title, rationale) renders under the line `RIGHT:${start_line}`.
  - [ ] The Original order toggle restores the flat GitHub order.

  P2
  - [ ] The classifier patterns and order live in one server constants file with a table test (see the server spec).
  - [ ] The route is contract-valid and the role enum is extended in both shared copies.
  - [ ] Viewing Smart Diff triggers no model call.
  - [ ] A line with a finding has a severity stripe and the blocker/warning/suggestion label.
  - [ ] Accept/Dismiss on a finding comment work and update its state and the counters.
  - [ ] Findings outside the patch render in an end-of-file block.
  - [ ] The Show/Hide comments toggle hides finding comments too.

  P3
  - [ ] Group headers stay visible (sticky) while scrolling their files.
  - [ ] A finding comment collapses to one line.
  - [ ] "Review not run yet" replaces the counters when the PR has no reviews.
  - [ ] Counters and dots update after a review run without a page reload.

  ## Out of scope

  - Real split suggestions and `pseudocode_summary`.
  - Any change to the Agent runs tab, `FindingCard`, `FindingsPanel` or `reviewer-core`.
  - Persisting the order toggle in the URL.
  ````
- Скіл → правило: — (тип SPEC)
- Перевірка: `test -f specs/M4-smart-diff.md && grep -n "M4-smart-diff" specs/README.md` (у `client/`) → файл існує, у індексі один рядок
- Залежить від: —

### Крок 3. Розширити `SmartDiffRole` в обох копіях shared
- Тип: CONTRACT
- Модуль / файли: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`
- Що зробити: в обох файлах замінити `export const SmartDiffRole = z.enum(['core', 'wiring', 'boilerplate']);` на `export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);`. Більше нічого в shared не змінювати.
- Скіл → правило: `zod` → `schema-use-enums`; `onion-architecture` → OA-D2; `frontend-ui-architecture` → FUA-C5 (обидві копії)
- Перевірка:
  - з кореня: `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` → порожній вивід
  - `server/`: `pnpm typecheck` → 0 помилок
  - `reviewer-core/`: `npm run typecheck` → 0 помилок
  - `client/`: `pnpm typecheck` → 0 помилок
  - `client/`: `lsof -i :3000` порожній → `pnpm build` → успіх. Якщо dev-сервер працює, крок отримує PARTIAL, а `pnpm build` передається користувачеві (client INSIGHTS).
- Залежить від: —

### Крок 4. Домен smart-diff: класифікатор і групування
- Тип: API
- Модуль / файли: `server/src/modules/smart-diff/types.ts`, `constants.ts`, `helpers.ts` (нові)
- Що зробити:
  - `types.ts`: `export interface FindingAnchor { file: string; start_line: number; dismissed: boolean }` з JSDoc «a finding's location for Smart Diff (any review of the PR)».
  - `constants.ts` — єдине місце патернів. Імпортувати лише `import type { SmartDiffRole } from '@devdigest/shared'`.
    - `export const ROLE_ORDER = ['core','tests','wiring','docs','boilerplate'] as const satisfies readonly SmartDiffRole[];` (JSDoc: display order of groups).
    - `export const DEFAULT_ROLE: SmartDiffRole = 'core';`
    - `export const ROLE_RULES: ReadonlyArray<{ role: Exclude<SmartDiffRole, 'core'>; patterns: readonly RegExp[] }>` у порядку match (JSDoc: first match wins; glob → regex semantics as in the spec), рівно такі regex:
      ```ts
      { role: 'boilerplate', patterns: [/(^|\/)[^/]*\.lock$/, /(^|\/)pnpm-lock\.yaml$/, /(^|\/)package-lock\.json$/, /(^|\/)yarn\.lock$/, /^dist\//, /^build\//, /(^|\/)__snapshots__\//, /\.snap$/, /(^|\/)[^/]+\.generated\.[^/]+$/, /\.min\.js$/] },
      { role: 'tests', patterns: [/\.test\.tsx?$/, /\.it\.test\.ts$/, /\.spec\.ts$/, /(^|\/)test\//, /(^|\/)tests\//, /(^|\/)__tests__\//, /^e2e\//] },
      { role: 'wiring', patterns: [/(^|\/)index\.(ts|js)$/, /(^|\/)[^/]+\.config\.[^/]+$/, /(^|\/)tsconfig[^/]*\.json$/, /(^|\/)\.eslintrc[^/]*$/, /(^|\/)\.env[^/]*$/, /(^|\/)docker-compose[^/]*\.yml$/, /^\.github\//, /^\.claude\//] },
      { role: 'docs', patterns: [/\.md$/, /^docs\//, /(^|\/)README[^/]*$/, /(^|\/)CHANGELOG[^/]*$/, /(^|\/)LICENSE$/] },
      ```
  - `helpers.ts` (лише `import type` з `@devdigest/shared` і імпорти з `./constants.js`, `./types.js`):
    - `export function classifyFile(path: string): SmartDiffRole` — нормалізує шлях: прибирає провідні `./` і `/`, `\` замінює на `/`. Повертає `role` першого правила з `ROLE_RULES`, в якому `patterns.some(re => re.test(p))`, інакше `DEFAULT_ROLE`.
    - `export function buildSmartDiff(files: readonly Pick<PrFile,'path'|'additions'|'deletions'>[], findings: readonly FindingAnchor[]): SmartDiff`:
      - зібрати `Map<path, Set<number>>` з `findings.filter(f => !f.dismissed)`;
      - для кожного файла у вхідному порядку створити `SmartDiffFile` `{ path, additions, deletions, finding_lines: [...set].sort((a,b)=>a-b) }` (`pseudocode_summary` не задавати) і покласти в групу `classifyFile(path)`;
      - `groups = ROLE_ORDER.map(role => ({ role, files }))`, порожні групи включно;
      - `split_suggestion = { too_big: false, total_lines: Σ(additions+deletions), proposed_splits: [] }`.
- Скіл → правило: `onion-architecture` → OA-L2 (domain pure), OA-D1 (same input → same output), decision-table «threshold/default → constants.ts»; `typescript-expert` (`satisfies`, `as const`)
- Перевірка (у `server/`):
  - `pnpm typecheck` → 0
  - `nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err` → без нових порушень
- Залежить від: 3

### Крок 5. Метод читання findings у reviews-репозиторії
- Тип: API
- Модуль / файли: `server/src/modules/reviews/repository/review.repo.ts`, `server/src/modules/reviews/repository.ts` (існують)
- Що зробити:
  - У `review.repo.ts` додати `export async function findingAnchorsForPull(db: Db, prId: string): Promise<{ file: string; start_line: number; dismissed: boolean }[]>`. Тіло: `db.select({ file: t.findings.file, startLine: t.findings.startLine, dismissedAt: t.findings.dismissedAt }).from(t.findings).innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id)).where(eq(t.reviews.prId, prId))`. Результат мапиться в `{ file, start_line: startLine, dismissed: dismissedAt != null }`. JSDoc: «every finding of every review of the PR (Smart Diff); no workspace check — callers scope the PR first».
  - У класі `ReviewRepository` додати фасадний метод `findingAnchorsForPull(prId: string)`, що делегує `reviewRepo.findingAnchorsForPull(this.db, prId)`, поруч із `reviewsForPull`.
  - Тип повернення — структурний літерал. Модуль `smart-diff` не імпортувати (OA-B1).
- Скіл → правило: `onion-architecture` → OA-R2 (repository говорить мовою домену, мапить row → DTO), OA-D2 (row-типи не виходять за infra), OA-B1; `drizzle-orm-patterns` (select з projection + innerJoin)
- Перевірка (у `server/`):
  - `pnpm typecheck` → 0
  - `pnpm exec vitest run --exclude '**/*.it.test.ts'` → зелений
  - depcruise (команда з кроку 4) → без нових порушень
- Залежить від: —

### Крок 6. Порти, сервіс, маршрут, wiring модуля smart-diff
- Тип: API
- Модуль / файли: `server/src/modules/smart-diff/ports.ts`, `service.ts`, `routes.ts` (нові); `server/src/platform/container.ts`, `server/src/modules/index.ts` (існують)
- Що зробити:
  - `ports.ts`:
    - `export interface PrFilesReader { persistedDetail(workspaceId: string, prId: string): Promise<{ detail: Pick<PrDetail, 'files'> }> }` — JSDoc: read-only view of a persisted PR (the pulls facade); throws `NotFoundError` outside the workspace.
    - `export interface FindingAnchorReader { findingAnchorsForPull(prId: string): Promise<FindingAnchor[]> }`
  - `service.ts`:
    - `export interface SmartDiffServiceDeps { prs: PrFilesReader; findings: FindingAnchorReader }`
    - `export class SmartDiffService { constructor(private readonly deps: SmartDiffServiceDeps) {} async forPull(workspaceId: string, prId: string): Promise<SmartDiffResponse> { const { detail } = await this.deps.prs.persistedDetail(workspaceId, prId); const anchors = await this.deps.findings.findingAnchorsForPull(prId); return buildSmartDiff(detail.files, anchors); } }`. Виклики йдуть послідовно: спершу scope-перевірка PR. JSDoc класу: «never calls a model or GitHub; deps deliberately have no LLM».
  - `routes.ts`: за зразком `intent/routes.ts`. `export default async function smartDiffRoutes(appBase)`, `withTypeProvider<ZodTypeProvider>()`, `const service = container.smartDiff`, `app.get('/pulls/:id/smart-diff', { schema: { params: IdParams, response: { 200: SmartDiffResponse } } }, async (req) => { const { workspaceId } = await getContext(container, req); return service.forPull(workspaceId, req.params.id); })`. `SmartDiffResponse` імпортувати з `@devdigest/shared`. JSDoc-шапка модуля описує маршрут і «never calls a model».
  - `container.ts`: на маркерах `onion:module-imports` / `onion:module-fields` / `onion:module-getters` додати `import { SmartDiffService } from '../modules/smart-diff/service.js';`, `private _smartDiff?: SmartDiffService;` та getter
    `/** Smart Diff read model (file roles + finding lines), wired in the composition root (OA-C1). */ get smartDiff(): SmartDiffService { return (this._smartDiff ??= new SmartDiffService({ prs: this.pulls, findings: this.reviewRepo })); }`
  - `modules/index.ts`: на маркерах додати `import smartDiff from './smart-diff/routes.js';` і запис `smartDiff,` у `modules`.
- Скіл → правило: `onion-architecture` → OA-F1 (routes thin, oa-routes-thin), OA-A1 (one use case), OA-A2 (deps object), OA-C1 (getter у composition root), OA-B1 (інші модулі лише через фасади `container.pulls` і `container.reviewRepo`), OA-F2 (реєстрація плагіна), OA-A4 (помилки — `NotFoundError` з фасаду); `fastify-best-practices` → `rules/schemas.md` (response schema), `rules/routes.md`
- Перевірка (у `server/`):
  - `pnpm typecheck` → 0
  - `pnpm exec vitest run --exclude '**/*.it.test.ts'` → зелений
  - depcruise (команда з кроку 4) → без нових порушень
  - `pnpm exec vitest run .it.test` → зелений, якщо Docker доступний (інакше suite self-skip; записати в звіт)
- Залежить від: 4, 5

### Крок 7. Клієнтське дзеркало порядку ролей і hook `useSmartDiff`
- Тип: UI-DATA
- Модуль / файли: `client/src/lib/smart-diff.ts` (новий), `client/src/lib/hooks/smart-diff.ts` (новий)
- Що зробити:
  - `src/lib/smart-diff.ts`: `import type { SmartDiffRole } from "@devdigest/shared";`. Експорт `/** Display order of Smart Diff groups — runtime mirror of the server's ROLE_ORDER (shared is type-only in the client). */ export const SMART_DIFF_ROLE_ORDER: readonly SmartDiffRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];`.
  - `src/lib/hooks/smart-diff.ts` за шаблоном `templates/data-hooks/__domain__.ts` і `hooks/intent.ts`. Шапка-коментар, `"use client"`, `import { useQuery } from "@tanstack/react-query"`, `import { api } from "../api"`, `import type { SmartDiffResponse } from "@devdigest/shared"`.
    - `export const smartDiffKeys = { all: ["smart-diff"] as const, pull: (prId: string) => ["smart-diff", prId] as const };`
    - `export function useSmartDiff(prId: string | null | undefined) { return useQuery({ queryKey: smartDiffKeys.pull(prId ?? ""), queryFn: () => api.get<SmartDiffResponse>(\`/pulls/${prId}/smart-diff\`), enabled: !!prId, staleTime: 0 }); }`. JSDoc: «never triggers a model call; staleTime 0 so the Files tab refetches on mount after a run finished on another tab».
  - Файл не імпортує `./reviews` (уникнення циклу: `reviews.ts` імпортує `smartDiffKeys`).
- Скіл → правило: `frontend-ui-architecture` → FUA-D1, FUA-D2 (фабрика ключів, без inline `queryKey: [`), FUA-C4 (конфіг у `lib/<topic>.ts`), FUA-C5 (`import type`); client INSIGHTS про value-імпорти
- Перевірка (у `client/`):
  - `pnpm typecheck` → 0
  - `nvm exec --silent pnpm arch` → без регресій ратчета
- Залежить від: 3, 6

### Крок 8. Інвалідація smart-diff разом з reviews і live-sync
- Тип: UI-DATA
- Модуль / файли: `client/src/lib/hooks/reviews.ts` (існує)
- Що зробити:
  - Додати `import { smartDiffKeys } from "./smart-diff";`.
  - Додати фабрику `export const reviewsKeys = { pull: (prId: string) => ["reviews", prId] as const };` (JSDoc: «key factory for new code; legacy hooks below still use inline keys»). Наявні inline-ключі не переписувати.
  - `useFindingAction` → `onSuccess`: всередині `if (prId)` після наявної інвалідації додати `qc.invalidateQueries({ queryKey: smartDiffKeys.pull(prId) });`.
  - `useDeleteRun` і `useDeleteReview` → `onSuccess`: додати `if (prId) qc.invalidateQueries({ queryKey: smartDiffKeys.pull(prId) });`. У `useDeleteReview` для цього треба перетворити стрілку-вираз на блок `{ … }` і зберегти наявний виклик.
  - Новий `export function useInvalidateReviewResults(prId: string | null | undefined): () => void`: `const qc = useQueryClient(); return React.useCallback(() => { if (!prId) return; void qc.invalidateQueries({ queryKey: reviewsKeys.pull(prId) }); void qc.invalidateQueries({ queryKey: smartDiffKeys.pull(prId) }); }, [qc, prId]);`. JSDoc: «refresh findings + Smart Diff after a run settles».
  - Новий `export function useReviewResultsSync(prId: string | null | undefined): void`: `const { data: active } = usePrActiveRuns(prId); const invalidate = useInvalidateReviewResults(prId); const prev = React.useRef(0); React.useEffect(() => { if (active == null) return; const n = active.length; if (prev.current > 0 && n === 0) invalidate(); prev.current = n; }, [active, invalidate]);`. JSDoc: «while mounted (Files changed tab), refresh reviews + smart-diff when the PR's in-flight runs drop to zero».
  - `useRunReview` не змінювати: POST повертається до завершення run (fire-and-forget на сервері).
  - Новий код не містить `queryKey: [` (ратчет FUA-D2 для `reviews.ts` = 10).
- Скіл → правило: `frontend-ui-architecture` → FUA-D3 (інвалідація всередині hooks, а не в компонентах), FUA-D2, FUA-P6 (`lib/hooks` — data hooks; sync hook стосується кешу); `react-best-practices` → Hooks rules (стабільний callback, deps ефекту)
- Перевірка (у `client/`):
  - `pnpm typecheck` → 0
  - `pnpm test` → зелений
  - `nvm exec --silent pnpm arch` → без регресій (циклів імпортів немає)
- Залежить від: 7

### Крок 9. Рядки i18n
- Тип: I18N
- Модуль / файли: `client/messages/en/prReview.json`, `client/messages/en/shell.json` (існує лише локаль `en`)
- Що зробити:
  - `prReview.json` → в об'єкт `smartDiff` додати (наявні ключі не чіпати):
    `"testsLabel": "Tests"`, `"docsLabel": "Docs"`, `"smartOrder": "Smart order"`, `"originalOrder": "Original order"`, `"orderToggle": "File order"`, `"filesWithFindings": "{count} files with findings"`, `"noReviewsYet": "Review not run yet. Run a review to see findings in the diff."`, `"unavailable": "Smart order is unavailable. Showing the original order."`
  - `prReview.json` → новий верхньорівневий об'єкт `"diffTab"`:
    `"title": "Files changed · {count} files"`, `"showComments": "Show comments ({count})"`, `"hideComments": "Hide comments ({count})"`, `"postFailed": "Couldn't post the comment to GitHub."`
  - `shell.json` → в об'єкт `diffViewer` додати:
    `"findingLabel": { "CRITICAL": "blocker", "WARNING": "warning", "SUGGESTION": "suggestion" }`, `"findingDot": "Highest finding severity: {label}"`, `"offPatchTitle": "{count} finding(s) outside the diff"`
- Скіл → правило: `frontend-ui-architecture` → FUA-S3 (уся копія в `messages/`, один namespace на фічу)
- Перевірка (у `client/`): `pnpm test` → зелений; `node -e "JSON.parse(require('fs').readFileSync('messages/en/prReview.json'));JSON.parse(require('fs').readFileSync('messages/en/shell.json'))"` → без помилки
- Залежить від: —

### Крок 10. Findings-API у shared `diff-viewer`
- Тип: UI
- Модуль / файли: `client/src/components/diff-viewer/findings.ts` (новий), `helpers.ts`, `constants.ts`, `index.ts`, `DiffViewer/DiffViewer.tsx`, `FileCard/FileCard.tsx`, `CodeLine/CodeLine.tsx` (існують), `OffPatchFindings/OffPatchFindings.tsx` + `OffPatchFindings/index.ts` (нові)
- Що зробити:
  - `findings.ts`: `import type { ReactNode } from "react"; import type { FindingRecord } from "@devdigest/shared";` і інтерфейс
    ```ts
    /** What the viewer needs to show review findings inline (Smart Diff). */
    export interface DiffFindingApi {
      /** Every finding of the PR (all reviews, dismissed included). */
      findings: FindingRecord[];
      /** Shared Show/Hide comments toggle: false hides finding cards; dots, stripes, labels stay. */
      show: boolean;
      /** Render slot for one finding card (DiffTab passes the route's FindingCard). */
      renderFinding: (finding: FindingRecord) => ReactNode;
    }
    ```
  - `constants.ts` — додати типізовані UPPER_SNAKE з JSDoc (`import type { Severity } from "@devdigest/shared"`). Класи лише як статичні літерали, бо Tailwind v4 не бачить конкатенацій:
    - `SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 }`
    - `SEVERITY_DOT_CLASS: Record<Severity, string> = { CRITICAL: "bg-crit", WARNING: "bg-warn", SUGGESTION: "bg-sugg" }`
    - `SEVERITY_STRIPE_CLASS: Record<Severity, string> = { CRITICAL: "border-l-2 border-l-crit", WARNING: "border-l-2 border-l-warn", SUGGESTION: "border-l-2 border-l-sugg" }`
    - `SEVERITY_TEXT_CLASS: Record<Severity, string> = { CRITICAL: "text-crit", WARNING: "text-warn", SUGGESTION: "text-sugg" }`
    - `NO_FINDINGS_DOT_CLASS = "bg-text-muted"`
  - `helpers.ts` — чисті функції без React (FUA-C2), `import type { FindingRecord, Severity } from "@devdigest/shared"`:
    - `findingsForPath(findings, path): FindingRecord[]` — фільтр `f.file === path`;
    - `highestSeverity(findings): Severity | null` — максимум за `SEVERITY_RANK` серед `!f.dismissed_at`; `null`, якщо таких немає;
    - `partitionFindings(fileFindings, renderedRightKeys: Set<string>): { matched: Map<string, FindingRecord[]>; offPatch: FindingRecord[] }` — ключ `` `RIGHT:${f.start_line}` `` (через `lineKey("RIGHT", f.start_line)` з `./comments`); у кожному списку `matched` і в `offPatch` сортувати стабільно за `SEVERITY_RANK` desc.
  - `OffPatchFindings/OffPatchFindings.tsx` (`"use client"`): props `{ findings: FindingRecord[]; renderFinding: DiffFindingApi["renderFinding"] }`. `null`, якщо список порожній. Інакше `<div className="mx-3.5 mb-1 ml-[58px] mt-1 flex flex-col gap-2 border-t border-border pt-2.5">` із заголовком `<span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">{t("diffViewer.offPatchTitle", { count })}</span>` (`useTranslations("shell")`) і `findings.map(f => <div key={f.id}>{renderFinding(f)}</div>)`. `index.ts` — named re-export.
  - `CodeLine.tsx`: нові необов'язкові props `lineFindings?: FindingRecord[]` і `findings?: DiffFindingApi`.
    - `const sev = findings && lineFindings?.length ? highestSeverity(lineFindings) : null;`
    - До рядка `<div style={lineRowFor(ln.kind)}>` додати `className={sev ? SEVERITY_STRIPE_CLASS[sev] : undefined}`. Наявний `style` лишається.
    - Після `<span … style={s.lineText}>` додати `{sev && <span className={\`shrink-0 pr-3 text-[11px] font-semibold uppercase ${SEVERITY_TEXT_CLASS[sev]}\`}>{t(\`diffViewer.findingLabel.${sev}\`)}</span>}` (`useTranslations("shell")`).
    - Після блока GitHub-тредів додати `{findings && findings.show && lineFindings?.map(f => <div key={f.id} className="mx-3.5 mb-2 ml-[58px] mt-1.5">{findings.renderFinding(f)}</div>)}`.
    - Наявні рядки з `title=`/`aria-label=` (baseline S3 = 2) не змінювати. Нових `style={{` не додавати.
  - `FileCard.tsx`: новий необов'язковий prop `findings?: DiffFindingApi`.
    - `fileFindings = useMemo(() => findings ? findingsForPath(findings.findings, file.path) : [], …)`.
    - `renderedRightKeys` — з `keysForLine(ln)` усіх рядків, лише ключі з префіксом `RIGHT:`.
    - `{ matched: findingMatched, offPatch } = partitionFindings(fileFindings, renderedRightKeys)` (memo).
    - `fileSev = highestSeverity(fileFindings)`.
    - У заголовку між `<Icon.FileText …/>` і шляхом: `{fileSev && <span role="img" aria-label={t("diffViewer.findingDot", { label: t(\`diffViewer.findingLabel.${fileSev}\`) })} className={\`inline-block size-2 shrink-0 rounded-full ${SEVERITY_DOT_CLASS[fileSev]}\`} />}`. Наявний лічильник GitHub-коментарів не чіпати.
    - Кожному `CodeLine` передати `findings={findings}` і `lineFindings` = конкатенацію `findingMatched.get(k)` для RIGHT-ключів `keysForLine(ln)`.
    - Після `OutdatedComments` додати `{findings && findings.show && <OffPatchFindings findings={offPatch} renderFinding={findings.renderFinding} />}`.
    - Без `findings` усе поводиться як раніше. Нових `style={{` не додавати (baseline S2 для FileCard = 1).
  - `DiffViewer.tsx`: новий необов'язковий prop `findings?: DiffFindingApi`, який прокидається в кожен `FileCard`. Решта без змін.
  - `index.ts`: додати `export type { DiffFindingApi } from "./findings"; export { highestSeverity } from "./helpers"; export { SEVERITY_DOT_CLASS, NO_FINDINGS_DOT_CLASS } from "./constants";`. `export *` не використовувати.
  - Не імпортувати нічого з `src/app/**` (FUA-I2). Картка рендериться лише через `renderFinding`.
- Скіл → правило: `frontend-ui-architecture` → FUA-I2 (components ← app заборонено, звідси render-slot), FUA-C1 (constants.ts), FUA-C2 (pure helpers), FUA-P4/P5 (папка компонента, index.ts), FUA-S1/S2 (token-класи, без нових style-об'єктів), FUA-S3, FUA-I4; `react-best-practices` → «Derive, Don't Store» (memo-похідні, без useState для findings), Composition (render-prop slot)
- Перевірка (у `client/`):
  - `pnpm typecheck` → 0
  - `pnpm test` → зелений (наявні тести FindingCard/FindingsPanel не змінюються)
  - `nvm exec --silent pnpm arch` → без регресій (жодного нового FUA-S2 у FileCard/CodeLine, жодного нового I2)
- Залежить від: 9

### Крок 11. Група Smart Diff: sticky-заголовок і offset
- Тип: UI
- Модуль / файли:
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader/PrDetailHeader.tsx` (існує)
  - `.../DiffTab/use-sticky-top.ts` (новий)
  - `.../DiffTab/_components/SmartDiffGroup/SmartDiffGroup.tsx` + `index.ts` (нові)
  - `.../DiffTab/helpers.ts` (новий, лише тип `RenderGroup`, сама логіка — у кроці 12)
- Що зробити:
  - `PrDetailHeader.tsx`: на кореневому `<div style={s.root}>` додати атрибут `data-pr-detail-header=""`. Інших змін немає.
  - `use-sticky-top.ts` (behaviour hook, FUA-P6): `export function useStickyTop(): number`. Через `useLayoutEffect` знаходить `document.querySelector<HTMLElement>("[data-pr-detail-header]")`, тримає `height` у `useState` (DOM-вимір — UI-стан, а не серверні дані), підписується через `ResizeObserver` (у jsdom є polyfill у `src/test/setup.ts`) і повертає `0`, якщо елемента немає. JSDoc: «sticky group headers sit right below the sticky PR header».
  - `DiffTab/helpers.ts`: експорт типу `export interface RenderGroup { role: SmartDiffRole; files: PrFile[]; filesWithFindings: number; severity: Severity | null; defaultOpen: boolean }` (типи через `import type` з `@devdigest/shared`).
  - `SmartDiffGroup.tsx` (`"use client"`), props `{ label: string; group: RenderGroup; showCounter: boolean; stickyTop: number; commenting: DiffCommentApi; findings: DiffFindingApi }`:
    - стан `const [open, setOpen] = useState(group.defaultOpen)`;
    - заголовок `<button type="button" aria-expanded={open} disabled={group.files.length === 0} onClick={() => setOpen(o => !o)} className="sticky z-[4] flex w-full items-center gap-2.5 rounded-md border border-border bg-bg-primary px-3 py-2 text-left disabled:cursor-default">` з рядком `{/* fua-allow: FUA-S2 runtime-measured sticky offset below the PR header */}` безпосередньо над `style={{ top: stickyTop }}` (атрибут на окремому рядку);
    - всередині: `Icon.ChevronRight size={13}` з `className={open ? "rotate-90 text-text-muted transition-transform" : "text-text-muted transition-transform"}`, мітка `<span className="text-[13px] font-semibold text-text-primary">{label}</span>`, справа `<span className="ml-auto flex items-center gap-3">`;
    - лічильник при `showCounter`: `<span className="inline-flex items-center gap-1.5 text-xs text-text-secondary tnum" title={t("smartDiff.filesWithFindings", { count: group.filesWithFindings })}><span className={\`inline-block size-2 rounded-full ${group.severity ? SEVERITY_DOT_CLASS[group.severity] : NO_FINDINGS_DOT_CLASS}\`} />{group.filesWithFindings}</span>`;
    - далі `<span className="text-xs text-text-muted">{t("smartDiff.filesCount", { count: group.files.length })}</span>` (`useTranslations("prReview")`);
    - тіло: `{open && group.files.length > 0 && <div className="mt-2.5"><DiffViewer files={group.files} commenting={commenting} findings={findings} /></div>}`;
    - кореневий `<section className="flex flex-col">`. `index.ts` — named re-export.
  - Імпорти — через `@/components/diff-viewer` (FUA-I1/I4).
- Скіл → правило: `frontend-ui-architecture` → FUA-P2 (вкладені `_components` DiffTab), FUA-P4, FUA-P6 (behaviour hook поруч із власником), FUA-S1, FUA-S2 (виняток `fua-allow` лише для runtime-значення), FUA-S3, FUA-D5 (стан відкриття локальний); `react-best-practices` → Push State Down
- Перевірка (у `client/`):
  - `pnpm typecheck` → 0
  - `pnpm test` → зелений
  - `nvm exec --silent pnpm arch` → без регресій (baseline PrDetailHeader S2 = 4 не росте: новий атрибут — не `style={{`)
- Залежить від: 10

### Крок 12. DiffTab: Smart/Original order, групи, findings, empty state
- Тип: UI
- Модуль / файли:
  - `.../DiffTab/DiffTab.tsx` (існує)
  - `.../DiffTab/constants.ts` (новий)
  - `.../DiffTab/helpers.ts` (з кроку 11, тепер із логікою)
  - `client/src/app/repos/[repoId]/pulls/[number]/page.tsx` (існує)
- Що зробити:
  - `DiffTab/constants.ts` (JSDoc на кожну, `import type { SmartDiffRole }`):
    - `COLLAPSED_ROLES: ReadonlySet<SmartDiffRole> = new Set(["docs", "boilerplate"])`;
    - `ROLE_LABEL_KEY: Record<SmartDiffRole, "coreLabel" | "testsLabel" | "wiringLabel" | "docsLabel" | "boilerplateLabel">` (core→coreLabel, tests→testsLabel, wiring→wiringLabel, docs→docsLabel, boilerplate→boilerplateLabel);
    - `type DiffOrder = "smart" | "original"` і `DEFAULT_DIFF_ORDER: DiffOrder = "smart"`.
  - `DiffTab/helpers.ts` — чиста функція `buildRenderGroups(smart: SmartDiff, files: PrFile[], findings: FindingRecord[]): RenderGroup[]`:
    - `byPath = new Map(files.map(f => [f.path, f]))`;
    - для кожної `role` з `SMART_DIFF_ROLE_ORDER` (`@/lib/smart-diff`) взяти групу `smart.groups.find(g => g.role === role)` (за відсутності — порожня). `files` = `group.files.map(sf => byPath.get(sf.path)).filter(Boolean)`, `filesWithFindings` = кількість `sf` з `sf.finding_lines.length > 0`, присутніх у `byPath`;
    - файли з `files`, яких немає в жодній групі, дописати в кінець групи `core`;
    - `severity = highestSeverity(findings.filter(f => groupPaths.has(f.file)))` (з `@/components/diff-viewer`);
    - `defaultOpen = !COLLAPSED_ROLES.has(role)`.
    Повертає рівно 5 груп у порядку `SMART_DIFF_ROLE_ORDER`.
  - `DiffTab.tsx`:
    - Props: `{ prId: string | null; pr: PrDetail; repoFullName: string | null; canComment?: boolean }`. `files = pr.files`, `filesCount = pr.files_count`, `headSha = pr.head_sha`.
    - Hooks: наявні `usePrComments`, `useCreatePrComment`, а також `usePrReviews(prId)`, `useFindingAction()`, `useReviewResultsSync(prId)` (усі з `@/lib/hooks/reviews`), `useSmartDiff(prId)` (`@/lib/hooks/smart-diff`), `useStickyTop()` (`./use-sticky-top`), `useTranslations("prReview")`.
    - Стан: наявний `showComments` (стартове `false`, як зараз), новий `order` (`useState<DiffOrder>(DEFAULT_DIFF_ORDER)`).
    - Похідні: `allFindings = reviews?.flatMap(r => r.findings) ?? []` (memo); `hasReviews = (reviews?.length ?? 0) > 0`; `groups = smart.data ? buildRenderGroups(smart.data, files, allFindings) : null` (memo).
    - `findingsApi: DiffFindingApi = { findings: allFindings, show: showComments, renderFinding: (f) => <FindingCard f={f} defaultExpanded pending={action.isPending} repoFullName={repoFullName} headSha={headSha} onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId ?? undefined })} /> }`. `FindingCard` імпортується з `../FindingCard` (той самий маршрут). Сам `FindingCard` не змінювати; згортання в один рядок дає наявний стан `expanded`.
    - `commenting` — як зараз, але `notify.error(err instanceof Error ? err.message : t("diffTab.postFailed"))`.
    - `toggleCount = (comments?.length ?? 0) + allFindings.length`. Кнопка Show/Hide показується при `toggleCount > 0`, текст `t(showComments ? "diffTab.hideComments" : "diffTab.showComments", { count: toggleCount })`, іконки як зараз.
    - `SectionLabel` `right`: `<div className="flex items-center gap-2" role="group" aria-label={t("smartDiff.orderToggle")}>` з двома `Button kind="ghost" size="sm"`, `active={order === "smart"}` / `active={order === "original"}`, тексти `t("smartDiff.smartOrder")` / `t("smartDiff.originalOrder")`, а потім кнопка Show/Hide. Заголовок секції: `t("diffTab.title", { count: filesCount })`.
    - Тіло:
      - `order === "original"` → `<DiffViewer files={files} commenting={commenting} findings={findingsApi} />`;
      - `order === "smart"` і `smart.isError` → рядок `<p className="text-xs text-text-muted">{t("smartDiff.unavailable")}</p>` і той самий плаский `DiffViewer`;
      - `order === "smart"` і `!groups` (завантаження) → плаский `DiffViewer`;
      - інакше:
        - `<p className="mb-2 text-xs text-text-muted">{t("smartDiff.groupedByRole")}</p>`;
        - при `reviews && !hasReviews` → `<p className="mb-2 text-xs text-text-secondary">{t("smartDiff.noReviewsYet")}</p>`;
        - `<div className="flex flex-col gap-3">{groups.map(g => <SmartDiffGroup key={g.role} label={t(\`smartDiff.${ROLE_LABEL_KEY[g.role]}\`)} group={g} showCounter={hasReviews} stickyTop={stickyTop} commenting={commenting} findings={findingsApi} />)}</div>`.
    - Не використовувати `useQueryClient` (FUA-D3), `fetch` чи inline-ключі. Компонент тримати до ~200 рядків; якщо перевищує, тулбар винести в приватний підкомпонент у тому ж файлі (FUA-P5).
  - `page.tsx`: у блоці `<DiffTab …/>` замінити два рядки `filesCount={pr.files_count}` і `files={pr.files}` на `pr={pr}` і `repoFullName={repoFullName}`. Блок лишається 6-рядковим: `prId`, `pr`, `repoFullName`, `canComment`. Інших змін у `page.tsx` немає, кількість непорожніх рядків не змінюється (ратчет FUA-P1 = 130).
- Скіл → правило: `frontend-ui-architecture` → FUA-C1, FUA-C2 (`buildRenderGroups` — чиста функція), FUA-C4 (порядок ролей з `lib`), FUA-D3 (без кеш-операцій у компоненті; live-sync через `useReviewResultsSync`), FUA-D5 (`order` — локальний UI-стан), FUA-I3 (`FindingCard` з того самого маршруту), FUA-S1–S3, FUA-P1 (`page.tsx` не росте); `react-best-practices` → «Derive, Don't Store», Max 5–7 props; `next-best-practices` → RSC boundaries (`"use client"` уже на DiffTab, нових серверних компонентів немає)
- Перевірка (у `client/`):
  - `pnpm typecheck` → 0
  - `pnpm test` → зелений
  - `nvm exec --silent pnpm arch` → без регресій (`page.tsx` P1/D2/D3/I1 на рівні baseline, жодного нового S3 у DiffTab)
  - `grep -c . "src/app/repos/[repoId]/pulls/[number]/page.tsx"` до і після кроку → однакове число
  - `lsof -i :3000` порожній → `pnpm build` → успіх (інакше PARTIAL, `pnpm build` передається користувачеві)
- Залежить від: 8, 9, 10, 11

## 6. Тест-план
| Suite | Команда | Коли запускати | Що має покрити |
|---|---|---|---|
| server-unit | `pnpm exec vitest run --exclude '**/*.it.test.ts'` (у `server/`) | після кроків 4–6 | наявні тести (зокрема `contracts.test.ts` SmartDiff fixture з `role: 'core'`) лишаються зеленими |
| server-unit (architecture) | `nvm exec --silent pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs --ignore-known .dependency-cruiser-known-violations.json --output-type err` (у `server/`) | після кожного серверного кроку | `oa-domain-pure`, `oa-routes-thin`, `oa-no-cross-module`, `oa-orm-only-in-persistence` без нових порушень |
| server-integration | `pnpm exec vitest run .it.test` (у `server/`, Docker) | після кроку 6 | наявні `reviews.it.test.ts` і `integration.it.test.ts` зелені (wiring контейнера, реєстрація модуля) |
| reviewer-core | `npm run typecheck` (у `reviewer-core/`) | після кроку 3 | читає серверну копію shared — збирається |
| client | `pnpm typecheck && pnpm test` (у `client/`) | після кроків 7–12 | наявні тести FindingCard, FindingsPanel, RunReviewDropdown, RunHistory лишаються зеленими (вкладка Agent runs не змінена) |
| client (architecture) | `nvm exec --silent pnpm arch` (у `client/`) | після кроків 7, 8, 10, 11, 12 | ратчети FUA-D2/D3/P1/S2/S3/I1–I4 без регресій, без циклів |
| e2e web | `./scripts/e2e.sh` (з кореня; запускає користувач/головна сесія, не implementer) | після кроку 12 | `05-pr-diff` (PR #482 → Files changed → `src/config.ts` видно; core відкрита за замовчуванням) лишається зеленим |

Нові тести не входять у кроки й передаються test-writer (§8).

## 7. Ризики та архітектурні обмеження
- Нумерація milestone: roadmap (`README.md`) ставить Smart Diff в M3 разом з Intent layer, а користувач задав `M4-smart-diff.md`. План іде за користувачем. Doc-writer може узгодити roadmap — це рішення користувача.
- Ратчет FUA-P1 у `page.tsx`: baseline рахує непорожні рядки (130 зайвих). Будь-який доданий рядок валить `pnpm arch`, тож крок 12 лише замінює два props і не додає рядків. Будь-яка інша правка `page.tsx` заборонена.
- Ратчет FUA-D2 у `reviews.ts` (10 inline-ключів): новий код використовує лише `reviewsKeys`/`smartDiffKeys`. Переписувати наявні inline-ключі не треба (§9).
- FUA-S2 («migrate the component you are already changing to Tailwind») конфліктує з обсягом: `diff-viewer/styles.ts` і `comments.ts` `cs` — legacy на ~180 рядків. План не мігрує їх, бо це ризик регресії режиму Original order і розширення скоупу. Новий код у FileCard/CodeLine пише лише `className`, нових `style={{` немає. Це MEDIUM-правило, рішення про окрему міграцію ухвалює користувач.
- Єдиний новий `style={{ top }}` (sticky offset) — runtime-значення з `fua-allow: FUA-S2`. Зв'язок із `PrDetailHeader` іде через атрибут `data-pr-detail-header`. Альтернатива `top-0` ховала б заголовок групи під sticky-хедером PR.
- Два джерела даних для лічильників: число файлів береться з серверних `finding_lines`, колір крапок — з клієнтських `usePrReviews`. Між refetch вони можуть короткочасно розійтися. Обхід: спільна інвалідація в мутаціях і `useReviewResultsSync`, `staleTime: 0` для smart-diff. Альтернатива — рахувати все на клієнті, але тоді сервер не був би джерелом групування.
- Run, що завершився на вкладці Agent runs, оновлює reviews через наявний `refetchReviews` у `page.tsx`. Smart-diff оновлюється при монтуванні Files changed (`staleTime: 0`), тому FindingsTab і page не змінюються.
- Response-схема маршруту (`response: { 200: SmartDiffResponse }`) — перша в кодовій базі. Serializer `fastify-type-provider-zod` уже ввімкнений в `app.ts`. Якщо тіло не відповідає контракту, маршрут дасть 500, а не тихо віддасть невалідні дані.
- L08 (prompt pre-filter): класифікатор лежить у модулі `smart-diff`. Модуль `reviews` не може імпортувати його напряму (OA-B1), тож у L08 `constants.ts`+`classifyFile` переносяться в `modules/_shared/` або `reviewer-core`. Файли чисті (лише `import type`), перенесення механічне. Робити це зараз передчасно, бо другого споживача ще немає.
- Persisted файли: smart-diff читає `pr_files`, які оновлює `GET /pulls/:id`. Сторінка завжди спершу завантажує detail, тож список актуальний. Шляхи, яких немає у відповіді smart-diff, клієнт кладе в core, і жоден файл не губиться.
- `pnpm build` при запущеному `pnpm dev` ламає dev-сервер (client INSIGHTS). Тому `pnpm build` іде лише після `lsof -i :3000`.
- Tailwind v4 генерує лише статичні класи, тож severity-класи лежать літералами в `constants.ts`, без `\`border-l-${x}\``.

## 8. Передача іншим агентам
| Робота | Агент | Після кроку | Що передати |
|---|---|---|---|
| Server unit: таблиця класифікатора | test-writer | 6 | `server/test/smart-diff-helpers.test.ts` (новий): `it.each` path → role для кожного патерна з `ROLE_RULES` плюс core-fallback. Обов'язкові `src/__tests__/__snapshots__/x.snap`→boilerplate, `.claude/skills/security/SKILL.md`→wiring, `e2e/README.md`→tests, `pnpm-lock.yaml`→boilerplate. Перевірити `ROLE_ORDER` = core,tests,wiring,docs,boilerplate. Шар: domain, без моків (OA-T1) |
| Server unit: `buildSmartDiff` | test-writer | 6 | той самий файл: порядок 5 груп, порожні групи присутні, GitHub-порядок у групі, `finding_lines` відсортовані й унікальні, дисмісені виключені, прийняті враховані, `total_lines` = Σ, `too_big=false`, `proposed_splits=[]` |
| Server unit: сервіс | test-writer | 6 | `server/test/smart-diff-service.test.ts` (новий): in-memory фейки `PrFilesReader`/`FindingAnchorReader` (без MockUnitOfWork і реального репозиторію — server INSIGHTS), результат `SmartDiffResponse.parse`, `NotFoundError` з фейка прокидається |
| Server integration: маршрут | test-writer | 6 | `server/test/smart-diff.it.test.ts` (новий, testcontainers + `seed()`): `buildApp({ overrides: { llm: { openai: new MockLLMProvider('openai'), anthropic: new MockLLMProvider('anthropic') } } })`, `GET /pulls/<seeded PR id>/smart-diff` → 200, тіло парситься `SmartDiffResponse`, 5 груп у порядку, `calls.length === 0` в обох моках; невідомий uuid → 404; PR без рев'ю → усі `finding_lines` порожні |
| Client RTL / unit | test-writer | 12 | `DiffTab/DiffTab.test.tsx`, `DiffTab/helpers.test.ts`, `diff-viewer/FileCard/FileCard.test.tsx`, `diff-viewer/helpers.test.ts` (нові). Сценарії: заголовки груп у порядку з мітками й «N files»; docs і boilerplate згорнуті (`aria-expanded=false`); лічильник рахує файли, а не findings (2 findings в 1 файлі → «1»); крапка файла з `aria-label`; finding під потрібним рядком (`RIGHT:start_line`); блок off-patch; Show/Hide ховає finding-картки; Original order дає плаский список без заголовків груп; empty state при `reviews=[]`; дисмісений finding не рахується, але рендериться. Мокати `@/lib/hooks/reviews` і `@/lib/hooks/smart-diff` (як `RunReviewDropdown.test.tsx`), провайдер `NextIntlClientProvider` з `{ prReview, shell }` (FUA-S3) |
| README / docs | doc-writer | після `verified` | `server/README.md` (API map: `GET /pulls/:id/smart-diff`, «never calls a model»), `client/README.md` (route map: Files changed використовує `/pulls/:id/smart-diff` і `/pulls/:id/reviews`), `src/components/diff-viewer` — опис `DiffFindingApi`/`renderFinding` у docs за потреби, статус і галочки AC обох spec. Розбіжність roadmap M3/M4 — пропозиція користувачеві |
| Архітектурне рев'ю | architecture-reviewer | після implementer (+test-writer) | діапазон diff, шлях плану; звернути увагу на `oa-no-cross-module` (smart-diff ↔ reviews/pulls лише через container), FUA-I2 (diff-viewer без імпортів з app), ратчети `page.tsx`/`reviews.ts`, однаковість `brief.ts` в обох копіях |
| Звірка з планом | plan-verifier | паралельно з architecture-reviewer | шлях плану, той самий діапазон; spec: обидва `M4-smart-diff.md` |
| e2e-прогін | користувач / головна сесія | 12 | `./scripts/e2e.sh` — flow `05-pr-diff` має лишитися зеленим |

## 9. Поза межами
- Реальна логіка `split_suggestion` і `pseudocode_summary`.
- Будь-які зміни вкладки Agent runs (`FindingsTab`, `FindingsPanel`, `FindingCard`, `ReviewRunAccordion`, `SeverityCounters`) і `reviewer-core`.
- Міграція legacy `diff-viewer/styles.ts` / `comments.ts` `cs` на Tailwind і переписування inline query-ключів у `reviews.ts` / `page.tsx`.
- Рефакторинг товстого `page.tsx` (FUA-P1) і перенесення invalidation-хелперів сторінки в hooks.
- Збереження перемикача порядку в URL.
- Нові локалі, окрім `en`.
- Новий e2e-флоу для Smart Diff (не запитано).
- Відсутній рядок M3 в індексі `server/specs/README.md` (наявний дрейф, не виправляється тут).
- Перенесення класифікатора в `_shared`/`reviewer-core` (L08).

## 10. Відкриті питання
- OQ-1. Show/Hide comments стартує прихованим («Comments start hidden so the diff is clean by default»), тож finding-коментарі теж приховані до кліку, хоча крапки, лічильники, смуги й мітки видно одразу. Дефолт плану: зберегти наявну поведінку. Альтернатива: стартувати відкритим, якщо в PR є findings (міняється одне початкове значення `useState` у кроці 12). — не блокує — користувач.
- OQ-2. Режим Original order: дефолт плану — findings (крапки, коментарі, off-patch) показуються і там. «Unchanged» стосується порядку й відсутності груп. Альтернатива: у Original order не передавати `findings`. — не блокує — користувач.
- OQ-3. Порожні групи: дефолт плану — показувати всі 5 заголовків (AC «five groups»), порожні мають «0 files» і неактивні. Альтернатива: ховати порожні групи. — не блокує — користувач.

## 11. Припущення
- Лише локаль `en` (`client/messages/` має тільки `en/`), тому I18N-крок змінює один набір файлів.
- Залежностей не додаємо: glob-патерни реалізовано як regex у `constants.ts` (glob-бібліотеки в `server/package.json` немає). Семантика: без `/` — basename на будь-якій глибині, `**/` — будь-яка глибина, інакше від кореня, з урахуванням регістру.
- Змін DB і міграції немає. Індекси на `findings.review_id` / `reviews.pr_id` не перевірялися й не додаються (розмір даних на PR малий).
- Коли рев'ю є, лічильник групи показується завжди: «0» з приглушеною крапкою (`bg-text-muted`). Колір крапки групи — найвища недисмісена severity у групі.
- Смуга й мітка рядка рахуються лише з недисмісених findings. Рядок, де всі findings дисмісені, не має смуги, але картка рендериться приглушено.
- `FindingCard` у diff стартує розгорнутим (`defaultExpanded`), щоб rationale було видно. Згортання в один рядок дає наявний `expanded`, змін у `FindingCard` немає.
- Лічильник на кнопці Show/Hide = GitHub-коментарі + усі findings PR.
- Findings для файлів, яких немає серед змінених файлів PR, у diff не рендеряться.
- Поки smart-diff завантажується, режим Smart order показує плаский список. При помилці показується той самий список з приміткою `smartDiff.unavailable`.

