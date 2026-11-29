# Onion Architecture skill

**Version:** 1.1.0 (2026-11-29) · **Scope:** `server/` (`@devdigest/api`) + `reviewer-core/` · **Entry point:** [SKILL.md](SKILL.md) · **ADR:** [server/docs/adr/0001-onion-architecture.md](../../../server/docs/adr/0001-onion-architecture.md)

## Motivation

The backend already had most of the onion's pieces:

- Ports for every external system in `@devdigest/shared/adapters.ts`, implemented in `src/adapters/*`, with fakes in `mocks.ts`.
- A composition root (`platform/container.ts`) with `ContainerOverrides` for tests.
- `routes → service → repository` plus `helpers`/`constants` in `repos`, `agents` and `reviews`.
- A pure engine (`reviewer-core`) whose only side effect is an injected `LLMProvider`.

Nothing enforced it, though, and on 2026-11-29 dependency-cruiser found **19 inward-rule violations**:

| Drift | Evidence |
|---|---|
| SQL in route handlers | `pulls`, `polling`, `settings`, `workspace` routes import `drizzle-orm` + `db/schema` |
| Row types in the core | `reviews/service.ts`, `run-executor.ts` import `db/rows`; `agents`/`reviews` helpers import row types from their repository |
| Domain helper knows a table | `repos/helpers.ts` → `db/schema` |
| Cross-module reach | `repos/service.ts` → `repo-intel/constants.ts` |
| No transactions at all | `grep db.transaction` → 0, while several workflows write 2+ tables |

This skill names the rings, gives every rule an ID, and backs the critical ones with a CI check. It deliberately leaves out tool-level API details, which other skills cover:

| Already covered by | Topic |
|---|---|
| `fastify-best-practices` | routes, hooks, plugins, validation API |
| `drizzle-orm-patterns` | schema, query, relation and migration syntax |
| `postgresql-table-design` | types, indexes, constraints |
| `zod` | schemas |
| `frontend-ui-architecture` | the web client |

## Decisions (2026-11-29)

| Question | Decision | Why |
|---|---|---|
| Scope | `server/` + `reviewer-core/` | reviewer-core is the innermost ring; it must stay server-free |
| Module layout | **Flat files by role** (`routes`, `service`, `repository`, `helpers`, `constants`, `types`, optional `ports.ts`), not `domain/ application/ infrastructure/` folders | The role already names the ring; less churn; matches the client skill's colocation |
| Repository ports | **Concrete repository classes stay.** Add a `ports.ts` interface only where a hermetic unit test needs a fake store | Avoids interface-per-class ceremony; DB code is covered by `*.it.test.ts` on real Postgres |
| DI | Constructor injection for new services; existing `new XService(container)` is migrated when touched | No DI framework (Inversify etc.): the container is enough |
| Transactions | Opened by the use case, repositories accept `DbOrTx` | Atomic multi-writes without leaking Drizzle into services |
| Enforcement | `dependency-cruiser` in CI (`server-unit.yml` → `architecture`), legacy as a **baseline** with a ratchet, plus a PostToolUse hook | Already a dependency; new violations fail, the baseline can only shrink, agents get feedback on each edit |
| Reference module | `modules/pulls` (folded `polling` into it) + a generator that emits the same shape | Agents copy real code better than they follow prose |
| Transactions API | `UnitOfWork` port with an opaque `TxHandle`; Drizzle in `db/tx.ts` | Services stay Drizzle-free; repositories turn the handle into an executor |
| Architecture Reviewer agent | Seeded **disabled** | Enabling it adds one model call per review; it's opt-in per workspace |
| Legacy | Touch-it-fix-it, ordered in [references/migration.md](references/migration.md) | No big-bang refactor |

## Files

```
onion-architecture/
  SKILL.md                       rings, decision table, rules (IDs + severity), workflow, checklist
  references/layers.md           each ring with good/bad examples from this repo
  references/fastify.md          driving adapter: thin routes, encapsulation, decorators, errors, jobs/SSE
  references/drizzle.md          driven adapter: repositories, DbOrTx, transactions, row types
  references/ports-adapters.md   adding a port + adapter + fake
  references/testing.md          test kind per ring
  references/enforcement.md      dependency-cruiser rules, baseline, CI, gotchas
  references/migration.md        the 19 legacy violations and fix order
  scripts/new-module.mjs         scaffold a module in the reference shape (+ container getter, registry entry, service test)
  evals/triggers.json            should/shouldn't-trigger queries
  README.md                      this file
```

Elsewhere in the repo:

