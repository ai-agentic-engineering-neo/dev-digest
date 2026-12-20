/* ColumnsView — one column per agent, in run order; scrolls sideways when the
   columns no longer fit. */
"use client";
import React from "react";
import type { AgentColumn } from "@devdigest/shared";
import { AgentColumnCard } from "../AgentColumnCard";
import { s } from "./styles";

export function ColumnsView({
  columns,
  onViewTrace,
  onShowMore,
}: {
  columns: AgentColumn[];
  onViewTrace: (column: AgentColumn) => void;
  onShowMore: (column: AgentColumn) => void;
}) {
  return (
    <div style={s.row}>
      {columns.map((c, i) => (
        <AgentColumnCard key={c.run_id} column={c} position={i} onViewTrace={onViewTrace} onShowMore={onShowMore} />
      ))}
    </div>
  );
}
