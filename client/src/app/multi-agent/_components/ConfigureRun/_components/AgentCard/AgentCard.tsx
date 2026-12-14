"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@devdigest/ui";
import type { Agent, AgentEstimate } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { s } from "../../styles";

export function AgentCard({
  agent,
  estimate,
  checked,
  onChange,
}: {
  agent: Agent;
  estimate: AgentEstimate | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useTranslations("runs");
  const hasEstimate = estimate?.duration_ms != null;
  const seconds = hasEstimate ? Math.max(1, Math.round((estimate?.duration_ms ?? 0) / 1000)) : 0;
  return (
    <div style={{ ...s.card, ...(checked ? s.cardChecked : {}) }}>
      <Checkbox
        checked={checked}
        onChange={onChange}
        label={<span style={s.agentName}>{agent.name}</span>}
      />
      <div style={s.description}>{agent.description}</div>
      <div style={s.estimate}>
        {hasEstimate
          ? `${t("configure.estimateDuration", { seconds })} · ${formatCost(estimate?.cost_usd)}`
          : t("configure.noEstimate")}
      </div>
    </div>
  );
}
