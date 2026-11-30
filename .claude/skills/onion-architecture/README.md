# onion-architecture

Skill for **which ring backend code belongs to and what it may import** in DevDigest `server/` (Fastify 5, Drizzle + Postgres, Zod 3, external SDK adapters).

**Version:** 1.0.0 · **Last reviewed:** 2026-11-30 · **Applies to:** new code only

## Scope and non-overlap

| Topic | Owner |
|---|---|
| Rings, dependency direction, ports/adapters, composition root, import enforcement | **this skill** |
| Fastify API, plugins, hooks, schema, errors | `fastify-best-practices` |
| Drizzle queries, schema, migrations | `drizzle-orm-patterns` |
| Postgres schema design | `postgresql-table-design` |
| Zod API | `zod` |
| Security | `security` |
| Client-side layering | `frontend-ui-architecture` |

## Structure

```
onion-architecture/
  SKILL.md                         # rule, where-does-it-go table, hard rules, workflow, checklist
  README.md                        # this file
  examples.md                      # good/bad for new module, route, adapter, tests
  references/
    layers-and-rings.md            # ring mapping, dependency matrix, grandfathered code
    fastify.md                     # presentation + composition root
    drizzle-postgres.md            # repository as persistence adapter
    zod-boundaries.md              # parse once at the edge
    external-sdks.md               # LLM/GitHub/git/rg/ast-grep as adapters
    testing.md                     # tests per ring
    enforcement.md                 # OPTIONAL, not installed: dependency-cruiser draft + baseline
```

## Design decisions

- **Onion-lite, no folder changes.** Keeps `routes.ts → service.ts → repository.ts`; adds `ports.ts` only when needed. Rejected: strict `domain/application/infrastructure` folders per module (churn without proportional benefit at this size).
- **New code only.** `polling`, `pulls`, `settings`, `workspace` (routes with direct Drizzle) and `repo-intel/service.ts` are grandfathered; no refactoring guide in this skill.
- **Documentation-only, no enforcement (decided 2026-11-30).** Rules are applied by the agent and checked in review via the SKILL.md checklist. A dependency-cruiser draft (verified against the current tree, not installed) is kept in [enforcement.md](references/enforcement.md) in case an automated check is wanted later. Rejected for now: installing config + `arch:check` script + baseline in `server/`.
- **Existing DI kept:** `Container` with lazy getters and `overrides`; no `@fastify/awilix`/Inversify.

## Caveats on sources

Palermo's articles and the dependency-cruiser rules reference were read in full or in large part. Other sources were taken from search results (titles/snippets) and are cited as pointers, not verified line by line. No official Fastify or Drizzle guide about onion/hexagonal exists; those references are community material. The original "Parse, don't validate" essay did not appear in search results; thoughtbot and cekrem articles are cited instead. The dependency-cruiser baseline flags (`--ignore-known`) were not verified for the installed version.

## Sources

**Onion Architecture**
1. Jeffrey Palermo, [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) — original definition, dependency rule, "outer layer is reserved for things that change often"
2. Jeffrey Palermo, [part 3](https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/) — four key tenets; comparison with traditional layers
3. Jeffrey Palermo, [part 4: After Four Years](https://jeffreypalermo.com/tag/onion-architecture)
4. Herberto Graça, [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/)
5. The Software Architecture Chronicles, [Onion Architecture](https://medium.com/the-software-architecture-chronicles/onion-architecture-79529d127f85)
6. Allegro Tech, [Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html)
7. NDepend, [Onion Architecture layers](https://blog.ndepend.com/onion-architecture-layers/)
8. Oliver Drotbohm, [Sliced Onion Architecture](https://odrotbohm.github.io/2023/07/sliced-onion-architecture) — vertical slices (relevant to `modules/<name>/`)

**TypeScript / Node.js**
9. Khalil Stemmler, [Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/)
10. Remo H. Jansen, [Onion Architecture in Node.js with TypeScript](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad)
11. Sairyss, [Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon)

**Fastify**
12. marcoturi, [fastify-boilerplate](https://github.com/marcoturi/fastify-boilerplate) — Fastify 5, hexagonal/DDD, dependency-cruiser in CI
13. Snyk, [Fastify plugins for backend Node.js API](https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/)
14. Fastify, [Ecosystem](https://fastify.dev/docs/latest/Guides/Ecosystem.md) (`@fastify/awilix`)

**Drizzle / repositories**
15. Bedstack, [Database & ORM](https://bedstack.js.org/docs/database) — repository is the only layer importing Drizzle
16. [Repository pattern in NestJS with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae)
17. Cosmic Python, [Repository pattern](https://github.com/cosmicpython/book/blob/667b2fd80e09251871dc4e20e645eae3ecb42442/chapter_02_repository.asciidoc)

**Zod / boundaries**
18. thoughtbot, [A Broader Take on Parsing](https://thoughtbot.com/blog/a-broader-take-on-parsing)
19. cekrem, [Parse, don't validate in TypeScript](https://cekrem.github.io/posts/parse-dont-validate-typescript)

**Enforcement**
20. dependency-cruiser, [rules reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md)
21. lastminute.com, [How we enforce architecture boundaries at scale](https://technology.lastminute.com/how-we-enforce-architecture-boundaries-at-scale-on-our-app/)
22. Atomic Object, [Dependency Cruiser: Restrict Imports](https://spin.atomicobject.com/dependency-cruiser-imports/)

## Changelog

- 1.0.0 (2026-11-30) — initial version.
