# References

Sources behind the `onion-architecture` skill.

## Onion Architecture and related
- Jeffrey Palermo, [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) · [part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/) · [part 4 — After Four Years](https://jeffreypalermo.com/tag/onion-architecture)
- Herberto Graça, [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/)
- Allegro Tech, [Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html)
- NDepend, [Onion Architecture layers](https://blog.ndepend.com/onion-architecture-layers/)
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)
- [Hexagonal architecture (ports & adapters)](https://en.wikipedia.org/wiki/Hexagonal_architecture_(software))

## Node.js / TypeScript
- Khalil Stemmler, [Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/)
- Remo H. Jansen, [Implementing the Onion Architecture in Node.js with TypeScript](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad)
- [Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon) (TS, mappers, repositories, errors)
- [melzar/onion-architecture-boilerplate](https://awesome.ecosyste.ms/projects/github.com%2Fmelzar%2Fonion-architecture-boilerplate)

## Fastify
- [Encapsulation](https://fastify.dev/docs/latest/Reference/Encapsulation/) · [Decorators](https://github.com/fastify/fastify/blob/main/docs/Reference/Decorators.md) · [Plugins Guide](https://app.unpkg.com/fastify@5.10.0/files/docs/Guides/Plugins-Guide.md)
- [marcoturi/fastify-boilerplate](https://raw.githubusercontent.com/marcoturi/fastify-boilerplate/main/README.md) (Fastify 5 + clean architecture, repository ports)
- [Building a modular monolith with Fastify](https://gitnation.com/contents/building-a-modular-monolith-with-fastify)

## Drizzle / Repository
- Martin Fowler, [Repository](https://martinfowler.com/eaaCatalog/repository.html)
- Drizzle, [Type API (`$inferSelect` / `$inferInsert`)](https://orm.drizzle.team/docs/goodies) · [Transactions](https://orm.drizzle.team/docs/transactions)
- [ADR: Repository pattern over direct Drizzle calls](https://spencerjireh.github.io/folionaut/decisions/004-repository-pattern)
- [Cosmic Python, ch. 2 — Repository](https://github.com/cosmicpython/book/blob/667b2fd80e09251871dc4e20e645eae3ecb42442/chapter_02_repository.asciidoc)

## Zod / boundaries
- Alexis King, [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)
- [Parse, don't validate in TypeScript](https://dev.to/paradane/parse-dont-validate-in-typescript-a-practical-tutorial-1ahc)
- [Validation at the Boundary](https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation)

## Architecture checks
- [dependency-cruiser rules reference](https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md)
- [Validate dependencies according to Clean Architecture](https://medium.com/better-programming/validate-dependencies-according-to-clean-architecture-743077ea084c)
- [Avoid cross-module dependencies with dependency-cruiser](https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b)
- [fresh-onion](https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi)
