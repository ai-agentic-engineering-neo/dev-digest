import React from "react";
import { useTranslations } from "next-intl";
import type { Agent } from "@devdigest/shared";
import { useUpdateAgent, useProviderModels } from "@/lib/hooks/agents";
import { useSkillTokens } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { toModelOptions } from "@/lib/model-label";
import { dropSubmitted, noModels, toFields, withCurrentModel, type AgentFields } from "../helpers";

/** State and data of the Config form: the draft, saving it, the model list and the prompt's tokens. */
export function useAgentConfigForm(agent: Agent) {
  const t = useTranslations("agents");
  const toast = useToast();
  const update = useUpdateAgent();
  // Only the edited fields are kept, so a change saved elsewhere (the list's toggle) still shows here.
  const [draft, setDraft] = React.useState<Partial<AgentFields>>({});
  const form = { ...toFields(agent), ...draft };
  const edit = (change: Partial<AgentFields>) => setDraft((d) => ({ ...d, ...change }));
  const reset = () => setDraft({});
  const tokens = useSkillTokens(form.system_prompt);

  const { data: models } = useProviderModels(form.provider);
  // Show the price (USD per 1M in/out tokens) in the label when the provider
  // exposes it (OpenRouter) so a cheap model is easy to pick; value stays the id.
  const modelOptions = withCurrentModel(toModelOptions(models), form.model);

  const save = () => {
    const submitted = draft;
    update.mutate(
      { id: agent.id, patch: form },
      {
        // Failures are surfaced by the global mutation error toast; confirm the
        // save with a success toast (not just the inline "Saved (vN)" note).
        onSuccess: (data) => {
          setDraft((d) => dropSubmitted(d, submitted));
          toast.success(t("config.savedToast", { version: data.version }));
        },
      },
    );
  };

  return {
    form,
    edit,
    reset,
    save,
    saving: update.isPending,
    /** Version of the last successful save, if any. */
    savedVersion: update.isSuccess ? update.data.version : undefined,
    tokens,
    modelOptions,
    noModels: noModels(models),
  };
}
