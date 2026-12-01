"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, CircularScore, SeverityBadge, SEV, ConfidenceNum, type IconName, type Severity } from "@devdigest/ui";
import type { RunSummary, PrCommit, FindingRecord } from "@devdigest/shared";
import { formatTokens, formatCost } from "../RunTraceDrawer/helpers";

/**
 * PR timeline — every agent run interleaved with the PR's commits, newest-first
 * and DB-backed so it survives reload. Showing commits between runs makes it
 * clear which commit each review ran against. Failed runs show their error
 * inline; clicking a run row opens its trace.
 *
 * The badge reflects the review OUTCOME, not just the run lifecycle: a finished
 * run that found blockers reads "rejected" (red), never a green "done". Outcome
 * is derived from the denormalized blocker/finding counts on the run row, so it
 * matches the CI gate (deterministic) rather than the model's verdict.
 */

type Outcome = { key: string; color: string; bg: string; icon: IconName };

function outcomeOf(run: RunSummary): Outcome {
  const status = run.status ?? "";
  if (status === "running")
    return { key: "running", color: "var(--accent)", bg: "var(--accent-bg)", icon: "RefreshCw" };
  if (status === "failed")
    return { key: "error", color: "var(--crit)", bg: "var(--crit-bg)", icon: "XCircle" };
  if (status === "cancelled")
    return { key: "cancelled", color: "var(--text-muted)", bg: "var(--bg-hover)", icon: "X" };
  // Settled ("done"): color by the deterministic outcome.
  if ((run.blockers ?? 0) > 0)
    return { key: "rejected", color: "var(--crit)", bg: "var(--crit-bg)", icon: "XCircle" };
  if ((run.findings_count ?? 0) > 0)
    return { key: "reviewed", color: "var(--warn)", bg: "var(--warn-bg)", icon: "MessageSquare" };
  return { key: "approved", color: "var(--ok)", bg: "var(--ok-bg)", icon: "CheckCircle" };
}

const SEV_KEYS: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

function sevCountsOf(findings: FindingRecord[]): Partial<Record<Severity, number>> {
  const counts: Partial<Record<Severity, number>> = {};
  for (const f of findings) {
    const sev = f.severity as Severity;
    counts[sev] = (counts[sev] ?? 0) + 1;
  }
  return counts;
}

const rowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  width: "100%",
  padding: "10px 14px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
  textAlign: "left",
};

const iconBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 4,
  borderRadius: 5,
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  color: "var(--text-muted)",
  cursor: "pointer",
  flexShrink: 0,
};

// Commits are markers, not actions — lighter (dashed, transparent) so they read
// as separators between the runs they sit chronologically between.
const commitRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  width: "100%",
  padding: "8px 14px",
  borderRadius: 8,
  border: "1px dashed var(--border)",
  background: "transparent",
};

type TimelineItem =
  | { kind: "run"; ts: number; run: RunSummary }
  | { kind: "commit"; ts: number; commit: PrCommit };

/** Epoch ms for sorting; unparseable / missing timestamps sort last. */
function tsOf(s: string | null | undefined): number {
  if (!s) return 0;
  const n = Date.parse(s);
  return Number.isNaN(n) ? 0 : n;
}

