# frontend-ui-architecture — UI архітектура фронтенду

**Версія:** 1.0.0 · **Оновлено:** 2026-11-25 · **Стек:** React 19 · Next.js 15 App Router · TanStack Query 5 · next-intl · TypeScript

Скіл для агента описує, **як організовано код фронтенду** в `client/`. Він відповідає на питання:

- де лежить новий компонент, хук, константа, util, доменна функція, тип, query чи mutation;
- коли і як розбивати компонент;
- де живе бізнес-логіка;
- де проходить межа між server- і client-компонентами;
- як влаштовані маршрути;
- куди можна імпортувати, а куди ні;
- як іменувати файли та експорти.

Правила спираються на research за 2024–2026 роки. Повний список джерел наведено нижче.

## Що покриває, а що ні

| Покриває (цей скіл) | Не покриває: дивись інший скіл |
|---|---|
| розміщення файлів, колокація, просування коду в спільні теки | коректність хуків, антипатерни рендеру: `react-best-practices` |
| розбиття та композиція компонентів, дизайн props | API Next.js (async params, metadata, image, font, bundling): `next-best-practices` |
| шари: view → hooks → domain → data access | продуктивність (memo, bundle size, CWV) |
| TanStack Query як шар серверного стану, client state ladder | тести: `react-testing-library` |
| межа server/client, тонкі сторінки, layouts, boundaries, BFF | стилі (inline-стилі та токени описано в `client/AGENTS.md`) |
| імпорти, barrel-файли, аліаси, іменування, exports | бекенд: `onion-architecture`, `fastify-best-practices` |

## Структура скіла

```
frontend-ui-architecture/
  SKILL.md                         головне: таблиця «куди це покласти», 10 правил, legacy, workflow
  rules/placement.md               колокація, драбина просування, анатомія теки компонента, яруси UI
  rules/components.md              коли ділити, хуки, композиція, props
  rules/logic-and-data.md          шари, TanStack Query (queryOptions), mutations, SSE, client state
  rules/constants-utils-types.md   константи, utils, domain і lib, типи, валідація на межі
  rules/imports-and-naming.md      напрям імпортів, barrel-файли, аліаси, exports, іменування
  rules/nextjs.md                  маршрути, layouts, boundaries, server/client, providers, BFF, next-intl
  evals/                           тест-кейси (формат `claude plugin eval`)
  README.md                        цей файл: рішення, джерела, changelog
```

`SKILL.md` завжди завантажується повністю. Файли з `rules/` агент читає лише тоді, коли вони потрібні для задачі (progressive disclosure).

## Ключові рішення і чому

Там, де джерела розходяться, скіл обирає один варіант. Нижче наведено, що саме обрано і на які джерела це спирається.

| Питання | Рішення скіла | Чому | Альтернатива, яку відкинули |
|---|---|---|---|
| Структура тек | маршрутний UI у `app/<route>/_components`, спільне в `src/components` і `src/lib` | Next.js дозволяє колокацію в `app/`; так уже влаштовано код | `features/` (Bulletproof) або FSD: це рішення команди, а не окремої зміни |
| `index.ts` у теці компонента | **не створювати**, імпортувати файл напряму | TkDodo, Bulletproof React, Atlassian, Hagemeister, Vercel: barrel-файли дають зайві модулі й цикли і нічого не захищають | FSD public API, default-реекспорт Josh Comeau |
| `helpers.ts` поруч із `utils` | `helpers.ts` більше не створювати: `utils.ts` (загальне) або `<domain>.ts` (доменне) | дві назви для одного й того самого; тест на доменний іменник | `helpers` як проєктне, а `utils` як переносне (Josh Comeau) |
| Абстракція запитів | `queryOptions` + фабрика ключів на домен; хук лише тоді, коли він додає поведінку | TkDodo, лютий 2026 («Creating Query Abstractions»), TanStack docs | хук на кожен запит (Bulletproof, TkDodo 2020) |
| Container/presentational | не робити пар; логіку виносити в кастомний хук | Абрамов переглянув патерн у 2019 році | пари `FooContainer`/`FooView` |
| Коли ділити компонент | за відповідальністю або реальною проблемою; ~200 рядків є приводом подивитися, а не різати | react.dev, Kent C. Dodds «NOT BEFORE», TkDodo про згуртованість | жорсткий ліміт рядків (ESLint `max-lines-per-function`) |
| Регістр файлів | компоненти в PascalCase, решта в kebab-case | так уже в коді; джерела розходяться (kebab: Bulletproof/Wieruch; Pascal: Airbnb/Comeau) | лише kebab-case |
| Exports | лише named; default тільки там, де його вимагає Next.js або `React.lazy` | Google TS, GitLab, Backstage ADR003 | default-експорти |
| Імпорти | `./` усередині модуля, `@/` між модулями | FSD, Bulletproof, GitLab | лише відносні (Google) |
| Next.js як бекенд | не використовувати: Fastify лишається API, Route Handlers і Server Actions лише за явної потреби | Next.js BFF guide: «not a full backend replacement» | Server Actions як шар мутацій |
| Лінтер меж | поки немає; правила перевіряються на рев'ю | рішення користувача (v1.0.0) | `import/no-restricted-paths`, `eslint-plugin-boundaries` |

## Відхилення від поточного коду `client/`

Код `client/` написано раніше, ніж з'явився цей скіл. Перелік legacy-місць є в `SKILL.md` («Existing code that predates this skill»). Політика така:

