/* PRRow — one clickable row in the PR list table. Ported from screen_dashboard.jsx. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon, Avatar, Badge, CircularScore, SeverityBadge, type Severity } from "@devdigest/ui";
import type { PrMeta } from "@/lib/types";
import { usePrReviews } from "@/lib/hooks/reviews";
import { SIZE_COLOR, STATUS_META } from "../../constants";
import { relativeTime, sizeOf, formatCost } from "../../helpers";
import { s } from "../../styles";
import { FindingsPopup } from "./FindingsPopup";

const SEV_KEYS: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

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
