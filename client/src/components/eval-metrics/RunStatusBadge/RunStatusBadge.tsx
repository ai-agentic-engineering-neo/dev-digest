/* RunStatusBadge — eval run status; shows the failure reason in the tooltip. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { EvalRunStatus, EvalRunReason } from "@devdigest/shared";

const COLORS: Record<EvalRunStatus, string> = {
  running: "var(--accent)",
  succeeded: "var(--ok)",
  partial: "var(--warn, var(--text-secondary))",
  failed: "var(--crit)",
  cancelled: "var(--text-muted)",
};

export function RunStatusBadge({ status, reason }: { status: EvalRunStatus; reason?: EvalRunReason }) {
  const t = useTranslations("eval");
  return (
    <span title={reason ? t(`reason.${reason}`) : undefined}>
      <Badge color={COLORS[status]}>{t(`runStatus.${status}`)}</Badge>
    </span>
  );
}