- новий код пишеться за правилами;
- legacy не рефакторимо в рамках сторонніх змін;
- папку мігруємо лише тоді, коли її суттєво змінюємо;
- масову міграцію робимо окремою задачею.

**Конфлікт із `client/AGENTS.md`.** У розділі «Conventions» досі описано стару анатомію теки (`index.ts`, `helpers.ts`), а `client/AGENTS.md` завантажується завжди. Поки його не оновлено, агент може отримувати суперечливі інструкції.

## Як оновлювати

- Версія лежить у `metadata.version` у frontmatter `SKILL.md` і в шапці цього README. Оновлювати обидва місця.
- Нумерація SemVer:
  - **major**: правило змінилося так, що наявний код, який відповідав скілу, перестав відповідати;
  - **minor**: нове правило чи розділ;
  - **patch**: уточнення, приклади, джерела.
- Кожну зміну записувати в Changelog нижче.
- Нове джерело додавати в реєстр: з датою, позначкою свіжості й тим, що воно рекомендує.
- Після змін запускати тест-кейси з `evals/`. Найпростіше це зробити через `claude plugin eval . --allow-tools Write,Edit,Bash` з теки скіла; це реальні запуски моделі, які коштують грошей.

## Changelog

- **1.0.0** (2026-11-25): перша версія. Research двома етапами: загальна React-архітектура (73 джерела) і архітектура Next.js App Router. Обрано варіанти «як радять джерела» для `index.ts`, `helpers.ts` і `queryOptions`. Додано 3 тест-кейси.

## Джерела

Research зібрано 2026-11-25 у два етапи. Повні звіти з аргументацією лежать у `reports/` в корені репозиторію (поки що поза git), сирі нотатки з цитатами — у `research_notes/`.

Позначки свіжості: `2024–26`, `живий` (поточна документація без дати), `2022–23`, `старіше` (до 2022 року, але канонічне), `замінено` (автор сам змінив позицію). Позначка **перевірити** означає, що цитату отримано через інструмент, який сумаризує сторінку, або що сторінку не вдалося завантажити. Такі цитати не можна подавати як дослівні, доки їх не звірено з живою сторінкою.

### Частина 1. Загальна архітектура React-фронтенду (#1–#73)

#### Офіційна документація фреймворків і бібліотек

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 1 | Project structure and organization | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/project-structure | 2026-07-21 | 2024–26 | Unopinionated; три стратегії; `_private`, `(groups)`, `src/`; «be consistent» |
| 2 | Server and Client Components | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/server-and-client-components | 2026-10-05 | 2024–26 | `'use client'` на листках; `children` як слот; провайдери глибоко; `server-only` |
| 3 | The Server and Client Boundary | Vercel / Next.js | https://nextjs.org/docs/app/guides/server-and-client-boundary | 2026-10-05 | 2024–26 | Директива лише на вході піддерева; named exports замість `Menu.Item`; серіалізовані props |
| 4 | How to think about data security in Next.js | Vercel / Next.js | https://nextjs.org/docs/app/guides/data-security | 2026-11-18 | 2024–26, перевірити | DAL для нових проєктів; DTO; лише DAL читає `process.env`; тонкі Server Actions з повторною перевіркою авторизації |
| 5 | Installation | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/installation | 2026-10-02 | 2024–26 | Дефолтний аліас `@/*`; default export для `page`/`layout`; опція React Compiler |
| 6 | Thinking in React | React team | https://react.dev/learn/thinking-in-react | живий | живий | Один компонент відповідає за одне; ділити, коли росте; стан у найближчого спільного предка |
| 7 | Your First Component | React team | https://react.dev/learn/your-first-component | живий | живий | Не визначати компоненти всередині компонентів; кілька компонентів у файлі дозволено |
| 8 | Keeping Components Pure | React team | https://react.dev/learn/keeping-components-pure | живий | живий | Чистота рендеру; побічні ефекти в обробниках |
| 9 | Reusing Logic with Custom Hooks | React team | https://react.dev/learn/reusing-logic-with-custom-hooks | живий | живий | Хуки ділять логіку, а не стан; без `use`, якщо хук не викликає хуків; без `useMount`; «Some duplication is fine» |
| 10 | You Might Not Need an Effect | React team | https://react.dev/learn/you-might-not-need-an-effect | живий | живий | Обчислювати під час рендеру; логіка подій в обробниках; менше сирих `useEffect` |
| 11 | Passing Data Deeply with Context | React team | https://react.dev/learn/passing-data-deeply-with-context | живий | живий | Спочатку props, потім `children`, контекст останнім |
| 12 | Responding to Events | React team | https://react.dev/learn/responding-to-events | живий | живий | `handleX` для обробників, `onX` для props |
| 13 | Rules of React | React team | https://react.dev/reference/rules | живий | живий | Чистота, React сам викликає компоненти, Rules of Hooks |
| 14 | eslint-plugin-react-hooks | React team | https://react.dev/reference/eslint-plugin-react-hooks | версія rc | живий | `recommended` із діагностиками компілятора: `static-components`, `component-hook-factories`, `globals` |
| 15 | File Structure (FAQ) | Meta / React legacy docs | https://legacy.reactjs.org/docs/faq-structure.html | без дати | старіше | Групування за фічами або типами; ≤3–4 рівні вкладеності; «don't spend more than five minutes» |
| 16 | Query Options guide | TanStack | https://tanstack.com/query/latest/docs/framework/react/guides/query-options | живий | живий, перевірити | `queryOptions` тримає ключ і функцію разом і дає type inference |
| 17 | Redux Style Guide | Redux team | https://redux.js.org/style-guide/ | живий | живий, перевірити | Логіка в reducers; feature folders і slice-файли; дії як події; RTK Query |
| 18 | Enums handbook | TypeScript team | https://www.typescriptlang.org/docs/handbook/enums.html | живий | живий, перевірити | Об'єкт з `as const` замість enum |
| 19 | Basics | Zod | https://zod.dev/basics | живий | живий, перевірити | `z.infer`/`z.input`/`z.output`; `parse` або `safeParse` |
| 20 | Composition guide | Radix UI (WorkOS) | https://www.radix-ui.com/primitives/docs/guides/composition | без дати | живий | `asChild` для поліморфної композиції |
| 21 | shadcn/ui: introduction, components.json, manual installation | shadcn | https://ui.shadcn.com/docs · https://ui.shadcn.com/docs/components-json · https://ui.shadcn.com/docs/installation/manual | без дати | живий, перевірити | Відкритий для змін код; аліаси `@/components/ui`, `@/lib/utils`; `lib/utils.ts` як точка входу хелперів |
| 22 | Folder Structure (App Router) | create-t3-app | https://create.t3.gg/en/folder-structure-app | без дати | живий | `src/app/_components`; server-only код у `src/server` |

