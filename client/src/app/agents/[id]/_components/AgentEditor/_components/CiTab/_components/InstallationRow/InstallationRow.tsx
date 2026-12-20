/* InstallationRow — one CI installation: repository, target, state, workflow version,
   an "Outdated" badge and the latest run's status and age. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiInstallation } from "@devdigest/shared";
import { relativeAge } from "@/lib/relative-time";
import { statusLabelKey } from "@/components/ci-runs-table";
import { s } from "./styles";

export function InstallationRow({
  installation,
  stateKey,
}: {
  installation: CiInstallation;
  /** Message key under `ci.ciTab.state`. */
  stateKey: string;
}) {
  const t = useTranslations("ci.ciTab");
  const tRuns = useTranslations("ci.runs.status");
  const tTarget = useTranslations("ci.exportWizard.target");
  const run = installation.latest_run;
  const age = relativeAge(run?.ran_at);
  const when = age ? t(`ago.${age.unit}`, age.unit === "now" ? {} : { value: age.value }) : "—";
  const statusKey = statusLabelKey(run?.status);
  const status = statusKey ? tRuns(statusKey) : "—";
  return (
    <li style={s.row}>
      <span style={s.repo}>{installation.repo}</span>
      <span style={s.muted}>{tTarget(installation.target_type)}</span>
      <Badge>{t(`state.${stateKey}`)}</Badge>
      {installation.generator_version != null && (
        <span style={s.muted}>{t("row.version", { version: installation.generator_version })}</span>
      )}
      {installation.outdated && <Badge color="var(--warn)">{t("outdated")}</Badge>}
      <span style={s.muted}>
        {run ? t("row.latestRun", { status, when }) : t("row.noRun")}
      </span>
      {installation.pr_url && (
        <a href={installation.pr_url} target="_blank" rel="noopener noreferrer" style={s.link}>
          {t("row.prLink")}
        </a>
      )}
    </li>
  );
}
