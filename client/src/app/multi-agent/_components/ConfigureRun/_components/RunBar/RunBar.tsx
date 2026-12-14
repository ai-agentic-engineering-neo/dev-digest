"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { formatCost } from "@/lib/format";
import type { SummaryEstimate } from "../../helpers";
import { s } from "../../styles";

export function RunBar({
  count,
  summary,
  hasPr,
  starting,
  onRun,
}: {
  count: number;
  summary: SummaryEstimate;
  hasPr: boolean;
  starting: boolean;
  onRun: () => void;
}) {
  const t = useTranslations("runs");
  // Why the run button is off, shown next to it.
  const reason = !hasPr ? t("configure.needPr") : count === 0 ? t("configure.needAgent") : null;

  const summaryText = summary.none
    ? t("configure.summaryNone")
    : t(summary.partial ? "configure.summaryPartial" : "configure.summary", {
        seconds: summary.seconds ?? 0,
        cost: formatCost(summary.cost),
      });

  return (
    <div style={s.bar}>
      <div style={s.barSummary}>{summaryText}</div>
      {reason && <span style={s.barReason}>{reason}</span>}
      <Button
        kind="primary"
        icon="Play"
        loading={starting}
        disabled={!!reason || starting}
        onClick={onRun}
      >
        {starting ? t("configure.starting") : t("configure.run", { count })}
      </Button>
    </div>
  );
}
