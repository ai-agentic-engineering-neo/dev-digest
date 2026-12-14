"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { FindingCard } from "@/components/finding-card";
import { useFindingAction } from "@/lib/hooks/reviews";
import type { RunStreamState } from "@/lib/hooks/multi-agent";
import { elapsedSeconds } from "../../helpers";
import { s } from "../../styles";
import { AgentSummaryCard } from "../AgentSummaryCard";
import { AlsoFoundByChip } from "../AlsoFoundByChip";
import { LearnAction } from "../LearnAction";

/** Tabs mode: one tab per agent; summary card plus the agent's findings as expandable cards. */
export function TabsView({
  prId,
  columns,
  streams,
  nowMs,
  alsoFound,
  onViewTrace,
  onCancel,
}: {
  prId: string;
  columns: AgentColumn[];
  streams: Record<string, RunStreamState>;
  nowMs: number;
  alsoFound: Record<string, string[]>;
  onViewTrace: (runId: string) => void;
  onCancel: (runId: string) => void;
}) {
  const t = useTranslations("runs");
  const [picked, setPicked] = React.useState<string | null>(null);
  const action = useFindingAction();
  const active = columns.find((c) => c.run_id === picked) ?? columns[0];
  if (!active) return null;

  return (
    <div style={s.tabsBody}>
      <Tabs
        pad="0"
        value={active.run_id}
        onChange={setPicked}
        tabs={columns.map((c) => ({
          key: c.run_id,
          label: c.score != null && c.status === "done" ? `${c.agent_name} · ${c.score}` : c.agent_name,
        }))}
      />
      <AgentSummaryCard
        column={active}
        elapsed={elapsedSeconds(active.started_at, nowMs)}
        lastLine={streams[active.run_id]?.lastLine ?? null}
        onViewTrace={onViewTrace}
        onCancel={onCancel}
      />
      {active.status === "done" && active.findings.length === 0 && (
        <div style={s.hint}>{t("column.noFindings")}</div>
      )}
      {active.findings.map((f) => (
        <div key={f.id} style={s.findingWrap}>
          <FindingCard
            f={f}
            prId={prId}
            pending={action.isPending && action.variables?.findingId === f.id}
            onAction={(kind, reply) =>
              action.mutate({ findingId: f.id, action: kind, reply, prId })
            }
            extraActions={<LearnAction />}
          />
          <AlsoFoundByChip names={alsoFound[f.id]} />
        </div>
      ))}
    </div>
  );
}