export function RunHistory({
  runs,
  commits = [],
  findingsByRunId,
  onOpenTrace,
  onGoToReview,
  onDelete,
}: {
  runs: RunSummary[];
  commits?: PrCommit[];
  /** run_id → full findings list from the matching ReviewRecord. Used for severity badges + popup. */
  findingsByRunId?: Record<string, FindingRecord[]>;
  /** Open the trace + log drawer for a run (the logs icon). */
  onOpenTrace: (runId: string) => void;
  /** Jump to this run's inline review accordion below (clicking the agent name). */
  onGoToReview?: (runId: string) => void;
  onDelete?: (runId: string) => void;
}) {
  const t = useTranslations("prReview");
  const [popup, setPopup] = React.useState<{ runId: string; severity: Severity } | null>(null);
  const popupRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!popup) return;
    const handler = (e: MouseEvent) => {
      if (!popupRef.current?.contains(e.target as Node)) setPopup(null);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [popup]);

  if (runs.length === 0 && commits.length === 0) return null;

  const items: TimelineItem[] = [
    ...runs.map((run) => ({ kind: "run" as const, ts: tsOf(run.ran_at), run })),
    ...commits.map((commit) => ({
      kind: "commit" as const,
      ts: tsOf(commit.committed_at),
      commit,
    })),
  ].sort((a, b) => b.ts - a.ts);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((item) => {
        if (item.kind === "commit") {
          const c = item.commit;
          return (
            <div key={`commit:${c.sha}`} style={commitRowStyle}>
              <Icon.GitCommit size={15} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              <span className="mono" style={{ fontSize: 12, color: "var(--text-secondary)", flexShrink: 0 }}>
                {c.sha.slice(0, 7)}
              </span>
              <span
                style={{
                  fontSize: 12.5,
                  color: "var(--text-secondary)",
                  flex: 1,
                  minWidth: 0,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={c.message}
              >
                {c.message.split("\n")[0]}
              </span>
              <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>{c.author}</span>
              {c.committed_at && (
                <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                  {new Date(c.committed_at).toLocaleTimeString()}
                </span>
              )}
            </div>
          );
        }

        const r = item.run;
        const o = outcomeOf(r);
        const settled = r.status === "done";
        const runFindings = findingsByRunId?.[r.run_id] ?? null;
        const counts = runFindings ? sevCountsOf(runFindings) : null;
        const hasSev = counts && SEV_KEYS.some((s) => (counts[s] ?? 0) > 0);
        const isPopupOpen = popup?.runId === r.run_id;
        const popupFindings = isPopupOpen && runFindings
          ? runFindings.filter((f) => f.severity === popup!.severity)
          : [];

        return (
          <div key={`run:${r.run_id}`} ref={isPopupOpen ? popupRef : null} style={{ position: "relative" }}>
            <div style={rowStyle}>
              <Badge color={o.color} bg={o.bg} icon={o.icon}>
                {t(`runStatus.${o.key}`)}
              </Badge>
              {settled && r.score != null && <CircularScore score={r.score} size={30} stroke={3} />}
              <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
                  <button
                    type="button"
                    onClick={() => onGoToReview?.(r.run_id)}
                    title={t("timeline.goToReview")}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      font: "inherit",
                      fontWeight: 600,
                      color: "var(--text-primary)",
                      cursor: onGoToReview ? "pointer" : "default",
                      textDecoration: onGoToReview ? "underline" : "none",
                      textDecorationStyle: "dotted",
                      textUnderlineOffset: 3,
                    }}
                  >
                    {r.agent_name ?? "Agent"}
                  </button>{" "}
                  <span className="mono" style={{ fontSize: 12, fontWeight: 400, color: "var(--text-muted)" }}>
                    {r.provider}/{r.model}
                  </span>
                </div>
                {r.status === "failed" && r.error && (
                  <div
                    style={{ fontSize: 12, color: "var(--crit)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    title={r.error}
                  >
                    {r.error}
                  </div>
                )}
                {settled && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                    {hasSev ? (
                      <div style={{ display: "flex", gap: 5 }}>
                        {SEV_KEYS.map((sev) =>
                          (counts![sev] ?? 0) > 0 ? (
                            <span
                              key={sev}
                              onClick={(e) => {
                                e.stopPropagation();
                                setPopup(isPopupOpen && popup?.severity === sev ? null : { runId: r.run_id, severity: sev });
                              }}
                              style={{ cursor: "pointer", display: "inline-flex" }}
                            >
                              <SeverityBadge severity={sev} count={counts![sev]} compact />
                            </span>
                          ) : null,
                        )}
                      </div>
                    ) : (
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {t("runStatus.findings", { count: r.findings_count ?? 0 })}
                        {(r.blockers ?? 0) > 0 ? t("runStatus.blockers", { count: r.blockers ?? 0 }) : ""}
                      </span>
                    )}
                    {(r.blockers ?? 0) > 0 && hasSev && (
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {t("runStatus.blockers", { count: r.blockers ?? 0 })}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                {r.ran_at && <span>{new Date(r.ran_at).toLocaleTimeString()}</span>}
                {settled && r.tokens_in != null && (
                  <span className="mono">
                    {formatTokens(r.tokens_in, r.tokens_out ?? 0)} · {formatCost(r.cost_usd)}
                  </span>
                )}
              </div>
              <button
                type="button"
                title={t("timeline.openTrace")}
                aria-label={t("timeline.openTrace")}
                onClick={() => onOpenTrace(r.run_id)}
                style={iconBtnStyle}
              >
                <Icon.FileText size={13} />
              </button>
              {onDelete && r.status !== "running" && (
                <span
                  role="button"
                  aria-label={t("timeline.deleteRun")}
                  title={t("timeline.deleteRun")}
                  onClick={() => onDelete(r.run_id)}
                  style={{ display: "inline-flex", padding: 3, borderRadius: 5, color: "var(--text-muted)", flexShrink: 0, cursor: "pointer" }}
                >
                  <Icon.Trash size={13} />
                </span>
              )}
            </div>

            {/* Findings popup — filtered to the clicked severity */}
            {isPopupOpen && popup && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 4px)",
                  left: 0,
                  zIndex: 200,
                  width: 380,
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  boxShadow: "0 8px 24px rgba(0,0,0,.35)",
                  overflow: "hidden",
                }}
                onClick={(e) => e.stopPropagation()}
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
                  {(() => { const si = SEV[popup.severity]; const SI = Icon[si.icon]; return <SI size={13} style={{ color: si.c }} />; })()}
                  {popupFindings.length} {SEV[popup.severity].label} finding{popupFindings.length === 1 ? "" : "s"}
                </div>
                <div style={{ maxHeight: 320, overflowY: "auto" }}>
                  {popupFindings.map((f, i) => {
                    const sev = SEV[f.severity as Severity];
                    const SevIcon = sev ? Icon[sev.icon] : null;
                    return (
                      <div
                        key={f.id}
                        style={{
                          padding: "10px 14px",
                          borderBottom: i < popupFindings.length - 1 ? "1px solid var(--border)" : "none",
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
                            style={{ fontSize: 11, color: "var(--accent-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}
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
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
