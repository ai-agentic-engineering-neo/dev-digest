/* Skill field limits. The contract exports them as runtime values, but client code may
   only `import type` from @devdigest/shared (runtime imports break `next dev`). The
   `typeof` annotations make typecheck fail if these drift from the contract. */
import type {
  SKILL_BODY_MAX as CONTRACT_BODY_MAX,
  SKILL_DESCRIPTION_MAX as CONTRACT_DESCRIPTION_MAX,
  SKILL_NAME_MAX as CONTRACT_NAME_MAX,
} from "@devdigest/shared";

export const SKILL_NAME_MAX: typeof CONTRACT_NAME_MAX = 80;
export const SKILL_DESCRIPTION_MAX: typeof CONTRACT_DESCRIPTION_MAX = 500;
export const SKILL_BODY_MAX: typeof CONTRACT_BODY_MAX = 64_000;
