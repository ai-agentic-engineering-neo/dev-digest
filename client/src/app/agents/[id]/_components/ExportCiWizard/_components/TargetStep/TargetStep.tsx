/* TargetStep — step 1: pick the CI target (only GitHub Actions is enabled) and the connected repository. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, SelectInput } from "@devdigest/ui";
import type { Repo } from "@devdigest/shared";
import { TARGETS } from "../../constants";

export function TargetStep({
  repo,
  repos,
  onRepo,
}: {
  repo: string;
  repos: Repo[];
  onRepo: (fullName: string) => void;
}) {
  const t = useTranslations("ci.exportWizard");
  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {TARGETS.map((tg) => {
          const selected = tg.enabled;
          return (
            <button
              key={tg.key}
              type="button"
              aria-disabled={!tg.enabled}
              aria-pressed={selected}
              onClick={(e) => {
                if (!tg.enabled) e.preventDefault();
              }}
              style={{
                textAlign: "left",
                padding: 14,
                borderRadius: 10,
                border: `1px solid ${selected ? "var(--accent)" : "var(--border-strong)"}`,
                background: "var(--bg-surface)",
                opacity: tg.enabled ? 1 : 0.5,
                cursor: tg.enabled ? "pointer" : "not-allowed",
                display: "grid",
                gap: 4,
              }}
            >
              <span style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
                {t(`targets.${tg.key}`)}
                {tg.recommended && <Badge color="var(--ok)">{t("recommended")}</Badge>}
                {!tg.enabled && <Badge>{t("comingSoon")}</Badge>}
              </span>
              <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{t(`targets.${tg.key}Desc`)}</span>
            </button>
          );
        })}
      </div>
      {repos.length === 0 ? (
        <div>
          <EmptyState icon="GitPullRequest" title={t("noReposTitle")} body={t("noReposBody")} />
          <div style={{ textAlign: "center" }}>
            <a href="/onboarding" style={{ color: "var(--accent)", fontSize: 13 }}>
              {t("addRepo")}
            </a>
          </div>
        </div>
      ) : (
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
          <span>{t("repoLabel")}</span>
          <SelectInput
            value={repo}
            onChange={onRepo}
            mono={false}
            options={[
              { value: "", label: t("repoPlaceholder") },
              ...repos.map((r) => ({ value: r.full_name, label: r.full_name })),
            ]}
          />
        </label>
      )}
    </div>
  );
}
