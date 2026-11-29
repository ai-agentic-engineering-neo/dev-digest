/**
 * Client-local copy of the skill field limits.
 *
 * The source of truth is `SKILL_NAME_MAX` / `SKILL_DESCRIPTION_MAX` /
 * `SKILL_BODY_MAX` in `@devdigest/shared` (enforced by the server's Zod schema).
 * The client may import only TYPES from the vendored shared package: a runtime
 * value pulls `vendor/shared/index.ts` into the webpack bundle, whose
 * `./contracts/*.js` re-exports Next can't resolve (see `feature-models.ts`).
 * Keep these in sync with the shared contract.
 */
export const SKILL_NAME_MAX = 80;
export const SKILL_DESCRIPTION_MAX = 500;
export const SKILL_BODY_MAX = 100_000;
