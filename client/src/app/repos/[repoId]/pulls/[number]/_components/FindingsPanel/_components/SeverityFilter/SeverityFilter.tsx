/* SeverityFilter — one pill per severity present in a review run ("3 WARNING").
   Clicking a pill shows only that severity; clicking the active pill clears
   it. One active at a time. Colors come from SEV (@devdigest/ui); labels are
   translated (prReview.severity). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SEV } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import { SEVERITIES } from "@/lib/severity";
import { styles } from "./styles";

export function SeverityFilter({
  counts,
  active,
  onChange,
}: {
  /** Findings per severity across the whole run (not narrowed by other filters). */
  counts: Record<Severity, number>;
  active: Severity | null;
  onChange: (severity: Severity | null) => void;
}) {
  const translate = useTranslations("prReview");

  const presentSeverities = SEVERITIES.filter((severity) => counts[severity] > 0);
  if (presentSeverities.length === 0) return null;

  return (
    <div role="group" aria-label={translate("panel.severityFilterLabel")} style={styles.group}>
      {presentSeverities.map((severity) => {
        const isActive = active === severity;

        return (
          <button
            key={severity}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(isActive ? null : severity)}
            style={styles.getPillStyle(SEV[severity].c, isActive)}
          >
            <span className="tnum">{counts[severity]}</span>
            {translate(`severity.${severity}`)}
          </button>
        );
      })}
    </div>
  );
}

export default SeverityFilter;
