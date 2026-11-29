"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, TextInput, SelectInput, SearchableSelect, Textarea, Toggle, Button } from "@devdigest/ui";
import type { Agent, CiFailOn, Provider, ReviewStrategy } from "@devdigest/shared";
import { useUpdateAgent, useProviderModels } from "@/lib/hooks/agents";
import { useSkillTokens } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { toModelOptions } from "@/lib/model-label";
import { DeleteAgentBlock } from "./_components/DeleteAgentBlock";
import { CI_FAIL_ON_VALUES, OUTPUT_SCHEMA_VALUE, PROVIDER_OPTIONS, STRATEGY_VALUES } from "./constants";
import { dropSubmitted, toFields, type AgentFields } from "./helpers";
import { s } from "./styles";

/** Config tab — name/description/provider/model/system-prompt + enabled toggle, and delete. */
export function ConfigTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const toast = useToast();
  const update = useUpdateAgent();
  // Only the edited fields are kept, so a change saved elsewhere (the list's toggle) still shows here.
  const [draft, setDraft] = React.useState<Partial<AgentFields>>({});
  const form = { ...toFields(agent), ...draft };
  const edit = (change: Partial<AgentFields>) => setDraft((d) => ({ ...d, ...change }));
  const { provider, model } = form;
  const tokens = useSkillTokens(form.system_prompt);

  const { data: models } = useProviderModels(provider);
  // Show the price (USD per 1M in/out tokens) in the label when the provider
  // exposes it (OpenRouter) so a cheap model is easy to pick; value stays the id.
  const modelOptions = toModelOptions(models);
  const hasModel = modelOptions.some((o) => (typeof o === "string" ? o : o.value) === model);
  if (!hasModel) modelOptions.unshift(model);
  // Empty list after load = provider key missing/invalid (listModels failed) —
  // guide the user instead of showing a silent one-item dropdown.
  const noModels = models !== undefined && models.length === 0;

  // Friendly labels for the strategy select (values come from constants).
  const strategyOptions = STRATEGY_VALUES.map((v) => ({ value: v, label: t(`config.strategyOptions.${v}`) }));
  const ciFailOnOptions = CI_FAIL_ON_VALUES.map((v) => ({ value: v, label: t(`config.ciFailOnOptions.${v}`) }));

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

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("config.title")}</h2>
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle on={form.enabled} onChange={(enabled) => edit({ enabled })} size={16} />
        </label>
      </div>
      <FormField label={t("config.name")} required>
        <TextInput value={form.name} onChange={(name) => edit({ name })} />
      </FormField>
      <FormField label={t("config.description")}>
        <TextInput value={form.description} onChange={(description) => edit({ description })} />
      </FormField>
      <FormField label={t("config.provider")}>
        <SelectInput
          value={provider}
          onChange={(v) => edit({ provider: v as Provider })}
          options={[...PROVIDER_OPTIONS]}
        />
      </FormField>
      <FormField
        label={t("config.model")}
        hint={noModels ? t("config.modelEmptyHint", { provider }) : t("config.modelHint")}
      >
        <SearchableSelect
          value={model}
          onChange={(v) => edit({ model: v })}
          options={modelOptions}
          placeholder={t("config.modelSearch")}
        />
      </FormField>
      <FormField label={t("config.strategy")} hint={t("config.strategyHint")}>
        <SelectInput
          value={form.strategy}
          onChange={(v) => edit({ strategy: v as ReviewStrategy })}
          options={strategyOptions}
        />
      </FormField>
      <FormField label={t("config.ciFailOn")} hint={t("config.ciFailOnHint")}>
        <SelectInput
          value={form.ci_fail_on}
          onChange={(v) => edit({ ci_fail_on: v as CiFailOn })}
          options={ciFailOnOptions}
        />
      </FormField>
      <FormField label={t("config.repoIntel")} hint={t("config.repoIntelHint")}>
        <label style={s.switchRow}>
          <Toggle on={form.repo_intel} onChange={(repo_intel) => edit({ repo_intel })} size={16} />
        </label>
      </FormField>
      <FormField
        label={t("config.systemPrompt")}
        hint={t("config.systemPromptHint")}
        right={
          tokens === undefined ? undefined : (
            <span className="mono tnum" style={s.tokens}>
              {t("config.tokens", { count: tokens })}
            </span>
          )
        }
      >
        <Textarea value={form.system_prompt} onChange={(system_prompt) => edit({ system_prompt })} rows={10} mono />
      </FormField>
      <FormField label={t("config.outputSchema")}>
        <SelectInput value={OUTPUT_SCHEMA_VALUE} options={[OUTPUT_SCHEMA_VALUE]} />
      </FormField>
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={update.isPending}>
          {update.isPending ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={() => setDraft({})}>
          {t("config.cancel")}
        </Button>
        {update.isSuccess && (
          <span style={s.savedNote}>{t("config.saved", { version: update.data?.version })}</span>
        )}
      </div>
      <DeleteAgentBlock agent={agent} />
    </div>
  );
}
