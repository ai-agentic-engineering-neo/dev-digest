/* TabsView — one tab per agent; the selected tab shows the agent card and its
   findings as full finding cards (accept, dismiss, turn into eval case). */
"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Markdown } from "@devdigest/ui";
import type { AgentColumn, FindingActionKind } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { agentPalette } from "../../../helpers";
import { SCORE_TONE_COLOR } from "../../constants";
import { canViewTrace, columnFindings, scoreTone, statsParts } from "../../helpers";
import { s } from "./styles";

export function TabsView({
  columns,
  selectedAgentId,
  expandedFindingId,
  pending,
  repoFullName,
  onSelect,
  onViewTrace,
  onAction,
}: {
  columns: AgentColumn[];
  selectedAgentId: string | null;
  expandedFindingId: string | null;
  pending: boolean;
  repoFullName: string | null;
  onSelect: (agentId: string) => void;
  onViewTrace: (column: AgentColumn) => void;
  onAction: (findingId: string, action: FindingActionKind) => void;
}) {
  const t = useTranslations("runs");
  const position = Math.max(0, columns.findIndex((c) => c.agent_id === selectedAgentId));
  const selected = columns[position];
  if (!selected) return null;

  const { color, icon } = agentPalette(position);
  const AgentIcon = Icon[icon];
  const tone = scoreTone(selected.score);
  const stats = statsParts(selected.duration_ms, selected.cost_usd);
  const findings = columnFindings(selected.findings, selected.findings.length).shown;

  return (
    <div>
      <div role="tablist" style={s.tabs}>
        {columns.map((c, i) => {
          const isSelected = c.agent_id === selected.agent_id;
          const cTone = scoreTone(c.score);
          return (
            <button
              key={c.run_id}
              role="tab"
              aria-selected={isSelected}
              style={s.tab(isSelected, agentPalette(i).color)}
              onClick={() => onSelect(c.agent_id)}
            >
              {c.agent_name}
              {c.status === "done" && cTone && c.score != null ? (
                <span style={s.tabScore(SCORE_TONE_COLOR[cTone])}>{c.score}</span>
              ) : (
                <span style={s.tabStatus}>{t(`page.status.${c.status}`)}</span>
              )}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" style={s.panel}>
        <div style={s.agentCard(color)}>
          <div style={s.agentHead}>
            <AgentIcon size={16} style={{ color }} />
            <span>{selected.agent_name}</span>
            {tone && selected.score != null && <span style={s.score(SCORE_TONE_COLOR[tone])}>{selected.score}</span>}
            <span style={s.spacer} />
            {stats && <span style={s.meta}>{t("page.estimate", stats)}</span>}
            {canViewTrace(selected) && (
              <Button kind="ghost" size="sm" onClick={() => onViewTrace(selected)}>
                {t("page.viewTrace")}
              </Button>
            )}
          </div>
          {selected.summary && <Markdown>{selected.summary}</Markdown>}
        </div>

        {selected.status === "running" && <span style={s.muted}>{t("page.status.running")}</span>}
        {selected.status === "failed" && <span style={s.error}>{selected.error ?? t("page.status.failed")}</span>}
        {selected.status === "cancelled" && <span style={s.muted}>{t("page.status.cancelled")}</span>}
        {selected.status === "deleted" && <span style={s.muted}>{t("page.status.deleted")}</span>}
        {selected.status === "done" && findings.length === 0 && <span style={s.muted}>{t("page.noFindings")}</span>}
        <div style={s.list}>
          {findings.map((f) => (
            <FindingCard
              key={`${f.id}:${f.id === expandedFindingId}`}
              f={f}
              defaultExpanded={f.id === expandedFindingId}
              pending={pending}
              repoFullName={repoFullName}
              showLearn
              onAction={(kind) => onAction(f.id, kind)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