#### Архітектурні методології та референсні репозиторії

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 23 | Project Structure | Alan Alickovic, Bulletproof React | https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md | живий | живий | `features/` плюс спільні теки; `shared → features → app`; `import/no-restricted-paths`; без barrel-файлів |
| 24 | API Layer | Bulletproof React | https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md | живий | живий, перевірити | Один клієнт у `lib/`; схема, fetcher і хук на кожен запит у `features/x/api/` |
| 25 | Project Standards | Bulletproof React | https://github.com/alan2207/bulletproof-react/blob/master/docs/project-standards.md | живий | живий | Аліаси `@/*` завжди; kebab-case через `check-file`; Husky |
| 26 | Overview | Feature-Sliced Design | https://feature-sliced.design/docs/get-started/overview | без дати | живий | Шари, слайси й сегменти; імпорт лише з нижчих шарів |
| 27 | Layers reference | Feature-Sliced Design | https://feature-sliced.design/docs/reference/layers | без дати | живий, перевірити | `shared/lib` не для хелперів; `shared/config`; без бізнес-логіки в `shared/ui` |
| 28 | Public API | Feature-Sliced Design | https://feature-sliced.design/docs/reference/public-api | без дати | живий | Один індекс на слайс; без `export *`; окремий індекс на компонент у `shared/ui` |
| 29 | Usage with Next.js | Feature-Sliced Design | https://feature-sliced.design/docs/guides/tech/with-nextjs | без дати | живий (відстає в назві `proxy.ts`) | Шари `_app`/`_pages`; `page.tsx` як реекспорт; `index.server.ts` |
| 30 | Steiger | feature-sliced | https://github.com/feature-sliced/steiger | beta | живий | Лінтер FSD-меж |
| 31 | Epic Stack (repo; decisions 019, 031, 046) | Kent C. Dodds / epicweb-dev | https://github.com/epicweb-dev/epic-stack | 2023-06-27 · 2023-08-16 · 2025-10-23 | 2024–26 | Пласкі kebab-файли, `components/ui`; `package.json` `"imports"` замість `tsconfig paths` |
| 32 | Modularizing React Applications with Established UI Patterns | Juntao Qiu, martinfowler.com | https://martinfowler.com/articles/modularizing-react-apps.html | 2023-02-16 | 2022–23, перевірити | Шари view, хуки, домен і дані; gateway/ACL; тонкі view |
| 33 | Path To A Clean(er) React Architecture (8 частин; Part 4, Part 7) | Johannes Kettmann, profy.dev | https://profy.dev/article/react-architecture-domain-logic · https://dev.to/jkettmann/path-to-a-cleaner-react-architecture-domain-entities-dtos-3ja0 | 2024-04…07 | 2024–26, перевірити | Клієнт, fetch-функції, DTO, домен, DI, React Query; ціна шаблонного коду |
| 34 | Clean Architecture on Frontend | Alex Bespoyasov | https://bespoyasov.me/blog/clean-architecture-on-frontend/ | 2021-09-02 | старіше, перевірити | Domain, application, adapters; повна версія надмірна для малих проєктів |

