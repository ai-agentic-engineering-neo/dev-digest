/* FindingsPanel — severity filter + hide-low-confidence + j/k navigation + FindingCard list,
   wiring the accept/dismiss action hook (A2). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle, EmptyState, Icon, SEV, type Severity } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { useFindingAction } from "../../../../../../../lib/hooks/reviews";
import { KEY_TO_ACTION, SEVERITY_ORDER } from "./constants";
import { visibleFindings } from "./helpers";
import { s } from "./styles";

const SEV_KEYS = Object.keys(SEVERITY_ORDER) as Severity[];

export function FindingsPanel({
  findings,
  prId,
  repoFullName,
  headSha,
}: {
  findings: FindingRecord[];
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const [hideLow, setHideLow] = React.useState(false);
  const [focusIdx, setFocusIdx] = React.useState(0);
  const [activeSeverities, setActiveSeverities] = React.useState<Set<Severity>>(new Set());

  const toggleSeverity = (sev: Severity) => {
    setActiveSeverities((prev) => {
      const next = new Set(prev);
      if (next.has(sev)) next.delete(sev);
      else next.add(sev);
      return next;
    });
  };

  const shown = React.useMemo(
    () => visibleFindings(findings, hideLow, activeSeverities.size > 0 ? activeSeverities : undefined),
    [findings, hideLow, activeSeverities],
  );

  // j/k navigation + a/d shortcuts on the focused finding (keyboard).
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, shown.length - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key] && shown[focusIdx]) {
        action.mutate({ findingId: shown[focusIdx]!.id, action: KEY_TO_ACTION[e.key]!, prId });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shown, focusIdx, action, prId]);

  // Per-severity counts for the filter buttons (always from the full findings list).
  const sevCounts = React.useMemo(() => {
    const counts: Partial<Record<Severity, number>> = {};
    for (const f of findings) {
      const sev = f.severity as Severity;
      counts[sev] = (counts[sev] ?? 0) + 1;
    }
    return counts;
  }, [findings]);

  return (
    <div>
      <div style={s.toolbar}>
        {/* Severity filter chips */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SEV_KEYS.map((sev) => {
            const count = sevCounts[sev];
            if (!count) return null;
            const { c, bg, icon, label } = SEV[sev];
            const SevIcon = Icon[icon];
            const isActive = activeSeverities.has(sev);
            return (
              <button
                key={sev}
                onClick={() => toggleSeverity(sev)}
                title={`${isActive ? "Remove" : "Show only"} ${label} findings`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 9px",
                  borderRadius: 5,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  border: `1.5px solid ${c}`,
                  background: isActive ? bg : "transparent",
                  color: c,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  transition: "background .12s",
                  opacity: activeSeverities.size > 0 && !isActive ? 0.45 : 1,
                }}
              >
                <SevIcon size={12} />
                {label}
                <span className="tnum" style={{ opacity: 0.85 }}>{count}</span>
              </button>
            );
          })}
        </div>

        <div style={s.toggleGroup}>
          {t("panel.hideLowConfidence")}
          <Toggle on={hideLow} onChange={setHideLow} size={16} />
        </div>
      </div>

      <div style={s.list}>
        {shown.length === 0 ? (
          <EmptyState icon="Filter" title={t("panel.noMatchTitle")} body={t("panel.noMatchBody")} />
        ) : (
          shown.map((f, i) => (
            <FindingCard
              key={f.id}
              f={f}
              focused={i === focusIdx}
              defaultExpanded={i === 0}
              pending={action.isPending}
              repoFullName={repoFullName}
              headSha={headSha}
              onAction={(act) => action.mutate({ findingId: f.id, action: act, prId })}
            />
          ))
        )}
      </div>
    </div>
  );
}
