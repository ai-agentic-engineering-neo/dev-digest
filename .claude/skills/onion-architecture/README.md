# onion-architecture

**Version 1.0.0** · updated 2026-11-29 · scope: DevDigest `server/` only

Agent skill that decides which Onion Architecture ring server code belongs to and what it may import: domain rules,
application use cases and ports, Drizzle repositories, adapters, thin Fastify routes with Zod request and response
schemas, module composition, errors, transactions and tests per ring. The import rules are enforced by
`pnpm lint:arch` (dependency-cruiser) in `server/` and in the `server unit` CI workflow.

It is deliberately narrow. Fastify API details, Drizzle query syntax, Postgres schema design and the Zod API live in
[fastify-best-practices](../fastify-best-practices/SKILL.md), [drizzle-orm-patterns](../drizzle-orm-patterns/SKILL.md),
[postgresql-table-design](../postgresql-table-design/SKILL.md) and [zod](../zod/SKILL.md).

## Files

| File | For | Content |
|---|---|---|
| [SKILL.md](SKILL.md) | Agent | Rings, import table, placement table, module anatomy, Fastify/Drizzle/Zod/ports/composition/errors/test rules, enforcement, known deviations, incremental path for old modules, review checklist |
| [examples.md](examples.md) | Agent | Type-checked templates: domain, ports, use case with transaction, Drizzle repository with `DbOrTx`, `module.ts`, thin routes with response schemas, use case test with fakes, fat-handler recipe |
| `evals/` | Maintainers | Test prompts with graders |
| [server/.dependency-cruiser.cjs](../../../server/.dependency-cruiser.cjs) | CI, agent | The enforced import rules |
| [server/.dependency-cruiser-known-violations.json](../../../server/.dependency-cruiser-known-violations.json) | CI | Baseline of the 50 violations that existed on 2026-11-29 |

## Versioning

The version lives in `SKILL.md` frontmatter (`metadata.version`) and in this file. Use semver:

- **patch**: wording, typos, a new example, a source link, a baseline shrink after a fix.
- **minor**: a new rule or placement row that does not contradict existing ones (including a new dependency-cruiser rule).
- **major**: a rule changes or is removed, so existing code or reviews would be judged differently.

Bump both places and add a changelog line in the same commit. Change SKILL.md and `.dependency-cruiser.cjs` together.

## Changelog

- **1.0.0** (2026-11-29): first version. Sliced onion per feature module, manual composition root (`module.ts`),
  narrow deps instead of `Container`, transactions owned by use cases through the port, response schemas on routes,
  dependency-cruiser rules with a baseline of existing violations. Documents current deviations without requiring refactors.

## Decisions taken for this version

| Question | Decision | Why |
|---|---|---|
| Which modules? | `server/` only | Team choice. reviewer-core has its own purity rule in its CLAUDE.md. |
| Global ring folders or rings per feature? | Rings inside each `modules/<feature>/` ("sliced onion") | Keeps the existing feature layout; Drotbohm shows that slicing the onion vertically keeps modules self-contained. |
| Separate domain model? | No. `@devdigest/shared` contracts double as domain types; domain logic lives in `domain.ts` functions | There is no domain model today and contracts are already `z.infer` types shared with the client. A parallel model would mean mapping everywhere for no current gain. Revisit if domain rules start fighting the API shape. |
| May outer rings skip a ring inward? | Yes (route → domain type) | Palermo, Graça and Drotbohm allow it; outward imports stay forbidden. |
| Where are transactions opened? | In the use case, through the port (`repo.transaction(fn)`) | Allegro: the application layer knows "which operations should be performed atomically". Sentry's article opens them in the controller, which would put persistence knowledge in the HTTP ring; rejected. |
| Dependency injection | Manual `module.ts` factory per module, narrow deps object | Seemann's composition root; Palermo says onion works without an IoC container. `@fastify/awilix` was considered and rejected: a new dependency and service-locator style lookups for a codebase this size. |
| Enforcement tool | dependency-cruiser (already a dependency at ^17.4.3) | No new package. ESLint is not set up in server; eslint-plugin-hexagonal-architecture is AGPL-3.0 and only knows fixed folder names; ArchUnitTS would add a package. |
| Existing violations | Baseline file + `--ignore-known`; documented in SKILL.md | Matches the team rule "refactor only when a task asks"; new violations still fail. |
| Errors | Keep the current `platform/errors.ts` classes for now; no new `statusCode`-bearing classes | Changing the taxonomy is a separate task; the target (`code` → status map in the error handler) is documented. |
| Zod / type provider version | Stay on Zod 3 with `fastify-type-provider-zod` 4.x | That package's ≤4.x line is the one for Zod 3; Fastify's docs now show `@fastify/type-provider-zod` with `zod/v4`, which does not apply here. |

## Sources

Status: **read** = full page read during research (2026-11-29); **partial** = page read but truncated, the part
used was read verbatim. "Used in" names the SKILL.md section the source supports.

### Onion and related architectures

