/* AgentPickCard — one agent on the Configure run page: a checkbox card with the
   agent's name, its latest summary on the PR and the estimate. A checked card
   takes its position's palette entry; an unchecked one is neutral. */
"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox, Icon } from "@devdigest/ui";
import type { Agent, AgentEstimate } from "@devdigest/shared";
import { estimateParts } from "@/lib/multi-agent-run";
import { NEUTRAL_COLOR } from "../../constants";
import { agentPalette } from "../../helpers";
import { s } from "./styles";

export function AgentPickCard({
  agent,
  checked,
  position,
  estimate,
  onToggle,
}: {
  agent: Agent;
  checked: boolean;
  /** Position among the checked agents; null when unchecked. */
  position: number | null;
  estimate: AgentEstimate | undefined;
  onToggle: () => void;
}) {
  const t = useTranslations("runs");
  const entry = position === null ? null : agentPalette(position);
  const color = entry?.color ?? NEUTRAL_COLOR;
  const I = Icon[entry?.icon ?? "Cpu"];
  const parts = estimateParts(estimate);
  return (
    <div style={s.card(color, checked)}>
      <Checkbox
        checked={checked}
        onChange={onToggle}
        label={
          <span style={s.head}>
            <I size={15} style={{ color }} />
            {agent.name}
          </span>
        }
      />
      <div style={s.summary}>{estimate?.last_summary ?? agent.description}</div>
      <div style={s.estimate}>
        {parts ? t("page.estimate", parts) : t("page.noHistory")}
      </div>
    </div>
  );
}
