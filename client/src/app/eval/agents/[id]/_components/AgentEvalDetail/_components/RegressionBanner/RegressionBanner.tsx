/* RegressionBanner — warns when the latest run lost points against the previous one (same dataset only). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { RegressionDrop } from "@/lib/eval-metrics";

export function RegressionBanner({ drops, version }: { drops: RegressionDrop[]; version: number }) {
  const t = useTranslations("eval");
  if (drops.length === 0) return null;
  const text = drops.map((d) => t("agentDetail.dropped", { metric: t(`metrics.${d.metric}`), points: d.points })).join(", ");
  return (
    <div
      role="alert"
      style={{ padding: "10px 14px", borderRadius: 7, border: "1px solid var(--crit)", background: "var(--crit-bg)", fontSize: 13 }}
    >
      {t("agentDetail.regression", { version, text })}
    </div>
  );
}
