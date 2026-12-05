/* SkillListCard — one row in the left-hand list. Name + enabled toggle + 2-line
   description + type badge + source chip + a stats line. Pull / accept rates
   are placeholders — the lab's observability doesn't aggregate per-skill yet,
   but the slot is kept so the UI matches the design and the chart hooks in
   later without a layout shift. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Toggle } from "@devdigest/ui";
import type { SkillWithAgentCount } from "../../../../lib/hooks/skills";
import { TYPE_BADGE } from "../SkillsView/styles";
import { s } from "./styles";

const SOURCE_ICON: Record<string, { icon: "Edit" | "Upload" | "Globe" | "ExternalLink" }> = {
  manual: { icon: "Edit" },
  extracted: { icon: "Upload" },
  community: { icon: "Globe" },
  imported_url: { icon: "ExternalLink" },
};

export function SkillListCard({
  skill,
  active,
  onClick,
  onToggle,
}: {
  skill: SkillWithAgentCount;
  active?: boolean;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const badge = TYPE_BADGE[skill.type] ?? TYPE_BADGE.custom!;
  const sourceLabel = t(
    `listItem.source.${skill.source}` as "listItem.source.manual",
  );
  const sourceIcon = SOURCE_ICON[skill.source]?.icon ?? "Edit";
  const agentWord = skill.agent_count === 1 ? "agent" : "agents";

  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        <div style={s.iconBox}>
          <Icon.Sparkles size={13} />
        </div>
        <span style={s.name}>{skill.name}</span>
        {onToggle && (
          <div onClick={(e) => e.stopPropagation()}>
            <Toggle on={skill.enabled} onChange={onToggle} size={13} />
          </div>
        )}
      </div>
      {skill.description && <div style={s.description}>{skill.description}</div>}
      <div style={s.badges}>
        <Badge color={badge.color} bg={badge.bg}>
          {skill.type}
        </Badge>
        <Badge color="var(--text-muted)" icon={sourceIcon}>
          {sourceLabel}
        </Badge>
      </div>
      <div style={s.statsRow}>
        <span>
          {skill.agent_count} {agentWord}
        </span>
        <span>· v{skill.version}</span>
      </div>
    </div>
  );
}
