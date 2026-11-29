# Архітектура фронтенду (React + Next.js): джерела дослідження

Матеріал для скілу `frontend-ui-architecture`. Тема: **архітектура та організація коду**, а не продуктивність.
Продуктивність, неправильне використання хуків і механіку Next.js вже покривають
[react-best-practices](../react-best-practices/SKILL.md) і [next-best-practices](../next-best-practices/SKILL.md);
новий скіл має посилатися на них, а не повторювати.

Зібрано: 2026-11-29. Колонка «Статус»: **сніпет** — знайдено й підсумовано з результатів пошуку, повний текст ще не прочитано;
**перевірено** — підтверджено, що першоджерело існує за цим URL і містить описане. Перед цитуванням у SKILL.md кожне
джерело треба прочитати повністю.

Це початкові нотатки дослідження. Актуальний список джерел зі статусом перевірки і прийняті рішення — у
[README.md](README.md).

## Запитання, на які має відповідати скіл

| ID | Запитання |
|---|---|
| Q1 | Де лежать компоненти (маршрут, фіча, shared, дизайн-система)? |
| Q2 | Як розбивати компоненти (розмір, ролі, композиція)? |
| Q3 | Де лежать константи й конфігурація? |
| Q4 | Що йде в utils / helpers / lib і чим вони відрізняються? |
| Q5 | Де живе бізнес-логіка (на клієнті й на сервері)? |
| Q6 | Де живе стан (серверний, клієнтський, URL)? |
| Q7 | Межі модулів: хто кого може імпортувати, barrel-файли, як це контролювати |
| Q8 | Специфіка Next.js App Router: `app/`, межа RSC, Server Actions, доступ до даних |

## Джерела

### Рівень 1: офіційна документація

