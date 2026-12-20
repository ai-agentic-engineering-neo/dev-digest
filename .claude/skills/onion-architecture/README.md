# Onion Architecture skill

**Version 1.1.3** (2026-12-20)

Keeps backend code in `server/` and `reviewer-core/` in the right ring, with imports pointing inward only. Claude loads it when working on backend modules.

## Files

- `SKILL.md`: rings, where code goes, rules, our design choices, the check. Start here.
- `examples.md`: today's code next to the version we want, per topic.
- `layer-map.md`: each tool with its port and adapter, and the known exceptions with their fixes.
- `README.md`: this file. Sources and changelog.
- `server/dependency-cruiser/layer-rules.cjs`: the import rules behind `pnpm check:layers`, also run in CI (`server-unit.yml`).
- `server/dependency-cruiser/known-layer-violations.json`: violations that were there before the rules. It should only shrink, unless a new rule is added.

## Sources

### Onion Architecture

- [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/), Jeffrey Palermo, 2008. The original idea: coupling points to the center and the database is external.
- [The Onion Architecture: part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/), Jeffrey Palermo, 2008. A controller that depends only on interfaces from the core.
- [The Onion Architecture: part 3](https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/), Jeffrey Palermo, 2008. The four tenets, including "Inner layers define interfaces. Outer layers implement interfaces".
- [Onion Architecture: part 4, after four years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/), Jeffrey Palermo, 2013. It works without a DI library.
- [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/), Herberto Graça, 2017. How it builds on Ports and Adapters. The comments cover where repository interfaces live.
- [Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html), Tomasz Tarczyński, Allegro Tech, 2023. Three rings are enough, transactions belong to the application ring, and when not to use it.
- [Layers, Onions, Ports, Adapters: it's all the same](https://blog.ploeh.dk/2013/12/03/layers-onions-ports-adapters-its-all-the-same/), Mark Seemann, 2013. UI code must not depend on data access code.
- [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html), Robert C. Martin, 2012. Database rows don't cross into inner rings.

### Repositories

- [Repository Pattern](https://www.cosmicpython.com/book/chapter_02_repository), Cosmic Python. "if it's hard to fake, the abstraction is probably too complicated". Also: a simple CRUD app doesn't need it.
- [Designing the infrastructure persistence layer](https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/infrastructure-persistence-layer-design), Microsoft Learn. One repository for data that changes together, not one per table.

### Node.js and TypeScript

- [Implementing SOLID and the onion architecture in Node.js with TypeScript and InversifyJS](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad), Remo H. Jansen, 2018. Repositories translate stored data into domain types. We don't use InversifyJS.
- [Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/), Khalil Stemmler, 2019. Ports and adapters, wired by hand in one place.

### Drizzle and transactions

- [Atomic Repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript), Lazar Nikolov, Sentry, 2024. Hides Drizzle transactions behind an interface. Its examples use SQLite.
- [Drizzle: Transactions](https://orm.drizzle.team/docs/transactions). The API, and nested transactions as savepoints.
- [Drizzle: Goodies](https://orm.drizzle.team/docs/goodies). `$inferSelect` row types.

### Fastify

- [Decorators](https://fastify.dev/docs/latest/Reference/Decorators/). How `app.container` is shared.
- [Plugins guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/). How modules are encapsulated.
- [Testing](https://fastify.dev/docs/latest/Guides/Testing/). Route tests with `inject`.

### Zod

- [Validation at the Boundary](https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation). Parse shape at the edge, keep business rules inside.

### dependency-cruiser

The docs describe v18. We run v17, which creates the known list with `depcruise-baseline`.

- [Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md). `forbidden` rules and `$1` groups.
- [Options reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md). `tsPreCompilationDeps`, which makes `import type` visible.
- [Command line](https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md). `--ignore-known` and baselines.
- [Avoid Cross Module Dependencies with Dependency Cruiser](https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b), Jakub Andrzejewski. The `no-circular` rule.

### Similar skill

- [onion-architecture in ai-agentic-engineering-neo/dev-digest](https://github.com/ai-agentic-engineering-neo/dev-digest/tree/lesson-2-lab/skills/.claude/skills/onion-architecture). We took the steps for a new external service, naming ports by need, the tools table and explained exceptions. Ours differs: new violations fail instead of warn, and services don't take `Container`.

### Writing skills

- [Claude Code skills](https://code.claude.com/docs/en/skills). A skill guides but can't block, which is why the check exists.
- [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices). Size, structure, and testing with and without the skill.

## Changelog

Change the version here and in the `SKILL.md` frontmatter together:

- **Major:** code that followed the skill no longer does.
- **Minor:** a new rule, section or example.
- **Patch:** wording, links, and rules that get easier to follow.

### 1.1.3 (2026-12-20)

- Linked the backend refactoring backlog.

### 1.1.2 (2026-12-20)

- Examples follow our code style: braces in every `if`, and an explicit `return`.

### 1.1.1 (2026-12-20)

- Callers of `jobs.enqueue` no longer need to catch `done`: the job runner handles and logs failures.

### 1.1.0 (2026-12-20)

- Added steps for a new external service, and naming ports by need.
- Added `layer-map.md`: tools, ports and adapters, and the known exceptions with their fixes.
- Added the `no-circular` rule, with today's 5 cycles in the known list, and `@vscode/ripgrep` to the SDK list.
- Added a "Must not import" column, and the rule of one repository for data that changes together. The transaction examples now follow it.

### 1.0.0 (2026-12-20)

- First version: skill, examples, import rules and CI step.
