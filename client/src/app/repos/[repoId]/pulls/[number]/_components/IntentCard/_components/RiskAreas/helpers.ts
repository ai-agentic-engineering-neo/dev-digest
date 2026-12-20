import type { IntentRiskKind } from "@devdigest/shared";

/** Message key (under `intent`) of a risk-area kind. */
export function riskKindKey(kind: IntentRiskKind): `riskKind.${IntentRiskKind}` {
  return `riskKind.${kind}`;
}

/** Message key and the paths value for a chip's tooltip; no paths means the kind alone, with no dangling separator. */
export function riskChipTitle(paths: readonly string[]): {
  key: "card.riskChipTitle" | "card.riskChipTitleNoPaths";
  paths: string;
} {
  return paths.length > 0
    ? { key: "card.riskChipTitle", paths: paths.join(", ") }
    : { key: "card.riskChipTitleNoPaths", paths: "" };
}