| # | Джерело | Відповідає на | Статус |
|---|---|---|---|
| 1 | [Next.js: Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | Q1, Q8 | сніпет |
| 2 | [Next.js: Colocation / private folders (`_folder`)](https://nextjs.org/docs/app/building-your-application/routing/colocation) | Q1, Q8 | сніпет |
| 3 | [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Q2, Q8 | сніпет |
| 4 | [Next.js: Server and client boundary guide](https://nextjs.org/docs/app/guides/server-and-client-boundary) (замінює сторінку «Composition patterns») | Q2, Q8 | сніпет |
| 5 | [Next.js: How to think about data security](https://nextjs.org/docs/app/guides/data-security) (Data Access Layer, DTO, `server-only`) | Q5, Q8 | сніпет |
| 6 | [Next.js: Mutating data](https://nextjs.org/docs/app/getting-started/mutating-data) і [Server Actions guide](https://nextjs.org/docs/app/guides/server-actions) | Q5, Q8 | сніпет |
| 7 | [Next.js: TanStack Query guide](https://nextjs.org/docs/app/guides/client-side-data-fetching/tanstack-query) | Q5, Q6, Q8 | сніпет |
| 8 | [react.dev: Thinking in React](https://react.dev/learn/thinking-in-react) | Q2, Q6 | сніпет |
| 9 | [react.dev: Keeping Components Pure](https://react.dev/learn/keeping-components-pure) і [Rules of React: Components and Hooks must be pure](https://react.dev/reference/rules/components-and-hooks-must-be-pure) | Q2, Q5 | сніпет |
| 10 | [react.dev: Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | Q5 | сніпет |
| 11 | [react.dev: You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) | Q5, Q6 | сніпет |
| 12 | [react.dev: Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) і [Sharing State Between Components](https://react.dev/learn/sharing-state-between-components) | Q6 | сніпет |
| 13 | [TanStack Query: Query Keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys) і [Advanced Server Rendering](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr) | Q5, Q6, Q8 | сніпет |

### Рівень 2: усталені архітектурні методології та еталонні проєкти

| # | Джерело | Відповідає на | Статус |
|---|---|---|---|
| 14 | [Feature-Sliced Design: Overview](https://feature-sliced.design/docs/get-started/overview) (шари → слайси → сегменти `ui/api/model/lib/config`, імпорт лише з нижчих шарів, публічний API для кожного слайсу) | Q1, Q3, Q4, Q5, Q7 | сніпет |
| 15 | [Feature-Sliced Design: Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) (шари FSD `app`/`pages` перейменовують на `_app`/`_pages`, `index.server.ts`) | Q1, Q8 | перевірено (URL); зміст зі сніпета, сторінці ~2 роки |
| 16 | [Bulletproof React: project-structure.md](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) (спершу фічі, односпрямовані залежності `shared → features → app`, фічі не імпортують одна одну, `import/no-restricted-paths`) | Q1, Q3, Q4, Q7 | перевірено (URL); документ оновлено ~2,5 року тому |
| 17 | [Bulletproof React: індекс документації](https://github.com/alan2207/bulletproof-react/tree/master/docs) (шар API, керування станом, компоненти, варіант для Next.js App Router) | Q1–Q7 | сніпет |
| 18 | [Bulletproof React: AGENTS.md](https://github.com/alan2207/bulletproof-react/blob/master/AGENTS.md) (стислі правила; корисний приклад формату для скілу агента) | Q7 | сніпет |
| 19 | [Juntao Qiu на martinfowler.com: Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) (шари view / model / data, доменна логіка поза React) | Q2, Q5 | сніпет |
| 20 | [Juntao Qiu на martinfowler.com: Headless Component](https://martinfowler.com/articles/headless-component.html) (логіка й стан у хуку, UI окремо) | Q2, Q5 | сніпет |
| 21 | [Khalil Stemmler: Client-Side Architecture Basics](https://khalilstemmler.com/articles/client-side-architecture/introduction/) (розділи: [Principles](https://khalilstemmler.com/articles/client-side-architecture/principles), [Layers](https://khalilstemmler.com/articles/client-side-architecture/layers/)) | Q5, Q6 | сніпет |

### Рівень 3: визнані практики

| # | Джерело | Відповідає на | Статус |
|---|---|---|---|
| 22 | [Kent C. Dodds: Colocation](https://kentcdodds.com/blog/colocation) («розміщуй код якомога ближче до місця, де він потрібен») | Q1, Q3, Q4 | сніпет |
| 23 | [Kent C. Dodds: State Colocation will make your React app faster](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) (беремо принцип colocation, а не аспект продуктивності) | Q6 | сніпет |
| 24 | [Dan Abramov: Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) (примітка 2019 року: хуки замінюють поділ на контейнери) | Q2 | сніпет; точне формулювання примітки 2019 року не підтверджено |
| 25 | [TkDodo: Practical React Query](https://tkdodo.eu/blog/practical-react-query) (обгортати запити в custom hooks, тримати серверний і клієнтський стан окремо) | Q5, Q6 | сніпет |
| 26 | [TkDodo: Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) (одна фабрика ключів на фічу, лежить поруч із фічею) | Q5, Q7 | сніпет |
| 27 | [TkDodo: The Query Options API](https://tkdodo.eu/blog/the-query-options-api) | Q5 | сніпет |
| 28 | [TkDodo: React Query as a State Manager](https://tkdodo.eu/blog/react-query-as-a-state-manager) | Q6 | сніпет |
| 29 | [TkDodo: Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | Q7 | сніпет |
| 30 | [Robin Wieruch: React Folder Structure](https://www.robinwieruch.de/react-folder-structure/) (плоска структура → папка на компонент → папки фіч) | Q1, Q2 | сніпет |
| 31 | [Josh W. Comeau: Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) (контраргумент — групування за типом; `components/`, `hooks/`, `helpers/`, `constants`; оновлено в грудні 2025) | Q1, Q3, Q4, Q7 | сніпет |
| 32 | [profy.dev: Popular React Folder Structures and Screaming Architecture](https://profy.dev/article/react-folder-structure) | Q1 | сніпет |
| 33 | [Alex Kondov: Tao of React](https://alexkondov.com/tao-of-react/) (спільний модуль для компонентів, хуків, констант і утиліт з першого дня) | Q1, Q3, Q4 | сніпет; URL треба підтвердити |

### Рівень 4: інструменти контролю правил

| # | Джерело | Відповідає на | Статус |
|---|---|---|---|
| 34 | [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) (типи елементів + дозволені залежності між ними) | Q7 | сніпет |
| 35 | [Steiger](https://github.com/feature-sliced/steiger) (лінтер для FSD) | Q7 | сніпет |
| 36 | [Biome: правило `noBarrelFile`](https://biomejs.dev/linter/rules/no-barrel-file/) | Q7 | сніпет |

## Попередні висновки (підтвердити під час повного читання)

**Q1. Де лежать компоненти.** Більшість джерел сходяться на організації за фічами й colocation (14, 16, 22, 30, 32):
код, що обслуговує один маршрут чи фічу, лежить поруч із ним; у спільну папку він переїжджає лише тоді, коли знадобився
другій фічі. У Next.js дерево `app/` має лишатися тонким шаром маршрутизації, а компоненти одного маршруту — у приватній
папці `_components/` (1, 2). Загальний UI йде в дизайн-систему. Контраргумент: Josh Comeau (31) групує за типом і каже,
що йому це підходить; прийнятно лише для невеликих застосунків.

**Q2. Як розбивати.** Компоненти мають бути чистими (9). Поділ на container/presentational замінили custom hooks (24, 10)
і патерн headless component (20): логіка в хуку, розмітка в компоненті. Розбивати за причинами змін і за межею
server/client: `'use client'` тримати якомога глибше в дереві, а частини, що рендеряться на сервері, передавати як
`children` (3, 4).

**Q3. Константи.** Найслабше покриття, треба читати повністю. Робоче правило з colocation (22) і сегмента `config` у
FSD (14): константа, яку використовує один компонент, лишається в його файлі; константа, спільна в межах фічі, йде в
`constants.ts` фічі; конфігурація й змінні оточення всього застосунку — в один модуль. Звірити з 16 і 31.

**Q4. utils vs helpers vs lib.** Робоче правило (14, 16, 31): `utils`/`shared/lib` містять чисті загальні функції без
знання про домен і без React; усе, що знає про домен, належить фічі (`model` у термінах FSD). Стандарту для назв
«helpers» і «utils» немає; скіл має обрати одну назву й дати їй визначення.

**Q5. Бізнес-логіка.** Поза компонентами (19, 20, 21): у custom hooks — логіка, пов'язана з UI; у звичайні TS-модулі
(доменні функції) — те, що можна тестувати без React. Доступ до серверних даних іде через один шар: у Next.js — DAL,
позначений `server-only` (5), або API-клієнт плюс query hooks із фабрикою ключів на кожну фічу (25, 26, 27).
Server Actions — точки входу, а не місце для логіки: валідують вхідні дані, перевіряють авторизацію, викликають DAL (6).

**Q6. Стан.** Серверний стан — у TanStack Query; клієнтський — поруч із компонентом і піднімається лише до найближчого
спільного батька; Context — для dependency injection (12, 25, 28). Обчислювати, а не зберігати похідні значення (11).

**Q7. Межі модулів.** Імпорти йдуть в один бік: `shared → features → app`; фічі не імпортують одна одну (14, 16);
контролювати через ESLint (`import/no-restricted-paths`, 34) або Steiger (35). **Розбіжність щодо barrel-файлів:** FSD
вимагає `index.ts` як публічний API кожного слайсу (14); TkDodo і Biome радять не використовувати barrel-файли в коді
застосунку (29, 36); Comeau робить index для кожної папки компонента (31). Тут потрібне явне рішення команди.

**Q8. Next.js.** Див. Q1, Q2, Q5. Також: route handlers і Server Actions — у межах фічі, валідація через Zod на сервері,
перевірка авторизації всередині кожної дії (5, 6).

## Відповідність DevDigest `client/`

Поточні правила з [client/CLAUDE.md](../../../client/CLAUDE.md) вже збігаються з консенсусом: тонкі `page.tsx`,
компоненти в `_components/<Name>/` поруч зі сторінкою разом із тестами, хуки даних у `src/lib/hooks/*`, дизайн-система
в `@devdigest/ui`, рядки в `messages/`. Примітка: client звертається до окремого Fastify API, тому поради Next.js про
DAL і Server Actions (5, 6) тут другорядні; основний шаблон роботи з даними — шари TanStack Query (13, 25–28).

## Відкриті рішення перед написанням SKILL.md

1. Повний Feature-Sliced Design чи легший поділ за фічами (у стилі Bulletproof React), що відповідає поточному client?
2. Barrel-файли: дозволені як публічний API фічі чи заборонені?
3. Назва для загальних функцій: `utils`, `helpers` чи `lib`?
