"use client";

import React from "react";
import { SeverityBadge, Button, Markdown, type Severity } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { useFindingAction } from "@/lib/hooks/reviews";

const SEV_COLOR: Record<string, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
  INFO: "var(--info)",
};
const SEV_COLOR_FALLBACK = "var(--text-muted)";

export function FindingInlineCard({ finding, prId }: { finding: FindingRecord; prId?: string }) {
  const stripeColor = SEV_COLOR[finding.severity] ?? SEV_COLOR_FALLBACK;
  const action = useFindingAction();

  const accepted = !!finding.accepted_at;
  const dismissed = !!finding.dismissed_at;
  const muted = accepted || dismissed;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        background: "var(--bg-elevated)",
        borderTop: "1px solid var(--border)",
        borderBottom: "1px solid var(--border)",
        opacity: muted ? 0.6 : 1,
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
          flexDirection: "column",
          gap: 8,
          padding: "10px 14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "var(--text-primary)",
                marginBottom: 4,
                textDecoration: dismissed ? "line-through" : undefined,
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
            {finding.suggestion && (
              <div
                style={{
                  marginTop: 8,
                  padding: "8px 10px",
                  background: "var(--bg-hover)",
                  borderRadius: 4,
                  fontSize: 12,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "var(--text-muted)",
                    marginBottom: 4,
                  }}
                >
                  Suggested fix
                </div>
                <Markdown>{finding.suggestion}</Markdown>
              </div>
            )}
          </div>
          <div style={{ flexShrink: 0, paddingTop: 1 }}>
            <SeverityBadge severity={finding.severity as Severity} compact />
          </div>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <Button
            kind="secondary"
            size="sm"
            icon="Check"
            disabled={action.isPending}
            active={accepted}
            onClick={() => action.mutate({ findingId: finding.id, action: "accept", prId })}
          >
            Accept
          </Button>
          <Button
            kind="ghost"
            size="sm"
            icon="X"
            disabled={action.isPending}
            active={dismissed}
            onClick={() => action.mutate({ findingId: finding.id, action: "dismiss", prId })}
          >
            Dismiss
          </Button>
        </div>
      </div>
    </div>
  );
}
