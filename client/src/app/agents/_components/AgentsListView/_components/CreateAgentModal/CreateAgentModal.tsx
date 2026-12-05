"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Button,
  Modal,
  FormField,
  TextInput,
  SelectInput,
  SearchableSelect,
  Textarea,
} from "@devdigest/ui";
import type { Provider } from "@devdigest/shared";
import { useCreateAgent, useProviderModels } from "../../../../../../lib/hooks/agents";
import { toModelOptions } from "../../../../../../lib/model-label";
import { DEFAULT_MODEL, DEFAULT_PROVIDER, MODAL_WIDTH, PROVIDER_OPTIONS } from "./constants";
import { s } from "./styles";

/** Create-agent modal — name/description/provider/model/system-prompt.
 *  The Model field is a SearchableSelect driven by useProviderModels (same
 *  pattern as the Agent Editor's ConfigTab), not a free-text input — typing a
 *  model id that doesn't exist for the selected provider is how
 *  `claude-sonnet-5-5`-style ghosts get saved and then explode at review time
 *  with a confusing API error. */
export function CreateAgentModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations("agents");
  const router = useRouter();
  const create = useCreateAgent();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [provider, setProvider] = React.useState<Provider>(DEFAULT_PROVIDER);
  const [model, setModel] = React.useState(DEFAULT_MODEL);
  const [systemPrompt, setSystemPrompt] = React.useState(t("create.defaultSystemPrompt"));

  // Dynamic models for the selected provider — same hook ConfigTab uses so
  // both pickers show the same list, prices, and context-window labels.
  const { data: models } = useProviderModels(provider);
  const modelOptions = toModelOptions(models);
  // Keep the currently-selected model selectable even when the provider's
  // live list hasn't loaded yet (e.g. default seed value before fetch).
  const hasModel = modelOptions.some((o) => (typeof o === "string" ? o : o.value) === model);
  if (model && !hasModel) modelOptions.unshift(model);
  // Empty list AFTER load = provider key missing / listModels failed. Guide
  // the user instead of silently showing a one-item (stale) dropdown.
  const noModels = models !== undefined && models.length === 0;

  const submit = async () => {
    const agent = await create.mutateAsync({
      name: name.trim() || t("create.defaultName"),
      description,
      provider,
      model,
      system_prompt: systemPrompt,
    });
    onClose();
    router.push(`/agents/${agent.id}?tab=config`);
  };

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("create.title")}
      subtitle={t("create.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("create.cancel")}
          </Button>
          <Button kind="primary" icon="Plus" onClick={submit} disabled={create.isPending}>
            {create.isPending ? t("create.creating") : t("create.create")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <FormField label={t("create.fields.name")} required>
          <TextInput value={name} onChange={setName} placeholder={t("create.fields.namePlaceholder")} />
        </FormField>
        <FormField label={t("create.fields.description")}>
          <TextInput
            value={description}
            onChange={setDescription}
            placeholder={t("create.fields.descriptionPlaceholder")}
          />
        </FormField>
        <FormField label={t("create.fields.provider")}>
          <SelectInput
            value={provider}
            onChange={(v) => setProvider(v as Provider)}
            options={[...PROVIDER_OPTIONS]}
          />
        </FormField>
        <FormField
          label={t("create.fields.model")}
          hint={noModels ? t("config.modelEmptyHint", { provider }) : t("config.modelHint")}
        >
          <SearchableSelect
            value={model}
            onChange={setModel}
            options={modelOptions}
            placeholder={t("config.modelSearch")}
          />
        </FormField>
        <FormField label={t("create.fields.systemPrompt")}>
          <Textarea value={systemPrompt} onChange={setSystemPrompt} rows={6} mono />
        </FormField>
      </div>
    </Modal>
  );
}
