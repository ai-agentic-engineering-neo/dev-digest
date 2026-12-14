"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentColumn } from "@devdigest/shared";
import type { RunStreamState } from "@/lib/hooks/multi-agent";
import { elapsedSeconds } from "../../helpers";
import { s } from "../../styles";
import { AgentColumnCard } from "../AgentColumnCard";

/** One column per agent at normal width; with many agents the row scrolls horizontally. */
export function ColumnsView({
  columns,
  streams,
  nowMs,
  alsoFound,
  onViewTrace,
  onCancel,
}: {
  columns: AgentColumn[];
  streams: Record<string, RunStreamState>;
  nowMs: number;
  alsoFound: Record<string, string[]>;
  onViewTrace: (runId: string) => void;
  onCancel: (runId: string) => void;
}) {
  const t = useTranslations("runs");
  return (
    <div style={s.columns} role="region" aria-label={t("results.columnsRegion")}>
      {columns.map((c) => (
        <AgentColumnCard
          key={c.run_id}
          column={c}
          lastLine={streams[c.run_id]?.lastLine ?? null}
          elapsed={elapsedSeconds(c.started_at, nowMs)}
          alsoFound={alsoFound}
          onViewTrace={onViewTrace}
          onCancel={onCancel}
        />
      ))}
    </div>
  );
}
