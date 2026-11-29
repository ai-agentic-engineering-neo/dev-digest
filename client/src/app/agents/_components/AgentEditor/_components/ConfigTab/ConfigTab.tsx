"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, TextInput, SelectInput, SearchableSelect, Textarea, Toggle, Button } from "@devdigest/ui";
import type { Agent, CiFailOn, Provider, ReviewStrategy } from "@devdigest/shared";
import { DeleteAgentBlock } from "./_components/DeleteAgentBlock";
import { CI_FAIL_ON_VALUES, OUTPUT_SCHEMA_VALUE, PROVIDER_OPTIONS, STRATEGY_VALUES } from "./constants";
import { useAgentConfigForm } from "./hooks/useAgentConfigForm";
import { s } from "./styles";

/** Config tab — name/description/provider/model/system-prompt + enabled toggle, and delete. */
export function ConfigTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const { form, edit, reset, save, saving, savedVersion, tokens, modelOptions, noModels } = useAgentConfigForm(agent);
  const { provider, model } = form;

  // Friendly labels for the strategy select (values come from constants).
  const strategyOptions = STRATEGY_VALUES.map((v) => ({ value: v, label: t(`config.strategyOptions.${v}`) }));
  const ciFailOnOptions = CI_FAIL_ON_VALUES.map((v) => ({ value: v, label: t(`config.ciFailOnOptions.${v}`) }));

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
          <Toggle
            on={form.repo_intel}
            onChange={(repo_intel) => edit({ repo_intel })}
            size={16}
            label={t("config.repoIntel")}
          />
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
        <SelectInput
          value={OUTPUT_SCHEMA_VALUE}
          options={[{ value: OUTPUT_SCHEMA_VALUE, label: t("config.outputSchemaOption") }]}
        />
      </FormField>
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={saving}>
          {saving ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={reset}>
          {t("config.cancel")}
        </Button>
        {savedVersion !== undefined && (
          <span style={s.savedNote}>{t("config.saved", { version: savedVersion })}</span>
        )}
      </div>
      <DeleteAgentBlock agent={agent} />
    </div>
  );
}
