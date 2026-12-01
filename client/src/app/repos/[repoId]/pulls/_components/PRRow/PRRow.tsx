/* PRRow — one clickable row in the PR list table. Ported from screen_dashboard.jsx. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon, Avatar, Badge, CircularScore, SeverityBadge, SEV, ConfidenceNum, type Severity } from "@devdigest/ui";
import type { PrMeta } from "@/lib/types";
import { SIZE_COLOR, STATUS_META } from "../../constants";
import { relativeTime, sizeOf, formatCost } from "../../helpers";
import { s } from "../../styles";
import { usePrReviews } from "@/lib/hooks/reviews";

const SEV_KEYS: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

function FindingsPopup({
  severity,
  findings,
  loading,
}: {
  severity: Severity;
  findings: { severity: string; title: string; file: string; start_line: number; confidence: number; rationale: string }[];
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

export function PRRow({ pr, repoId }: { pr: PrMeta; repoId: string }) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const [h, setH] = React.useState(false);
  const [popupSeverity, setPopupSeverity] = React.useState<Severity | null>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const st = STATUS_META[pr.status] ?? STATUS_META.needs_review!;
  const { size, lines } = sizeOf(pr);
  const reviewed = pr.score != null;

  const { data: reviews, isLoading: reviewsLoading } = usePrReviews(popupSeverity ? (pr.id ?? null) : null);
  const allFindings = reviews?.[0]?.findings ?? [];
  const popupFindings = popupSeverity ? allFindings.filter((f) => f.severity === popupSeverity) : [];

  React.useEffect(() => {
    if (!popupSeverity) return;
    const handler = (e: MouseEvent) => {
      if (!popupRef.current?.contains(e.target as Node)) setPopupSeverity(null);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [popupSeverity]);

  const hasSev =
    (pr.findings_critical ?? 0) > 0 ||
    (pr.findings_warning ?? 0) > 0 ||
    (pr.findings_suggestion ?? 0) > 0;

  const sevCounts: Partial<Record<Severity, number>> = {
    CRITICAL: pr.findings_critical ?? 0,
    WARNING: pr.findings_warning ?? 0,
    SUGGESTION: pr.findings_suggestion ?? 0,
  };

  return (
    <div
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      onClick={() => router.push(`/repos/${repoId}/pulls/${pr.number}`)}
      style={s.row(h)}
    >
      <div style={s.rowTitleCell}>
        <Icon.GitPullRequest size={15} style={s.rowIcon(st.c)} />
        <div style={s.rowTitleWrap}>
          <div style={s.rowTitle(h)}>{pr.title}</div>
          <span className="mono" style={s.rowNumber}>
            #{pr.number}
          </span>
        </div>
      </div>
      <div style={s.authorCell}>
        <Avatar name={pr.author} size={18} />
        {pr.author}
      </div>
      <div>
        <Badge
          color={SIZE_COLOR[size]}
          bg="transparent"
          style={s.sizeBadgeBorder(SIZE_COLOR[size]!)}
        >
          {size} · {lines}
        </Badge>
      </div>
      <div style={s.scoreCell}>
        {reviewed ? (
          <CircularScore score={pr.score!} size={34} stroke={3} />
        ) : (
          <span style={s.muted}>—</span>
        )}
      </div>

      {/* Findings column */}
      <div
        ref={popupRef}
        style={{ position: "relative" }}
        onClick={(e) => e.stopPropagation()}
      >
        {hasSev ? (
          <div style={{ display: "flex", gap: 5, flexWrap: "nowrap" }}>
            {SEV_KEYS.map((sev) =>
              (sevCounts[sev] ?? 0) > 0 ? (
                <span
                  key={sev}
                  onClick={() => setPopupSeverity(popupSeverity === sev ? null : sev)}
                  style={{ cursor: "pointer", display: "inline-flex" }}
                >
                  <SeverityBadge severity={sev} count={sevCounts[sev]} compact />
                </span>
              ) : null,
            )}
          </div>
        ) : (
          <span style={s.muted}>—</span>
        )}
        {popupSeverity && (
          <FindingsPopup
            severity={popupSeverity}
            findings={popupFindings}
            loading={reviewsLoading && allFindings.length === 0}
          />
        )}
      </div>

      <div>
        <Badge dot color={st.c} bg="transparent">
          {t(`list.status.${st.labelKey}`)}
        </Badge>
      </div>
      <div style={s.muted} className="mono">{formatCost(pr.total_cost_usd)}</div>
      <div style={s.updatedCell}>{relativeTime(pr.updated_at)}</div>
    </div>
  );
}
