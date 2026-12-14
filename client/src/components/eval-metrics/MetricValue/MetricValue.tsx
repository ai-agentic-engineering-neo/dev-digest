/* MetricValue — a metric fraction as a percent; null renders "—" with a tooltip, never 0%. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { formatPct } from "@/lib/eval-metrics";

export function MetricValue({ value }: { value: number | null | undefined }) {
  const t = useTranslations("eval");
  if (value == null) return <span title={t("metrics.noData")}>—</span>;
  return <span>{formatPct(value)}</span>;
}
