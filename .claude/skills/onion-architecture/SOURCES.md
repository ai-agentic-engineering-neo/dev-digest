# Sources: Onion Architecture skill (backend)

Research log behind `SKILL.md` and `references/`. Collected and read on 2026-12-02.

**Status legend**
- ✅ read in full: the takeaways come from the page itself
- 🟡 partly read: the first part was read word for word; the rest came only from a summary and is not relied on
- ❌ could not be read (blocked); listed for completeness, nothing taken from it
- 🔍 search result only: not opened; verify before quoting

---

## 1. Onion / Clean / Hexagonal: original sources

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 1 | [Jeffrey Palermo: The Onion Architecture, part 1 (2008)](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) | ✅ | "All code can depend on layers more central, but code cannot depend on layers further out from the core." Repository *interfaces* sit near the core and implementations at the edge. "The database is not the center. It is external." The outer ring (UI, infrastructure, tests) is for things that change often. "Not appropriate for small websites." |
| 2 | [Jeffrey Palermo: Onion Architecture part 4, After Four Years (2013)](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) | ✅ | Four tenets: an independent object model; inner layers define interfaces and outer layers implement them; coupling points toward the center; the core compiles and runs without infrastructure. Works with or without DDD/CQRS. "Works just fine without" an IoC container |
| 3 | [Robert C. Martin: The Clean Architecture (2012)](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) | ✅ | The Dependency Rule: dependencies "can only point inwards". Boundaries are crossed by dependency inversion. Simple data structures cross boundaries, never rows or entities. Four circles are schematic. Business rules are testable without UI, DB or web server. "The Web is a detail. The database is a detail." |
| 4 | [Herberto Graça: DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together (2017)](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/) | 🟡 | Driving vs driven adapters. "The Ports (Interfaces) belong inside the business logic, while the adapters belong outside." Ports fit core needs, not tool APIs. Domain logic stays out of the application layer. Components don't reference each other; a component may not change data it doesn't own |
| 5 | [Herberto Graça: Onion Architecture (2017)](https://herbertograca.com/2017/09/21/onion-architecture/) | ✅ | Any outer layer may call any inner layer directly, which avoids pass-through code. The author puts repositories in the application layer, not the domain. Persistence port shape is a team decision |
| 6 | [Herberto Graça: Reflecting architecture and domain in code (2019)](https://herbertograca.com/2019/06/05/reflecting-architecture-and-domain-in-code/) | 🟡 | Top-level UserInterface / Infrastructure / Core folders. Adapters are grouped by tool, then vendor. Wrap third-party libraries. Enforce dependency direction with a tool (Deptrac) in CI |
| 7 | [Oliver Drotbohm: Sliced Onion Architecture (2023)](https://odrotbohm.github.io/2023/07/sliced-onion-architecture) | ✅ | Criticism: onion treats the domain as one opaque block and infrastructure as one uniform ring. Skipping rings is normal. Driving and driven adapters sit on separate sides. One onion per module; prefer events between onions |
| 8 | [Wikipedia: Hexagonal architecture](https://en.wikipedia.org/wiki/Hexagonal_architecture_(software)) | ✅ | Ports & adapters (Cockburn). The number of ports is not fixed; one port can have several adapters (GUI, CLI, tests). Onion and Clean are close relatives |

## 2. Onion / layering: commentary

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 9 | [Allegro Tech: Onion Architecture (2023)](https://blog.allegro.tech/2023/02/onion-architecture.html) | ✅ | Three layers (domain, application, infrastructure); outer layers may see all inner ones; a separate repository layer is "a step towards over-engineering". The application layer owns transaction boundaries via an interface. Folder conventions get bypassed, so enforce with modules or arch tests. Poor fit for purely technical services |
| 10 | [NDepend: Onion Architecture layers](https://blog.ndepend.com/onion-architecture-layers/) | ✅ | Palermo's tenets. Don't let the ORM leak into the domain. The domain throws its own exception types and repositories translate driver errors. Logging and frameworks are outer concerns. Overkill when the domain layer would be nearly empty |
| 11 | [Scott Hannen: Our dependencies point the wrong way](https://dev.to/scotthannen/our-dependencies-point-the-wrong-way-the-dependency-rule-points-them-the-right-way-4jng) | ✅ | The domain defines the interface and the API client implements it. Outside models (DTOs, entities) are not referenced by the domain. Small, task-specific interfaces. Wiring happens at the composition root |
| 12 | [Martin Fowler: PresentationDomainDataLayering (2015)](https://www.martinfowler.com/bliki/PresentationDomainDataLayering.html) | ✅ | A mapper between domain and data removes the domain → data dependency ("often called hexagonal"). For larger systems, split top-level by domain module, each layered inside |
| 13 | [Martin Fowler: Anemic Domain Model (2003)](https://www.martinfowler.com/bliki/AnemicDomainModel.html) | ✅ | Rules in services with data-only domain objects is "procedural"; a thin service layer coordinates while the domain holds the rules |
| 14 | [Khalil Stemmler: Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/) | ✅ | Separate policy from detail; Express and Nest are details. TypeScript port/adapter example (`IEmailService`) wired in a composition root. Fakes for tests. Don't over-SOLID small scripts |

## 3. TypeScript / Node implementations

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 15 | [Remo Jansen: Implementing the Onion Architecture in Node.js with TypeScript and InversifyJS](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad) | 🟡 | Repository interfaces in the domain, implementations in the DAL. Outer → inner references only. We chose not to adopt its DI-library approach |
| 16 | [Remo Jansen: Enforce Clean Architecture with fresh-onion](https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi) | ✅ | Layer allow-lists checked with the TS compiler API. The article's prose states the rule backwards and its config is correct, so trust the config. We use dependency-cruiser instead (already installed) |
| 17 | [Sairyss: Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon) | 🟡 | Modules avoid direct imports of each other. Ports live in the application layer (or the domain when domain logic needs a resource). One application service per use case. "Ports should be created to fit the Domain needs, not simply mimic the tools APIs." Warns about pointless abstractions and CRUD apps |

## 4. Fastify

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 18 | [Fastify: Plugins Guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) | ✅ | `register` creates an encapsulated context: "encapsulation applies to the ancestors and siblings, but not the children." `fastify-plugin` shares decorators. Plugins load on `.listen()`, `.inject()` or `.ready()` |
| 19 | [Fastify: Testing guide](https://fastify.dev/docs/latest/Guides/Testing/) | ✅ | Split `build(opts)` from `listen`. `app.inject()` boots all plugins and tests without a port |
| 20 | [revell29/fastify-clean-architecture](https://github.com/revell29/fastify-clean-architecture) | ✅ | Example layout: domain holds repository interfaces, infrastructure holds the implementations and the Fastify server, interfaces holds controllers and routes |
| 21 | [Functional dependency injection with Fastify](https://devlizioso.substack.com/p/how-to-implement-functional-dependency) | ✅ | Pass dependencies as parameters or factories; fake clients in tests without mocking libraries; never import the client directly elsewhere |
| 22 | [Matteo Collina: Building a modular monolith with Fastify](https://gitnation.com/contents/building-a-modular-monolith-with-fastify) | 🟡 | Structure by domain module, one plugin per module. "Do not have one set of features read the database of the other set of features." Plugins give encapsulation for free |
| 23 | [@fastify/awilix](https://www.npmjs.com/package/@fastify/awilix) | ❌ | HTTP 403 for automated fetch. Not used: we keep the hand-written container |

## 5. Drizzle, repositories, transactions

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 24 | [Drizzle ORM: Transactions](https://orm.drizzle.team/docs/transactions) | ✅ | `db.transaction(async (tx) => …)`. `tx.rollback()` throws, which rolls back. Nested `tx.transaction` uses savepoints. Postgres config `{ isolationLevel, accessMode, deferrable }` |
| 25 | [Sentry: Atomic repositories in Clean Architecture and TypeScript (2024)](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript) | ✅ | Transaction interface in the application layer, implemented with `db.transaction` in infrastructure. Optional `tx` passed through use cases (we chose a UoW instead, to keep `tx` out of ports). Map Drizzle's rollback error to a domain error |
| 26 | [Cosmic Python, ch. 2: Repository pattern](https://www.cosmicpython.com/book/chapter_02_repository.html) | ✅ | The abstract repository is the port, with fake and SQL adapters. "Your ORM should import your model." Hard to fake means too complicated. Not needed for simple CRUD |
| 27 | [Cosmic Python, ch. 6: Unit of Work](https://www.cosmicpython.com/book/chapter_06_uow.html) | ✅ | The UoW exposes repositories, rolls back by default and commits explicitly. The service layer takes the UoW, not the session. Rollbacks and nesting need care. "Don't mock what you don't own" |
| 28 | [Three Dots Labs: Repository pattern](https://academy.threedots.tech/knowledge/repository-pattern/) | ✅ | Interface in the application layer, implementation in adapters. Repositories work with domain objects, not rows. "A common mistake is creating one repository per database table." Test the real implementation too |
| 29 | [Bedstack: Database & ORM (Drizzle)](https://bedstack.js.org/docs/database) | ✅ | "The Repository is the only layer allowed to import and use the Drizzle database instance." (Its examples return raw Drizzle results and have no transactions; we add mapping and a UoW) |
| 30 | [Classmethod: Clean Architecture, SOLID, DIP and Repository in AI-driven development (2026)](https://dev.classmethod.jp/en/articles/clean-architecture-solid-dip-repository-ai-driven-development/) | ✅ | Counterpoint: the use case says *what*, the repository says *how*. Wrapping Prisma/Drizzle is a judgment call. Scale structure with app size |

## 6. Validation at the boundary (Zod)

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 31 | [Alexis King: Parse, don't validate (2019)](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/) | ✅ | Parse into a more precise type once. "Push the burden of proof upward as far as possible, but no further." Avoid shotgun parsing. Make illegal states unrepresentable |
| 32 | [Validation at the boundary (TypeScript patterns)](https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation) | ✅ | Boundary parsing, then invariant types (brands), then domain rules with context. "Deep domain functions receive branded types and never check validity again." Watch out for `z.coerce` → `NaN` |
| 33 | [Where Zod ends and the type system begins](https://dev.to/gabrielanhaia/runtime-validation-in-typescript-where-zod-ends-and-the-type-system-begins-4e9e) | ✅ | `as` on external data is a lie. Schema first, then `z.infer`. Parse env once. "Schemas guard the perimeter, types guard the interior." |
| 34 | [kamae-ts: Boundary Defense](https://iwasa-kosui.github.io/kamae-ts/en/boundary-defense.html) | ✅ | Parse at external boundaries, including DB results. No re-validation in the domain. `safeParse` → Result |

## 7. Enforcement (dependency-cruiser)

| # | Source | Status | Key takeaways used |
|---|---|---|---|
| 35 | [dependency-cruiser: Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | ✅ | Rule shape; `path`/`pathNot` are regexes; group matching with `$1`; `dependencyTypesNot: ['type-only']` (needs `tsPreCompilationDeps`); `circular` + `viaOnly` |
| 36 | [dependency-cruiser: CLI](https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md) | ✅ | `--ignore-known` reads `.dependency-cruiser-known-violations.json`. The `err` reporter's exit code is the number of errors. `--baseline` is recommended from v18.3; we're on 17.4.3, so we use `depcruise-baseline` |
| 37 | [dependency-cruiser: Options reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md) | 🟡 | `tsConfig`, `tsPreCompilationDeps`, `doNotFollow`, `exclude`, `includeOnly` (which drops npm modules, so we don't use it) |
| 38 | [Atomic Object: Restrict imports with dependency-cruiser](https://spin.atomicobject.com/dependency-cruiser-imports/) | ✅ | Forbid vs allow models; compared with ESLint `no-restricted-imports` |
| 39 | [Avoid cross-module dependencies with dependency-cruiser](https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b) | ✅ | Module-wall rules and CI usage. Trap: a rule without `severity` defaults to `warn` and doesn't fail CI |

## Verified locally (not from a source)

- dependency-cruiser 17.4.3 with a custom `enhancedResolveOptions.conditionNames` dropped
  `drizzle-orm` imports from the graph; without it they resolve. `octokit` doesn't resolve and
  keeps its bare name, so npm patterns must match `(^|node_modules/)pkg`.
- drizzle-orm 0.45: the `tx` in `db.transaction` is assignable to `Db`
  (`PostgresJsDatabase<typeof schema>`), checked with tsc.
- Baseline at introduction: 39 violations. 35 later the same day, after another session began
  extracting `pulls`/`polling`.
