# Full-stack feature checklist (server + client)

Use this when a feature touches both sides (the next ones, such as Skills, Memory and Eval, all do). It links this skill with `onion-architecture` (backend), so the contract, the server module and the screen are built in one consistent order. Each step names the rule that governs it.

## 0. Spec first
- [ ] Find or write `server/specs/M<N>-<feature>.md` and `client/specs/M<N>-<feature>.md` (template: `server/specs/README.md`). Write down the API shape and the screens.

## 1. Contract: `@devdigest/shared`, the innermost ring
- [ ] Add or extend the Zod schemas + types in `server/src/vendor/shared/contracts/<area>.ts` (OA-D2).
- [ ] Copy the **same** change into `client/src/vendor/shared/` (FUA-C5). Verify with `diff -r server/src/vendor/shared client/src/vendor/shared`, which must not add any new difference.
- [ ] `reviewer-core` reads the server copy: run `npm run typecheck` in `reviewer-core/` if the change touches review types.

## 2. Server module (onion-architecture)
- [ ] `server/src/modules/<feature>/` holds `routes.ts` (transport only, OA-F1), `service.ts` (use cases + transaction boundary, OA-A1/A3), `repository.ts` (Drizzle only here, OA-R1), and `helpers.ts`/`constants.ts` (pure domain, OA-L2).
- [ ] Register it in `src/modules/index.ts` (OA-F2). Schema change → `pnpm db:generate`, and say in the PR that `pnpm db:migrate` is needed, because migrations don't run on boot.
- [ ] Tests: domain unit tests, service tests with `mocks.ts`, and `*.it.test.ts` for SQL (OA-T1). Run `pnpm exec depcruise …` green (OA-T2).

## 3. Client data layer
- [ ] `client/src/lib/hooks/<feature>.ts` gets the `<feature>Keys` factory, the queries and the mutations, with invalidation inside the mutations (FUA-D1–D3). Start from `templates/data-hooks/__domain__.ts`.
- [ ] Types come only from `@devdigest/shared` (FUA-C5).

## 4. Screen
- [ ] `src/app/<route>/page.tsx` stays thin: a Server Component with `await params` (FUA-P1, N1). Start from `templates/route/`.
- [ ] `_components/<Feature>View/` owns the hooks, URL state and loading/error/empty states.
- [ ] Child components live in `_components/<Name>/` (FUA-P2, P4). Domain rules go in `helpers.ts`, thresholds in `constants.ts` (FUA-C1, C2).
- [ ] Anything reused by a second route is promoted to `src/components/<kebab-name>/` (FUA-P3).
- [ ] Style with Tailwind token classes only (FUA-S1, S2).
- [ ] Navigation: if it's a top-level screen, add it to `src/vendor/ui/nav.ts` / app-shell and to the README route map.

## 5. Copy
- [ ] `client/messages/en/<feature>.json` is a new namespace; shared words go in `common.json` (FUA-S3).
- [ ] Component tests pass every namespace the tree reads.

## 6. Verify
- [ ] `client/`: `pnpm typecheck && pnpm test && pnpm arch`
- [ ] `server/`: typecheck, unit, integration, depcruise
- [ ] Main journey changed or added → new `e2e/flows/NN-<name>.flow.json` on seeded data, plus a row in the e2e README coverage table. Run it with `./scripts/e2e.sh`.

## 7. Document
- [ ] Update the client README route map (route → API it uses) and the server README API map.
- [ ] Record a non-obvious decision as an ADR in `<module>/docs/adr/`. Record a gotcha through the `engineering-insights` skill.