#### Практики та експерти

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 35 | React Folder Structure Best Practices [2026] | Robin Wieruch | https://www.robinwieruch.de/react-folder-structure/ | 2026-05-05 | 2024–26 | П'ять кроків до `features/`; просування на другому споживачеві; kebab-case; barrel-файли «getting out of fashion» |
| 36 | Delightful React File/Directory Structure | Josh W. Comeau | https://www.joshwcomeau.com/react/file-structure/ | 2022-03-15, оновлено 2025-12-03 | 2024–26 | Теки за функцією; тека на складний компонент; `helpers` проти `utils`; default-реекспорт |
| 37 | Making Sense of React Server Components | Josh W. Comeau | https://www.joshwcomeau.com/react/server-components/ | 2023-09-06, оновлено 2025-05-09 | 2024–26 | Server Component за замовчуванням; клієнтські межі лише там, де потрібні |
| 38 | Please Stop Using Barrel Files | Dominik Dorfmeister (TkDodo) | https://tkdodo.eu/blog/please-stop-using-barrel-files | 2024-07-26 | 2024–26 | Без внутрішніх barrel-файлів (11k→3.5k модулів); виняток для точки входу бібліотеки; `import/no-cycle` |
| 39 | Component Composition is great btw | TkDodo | https://tkdodo.eu/blog/component-composition-is-great-btw | 2024-09-21 | 2024–26 | Ранні `return` на кожен стан; `Layout` з `children`; згуртованість важливіша за дрібність |
| 40 | Creating Query Abstractions | TkDodo | https://tkdodo.eu/blog/creating-query-abstractions | 2026-02-23 | 2024–26, перевірити | `queryOptions` замість кастомних хуків |
| 41 | Practical React Query | TkDodo | https://tkdodo.eu/blog/practical-react-query | 2020-11-16, оновлено 2023-10-21 | замінено (див. #40) | Хук на кожен `useQuery` |
| 42 | Effective React Query Keys | TkDodo | https://tkdodo.eu/blog/effective-react-query-keys | 2021-06-13, оновлено 2022-04-23 | старіше, перевірити | Фабрика ключів на фічу; без глобального `queryKeys.ts` |
| 43 | Type-safe React Query | TkDodo | https://tkdodo.eu/blog/type-safe-react-query | 2023-01-07, оновлено 2023-10-21 | 2022–23, перевірити | Типізувати fetch-функцію; Zod `parse` у `queryFn` |
| 44 | Working with Zustand | TkDodo | https://tkdodo.eu/blog/working-with-zustand | 2022-11-20 | 2022–23, перевірити | Лише кастомні хуки; дії як події; малі стори |
| 45 | Colocation | Kent C. Dodds | https://kentcdodds.com/blog/colocation | 2019-06-17 | старіше | «Place code as close to where it's relevant as possible»; тести поруч із кодом |
| 46 | When to break up a component into multiple components | Kent C. Dodds | https://kentcdodds.com/blog/when-to-break-up-a-component-into-multiple-components | 2019-07-19 | старіше | Ділити лише через реальну проблему, «NOT BEFORE» |
| 47 | AHA Programming | Kent C. Dodds | https://kentcdodds.com/blog/aha-programming | 2020-06-22 | старіше | Avoid Hasty Abstractions; дублювання краще за хибну абстракцію |
| 48 | Prop Drilling | Kent C. Dodds | https://kentcdodds.com/blog/prop-drilling | 2018-05-21 | старіше | Явність понад неявність; контекст лише для справді глибоких значень |
| 49 | Inversion of Control | Kent C. Dodds | https://kentcdodds.com/blog/inversion-of-control | 2019-11-18 | старіше | Абстракція робить менше; compound components і state reducer |
| 50 | Compound Components with React Hooks | Kent C. Dodds | https://kentcdodds.com/blog/compound-components-with-react-hooks | 2019-02-18 | старіше | Спільний стан через контекст для віджетів із кількох частин |
| 51 | Soul-crushing components | Kent C. Dodds / EpicReact | https://www.epicreact.dev/soul-crushing-components | без дати | — | Проти «apropcalypse»; композиція замість props-прапорців |
| 52 | Presentational and Container Components (оновлення 2019) | Dan Abramov | https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0 | 2015, оновлено 2019 | старіше, перевірити | Автор переглянув свою позицію; хуки замість примусового поділу |
| 53 | Goodbye, Clean Code | Dan Abramov | https://overreacted.io/goodbye-clean-code/ | 2020-01-11 | старіше | Абстракція має ціну; «Then let it go» |
| 54 | The WET Codebase | Dan Abramov | https://overreacted.io/the-wet-codebase/ | 2020-07-13 | старіше | Проти фанатичного DRY (сам доповідь не завантажено) |
| 55 | Before You memo() | Dan Abramov | https://overreacted.io/before-you-memo/ | 2021-02-23 | старіше | «Move state down», «lift content up» |
| 56 | Scalable file structure for React | невідомий автор (посилається на твіт Абрамова) | https://react-file-structure.surge.sh/ | без дати | старіше, перевірити | «move files around until it feels right» |
| 57 | Parse, don't validate | Alexis King | https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/ | 2019-11-05 | старіше, перевірити | Парсити на межі системи в точні типи |
| 58 | Why I Don't Like Enums | Matt Pocock, Total TypeScript | https://www.totaltypescript.com/why-i-dont-like-typescript-enums | дата не вказана | —, перевірити | Не додавати enums у новий код; `as const` |

#### Продуктивність і barrel-файли

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 59 | Speeding up the JavaScript ecosystem — The barrel file debacle | Marvin Hagemeister | https://marvinh.dev/blog/speeding-up-javascript-ecosystem-part-7/ | 2023-10-08 | 2022–23 | «Get rid of all barrel files»; бенчмарк завантаження модулів |
| 60 | How we optimized package imports in Next.js | Shu Ding, Vercel | https://vercel.com/blog/how-we-optimized-package-imports-in-next-js | 2023-10-13 | 2022–23 | `optimizePackageImports` (13.5, experimental); 200–800 ms на імпорт пакета |
| 61 | How We Achieved 75% Faster Builds by Removing Barrel Files | Tim Sebastian, Atlassian | https://www.atlassian.com/blog/atlassian-engineering/faster-builds-when-removing-barrel-files | 2025-06-26 | 2024–26 | −75% хвилин збірки; поетапне видалення; компроміс з інкапсуляцією |

