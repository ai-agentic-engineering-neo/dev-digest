/* SeverityCounts — compact per-severity counts ("⊘ 2  ⚠ 1  💡 3"): severity
   icon + number in the severity color, dotted underline. Zero counts are left
   out. Icon + number (never color alone) keeps it readable without color. */
"use client";

import React from "react";
import { Icon, SEV } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import { SEVERITIES } from "@/lib/severity";
import { styles } from "./styles";

export function SeverityCounts({ counts }: { counts: Record<Severity, number> }) {
  const presentSeverities = SEVERITIES.filter((severity) => counts[severity] > 0);

  return (
    <>
      {presentSeverities.map((severity) => {
        const meta = SEV[severity];
        const SeverityIcon = Icon[meta.icon];

        return (
          <span key={severity} data-severity={severity} style={styles.getCountStyle(meta.c)}>
            <SeverityIcon size={12.5} aria-hidden />
            <span className="tnum">{counts[severity]}</span>
          </span>
        );
      })}
    </>
  );
}

export default SeverityCounts;
