/* SeverityCounts — one "icon + number" badge per severity that has a finding
   which is not dismissed, most severe first. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { countBySeverity } from "@/lib/severity";
import { SEVERITY_ORDER } from "../constants";
import { s } from "../styles";

export function SeverityCounts({ findings }: { findings: FindingRecord[] }) {
  const t = useTranslations("shell");
  const counts = countBySeverity(findings.filter((f) => !f.dismissed_at));

  return SEVERITY_ORDER.filter((severity) => counts[severity] > 0).map((severity) => {
    const SeverityIcon = Icon[SEV[severity].icon];
    const label = t(`diffViewer.severityCount.${severity}`, { count: counts[severity] });
    return (
      <span
        key={severity}
        role="img"
        aria-label={label}
        title={label}
        className="tnum"
        style={s.severityCount(SEV[severity].c)}
      >
        <SeverityIcon size={13} />
        {counts[severity]}
      </span>
    );
  });
}
