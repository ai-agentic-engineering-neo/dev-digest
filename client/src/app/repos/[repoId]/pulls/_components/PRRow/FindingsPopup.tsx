"use client";

import { Icon, SEV, ConfidenceNum, type Severity } from "@devdigest/ui";

type Finding = {
  severity: string;
  title: string;
  file: string;
  start_line: number;
  confidence: number;
  rationale: string;
};

export function FindingsPopup({
  severity,
  findings,
  loading,
}: {
  severity: Severity;
  findings: Finding[];
  loading: boolean;
}) {
  const { c, icon, label } = SEV[severity];
  const SevIcon = Icon[icon];
  return (
    <div
      style={{
        position: "absolute",
        top: "calc(100% + 6px)",
        left: 0,
        zIndex: 200,
        width: 360,
        background: "var(--bg-elevated)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        boxShadow: "0 8px 24px rgba(0,0,0,.35)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 14px",
          borderBottom: "1px solid var(--border)",
          fontSize: 12,
          fontWeight: 700,
          color: "var(--text-muted)",
          letterSpacing: "0.06em",
          textTransform: "uppercase",
        }}
      >
        <SevIcon size={13} style={{ color: c }} />
        {loading ? "Loading…" : `${findings.length} ${label} finding${findings.length === 1 ? "" : "s"}`}
      </div>
      <div style={{ maxHeight: 320, overflowY: "auto" }}>
        {findings.map((f, i) => {
          const sev = SEV[f.severity as Severity];
          const SevIcon = sev ? Icon[sev.icon] : null;
          return (
            <div
              key={i}
              style={{
                padding: "10px 14px",
                borderBottom: i < findings.length - 1 ? "1px solid var(--border)" : "none",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
                {SevIcon && <SevIcon size={13} style={{ color: sev!.c, flexShrink: 0 }} />}
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", lineHeight: 1.3 }}>
                  {f.title}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                <span
                  className="mono"
                  style={{ fontSize: 11, color: "var(--accent-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}
                >
                  {f.file}:{f.start_line}
                </span>
                <ConfidenceNum value={f.confidence} />
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  lineHeight: 1.45,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {f.rationale}
              </p>
            </div>
          );
        })}
        {!loading && findings.length === 0 && (
          <div style={{ padding: "14px", fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>
            No findings
          </div>
        )}
      </div>
    </div>
  );
}
