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

  // Each change PUTs the whole list, so edits must run one at a time: the ref blocks a
  // second call before the next render, the state mirrors it into `disabled`.
  const inFlight = React.useRef(false);
  const [busy, setBusy] = React.useState(false);

  /** Sends the next list; resolves true once the server confirmed it (cache is then fresh). */
  const commit = async (next: string[]): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      await update.mutateAsync({ intent_url_allowlist: next });
      return true;
    } catch {
      return false; // the global MutationCache toast reports it
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    if (inFlight.current) return;
    const result = normalizeHostPattern(draft, hosts);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    if (await commit([...hosts, result.value])) setDraft("");
  };

  const handleRemove = (host: string) => {
    void commit(hosts.filter((h) => h !== host));
  };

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
              disabled={busy}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAdd();
              }}
            />
          </div>
          <Button kind="secondary" size="md" onClick={() => void handleAdd()} disabled={busy}>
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
                disabled={busy}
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
