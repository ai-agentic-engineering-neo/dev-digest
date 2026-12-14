"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { MultiAgentRunListItem } from "@devdigest/shared";
import { s } from "../../styles";

/** Switch to any earlier multi-agent run of the same PR. */
export function EarlierRunsSelect({
  runs,
  currentId,
  onSelect,
}: {
  runs: MultiAgentRunListItem[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("runs");
  if (runs.length === 0) return null;
  return (
    <label style={s.selectLabel}>
      {t("results.earlierRuns")}
      <select value={currentId} onChange={(e) => onSelect(e.target.value)} style={s.select}>
        {runs.map((r) => (
          <option key={r.id} value={r.id}>
            {t("results.earlierRun", {
              when: new Date(r.ran_at).toLocaleString(),
              status: t(`results.status.${r.status}`),
              count: r.agent_count,
            })}
          </option>
        ))}
      </select>
    </label>
  );
}
