"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, type IconName } from "@devdigest/ui";

type Look = { color: string; bg: string; icon: IconName };

const LOOKS: Record<string, Look> = {
  queued: { color: "var(--text-muted)", bg: "var(--bg-hover)", icon: "Clock" },
  running: { color: "var(--accent)", bg: "var(--accent-bg)", icon: "RefreshCw" },
  done: { color: "var(--ok)", bg: "var(--ok-bg)", icon: "CheckCircle" },
  partial: { color: "var(--warn)", bg: "var(--warn-bg)", icon: "AlertTriangle" },
  failed: { color: "var(--crit)", bg: "var(--crit-bg)", icon: "XCircle" },
  cancelled: { color: "var(--text-muted)", bg: "var(--bg-hover)", icon: "X" },
};

/** Status of one agent run or of the whole multi-agent run. */
export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("runs");
  const look = LOOKS[status] ?? LOOKS["queued"]!;
  return (
    <Badge color={look.color} bg={look.bg} icon={look.icon}>
      {t(`results.status.${status}`)}
    </Badge>
  );
}