| Source | Key point used | Used in | Status |
|---|---|---|---|
| [Jeffrey Palermo: The Onion Architecture, part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) (2008) | "all code can depend on layers more central" | The rings | read |
| [Jeffrey Palermo: Onion Architecture, Part 4: After Four Years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) (2013) | Four tenets: "Direction of coupling is toward the center", "Inner layers define interfaces. Outer layers implement interfaces"; works without an IoC container | The rings, Composition root, Decisions | read |
| [Herberto Graça: Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/) | "Inner layers do not know about outer layers"; outer layers may skip inward | The rings | read |
| [Herberto Graça: DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/) | Ports inside the core, adapters outside; application layer holds use cases and port interfaces | The rings, Ports and adapters | partial (article body read; comments truncated) |
| [Oliver Drotbohm: Sliced Onion Architecture](https://odrotbohm.github.io/2023/07/sliced-onion-architecture) (2023) | Cut the onion vertically into feature modules; "skipping a ring is usually allowed" | The rings, Decisions | read |
| [Robert C. Martin: The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) (2012) | "source code dependencies can only point inwards"; do not pass DB rows across boundaries | The rings, Drizzle | read |
| [Alistair Cockburn: Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/) (2005) | Inside code must not leak to the outside; ports by purpose, adapters per technology | Ports and adapters | read |
| [Allegro Tech: Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html) (2023) | Dependencies go "from the outside to the inside"; the application layer knows which operations are atomic | Drizzle (transactions), Decisions | read |
| [Milan Jovanović: Clean vs Onion vs Hexagonal](https://milanjovanovic.tech/blog/clean-architecture-vs-onion-vs-hexagonal) | The three are "variations of the same idea": dependencies point inward | Background | read |
| [Khalil Stemmler: The Dependency Rule](https://khalilstemmler.com/wiki/dependency-rule) | An inner circle must not mention anything from an outer one; use cases reach repositories through interfaces (TypeScript examples) | The rings, Ports | read |
| [Khalil Stemmler: Better Software Design with Application Layer Use Cases](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/application-layer-use-cases/) | Use cases are the application services, independent of how controllers call them | Where does X go | read |
| [Sairyss: domain-driven-hexagon](https://github.com/Sairyss/domain-driven-hexagon) | Ports should "fit the Domain needs, not simply mimic the tools APIs" | Where does X go | partial (README truncated; Ports section read) |
| [Node.js Best Practices 1.2: Layer your components with 3-tiers, keep the web layer within its boundaries](https://github.com/goldbergyoni/nodebestpractices) | Request/response objects never reach the domain layer | Fastify | partial (README truncated; practice 1.2 read) |
| [Martin Fowler: Repository](https://www.martinfowler.com/eaaCatalog/repository.html) | Collection-like interface; one-way dependency between domain and data mapping | Drizzle | read |
| [Mark Seemann: Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/) | Compose "as close as possible to the application's entry point"; containers only in the root | Composition root | read |
| [Alexis King: Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/) (2019) | Parse into precise types at the boundary, then never re-check | Zod | read |

### Tools

| Source | Key point used | Used in | Status |
|---|---|---|---|
| [Fastify: Plugins reference](https://fastify.dev/docs/latest/Reference/Plugins/) | `register` creates a new encapsulated scope; `fastify-plugin` shares decorators upward | Fastify | read |
| [Fastify: Testing guide](https://fastify.dev/docs/latest/Guides/Testing) | Separate `build()` from `listen()`; `inject` waits for plugins | Fastify, Tests | read |
| [Fastify: Type Providers](https://fastify.dev/docs/latest/Reference/Type-Providers/) | "The provider types don't propagate globally"; call `withTypeProvider` per scope | Fastify | read |
| [Manuel Spigolon (Eomm): Fastify encapsulation](https://github.com/Eomm/blog-posts/blob/master/posts/bonus-fastify-encapsulation.md) | Child contexts read parent decorators, not the reverse | Fastify | read |
| [fastify-type-provider-zod](https://github.com/turkerdev/fastify-type-provider-zod) | Zod 3 ↔ versions ≤4.x; v5+ need Zod 4 | Zod, Decisions | read |
| [@fastify/awilix](https://www.npmjs.com/package/@fastify/awilix) | Request-scoped DI container for Fastify (considered, rejected) | Decisions | search |
| [Drizzle: Transactions](https://orm.drizzle.team/docs/transactions) | `db.transaction(async (tx) => …)`; nested `tx.transaction` = savepoint; throw or `tx.rollback()` to roll back | Drizzle, examples.md | read |
| [Sentry: Atomic repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript) | Repositories take an optional tx (`tx ?? db`); opens transactions in the controller (rejected, see Decisions) | Drizzle, Decisions | read |
| [dependency-cruiser: Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | `path`/`pathNot` regex arrays, `$1` group matching from `from` into `to`, `dependencyTypesNot` | Enforcement | partial (group matching read verbatim; `type-only` confirmed by running the config) |
| [dependency-cruiser: CLI](https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md) | `--ignore-known`, `--output-type baseline`, default `.dependency-cruiser-known-violations.json` | Enforcement | partial (flags confirmed with `depcruise --help` 17.4.3 and by running them) |
| [ArchUnitTS](https://github.com/LukasNiessen/ArchUnitTS) | Architecture rules as Vitest tests (alternative, not used) | Decisions | partial |
| [CodelyTV: eslint-plugin-hexagonal-architecture](https://github.com/CodelyTV/eslint-plugin-hexagonal-architecture) | Fixed `domain`/`application`/`infrastructure` folders; AGPL-3.0 (alternative, not used) | Decisions | read |

## Out of scope / known issues outside this skill

- reviewer-core ships infrastructure (`OpenRouterProvider` over the `openai` SDK and `fetch`) and its `LLMProvider`
  port lives in `server/src/vendor/shared`. Not covered here.
- Refactoring `pulls`, `polling`, `workspace`, `settings`, breaking the `platform/container.ts` ↔ modules cycle and
  the `code` → status error map are separate tasks.
- `app.ts` error handler fallback returns raw `e.message` (possible information leak): a security follow-up.

## Maintaining

- Before changing a rule, check it against `server/src`, the sources above and `pnpm lint:arch`.
- The baseline stores pnpm store paths with package versions. After upgrading drizzle-orm (or another baselined
  package), regenerate it in the same commit and check that the diff only changes versions.
- When a module is migrated, regenerate the baseline (it must shrink) and remove the module from "Known deviations".
- Run the evals after any change to SKILL.md.
