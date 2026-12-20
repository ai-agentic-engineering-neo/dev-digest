"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SearchableSelect, Icon, ErrorState, Skeleton } from "@devdigest/ui";
import { useSettings, useUpdateSettings } from "../../../../../../../lib/hooks";
import { useProviderModels } from "../../../../../../../lib/hooks/agents";
import { toModelOptions } from "../../../../../../../lib/model-label";
import { FEATURE_MODELS } from "@devdigest/shared";
import type { FeatureModelChoice, FeatureModelId } from "../../../../../../../lib/types";
import { SectionTitle } from "../SectionTitle";
import { withoutBatchChoices, withoutBatchModels } from "./helpers";
import { s } from "./styles";

/**
 * Settings → Feature Models. One picker per system LLM feature; the model list +
 * prices come LIVE from OpenRouter (useProviderModels), and the choice persists
 * to `settings.feature_models`. Each feature falls back to its registry default
 * when unset.
 */
export function SettingsModels() {
  const t = useTranslations("settings");
  const { data: settings, isLoading: settingsLoading, isError: settingsError, refetch } = useSettings();
  const update = useUpdateSettings();
  const { data: models } = useProviderModels("openrouter");

  // A saved batch model is ignored by the server, so it counts as "not chosen" here.
  const chosen = withoutBatchChoices((settings?.feature_models ?? {}) as Partial<Record<FeatureModelId, FeatureModelChoice>>);
  const baseOptions = withoutBatchModels(toModelOptions(models));
  const noModels = models !== undefined && models.length === 0;

  const setModel = (id: FeatureModelId, model: string) =>
    update.mutate({
      feature_models: { ...chosen, [id]: { provider: "openrouter", model } },
    });

  return (
    <div style={s.wrap}>
      <SectionTitle title={t("models.title")} body={t("models.body")} />

      {/* A change writes the whole feature_models map, so the pickers appear only
          once the current choices have loaded. */}
      {settingsLoading && (
        <div style={s.loading}>
          {FEATURE_MODELS.map((f) => (
            <Skeleton key={f.id} height={56} />
          ))}
        </div>
      )}
      {settingsError && !settings && (
        <ErrorState title={t("models.loadErrorTitle")} body={t("models.loadErrorBody")} onRetry={() => refetch()} />
      )}

      {settings && FEATURE_MODELS.map((f) => {
        const current = chosen[f.id]?.model ?? f.defaultModel;
        const isDefault = !chosen[f.id];
        // Ensure the current value is selectable even if it isn't in the live
        // OpenRouter list (e.g. an OpenAI registry default, or an empty list).
        const options = baseOptions.some((o) => (typeof o === "string" ? o : o.value) === current)
          ? baseOptions
          : [current, ...baseOptions];
        return (
          <div key={f.id} style={s.row}>
            <FormField
              label={
                <>
                  {f.label}
                  {isDefault && <span style={s.defaultTag}>{t("models.usingDefault")}</span>}
                </>
              }
              hint={f.description}
            >
              <SearchableSelect
                value={current}
                onChange={(m) => setModel(f.id, m)}
                options={options}
                placeholder={t("models.search")}
              />
            </FormField>
          </div>
        );
      })}

      <div style={s.note}>
        <Icon.Info size={15} style={s.noteIcon} />
        <span>{noModels ? t("models.noKeyNote") : t("models.liveNote")}</span>
      </div>
    </div>
  );
}
