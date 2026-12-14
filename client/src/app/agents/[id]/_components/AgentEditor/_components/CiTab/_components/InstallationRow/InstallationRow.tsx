/* InstallationRow — one CI installation: repo, target, latest run status + relative time. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiInstallationView } from "@devdigest/shared";
import { STATUS_COLOR, relativeTime } from "../../helpers";

export function InstallationRow({ inst, now }: { inst: CiInstallationView; now: number }) {
  const t = useTranslations("ci");
  const run = inst.latest_run;
  const rel = run?.ran_at ? relativeTime(run.ran_at, now) : null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 16px",
        border: "1px solid var(--border)",
        borderRadius: 10,
        background: "var(--bg-surface)",
      }}
    >
      <span className="mono" style={{ fontSize: 13.5, fontWeight: 600 }}>
        {inst.repo}
      </span>
      <Badge>{t("ciTab.githubActions")}</Badge>
      <div style={{ marginLeft: "auto", display: "flex", gap: 10, alignItems: "center" }}>
        {run ? (
          <>
            <Badge color={STATUS_COLOR[run.status]}>{t(`status.${run.status}`)}</Badge>
            {rel && (
              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t(`ciTab.ago.${rel.key}`, { n: rel.n })}</span>
            )}
          </>
        ) : (
          <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t("ciTab.noRunsYet")}</span>
        )}
      </div>
    </div>
  );
}
