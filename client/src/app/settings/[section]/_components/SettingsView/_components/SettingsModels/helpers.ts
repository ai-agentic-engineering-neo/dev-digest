import type { FeatureModelChoice, FeatureModelId } from "@/lib/types";
import { BATCH_MODEL_SUFFIX } from "./constants";

type Choices = Partial<Record<FeatureModelId, FeatureModelChoice>>;
type ModelOption = string | { value: string; label: string };

/** A batch model (`…:batch`) cannot serve a synchronous feature; the server rejects and ignores it. */
export function isBatchModelId(model: string): boolean {
  return BATCH_MODEL_SUFFIX.test(model);
}

/** The picker options without batch models. */
export function withoutBatchModels(options: ModelOption[]): ModelOption[] {
  return options.filter((o) => !isBatchModelId(typeof o === "string" ? o : o.value));
}

/** The saved choices without batch entries (a stale one would make the server reject the whole save). */
export function withoutBatchChoices(choices: Choices): Choices {
  return Object.fromEntries(
    Object.entries(choices).filter(([, c]) => c && !isBatchModelId(c.model)),
  ) as Choices;
}