#### Стайлгайди організацій та агентські скіли

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 62 | Google TypeScript Style Guide | Google | https://google.github.io/styleguide/tsguide.html | живий | живий | Без default exports; CONSTANT_CASE лише для констант модуля; відносні імпорти; snake_case файлів |
| 63 | JavaScript style guide (frontend) | GitLab | https://docs.gitlab.com/development/fe_guide/style/javascript/ | без дати | живий | Named exports; відносні імпорти до двох рівнів, далі абсолютні; без top-level side effects |
| 64 | ADR003: Avoid Default Exports | Backstage (Spotify) | https://backstage.io/docs/architecture-decisions/adrs-adr003 | без дати | живий | Без default exports, крім `React.lazy` |
| 65 | Airbnb React/JSX Style Guide | Airbnb | https://github.com/airbnb/javascript/tree/master/react | без дати | старіше | PascalCase для файлів; `index.jsx` для кореня теки |
| 66 | composition-patterns (agent skill) | Vercel (vercel-labs/agent-skills) | https://raw.githubusercontent.com/vercel-labs/agent-skills/main/skills/composition-patterns/SKILL.md | v1.0.0 | живий | Без boolean-props; compound components; `children` замість render props |
| 67 | react-best-practices (agent skill) + bundle-barrel-imports | Vercel, автор Shu Ding | https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices | без версії | живий, перевірити (решту правил не перевірено) | Правила з фокусом на продуктивності; «Avoid Barrel File Imports» CRITICAL |

#### Інструменти контролю меж і лінтери

| # | Title | Author / Org | URL | Свіжість | Що рекомендує |
|---|---|---|---|---|---|
| 68 | eslint-plugin-boundaries | javierbrea | https://github.com/javierbrea/eslint-plugin-boundaries | живий, перевірити назви правил | Політики залежностей за типами елементів |
| 69 | dependency-cruiser | sverweij | https://github.com/sverweij/dependency-cruiser | живий | Правила графа залежностей і візуалізація |
| 70 | Enforce Module Boundaries | Nx | https://nx.dev/docs/features/enforce-module-boundaries | живий | Межі за тегами в монорепо |
| 71 | eslint-plugin-barrel-files | Pascal Schilp (thepassle) | https://github.com/thepassle/eslint-plugin-barrel-files | живий | `avoid-barrel-files`, `avoid-re-export-all` |
| 72 | max-lines-per-function | ESLint | https://eslint.org/docs/latest/rules/max-lines-per-function | живий | Дефолт 50 рядків, вимкнено за замовчуванням |
| 73 | react/no-multi-comp | jsx-eslint | https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/no-multi-comp.md | живий | Один компонент на файл (opt-in) |

