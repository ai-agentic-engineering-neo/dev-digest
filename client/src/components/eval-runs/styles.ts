import type { CSSProperties } from "react";
import type { DeltaTone } from "@/lib/eval-metrics";

/** Styles for the runs table and the compare modal. */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  scroll: { overflowX: "auto" } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 10px",
    fontSize: 12,
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  td: { padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  modalBody: { padding: 24, display: "flex", flexDirection: "column", gap: 18 } satisfies CSSProperties,
  runsHead: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 } satisfies CSSProperties,
  runCard: {
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
    display: "flex",
    flexDirection: "column",
    gap: 2,
  } satisfies CSSProperties,
  warn: {
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--warn)",
    fontSize: 13,
  } satisfies CSSProperties,
  metricRow: {
    display: "grid",
    gridTemplateColumns: "180px 1fr auto",
    gap: 12,
    padding: "6px 0",
    borderBottom: "1px solid var(--border)",
    fontSize: 14,
  } satisfies CSSProperties,
  verdict: (v: "better" | "worse" | "same" | null): CSSProperties => ({
    fontWeight: 600,
    color: v === "better" ? "var(--ok)" : v === "worse" ? "var(--crit)" : "var(--text-muted)",
  }),
  sectionTitle: { fontSize: 13, fontWeight: 700, margin: "0 0 6px" } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  stat: { flex: 1, minWidth: 150, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  statDelta: (tone: DeltaTone): CSSProperties => ({
    fontSize: 13,
    fontWeight: 600,
    color: tone === "good" ? "var(--ok)" : tone === "bad" ? "var(--crit)" : "var(--text-muted)",
  }),
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
} as const;
