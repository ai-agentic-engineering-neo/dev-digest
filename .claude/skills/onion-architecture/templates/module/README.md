# Module template

Skeleton for `server/src/modules/<name>/`. Files end in `.ts.tpl` so nothing here is compiled.
Assumes `src/kernel/` (errors, ids, ports) and `src/composition.ts` exist (migration step 0).

1. Copy: `cp -r .claude/skills/onion-architecture/templates/module server/src/modules/<name>`,
   then rename every `*.ts.tpl` to `*.ts` and delete this README.
2. Replace `Widget` / `widget` / `widgets` with your entity (PascalCase / camelCase / table name).
3. Delete `domain/` if the module has no domain rules (no empty rings). Keep `application/`, `http/`, `index.ts`.
4. Wire `createWidgetsModule(...)` in `src/composition.ts`: pass adapters from the container and other
   modules' facades, call `registerJobs` once, add it to `app.modules`. Never in `platform/container.ts`.
5. New error code? Add it to `ErrorCode` in `src/kernel/errors.ts` and to `src/http/error-status.ts`.
6. Tests: `test/<name>-<rule>.test.ts` (domain), `test/<name>-<use-case>.test.ts` (fakes),
   `test/<name>-repository.it.test.ts` (Postgres).
7. Run `.claude/skills/onion-architecture/scripts/check-layers.mjs`.

| File | Ring |
|---|---|
| `domain/widget.ts.tpl` | domain: module id brand, entity, pure rule throwing a kernel error |
| `application/ports.ts.tpl` | application: repository port + module `UnitOfWork` (kernel generic) |
| `application/rename-widget.ts.tpl` | application: one use case, narrow deps |
| `infrastructure/widget.mapper.ts.tpl` | infrastructure: row ⇄ domain |
| `infrastructure/drizzle-widget.repository.ts.tpl` | infrastructure: port implementation + UnitOfWork |
| `http/schemas.ts.tpl` | http: zod params/body/response |
| `http/widget.dto.ts.tpl` | http: domain → DTO |
| `http/routes.ts.tpl` | http: thin encapsulated Fastify plugin |
| `index.ts.tpl` | module composition root: `{ routes, facade, registerJobs }` |
