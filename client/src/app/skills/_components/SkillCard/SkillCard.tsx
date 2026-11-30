"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "../../../../components/skill-type-badge";
import { s } from "./styles";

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
  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        {/* A real button so the card is reachable by keyboard; its click bubbles to the card. */}
        <button type="button" aria-pressed={!!active} style={s.name}>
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
      <SkillTypeBadge type={skill.type} />
    </div>
  );
}
