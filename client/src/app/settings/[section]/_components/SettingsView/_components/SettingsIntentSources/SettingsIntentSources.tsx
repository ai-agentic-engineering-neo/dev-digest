"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, FormField, Icon, TextInput } from "@devdigest/ui";
import { useSettings, useUpdateSettings } from "@/lib/hooks/core";
import { SectionTitle } from "../SectionTitle";
import { normalizeHostPattern, type HostErrorKey } from "./helpers";
import { s } from "./styles";

/**
 * Settings → Intent Sources. Edits `settings.intent_url_allowlist`, the hosts the
 * intent layer may fetch linked context from (repo files and GitHub issues need
 * no entry). Each change PUTs the whole list.
 */
export function SettingsIntentSources() {
  const t = useTranslations("settings");
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState<HostErrorKey | null>(null);

  // Stored rows may predate the field — the server does not apply defaults.
  const hosts: string[] = settings?.intent_url_allowlist ?? [];

  const handleAdd = () => {
    const result = normalizeHostPattern(draft, hosts);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setDraft("");
    update.mutate({ intent_url_allowlist: [...hosts, result.value] });
  };

  const handleRemove = (host: string) =>
    update.mutate({ intent_url_allowlist: hosts.filter((h) => h !== host) });

  return (
    <div style={s.wrap}>
      <SectionTitle title={t("intentSources.title")} body={t("intentSources.body")} />

      <div style={s.note}>
        <span>{t("intentSources.noteNoAllowlist")}</span>
        <span>{t("intentSources.noteHttps")}</span>
        <span>{t("intentSources.noteMatching")}</span>
      </div>

      <FormField label={t("intentSources.addLabel")} hint={t("intentSources.addHint")}>
        <div style={s.addRow}>
          <div style={s.addInput}>
            <TextInput
              value={draft}
              onChange={(v) => {
                setDraft(v);
                setError(null);
              }}
              mono
              placeholder={t("intentSources.placeholder")}
              aria-label={t("intentSources.addLabel")}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAdd();
              }}
            />
          </div>
          <Button kind="secondary" size="md" onClick={handleAdd} disabled={update.isPending}>
            {t("intentSources.add")}
          </Button>
        </div>
        {error && (
          <div role="alert" style={s.error}>
            {t(`intentSources.errors.${error}`)}
          </div>
        )}
      </FormField>

      {hosts.length === 0 ? (
        <EmptyState
          icon="Settings"
          title={t("intentSources.emptyTitle")}
          body={t("intentSources.emptyBody")}
        />
      ) : (
        <div style={s.list}>
          {hosts.map((host) => (
            <div key={host} style={s.item}>
              <span>{host}</span>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => handleRemove(host)}
                disabled={update.isPending}
                aria-label={t("intentSources.remove", { host })}
              >
                <Icon.Trash size={13} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
