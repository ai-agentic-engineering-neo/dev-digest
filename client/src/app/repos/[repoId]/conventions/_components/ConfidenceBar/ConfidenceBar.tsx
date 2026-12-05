/* ConfidenceBar — horizontal bar + percent label, color graded by threshold.
   Accepts raw values in 0–1 or 0–100 and clamps to [0,100]. Semantic colors
   reuse the app's ok / warn / crit tokens. */
"use client";

import React from "react";
import { PercentProgress } from "@devdigest/ui";

/** Single source of truth for the color thresholds — tweak here, not inline. */
export const CONFIDENCE_THRESHOLDS = {
  high: 80,
  medium: 50,
} as const;

function normalize(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const scaled = raw <= 1 ? raw * 100 : raw;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

function colorFor(pct: number): string {
  if (pct >= CONFIDENCE_THRESHOLDS.high) return "var(--ok)";
  if (pct >= CONFIDENCE_THRESHOLDS.medium) return "var(--warn)";
  return "var(--crit)";
}

export function ConfidenceBar({
  value,
  label,
}: {
  /** Raw confidence — either 0–1 (model) or 0–100 (UI). Clamped + rounded. */
  value: number;
  /** Optional override; defaults to the "Confidence" i18n string via parent. */
  label?: string;
}) {
  const pct = normalize(value);
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Confidence"}
      style={{ width: "100%" }}
    >
      <PercentProgress value={pct} label={label} color={colorFor(pct)} />
    </div>
  );
}
