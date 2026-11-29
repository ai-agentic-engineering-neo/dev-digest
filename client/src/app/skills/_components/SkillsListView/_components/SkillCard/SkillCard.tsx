/* SkillCard — one skill in the Skills grid: name, type, description, global enabled
   switch. A click (or Enter/Space) opens the preview drawer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { skillTypeColor } from "@/lib/skill-type";
import { sourceBadgeColor } from "@/app/skills/helpers";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onOpen,
  onToggle,
}: {
  skill: Skill;
  active?: boolean;
  onOpen?: () => void;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const color = skillTypeColor(skill.type);
  const sourceColor = sourceBadgeColor(skill.source);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen?.();
    }
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      data-testid="skill-card"
      data-skill-name={skill.name}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      style={s.card(!!active, skill.enabled)}
    >
      <div style={s.headerRow}>
        <div style={s.iconBox}>
          <Icon.Sparkles size={14} />
        </div>
        <span className="mono" style={s.name} title={skill.name}>
          {skill.name}
        </span>
        {onToggle && (
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Toggle
              on={skill.enabled}
              onChange={onToggle}
              size={14}
              label={t("card.enabledToggle", { name: skill.name })}
            />
          </div>
        )}
      </div>
      <div style={s.description}>{skill.description || t("card.noDescription")}</div>
      <div style={s.metaRow}>
        <Badge color={color}>{t(`listItem.type.${skill.type}`)}</Badge>
        {sourceColor && <Badge color={sourceColor}>{t(`listItem.source.${skill.source}`)}</Badge>}
        <span className="mono" style={s.meta}>
          {t("preview.version", { version: skill.version })}
        </span>
        {skill.agent_count != null && (
          <span style={s.meta}>{t("card.agentCount", { count: skill.agent_count })}</span>
        )}
      </div>
    </div>
  );
}