Вторинні джерела нижчого рангу, корисні лише як ілюстрації: [ITNEXT, критика overengineering](https://itnext.io/why-are-we-talking-about-architecture-again-9810accf3852); DEV-пости про `utils` ([Nadeem Ur-Rehman](https://dev.to/nurrehman/your-utils-folder-is-a-crime-scene-5095), [Manuj Sankrit](https://dev.to/mandy8055/frontend-architecture-where-does-this-file-go-52i7), [Hellen, контраргумент](https://dev.to/knzt/helpers-and-utils-folders-in-software-architecture-3f8h)); [Peerlist, Nuno Silva](https://peerlist.io/nunosilva/articles/the-global-utils-trap); [GreatFrontEnd](https://www.greatfrontend.com/questions/quiz/explain-the-presentational-vs-container-component-pattern-in-react?format=quiz) як вторинний переказ оновлення Абрамова; [eslint-plugin-import PR #889](https://github.com/benmosher/eslint-plugin-import/pull/889) як контраргумент щодо default exports.

### Частина 2. Архітектура Next.js App Router (#74–#115)

Формат і позначки такі самі, як у частині 1. У колонці «Свіжість» після позначки періоду стоїть цільова версія Next.js. Дата сторінок nextjs.org — це їхній `lastUpdated`. Усі вони отримані 2026-11-25 і описують лінію 16.x, тож для поведінки Next 15 їх треба звірити окремо. Джерела #1–4, #23, #29 і #37 з частини 1 тут цитуються повторно, але не дублюються.

#### Офіційна документація фреймворків і бібліотек

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 74 | Layouts and Pages | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/layouts-and-pages | 2026-08-25 | 2024–26 · Next 16 | Сторінка імпортує дані й UI ззовні; `await params`; `PageProps`/`LayoutProps`; `searchParams` проти `useSearchParams` |
| 75 | layout.js (API reference) | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/layout | 2026-11-18 | 2024–26 · Next 16, перевірити (застаріле формулювання про 15) | Кореневий layout з `html`/`body`; без pathname і searchParams; `React.cache` замість передачі даних; runtime-читання в `<Suspense>`; кілька кореневих layout-ів означають повне перезавантаження |
| 76 | template.js | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/template | 2026-03-05 | 2024–26 · Next 16 | Ремаунт на навігації; search params не ремаунтять |
| 77 | Route Groups | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/route-groups | 2025-06-16 | 2024–26 · Next 15/16 | Групи для організації, кількох кореневих layout-ів і вибіркових спільних layout-ів |
| 78 | Error Handling | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/error-handling | 2026-10-15 | 2024–26 · Next 16, перевірити (`retry`/`catchError` проти `reset` у 15) | Очікувані помилки як значення; `error.tsx` на рівнях дерева; `global-error.tsx` з власними `<html>`/`<body>` у корені навіть з i18n |
| 79 | Parallel Routes | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/parallel-routes | 2026-10-15 | 2024–26 · Next 16 | Слоти для дашбордів; модалки з URL; catch-all, що повертає `null`; авторизація в кожному слоті |
| 80 | Intercepting Routes | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/intercepting-routes | 2026-10-15 | 2024–26 · Next 16 | `(.)`, `(..)`, `(...)` рахують за сегментами; перехоплення лише на soft navigation |
| 81 | Proxy (Getting Started) | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/proxy | 2026-11-06 | 2024–26 · Next 16 | Заголовки, A/B rewrites, редиректи; спершу `redirects` у конфігу; не для фетчингу й авторизації |
| 82 | proxy.js (API reference) | Vercel / Next.js | https://nextjs.org/docs/app/api-reference/file-conventions/proxy | 2026-11-18 | 2024–26 · Next 16 (історія з 15.x) | «Last resort»; Node runtime; matcher; Server Functions перевіряють auth самі; тестові утиліти з 15.1 |
| 83 | How to use Next.js as a backend for your frontend | Vercel / Next.js | https://nextjs.org/docs/app/guides/backend-for-frontend | 2026-11-06 | 2024–26 · Next 16 | «Not a full backend replacement»; `rewrites` для пересилання й стримінгу; handler з allow-list; RSC не викликає власні handler-и; actions не для читань |
| 84 | How to upgrade to version 16 | Vercel / Next.js | https://nextjs.org/docs/app/guides/upgrading/version-16 | 2026-11-18 | 2024–26 · Next 15→16 | Асинхронні request API; `proxy.ts`; обов'язковий `default.js`; `typegen` з 15.5; `cacheComponents`; без `next lint`; кодмод `agents-md` |
| 85 | Fetching Data | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/fetching-data | 2026-09-01 | 2024–26 · Next 16 | Фетчити там, де дані потрібні (мемоізація); Promise + `use()`; preload поруч зі споживачем; `<Suspense>` біля runtime-даних |
| 86 | Mutating Data | Vercel / Next.js | https://nextjs.org/docs/app/getting-started/mutating-data | 2026-10-15 | 2024–26 · Next 16 | `'use server'` у файлі; auth у кожній функції; `useActionState`; `refresh`/`revalidatePath`/`redirect` в action |
| 87 | Server Actions and Mutations | Vercel / Next.js | https://nextjs.org/docs/app/guides/server-actions | 2026-11-18 | 2024–26 · Next 16 | Actions по одному на клієнт; «untrusted entry point»; ID плюс зміна, решту перечитати; вибір `updateTag`/`revalidateTag`/`refresh`; ротація ID |
| 88 | Client-side data fetching | Vercel / Next.js | https://nextjs.org/docs/app/guides/client-side-data-fetching | 2026-10-15 | 2024–26 · Next 16 | `use()` для даних, що читаються один раз; бібліотека для спільного кешу браузера; три патерни; три шари кешу з узгодженими ідентичностями |
| 89 | Client-side data fetching with TanStack Query | Vercel / Next.js | https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query | 2026-10-15 | 2024–26 · Next 16, TanStack ≥5.40 | `getQueryClient`; провайдер у layout сегмента; ізоморфний контракт кешу (ключ + options + тег); гібрид `useMutation` + action + `updateTag` |
| 90 | How to build SPAs with Next.js | Vercel / Next.js | https://nextjs.org/docs/app/guides/single-page-applications | 2026-11-06 | 2024–26 · Next 16, React 19.3 | «Strict SPA» підтримано; спільний чистий reducer; Promise-контекст на піддереві; `ssr: false` |
| 91 | How to set up Vitest with Next.js | Vercel / Next.js | https://nextjs.org/docs/app/guides/testing/vitest | 2026-08-25 | 2024–26 · Next 15/16 | Async RSC перевіряти E2E; колокація тестів в `app/` дозволена |
| 92 | Next.js 16 | Jimmy Lai, Josh Story, Sebastian Markbåge, Tim Neutkens (Vercel) | https://nextjs.org/blog/next-16 | 2025-10-21 | 2024–26 · Next 16.0 | Cache Components опційні; `updateTag`, `refresh` лише в actions; `revalidateTag(tag, 'max')`; `proxy.ts` як мережева межа |
| 93 | 'use client' (reference) | React team | https://react.dev/reference/rsc/use-client | живий | живий · React 19 | Межа в графі модулів; ізоморфні модулі без директиви; з `'use client'`-модуля сервер імпортує лише компоненти й серіалізовані значення |
| 94 | Advanced Server Rendering | TanStack (TkDodo та ін.) | https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr | живий (≥5.40) | живий · App Router | Новий клієнт на сервері; RSC лише префетчить; `HydrationBoundary` у кількох місцях; `staleTime > 0`; не тягнути Query без потреби |
| 95 | Routing setup | next-intl (Jan Amann) | https://next-intl.dev/docs/routing/setup | без дати (згадує Next 16) | живий · next-intl 4, Next 16 | `[locale]`, `routing.ts`, `navigation.ts`, `proxy.ts` з `createMiddleware` |
| 96 | Routing configuration | next-intl | https://next-intl.dev/docs/routing/configuration | без дати | живий · next-intl 4 | `localePrefix`; тека `[locale]` потрібна навіть із `'never'`; `localeCookie`; `pathnames` |
| 97 | Getting started: App Router | next-intl | https://next-intl.dev/docs/getting-started/app-router | без дати | живий · next-intl 4 | Налаштування без маршрутизації: `messages/`, `i18n/request.ts`, плагін, провайдер |
| 98 | Server & Client Components | next-intl | https://next-intl.dev/docs/environments/server-client-components | без дати (перемикач v3/v4) | живий, перевірити (для якої версії порядок варіантів) | Хуки працюють в обох середовищах; `getTranslations` для async; чотири варіанти постачання повідомлень |
| 99 | next-intl 4.0 | Jan Amann | https://next-intl.dev/blog/next-intl-4-0 | 2025-03-12 | 2024–26 · next-intl 4 | Провайдер успадковує повідомлення й формати; `messages={null}`; вкладені провайдери; провайдер обов'язковий |
| 100 | Next.js client | Hey API | https://heyapi.dev/openapi-ts/clients/next-js | без дати | живий · `@hey-api/client-next` | Згенерований `client.gen.ts` не редагувати; `runtimeConfigPath` для сервера й клієнта; `auth` та інтерсептори |
| 101 | TanStack Query integration | next-safe-action | https://next-safe-action.dev/docs/integrations/tanstack-query | без дати | живий, перевірити (лише сніпет) | Actions «exclusively for mutations»; адаптер `useMutation` |

#### Архітектурні методології та референсні репозиторії

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 102 | Next.js 16 App Router Project Structure: The Definitive Guide | Giancarlo Buomprisco, Makerkit | https://makerkit.dev/blog/tutorials/nextjs-app-router-project-structure | 2024-12-18 (тестовано з Next 16, дати оновлення немає) | 2024–26 · Next 16, перевірити | `_components`/`_lib` на маршрут; тонкі actions і `*.service.ts`; `[locale]` з групами; `api/` поза локаллю |
| 103 | vercel/commerce, `app/` | Vercel | https://github.com/vercel/commerce/tree/main/app | дата коміту не видна | живий · ера Next 15 | Тонке `app/`; `api/` лише для вебхука ревалідації; файли метаданих у корені |
| 104 | Bulletproof React, `apps/nextjs-app/src/app` | Alan Alickovic | https://github.com/alan2207/bulletproof-react/tree/master/apps/nextjs-app/src/app | дата коміту не видна | живий · App Router | URL-префікси замість груп; `provider.tsx` поруч із layout; фічі поза `app/` |
| 105 | dub, `apps/web/app` | Dub (dubinc) | https://github.com/dubinc/dub/tree/main/apps/web/app | дата коміту не видна | живий · продакшн-SaaS | `providers.tsx` у корені; host-теки з rewrites; група `(ee)` для ліцензування |
| 106 | nextgram | Next.js team | https://github.com/nextjs/nextgram | — | живий · App Router | Еталон модалки на parallel + intercepting routes |
| 107 | next-spa-patterns | Next.js team | https://github.com/nextjs/next-spa-patterns | — | живий · Next 16 | Демо патернів клієнтського фетчингу з гайду #88 |

#### Практики та експерти

| # | Title | Author / Org | URL | Date | Свіжість | Що рекомендує |
|---|---|---|---|---|---|---|
| 108 | Common mistakes with the Next.js App Router and how to fix them | Lee Robinson, Vercel | https://vercel.com/blog/common-mistakes-with-the-next-js-app-router-and-how-to-fix-them | 2024-01-08 | 2024–26 · Next 14 (досі валідне) | Без власних handler-ів із RSC; провайдери як окремий Client Component з `children`; `redirect` поза `try/catch`; без зайвого `useSearchParams` |
| 109 | The Two Reacts | Dan Abramov | https://overreacted.io/the-two-reacts/ | 2024-01-04 | 2024–26 · концепція RSC | `UI = f(state)` проти `UI = f(data)`; час збірки рахується як сервер |
| 110 | Impossible Components | Dan Abramov | https://overreacted.io/impossible-components/ | 2025-04-22 | 2024–26 · концепція RSC | Компонент, що охоплює обидва боки; логіку класти туди, де їй природно; межу має бути дешево переносити |
| 111 | What Does "use client" Do? | Dan Abramov | https://overreacted.io/what-does-use-client-do/ | 2025-04-25 | 2024–26 · концепція RSC | Директиви як типізовані «двері»; «no global naming scheme»; фіча інкапсулює обидві половини |
| 112 | Why Does RSC Integrate with a Bundler? | Dan Abramov | https://overreacted.io/why-does-rsc-integrate-with-a-bundler/ | 2025-05-30 | 2024–26 · концепція RSC | Кожен `'use client'`-файл є точкою входу чанка |
| 113 | You Might Not Need React Query | Dominik Dorfmeister (TkDodo) | https://tkdodo.eu/blog/you-might-not-need-react-query | 2023-05-20 | 2022–23 · Next 13, RQ v4 | Без React Query, якщо дані лише серверні; гібрид, «not all-or-nothing»; префетч у RSC + `useQuery` |
| 114 | Next.js: Server Actions for data fetching | Robin Wieruch | https://www.robinwieruch.de/next-server-actions-fetch-data/ | 2024-07-22 | 2024–26 · Next 14/15, перевірити (описує документацію 2024 року) | Actions офіційно лише для запису; сам інколи використовує їх як типізований RPC; `/queries` і `/actions` поверх `@/data` |
| 115 | Using Next.js Server Actions to Call External APIs | Juan Cruz Martinez, Auth0 | https://auth0.com/blog/using-nextjs-server-actions-to-call-external-apis/ | 2023-12-01 | 2022–23 · Next 14 | Токен із сесії на сервері; ключі з env; actions окремо від компонентів |

Вторинні джерела нижчого рангу, лише як ілюстрації і лише після звірки: спільнотні гайди про «тонку» `app/` ([DEV, production-ready playbook](https://dev.to/yukionishi1129/building-a-production-ready-nextjs-app-router-architecture-a-complete-playbook-3f3h); [freeCodeCamp, reusable architecture](https://www.freecodecamp.org/news/reusable-architecture-for-large-nextjs-applications/)). Їх бачили лише як пошукові сніпети, дати переважно не вказані.


## Що потребує верифікації

### Частина 1

| Що | Чому | Дія |
|---|---|---|
| Оновлення Абрамова 2019, усе після «my views have since evolved» | Medium повернув 403, архів заблоковано; текст відтворено з пам'яті та зі вторинних джерел | Звірити з живою сторінкою Medium, дослівно цитувати лише перше речення |
| Цитати з #4, #16–19, #21, #24, #27, #32–34, #40, #42–44, #57, #58 | Отримано через сумаризуючий fetch-інструмент | Відкрити сторінку й перевірити кожну дослівну цитату |
| Призначення тек Bulletproof (#23) | Переказ fetch-інструмента, не дослівно | Звірити формулювання |
| Твіт Абрамова, на який посилається #56 | x.com не завантажено; авторство сторінки лише приписують | Не приписувати цитату Абрамову без перевірки |
| patterns.dev (Container/Presentational, Compound, Render Props) | DNS ENOTFOUND | Не цитувати |
| Пакет `cn` у shadcn замість `clsx` + `tailwind-merge` | Видно на сторінці, але не перевірено | Перевірити changelog shadcn |
| `erasableSyntaxOnly` у TS 5.8 забороняє enums | Лише тизер у сайдбарі #58 | Перевірити release notes TS 5.8 |
| Назви правил `eslint-plugin-boundaries` v5+ | README їх не перелічує | Перевірити jsboundaries.dev |
| Решта правил Vercel `react-best-practices` | Перевірено лише правило про barrel-файли | Прочитати `AGENTS.md` скіла |
| Чи перейшов Bulletproof на `queryOptions` | API-layer doc досі описує хук | Перевірити поточну версію репозиторію |

### Частина 2

| Що | Чому | Дія |
|---|---|---|
| Усі цитати з #74–#92 | Сторінки описують 16.x, а цільовий застосунок працює на 15.5; цитати отримано fetch-інструментом, який може перефразовувати | Звірити дослівно з живою сторінкою; для поведінки 15 відкрити документацію v15 |
| `{ error, retry }` і `catchError` з `next/error` (#78) | Версію, у якій вони з'явилися, не встановлено; у Next 15 prop зветься `reset` | Перевірити таблицю версій `error.js`; у скілі для 15 писати `reset` |
| Застаріле формулювання #75 про синхронний доступ у 15 | Суперечить #84 («fully removed» у 16) | Для 16 цитувати лише #84 |
| Порядок чотирьох варіантів постачання повідомлень (#98) | Сторінка має перемикач v3/v4 і не каже, до якої версії він належить; застосунок на next-intl 3.26.5 | Відкрити сторінку для v3 і порівняти |
| next-safe-action, «exclusively for mutations» (#101) | Отримано лише з пошукового сніпета | Відкрити сторінку або не цитувати |
| Спільнотні «surprisingly thin» і «близько 40 рядків» | Лише сніпети пошуку | Не цитувати дослівно |
| Makerkit (#102): дата й непослідовні імена серверних файлів | Опубліковано 2024-12-18, але «Tested with Next.js 16» без дати оновлення | Перевірити поточну версію статті |
| Дерева #103–#105 | GitHub обрізав списки, API був недоступний, дати комітів не видно | Переглянути глибші теки (`_components`, `@modal`) і дати |
| Твердження #114, що «official recommendation» — Route Handlers для клієнтських читань | Відповідає документації 2024 року; поточна радить `use()` або бібліотеку | Подавати як історичну позицію |
| `rewrites` проксіює SSE без буферизації | #83 лише каже «use rewrites» для стримінгу; поведінку хостингу не перевірено | Перевірити на цільовому хостингу чи dev-сервері |
| Ризик barrel-файла `vendor/ui` у серверному графі | Висновок із джерел і локального `grep`, збіркою не перевірено | Імпортувати `@devdigest/ui` з тестового Server Component і запустити `next build` |
| FSD-гайд (#29) не згадує `'use client'` | Висновок з fetch-сумаризації | Перечитати сторінку |
| Не завантажено: гайди Next «Forms» і «Building interactive apps», react.dev для `useActionState`/`useOptimistic`/`'use server'`, «Composable caching», довідник `use cache`, документацію orval і openapi-typescript | Поза бюджетом інструментів | Не робити з них тверджень, доки не прочитано |
| Відсутність новіших (2024–26) постів TkDodo про RSC + React Query | Встановлено лише за сторінкою тегу | Перевірити блог перед твердженням «немає» |
| Позиції Delba de Oliveira, Aurora Scharff, Robin Wieruch (стаття про структуру Next повернула 404) | Не досягнуто | Не приписувати їм позицій |

