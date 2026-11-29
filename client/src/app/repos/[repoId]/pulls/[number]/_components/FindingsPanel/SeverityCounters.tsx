/* SeverityCounters — "3 CRITICAL · 5 WARNING · 2 SUGGESTION" row that doubles as
   a single-select severity filter for one run's findings. Colours/icons come from
   SEV; labels from prReview.json. Pure presentational: counts + active level in,
   toggle out (no fetching). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV, type Severity } from "@devdigest/ui";
import { SEVERITY_LEVELS } from "./constants";
import { s } from "./styles";

export function SeverityCounters({
  counts,
  active,
  onToggle,
}: {
  counts: Record<Severity, number>;
  active: Severity | null;
  onToggle: (severity: Severity) => void;
}) {
  const t = useTranslations("prReview");
  return (
    <div role="group" aria-label={t("panel.severityFilter")} data-no-shortcuts style={s.counters}>
      {SEVERITY_LEVELS.map((sv, i) => {
        const meta = SEV[sv];
        const I = Icon[meta.icon];
        const isActive = active === sv;
        return (
          <React.Fragment key={sv}>
            {i > 0 && (
              <span aria-hidden style={s.counterSep}>
                ·
              </span>
            )}
            <button
              type="button"
              aria-pressed={isActive}
              data-severity={sv}
              onClick={() => onToggle(sv)}
              style={s.counter(isActive, active !== null, meta.c, meta.bg)}
            >
              <I size={13} style={s.counterIcon(isActive, active !== null, meta.c)} />
              <span className="tnum">{counts[sv]}</span>{" "}
              <span>{t(`panel.severity.${sv}`)}</span>
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}
