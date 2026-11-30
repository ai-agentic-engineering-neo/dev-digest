import type { SmartDiffRole } from "@devdigest/shared";

/** Display order of Smart Diff groups — runtime mirror of the server's ROLE_ORDER (shared is type-only in the client). */
export const SMART_DIFF_ROLE_ORDER: readonly SmartDiffRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];
