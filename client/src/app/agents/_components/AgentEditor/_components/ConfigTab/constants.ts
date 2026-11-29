import type { CiFailOn, Provider, ReviewStrategy } from "@devdigest/shared";

/** Selectable providers in the Config tab. */
export const PROVIDER_OPTIONS = ["openai", "anthropic", "openrouter"] as const satisfies readonly Provider[];

/** Selectable review strategies (labels are i18n'd in the component). */
export const STRATEGY_VALUES = ["single-pass", "map-reduce", "auto"] as const satisfies readonly ReviewStrategy[];

/** CI gate policy options — when a CI review blocks/fails (labels i18n'd). */
export const CI_FAIL_ON_VALUES = ["never", "critical", "warning", "any"] as const satisfies readonly CiFailOn[];

/** Output-schema option id (only one supported in MVP; label i18n'd). */
export const OUTPUT_SCHEMA_VALUE = "findings";