| Path | What |
|---|---|
| `server/src/modules/pulls/` | reference module |
| `server/src/platform/unit-of-work.ts`, `server/src/db/tx.ts` | transaction port + Drizzle implementation |
| `server/.dependency-cruiser.cjs`, `server/.dependency-cruiser-known-violations.json` | rules + baseline |
| `server/scripts/check-arch-baseline.mjs` | baseline ratchet |
| `.claude/hooks/onion-check.sh`, `.claude/settings.json` | per-edit check |
| `docs/agent-prompts/architecture-reviewer.md` | built-in Architecture Reviewer prompt (seeded via `server/src/db/seed-prompts.ts`) |


## Sources

**Primary sources**
- Jeffrey Palermo, [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) · [part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/) · [Part 4: After Four Years](https://jeffreypalermo.com/tag/onion-architecture)
- Robert C. Martin, [The Clean Architecture (2012)](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- Alistair Cockburn, [Hexagonal Architecture (Ports & Adapters)](https://alistaircockburn.com/Articles/Hexagonal-Architecture)
- Herberto Graça, [DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/) · [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/)

**Practice and walkthroughs**
- Allegro Tech, [Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html)
- NDepend, [Onion Architecture layers](https://blog.ndepend.com/onion-architecture-layers/)
- [Basic Rules for effective Onion Architecture](https://medium.com/layhill-l-tech/basic-rules-for-effective-onion-architecture-a32af1f3b469)
- [Software Architecture: About Dependencies](https://medium.com/grandcentrix/software-architecture-about-dependencies-4b7258323dac)
- Milan Jovanović, [Dependency Rule in Clean Architecture](https://milanjovanovic.tech/blog/dependency-rule-clean-architecture)
- Khalil Stemmler, [The Dependency Rule](https://khalilstemmler.com/wiki/dependency-rule) · [Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/)

**Node.js and TypeScript**
- Remo Jansen, [Onion architecture in Node.js with TypeScript and InversifyJS](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad) · [Enforce Clean Architecture with fresh-onion](https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi)
- [Domain-Driven Hexagon](https://dev.to/ogoodness/code-design-domain-driven-hexagon-33c7)
- [marcoturi/fastify-boilerplate](https://awesome.ecosyste.ms/projects/github.com%2Fmarcoturi%2Ffastify-boilerplate) (Fastify 5, Clean, CQRS, Hexagonal) · [guilhermegarcia86/hexagonal-example](https://awesome.ecosyste.ms/projects/github.com%2Fguilhermegarcia86%2Fhexagonal-example)

**Fastify**
- [Plugins Guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) · [Decorators](https://fastify.dev/docs/latest/Reference/Decorators/)
- NearForm, [Complete Guide to the Fastify Plugin System](https://nearform.com/blog/complete-guide-fastify-plugin-system)
- Eomm, [Fastify encapsulation](https://www.github.com/Eomm/blog-posts/blob/master/posts/bonus-fastify-encapsulation.md)
- Snyk, [Fastify plugins (plugins as lightweight DI)](https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/)

**Drizzle, repositories, transactions**
- Drizzle, [Transactions](https://orm.drizzle.team/docs/transactions)
- Sentry, [Atomic repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript)
- [Transactions with DDD and Repository pattern in TypeScript, part 2](https://medium.com/@joaojbs199/transactions-with-ddd-and-repository-pattern-in-typescript-a-guide-to-good-implementation-part-2-da0af3e10901)
- [Repository pattern with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae)
- nest-drizzle-native, [production patterns](https://nest-native.github.io/nest-drizzle-native/docs/production-patterns)

**Architecture checks**
- dependency-cruiser, [Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) · [Rules tutorial](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-tutorial.md)
- [Validate dependencies according to Clean Architecture](https://medium.com/better-programming/validate-dependencies-according-to-clean-architecture-743077ea084c)
- Atomic Object, [Restrict imports with dependency-cruiser](https://spin.atomicobject.com/dependency-cruiser-imports/)
- [ArchUnitTS](https://github.com/LukasNiessen/ArchUnitTS)

## Changelog

- **1.1.0 (2026-11-29):** real `UnitOfWork` (`container.uow`) applied to agents (fixes a lost-skills bug on a failed `setSkills`); `pulls` refactored as the reference module, `polling` folded in; `scripts/new-module.mjs`; baseline ratchet in CI; PostToolUse hook; rationalizations table; opt-in Architecture Reviewer agent. Baseline 19 → 15.
- **1.0.0 (2026-11-29):** first version. 8 rule families (L, D, A, P, F, R, B, C, T), dependency-cruiser guard with a 19-entry baseline, CI job `architecture`.
