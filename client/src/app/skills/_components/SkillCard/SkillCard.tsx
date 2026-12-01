"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Toggle, type IconName } from "@devdigest/ui";
import type { Skill, SkillSource } from "@devdigest/shared";
import { SkillTypeBadge, SkillTypeIcon } from "@/components/skill-type-badge/SkillTypeBadge";
import { s } from "./styles";

const SOURCE_ICON: Record<SkillSource, IconName> = {
  manual: "Edit",
  imported_file: "Upload",
  imported_url: "ExternalLink",
  extracted: "Zap",
  community: "Users",
};

export function SkillCard({
  skill,
  active,
  onClick,
  onToggle,
}: {
  skill: Skill;
  active?: boolean;
  onClick: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const SourceIcon = Icon[SOURCE_ICON[skill.source]];
  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        <SkillTypeIcon type={skill.type} />
        {/* A real button so the card is reachable by keyboard; its click bubbles to the card. */}
        <button type="button" aria-pressed={!!active} className="mono" style={s.name}>
          {skill.name}
        </button>
        <div onClick={(e) => e.stopPropagation()}>
          <Toggle
            on={skill.enabled}
            onChange={onToggle}
            size={14}
            label={t("card.toggle", { name: skill.name })}
          />
        </div>
      </div>
      <div style={s.description}>{skill.description}</div>
      <div style={s.meta}>
        <SkillTypeBadge type={skill.type} />
        <span style={s.source}>
          <SourceIcon size={12} aria-hidden />
          {t(`listItem.source.${skill.source}`)}
        </span>
      </div>
    </div>
  );
}
