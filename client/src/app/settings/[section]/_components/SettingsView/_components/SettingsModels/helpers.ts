import type { FeatureModelId, ModelInfo } from "@devdigest/shared";

/**
 * Features whose call needs strict structured outputs (json_schema). Their picker hides
 * models that OpenRouter reports as not supporting it; unknown support stays listed.
 */
const STRUCTURED_OUTPUT_FEATURES: ReadonlySet<FeatureModelId> = new Set<FeatureModelId>(["review_intent"]);

/** The models a feature's picker may offer. Other features see the full list. */
export function modelsForFeature<M extends Pick<ModelInfo, "structured_output">>(
  models: M[] | undefined,
  featureId: FeatureModelId,
): M[] | undefined {
  if (!models || !STRUCTURED_OUTPUT_FEATURES.has(featureId)) return models;
  return models.filter((m) => m.structured_output !== false);
}
