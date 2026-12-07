/* IntentCard — renders extracted PR intent (goal, change type, scope, criteria).
   Receives intent as a prop — does NOT fetch data itself (fetching is in OverviewTab
   via usePrIntent). Recompute button wires to useRecomputeIntent mutation (REQ-17).

   NOTE (blocked on B1): The local `IntentCardData` type mirrors the B1-planned shape
   of PrIntentRecord (summary replaces intent; new optional fields added). Once B1 lands
   and @devdigest/shared exports the updated PrIntentRecord, replace IntentCardData with
   `import type { PrIntentRecord } from "@devdigest/shared"` and remove the cast in OverviewTab.
*/
"use client";

import React from "react";
import { Icon } from "@devdigest/ui";
import { useRecomputeIntent } from "../../../../../../../lib/hooks/reviews";
import { s } from "./styles";

/**
 * Planned B1 shape for PrIntentRecord. Remove once B1 lands and @devdigest/shared
 * exports the updated type with `summary` and optional new fields.
 */
export interface IntentCardData {
  pr_id: string;
  summary: string;
  in_scope: string[];
  out_of_scope: string[];
  change_type?: string;
  acceptance_criteria?: string[];
  confidence?: "high" | "medium" | "low";
  confidence_reasoning?: string;
  sparse?: boolean;
  in_scope_paths?: string[];
  out_of_scope_paths?: string[];
}

// ---- Confidence badge colours ----
const CONFIDENCE_COLOR: Record<string, { bg: string; fg: string; label: string }> = {
  low: { bg: "var(--crit-muted, rgba(239,68,68,.12))", fg: "var(--crit, #ef4444)", label: "LOW CONFIDENCE" },
  medium: { bg: "var(--warn-muted, rgba(234,179,8,.12))", fg: "var(--warn, #ca8a04)", label: "MEDIUM CONFIDENCE" },
};

function ConfidenceBadge({ confidence }: { confidence: string }) {
  const palette = CONFIDENCE_COLOR[confidence];
  if (!palette) return null;
  return <span style={s.badge(palette.bg, palette.fg)}>{palette.label}</span>;
}

function ChangeTypeBadge({ changeType }: { changeType: string }) {
  return (
    <span style={s.badge("var(--bg-sunken, rgba(99,102,241,.10))", "var(--accent, #6366f1)")}>
      {changeType}
    </span>
  );
}

export function IntentCard({ intent, prId }: { intent: IntentCardData; prId: string }) {
  const recomputeMutation = useRecomputeIntent(prId);

  // Confidence badge is shown only when confidence is not 'high' OR when sparse === true.
  // High-confidence non-sparse extractions show no confidence noise (REQ-9).
  const showConfidenceBadge = intent.confidence !== "high" || intent.sparse === true;

  return (

    <div style={s.card}>
      {/* Header row */}
      <div style={s.header}>
        <span style={s.headerLabel}>
          <Icon.Target size={13} />
          INTENT
        </span>

        {intent.change_type && <ChangeTypeBadge changeType={intent.change_type} />}

        {showConfidenceBadge && intent.confidence && (
          <ConfidenceBadge confidence={intent.confidence} />
        )}

        <span style={s.headerSpacer} />

        {/* Recompute icon-button (REQ-17) */}
        <button
          type="button"
          style={{
            ...s.recomputeBtn,
            opacity: recomputeMutation.isPending ? 0.5 : 1,
          }}
          disabled={recomputeMutation.isPending}
          onClick={() => recomputeMutation.mutate()}
          aria-label="Recompute intent"
          title="Recompute intent"
        >
          <Icon.RefreshCw
            size={14}
            style={recomputeMutation.isPending ? { animation: "spin 1s linear infinite" } : undefined}
          />
        </button>
      </div>

      {/* Quoted summary — the extracted goal sentence (REQ-9) */}
      <blockquote style={s.quotedSummary}>
        &ldquo;{intent.summary}&rdquo;
      </blockquote>

      {/* Two-column scope grid */}
      {(intent.in_scope.length > 0 || intent.out_of_scope.length > 0) && (
        <div style={s.scopeGrid}>
          <div style={s.scopeCol}>
            <span style={s.scopeHeader("var(--ok, #22c55e)")}>✓ IN SCOPE</span>
            <ul style={s.scopeList}>
              {intent.in_scope.map((item) => (
                <li key={item} style={s.scopeItem}>
                  &bull;&nbsp;{item}
                </li>
              ))}
            </ul>
          </div>
          <div style={s.scopeCol}>
            <span style={s.scopeHeader("var(--crit, #ef4444)")}>✗ OUT OF SCOPE</span>
            <ul style={s.scopeList}>
              {intent.out_of_scope.map((item) => (
                <li key={item} style={s.scopeItem}>
                  &bull;&nbsp;{item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Acceptance criteria — collapsed by default, only when non-empty (REQ-9) */}
      {intent.acceptance_criteria && intent.acceptance_criteria.length > 0 && (
        <details style={s.detailsSection}>
          <summary style={s.detailsSummary}>
            Acceptance criteria ({intent.acceptance_criteria.length})
          </summary>
          <ol style={s.criteriaList}>
            {intent.acceptance_criteria.map((criterion) => (
              <li key={criterion} style={s.scopeItem}>
                {criterion}
              </li>
            ))}
          </ol>
        </details>
      )}

      {/* Confidence reasoning — shown when confidence badge is visible (REQ-9) */}
      {showConfidenceBadge && intent.confidence_reasoning && (
        <details style={s.detailsSection}>
          <summary style={s.detailsSummary}>Confidence reasoning</summary>
          <p style={{ margin: "8px 0 0", fontSize: 13, lineHeight: 1.5, color: "var(--text-secondary)" }}>
            {intent.confidence_reasoning}
          </p>
        </details>
      )}
    </div>
  );
}
