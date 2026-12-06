/* FindingInlineCard — read-only inline finding below a diff line.
   Shows a 3px coloured left stripe, severity badge, title, and rationale.
   No accept/dismiss actions — this is an inline preview only. */
"use client";

import React from "react";
import { SeverityBadge, type Severity } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";

const SEV_COLOR: Record<string, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
  INFO: "var(--info)",
};
const SEV_COLOR_FALLBACK = "var(--text-muted)";

export function FindingInlineCard({ finding }: { finding: FindingRecord }) {
  const stripeColor = SEV_COLOR[finding.severity] ?? SEV_COLOR_FALLBACK;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        background: "var(--bg-elevated)",
        borderTop: "1px solid var(--border)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {/* 3px coloured left stripe */}
      <div
        style={{
          width: 3,
          flexShrink: 0,
          background: stripeColor,
        }}
        aria-hidden="true"
      />
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          padding: "10px 14px",
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-primary)",
              marginBottom: 4,
            }}
          >
            {finding.title}
          </div>
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.5,
              color: "var(--text-secondary)",
            }}
          >
            {finding.rationale}
          </div>
        </div>
        <div style={{ flexShrink: 0, paddingTop: 1 }}>
          <SeverityBadge severity={finding.severity as Severity} compact />
        </div>
      </div>
    </div>
  );
}
