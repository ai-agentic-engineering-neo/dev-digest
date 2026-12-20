/* WhereAgentsDisagree — location groups computed by the server from stored
   findings: one card per place, one cell per agent with its take. Shown under
   both views of a run with more than one agent. */
"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { Toggle } from "@devdigest/ui";
import type { Conflict } from "@devdigest/shared";
import { SEV_COLOR, SEV_COLOR_FALLBACK } from "@/lib/severity";
import { emptyStateKey, takeDismissed, takeFindingId, takeLabelKey, visibleGroups } from "./helpers";
import { s } from "./styles";

export function WhereAgentsDisagree({
  groups,
  anyRunning,
  onOpenFinding,
}: {
  groups: Conflict[];
  anyRunning: boolean;
  onOpenFinding: (agentId: string, findingId: string) => void;
}) {
  const t = useTranslations("runs");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const empty = emptyStateKey(groups, onlyConflicts);
  const shown = visibleGroups(groups, onlyConflicts);

  return (
    <section style={s.root}>
      <div style={s.head}>
        <h2 style={s.h2}>{t("page.disagree.title")}</h2>
        <div style={s.switchRow}>
          <Toggle on={onlyConflicts} onChange={setOnlyConflicts} aria-label={t("page.disagree.onlyConflicts")} />
          <span aria-hidden>{t("page.disagree.onlyConflicts")}</span>
        </div>
      </div>
      {anyRunning && <span style={s.note}>{t("page.disagree.updating")}</span>}
      {empty && <span style={s.note}>{t(`page.disagree.${empty}`)}</span>}
      {shown.map((g) => (
        <div key={`${g.file}:${g.line}`} style={s.card} data-testid="disagree-group">
          <div style={s.cardHead}>
            <span className="mono" style={s.location}>
              {g.file}:{g.line}
            </span>
            <strong>{g.title}</strong>
          </div>
          <div style={s.cells}>
            {g.takes.map((take) => {
              const findingId = take.kind === "flagged" ? takeFindingId(take) : null;
              const color = take.kind === "flagged" ? (SEV_COLOR[take.severity ?? ""] ?? SEV_COLOR_FALLBACK) : "var(--text-muted)";
              const body = (
                <>
                  <span style={s.agent}>{take.agent_name}</span>
                  <span style={s.take(color)}>
                    <span style={s.dot(color)} />
                    {t(`page.disagree.${takeLabelKey(take)}`)}
                  </span>
                  {take.kind === "flagged" && take.title && <span style={s.findingTitle}>{take.title}</span>}
                  {takeDismissed(take) && <span style={s.dismissed}>{t("page.disagree.dismissed")}</span>}
                </>
              );
              return findingId ? (
                <button key={take.agent_id} type="button" style={s.cell(true)} onClick={() => onOpenFinding(take.agent_id, findingId)}>
                  {body}
                </button>
              ) : (
                <div key={take.agent_id} style={s.cell(false)}>
                  {body}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
