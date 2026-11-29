# Frontend UI architecture — research & sources

Дослідження для майбутнього skill `frontend-ui-architecture` (робоча назва).
Тема — **архітектура й організація коду** в `client/` (`@devdigest/web`). Продуктивність сюди не входить.
Зібрано 2026-11-29. Із цього документа потім збираємо `SKILL.md` і README skill-а.

Позначки джерел: ✅ сторінку прочитано повністю · 🔎 знайдено через пошук, перед використанням треба перечитати.

---

## 1. Межі skill-а (щоб не дублювати наявні skills)

У `.claude/skills/` вже є:

| Skill | Що вже покриває | Що лишається новому skill-у |
|---|---|---|
| `react-best-practices` | Чистота компонентів, хуки, стан, anti-patterns, розмір компонента | — |
| `next-best-practices` | File conventions, RSC boundaries, async APIs, metadata, route handlers | — |
| `react-testing-library` | Як писати тести | — |
| `zod` | Схеми й валідація | — |
| **новий** | — | **Де що лежить і як імпортується:** розбиття на папки, колокація, константи/хелпери/утиліти, шар даних (api → hooks), межі між `app/`, `components/`, `lib/`, `vendor/`, правила імпортів |

---

## 2. Як влаштований `client/` зараз (факти з коду)

| Що | Де | Стан |
|---|---|---|
| Маршрути | `src/app/**/page.tsx` | 7 сторінок. `agents`, `onboarding`, `settings` тонкі (7–9 рядків). `pulls/[number]/page.tsx` має 185 рядків, `pulls/page.tsx` 135, `agents/[id]/page.tsx` 124: там оркестрація даних, URL-стан і skeleton/error-розмітка |
| Компоненти маршруту | `src/app/<route>/_components/<Name>/` | Добре колоковано, вкладені `_components` для підкомпонентів |
| Файли в папці компонента | `<Name>.tsx`, `<Name>.test.tsx`, `index.ts`, `constants.ts`, `helpers.ts`, `styles.ts` | Узгоджено по всьому застосунку (приклад: `FindingsPanel/`) |
| Спільні компоненти | `src/components/<kebab-name>/` (app-shell, diff-viewer, page-shell, run-cost-badge…) | Мають ту саму внутрішню структуру |
| API-клієнт | `src/lib/api.ts` (`apiFetch`, `ApiError`, `API_BASE`) | Єдина точка доступу. Прямого `fetch` у компонентах немає |
| Data hooks | `src/lib/hooks/{core,agents,reviews,trace,repo-intel}.ts` + barrel `index.ts` | TanStack Query. Query keys записані inline-масивами (35 місць), один ключ продубльовано в `pulls/[number]/page.tsx` (`invalidateQueries`) |
| Доменні утиліти | `src/lib/{format,github-urls,model-label,feature-models}.ts` | Плаский `lib/`, де змішані utils, config (`FEATURE_MODELS`) і провайдери (`providers.tsx`, `theme.tsx`, `toast.tsx`, `repo-context.tsx`) |
| Контракти | `src/vendor/shared` (`@devdigest/shared`) | Vendored копія, вже розійшлася з `server/src/vendor/shared` (див. INSIGHTS) |
| UI primitives | `src/vendor/ui` (`@devdigest/ui`) | Vendored |
| i18n | `messages/<locale>/*.json`, `src/i18n/request.ts` | У сторінках трапляються захардкоджені рядки (напр. `"Couldn't load this pull request"`) |
| Імпорти | alias `@/*` | 56 глибоких відносних імпортів (`../../../../../lib/hooks`) проти 25 через `@/` |
| Стилі | `styles.ts` з `CSSProperties` (23 файли) + `style={{}}` (94) | Tailwind 4 встановлено, але `className` майже не використовується (29) |
| Server/Client | 61 файл з `"use client"` | Застосунок по суті client-side: дані йдуть з Fastify через TanStack Query. Server Actions і DAL немає (і для цієї архітектури вони не потрібні, див. §3.4) |

---

## 3. Рекомендації для DevDigest (консенсус джерел → наш код)

Позначки: ✔ вже так і робимо (зафіксувати в skill) · ⚠ розходження, кандидат на правило або рефакторинг. Номери в дужках посилаються на джерела з §4.

