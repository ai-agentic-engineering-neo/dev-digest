# References

All of these were read on 2026-11-25. Each entry gives the takeaway this skill uses.

## Onion and related architectures

- [Jeffrey Palermo, The Onion Architecture, part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/):
  code may depend on more central layers only; "The database is not the center. It is external."
  Aimed at long-lived apps with complex behaviour, not small websites.
- [Palermo, part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/): the UI depends on core
  interfaces (repository, session, clock); concrete classes are injected through constructors.
- [Palermo, part 3](https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/): the four tenets; any
  outer layer may call any inner layer; infrastructure is "commodity" code.
- [Palermo, part 4: After Four Years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/):
  the tenets are unchanged; "works just fine without" an IoC container, which justifies our hand-written `Container`.
- [Herberto Graça, Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/): outer depends
  on inner; repository-interface placement (domain vs application) is a team choice.
- [Allegro Tech, Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html): a "simplified"
  three-layer onion; the application layer owns transactions through an interface; enforce boundaries with tooling, not review.
  It also lists the costs: learning curve and complexity.
- [NDepend, Onion Architecture: Going Beyond Layers](https://blog.ndepend.com/onion-architecture-layers/): keep
  the ORM out of the domain; repositories translate DB errors into domain errors; skip onion when "your domain
  layer would be empty".
- [Robert C. Martin, The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html):
  the Dependency Rule; outer data formats must not be used by inner circles; simple data structures cross boundaries.
- [Alistair Cockburn, Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/): ports are
  "purposeful conversations", named by purpose rather than technology; primary (driving) and secondary (driven) adapters.
- [Mark Seemann, Functional architecture is Ports and Adapters](https://blog.ploeh.dk/2016/03/18/functional-architecture-is-ports-and-adapters/):
  a pure core with I/O at the edges; pass data into the core instead of injecting effectful functions.
- [Alexis King, Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/):
  parse once at the boundary into a stronger type; avoid "shotgun parsing".

## TypeScript, Node and Fastify

- [Sairyss, Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon): thin controllers, no HTTP
  errors in the core, dependency-cruiser for boundaries. It says a lot of its own advice is overkill for small apps
  ("it's totally fine to depend on a concrete implementation").
- [marcoturi/fastify-boilerplate](https://raw.githubusercontent.com/marcoturi/fastify-boilerplate/main/README.md):
  a Fastify 5 clean-architecture layout; "Fastify concerns stay in routes"; "simple CRUD operations can go
  straight from handler to repository"; dependency-cruiser in pre-commit and CI.
- [Remo Jansen, Implementing the Onion Architecture in Node.js with TypeScript](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad):
  repository interface in the domain, data mapper in infrastructure. See also the comment from Jimmy Bogard about
  removing the style after six months, a warning against over-layering.
- [Fastify, Encapsulation](https://fastify.dev/docs/latest/Reference/Encapsulation/): plugin contexts scope
  decorators and hooks, which is why Fastify types stay in route and plugin files.

## Drizzle and transactions

- [Drizzle, Transactions](https://orm.drizzle.team/docs/transactions): `db.transaction(cb, config)`, `tx.rollback()`
  throws, nested `tx.transaction` creates savepoints, `isolationLevel` / `accessMode` options.
- [Sentry, Atomic repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript):
  open the transaction above the repositories and pass `tx` down; repositories use `tx ?? db`.
- [Clean Architecture and the Unit of Work pattern in Node.js](https://dev.to/schead/using-clean-architecture-and-the-unit-of-work-pattern-on-a-nodejs-application-3pc9):
  the Unit of Work shape, for later, if multi-repository atomic writes become common.

## Enforcement

- [dependency-cruiser, rules reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md):
  `forbidden` rules, `path`/`pathNot` regexes, `$1` group matching, `dependencyTypes`.
- [dependency-cruiser, CLI](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/cli.md):
  `--ignore-known`, baselines, `err` / `err-long` output (it documents v18; we run v17.4.3).
- [Atomic Object, Restrict imports with dependency-cruiser](https://spin.atomicobject.com/dependency-cruiser-imports/):
  forbid lists vs allow lists.
- [fresh-onion](https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi):
  per-layer allow lists. An alternative we did not adopt (unverified package; dependency-cruiser is already installed).
