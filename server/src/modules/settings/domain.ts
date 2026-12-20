import type { FeatureModelChoice } from '@devdigest/shared';

/** Batch model ids (`…:batch`) go through a batch adapter, not chat/completions. */
const BATCH_MODEL_SUFFIX = /:batch$/;

/** Whether `model` is a batch model id, which a synchronous feature cannot call. */
export function isBatchModelId(model: string): boolean {
  return BATCH_MODEL_SUFFIX.test(model);
}

/** The first feature in `featureModels` whose chosen model is a batch id, if any. */
export function findBatchFeatureModel(
  featureModels: Record<string, FeatureModelChoice> | undefined,
): { feature: string; model: string } | undefined {
  for (const [feature, choice] of Object.entries(featureModels ?? {})) {
    if (isBatchModelId(choice.model)) return { feature, model: choice.model };
  }
  return undefined;
}