### 3.1 Структура папок
- ✔ **Колокація за маршрутом.** Код, який використовує один маршрут, лежить у `app/<route>/_components/`. Приватні папки `_` вимикають роутинг. [46, 18, 30]
- ✔ **Правило переїзду.** Перший споживач тримає код локально. Коли з'являється другий маршрут, компонент переїжджає в `src/components/<kebab-name>/`, а функція в `src/lib/`. [18, 19]
- ✔ **Одна структура папки компонента:** `<Name>.tsx`, `<Name>.test.tsx`, `index.ts`, а `constants.ts`, `helpers.ts`, `styles.ts` додаються за потреби. [19, 12]
- ⚠ **Тонкі сторінки.** `page.tsx` лише читає params, вибирає маршрутний «View» і загортає його в `AppShell`. Оркестрацію (кілька query, URL-стан, invalidation) варто винести у `_components/<Route>View/` або в хук `_hooks/use<Route>.ts` поруч. Це вже правило з `client/CLAUDE.md`, але три сторінки його порушують. [46, 53, 21]
- ⚠ **Розкласти `lib/` за ролями** (вирішити, чи потрібно): `lib/api/` (клієнт + query keys), `lib/hooks/`, `lib/format/` (utils), `lib/providers/` (theme, toast, repo-context, providers), `lib/config/` (`FEATURE_MODELS`). [12, 18]

### 3.2 Константи, хелпери, утиліти
- ✔ **Константи одного компонента** лежать у `<Name>/constants.ts` у UPPER_SNAKE з JSDoc (як `LOW_CONFIDENCE_THRESHOLD`). [18, 19]
- ✔ **Чиста логіка компонента** лежить у `<Name>/helpers.ts`, без React, і тестується окремо (як `visibleFindings`, `countBySeverity`). [19, 24]
- **Розмежування:**
  - **helpers** знають домен DevDigest (findings, severity, runs) і лежать біля компонента або в `lib/`, якщо потрібні кільком місцям;
  - **utils** — generic функції (формат грошей, токенів, URL), вони лежать у `lib/format.ts` і подібних файлах;
  - **config** — app-wide значення (`API_BASE`, `FEATURE_MODELS`).
  [19, 18, 36]
- ⚠ **Мішок `utils.ts`/`helpers.ts` на весь застосунок заборонено.** Групувати треба за темою. [36]

### 3.3 Бізнес-логіка й дані
- ✔ **Шари:** `lib/api.ts` (транспорт і нормалізація помилок) → `lib/hooks/<domain>.ts` (TanStack Query) → компонент. Прямого `fetch` у компонентах немає. [37, 23, 12]
- ⚠ **Фабрика query keys для кожного домену**, наприклад `reviewKeys.activeRuns(prId)`. Inline-масиви мають зникнути, і `invalidateQueries` повинен жити всередині mutation-хуків, а не на сторінках. [37, 38]
- ✔ **Server state тримає TanStack Query.** Локальний UI-стан лишається в компоненті (див. INSIGHTS про `FindingsPanel`). Стан фільтра, яким користувач хоче ділитися, кладеться в URL (`?tab`, `?trace`). [37, 31, 2]
- ✔ **Контракти беруться лише з `@devdigest/shared`.** `lib/types.ts` тільки реекспортує їх. [Global rules у CLAUDE.md]
- **Доменні правила** (як сортувати findings, що таке low confidence) живуть у чистих функціях, а не в JSX чи хуках. [21, 24, 25]

### 3.4 Next.js у нашій конфігурації
- Офіційний гайд описує три підходи до даних: HTTP API, DAL і дані прямо в компоненті. **DevDigest використовує HTTP API (Fastify)**. Гайд прямо радить обрати один підхід і не змішувати. Звідси правило: **не додавати DAL, Server Actions чи прямі запити до БД у `client/`**, вся бізнес-логіка даних живе в `server/`. [47]
- `"use client"` ставиться на компоненти, а не на `layout.tsx`. Сторінки, яким не потрібні хуки, лишаються Server Components (зараз так зроблено в `agents`, `settings`). [49, 48]
- `(route groups)` і `_private` папки використовуються за призначенням, `src/` вже є. [46]

### 3.5 Імпорти й межі
- ⚠ **Тільки alias `@/…`** для імпортів поза поточною папкою компонента. Глибокі `../../../` заборонені. [18]
- ⚠ **Напрям залежностей:** `vendor/*` ← `lib/*` ← `components/*` ← `app/*`.
  - `components/` і `lib/` не імпортують з `app/`;
  - `_components` одного маршруту не імпортуються з іншого маршруту, такий код спершу переїжджає в `components/`.
  Перевіряти це має ESLint (`import/no-restricted-paths` або `eslint-plugin-boundaries`). [12, 18, 43, 44]
- **Barrel-файли:** `index.ts` дозволено як публічний API папки компонента (так вже зроблено). Великі реекспорт-барели на кшталт `lib/hooks/index.ts` під питанням. [33, 34, 12, 19]

