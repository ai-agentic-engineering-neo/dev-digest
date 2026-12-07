"use client";

import React from "react";
import { Icon } from "@devdigest/ui";
import { ApiError } from "../../../../../../../lib/api";
import { useRecomputeIntent } from "../../../../../../../lib/hooks/reviews";
import { s } from "./styles";

const emptyBody: React.CSSProperties = {
  fontSize: 13,
  lineHeight: 1.5,
  color: "var(--text-secondary)",
  margin: 0,
};

const actionRow: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
};

const computeBtn: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "6px 12px",
  fontSize: 13,
  fontWeight: 500,
  background: "var(--accent, #6366f1)",
  color: "var(--accent-fg, #fff)",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
};

const errorText: React.CSSProperties = {
  fontSize: 12,
  color: "var(--crit, #ef4444)",
  margin: 0,
};

export function IntentEmptyState({ prId }: { prId: string }) {
  const recompute = useRecomputeIntent(prId);

  const errorMessage =
    recompute.isError && recompute.error instanceof ApiError
      ? recompute.error.message
      : recompute.isError
        ? "Extraction failed. Check server logs."
        : null;

  return (
    <div style={s.card}>
      <div style={s.header}>
        <span style={s.headerLabel}>
          <Icon.Target size={13} />
          INTENT
        </span>
      </div>

      <p style={emptyBody}>
        No intent has been extracted for this PR yet. Trigger a review to populate it, or compute now using the configured cheap model.
      </p>

      <div style={actionRow}>
        <button
          type="button"
          style={{ ...computeBtn, opacity: recompute.isPending ? 0.6 : 1 }}
          disabled={recompute.isPending}
          onClick={() => recompute.mutate()}
        >
          <Icon.RefreshCw
            size={13}
            style={recompute.isPending ? { animation: "spin 1s linear infinite" } : undefined}
          />
          {recompute.isPending ? "Computing…" : "Compute intent"}
        </button>
      </div>

      {errorMessage && <p style={errorText}>{errorMessage}</p>}
    </div>
  );
}