### 3.6 i18n і стилі (організаційна частина)
- ⚠ **Тексти лише через `next-intl`**, по одному namespace на маршрут. Спільні тексти лежать у `common` (див. INSIGHTS про `RunCostBadge`).
- ⚠ **Стилі.** Зараз співіснують `styles.ts` і `style={{}}` в JSX, при цьому Tailwind 4 підключено. Skill має зафіксувати один спосіб. Варіанти: «`styles.ts` поруч із компонентом, без inline-об'єктів у JSX» або «Tailwind». Це рішення за командою, див. §5.

---

## 4. Джерела

### 4.1 Офіційна документація
| # | Джерело | Для чого | |
|---|---|---|---|
| 1 | [React — Thinking in React](https://react.dev/learn/thinking-in-react) | Розбиття UI на компоненти | 🔎 |
| 2 | [React — Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) | Мінімальний стан без дублювання | 🔎 |
| 3 | [React — Managing State](https://react.dev/learn/managing-state) | Підйом стану, context | 🔎 |
| 4 | [React — You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) | Похідні значення під час рендеру | 🔎 |
| 5 | [React — Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | Коли робити хук, а коли функцію | 🔎 |
| 6 | [React — Rules of React](https://react.dev/reference/rules) | Чистота, Rules of Hooks | 🔎 |
| 7 | [React — Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure) | Побічні ефекти поза рендером | 🔎 |

### 4.2 Структура папок
| # | Джерело | Для чого | |
|---|---|---|---|
| 12 | [Bulletproof React — Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) | Еталонна структура `src/`, односпрямовані імпорти, ESLint zones | ✅ |
| 13 | [Bulletproof React — repo](https://github.com/alan2207/bulletproof-react) | Docs по API layer, state, testing | 🔎 |
| 14 | [Feature-Sliced Design — Overview v2.1](https://feature-sliced.design/docs/get-started/overview) | Шари й сегменти (референс, більш формальна альтернатива) | ✅ |
| 15 | [FSD — Public API](https://feature-sliced.design/docs/reference/public-api) | `index.ts` як публічний API | 🔎 |
| 18 | [Robin Wieruch — React Folder Structure (2026)](https://www.robinwieruch.de/react-folder-structure/) | Правило переїзду, constants/utils, deletion test | ✅ |
| 19 | [Josh W. Comeau — Delightful React File Structure](https://www.joshwcomeau.com/react/file-structure/) | helpers vs utils, `Name.helpers.ts`, `index.ts` | ✅ |
| 20 | [Profy.dev — Screaming Architecture](https://dev.to/profydev/screaming-architecture-evolution-of-a-react-folder-structure-4g25) | Структура, що відображає домен | 🔎 |
| 21 | [Martin Fowler — Modularizing React Applications](https://martinfowler.com/articles/modularizing-react-apps.html) | Шари view / hooks / domain / network | 🔎 |
| 22 | [Brad Frost — Atomic Design, ch. 2](https://atomicdesign.bradfrost.com/chapter-2/) | Для `vendor/ui` (primitives → kit → shell) | 🔎 |

### 4.3 Бізнес-логіка
| # | Джерело | Для чого | |
|---|---|---|---|
| 23 | [Kettmann — Path To A Clean(er) React Architecture (series)](https://dev.to/jkettmann/series/27067) | API client → fetch fns → DTO → domain → hooks | 🔎 |
| 24 | [Kettmann — Part 6: Business Logic Separation](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-6-business-logic-separation-221g) | Чисті функції + хук як клей | 🔎 |
| 25 | [Kettmann — Part 7: Domain Logic](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-part-7-domain-logic-lg) | Доменна логіка поза UI | 🔎 |
| 26 | [Kettmann — Domain Entities & DTOs](https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-domain-entities-dtos-3ja0) | Мапінг відповіді API | 🔎 |
| 27 | [Dan Abramov — Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) | Історичний контекст: автор сам відмовився від жорсткого поділу на користь хуків | 🔎 |
| 28 | [Codementor — Separation of Concerns with React Hooks](https://www.codementor.io/@fgerschau/separation-of-concerns-with-react-hooks-1qrkxl7l2a) | Хуки замість контейнерів | 🔎 |
| 29 | [ITNEXT — Headless Components](https://itnext.io/decoupling-ui-and-logic-in-react-a-clean-code-approach-with-headless-components-82e46b5820c) | Headless-патерн | 🔎 |

### 4.4 Колокація, імпорти, barrel-файли
| # | Джерело | Для чого | |
|---|---|---|---|
| 30 | [Kent C. Dodds — Colocation](https://kentcdodds.com/blog/colocation) | Базовий принцип | 🔎 |
| 31 | [Kent C. Dodds — State Colocation](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) | Стан якомога нижче в дереві | 🔎 |
| 32 | [Epic Web — Programming Style Guide](https://unpkg.com/@epic-web/config@3.2.0/docs/style-guide.md) | Іменування, імпорти | 🔎 |
| 33 | [TkDodo — Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | Проти великих реекспорт-барелів | 🔎 |
| 34 | [Atlassian — Faster builds when removing barrel files](https://www.atlassian.com/blog/atlassian-engineering/faster-builds-when-removing-barrel-files) | Цифри | 🔎 |
| 35 | [Marvin Hagemeister — The barrel file debacle](https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/) | Технічне пояснення | 🔎 |
| 36 | [Netguru — React Project Structure](https://www.netguru.com/blog/react-project-structure) | Не тримати «мішок» helpers | 🔎 |

### 4.5 Server state (TanStack Query)
| # | Джерело | Для чого | |
|---|---|---|---|
| 37 | [TkDodo — Practical React Query](https://tkdodo.eu/blog/practical-react-query) | Server ≠ client state; кастомні хуки; query key factories | 🔎 |
| 38 | [TkDodo — Thinking in React Query](https://tkdodo.eu/blog/thinking-in-react-query) | Ментальна модель кешу | 🔎 |
| 39 | [TanStack Query — TkDodo's blog index](https://tanstack.com/query/latest/docs/framework/react/community/tkdodos-blog) | Індекс серії (там є стаття «Effective React Query Keys») | 🔎 |

### 4.6 Enforcement
| # | Джерело | Для чого | |
|---|---|---|---|
| 43 | [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) | Правила між шарами | 🔎 |
| 44 | [eslint-plugin-import — no-restricted-paths](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/no-restricted-paths.md) | Простіший варіант (як у Bulletproof) | 🔎 |

### 4.7 Next.js (архітектура)
| # | Джерело | Для чого | |
|---|---|---|---|
| 46 | [Next.js — Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | `_private`, `(groups)`, `src/`, стратегії колокації | ✅ |
| 47 | [Next.js — How to think about data security](https://nextjs.org/docs/app/guides/data-security) | Три підходи до даних (у нас HTTP API), не змішувати | ✅ |
| 48 | [Next.js — Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Що де рендерити | 🔎 |
| 49 | [Next.js — Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) | `"use client"` якомога нижче | 🔎 |
| 50 | [Next.js — Server Actions](https://nextjs.org/docs/app/guides/server-actions) | Довідково, у `client/` не використовуємо | 🔎 |
| 51 | [Next.js blog — Security in Next.js (2023)](https://nextjs.org/blog/security-nextjs-server-components-actions) | Першоджерело DAL (довідково) | 🔎 |
| 53 | [Robin Wieruch — Feature Architecture](https://www.robinwieruch.de/react-feature-architecture/) | Фічі не імпортують одна одну, компонує сторінка | ✅ |

### 4.8 Книги
| # | Джерело | Для чого | |
|---|---|---|---|
| 45 | [Alex Kondov — Tao of React](https://alexkondov.com/tao-of-react/) | 80+ принципів організації | 🔎 |

> Свідомо прибрані з попередньої версії, бо не стосуються нашого стеку: Redux Style Guide / FAQ (#10–11, Redux не використовуємо), Steiger (#17, FSD не впроваджуємо), OWASP / freeCodeCamp / Makerkit (#52, 54–56, вони про DAL і Server Actions або повторюють Next.js docs).

---

## 5. Відкриті питання до команди (перед написанням SKILL.md)

> **Вирішено 2026-11-29** і зафіксовано в skill `frontend-ui-architecture` v1.0.0 (`.claude/skills/frontend-ui-architecture`):
> 1. Стилі — Tailwind + токени, `styles.ts` вважається legacy (S1, S2).
> 2. `lib/` лишається пласким, ролі визначені правилами (C3, C4, P6).
> 3. Хуки імпортуються напряму з `@/lib/hooks/<domain>` (I4).
> 4. ESLint поки не додаємо. Правила текстові, готовий конфіг лежить у `references/boundaries.md`.
> 5. Фабрики query keys обов'язкові, invalidation робиться лише в mutation-хуках (D2, D3).

1. **Стилі:** фіксуємо `styles.ts` + `CSSProperties`, як зараз, чи переходимо на Tailwind (він уже встановлений)?
2. **`lib/`:** розкласти на підпапки (`api/`, `hooks/`, `format/`, `providers/`, `config/`) чи лишити пласким?
3. **Barrel `lib/hooks/index.ts`:** лишаємо чи імпортуємо напряму з `@/lib/hooks/<domain>`?
4. **Enforcement:** додаємо ESLint-правила для меж (зараз у `client/` ESLint не налаштований) чи лишаємо правила тільки текстом у skill?
5. **Query keys:** вводимо фабрики ключів (`reviewKeys`, `agentKeys`…) як обов'язкове правило?
