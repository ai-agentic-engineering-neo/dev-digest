/* SkillCard — one skill in the Skills list: type-tinted icon, mono name,
   enabled toggle, one-line description, type + origin, linked-agent count. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Badge, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "../../../../components/skill-type-badge";
import { SKILL_TYPE_COLOR, needsVetting, skillOrigin } from "../../../../lib/skills";
import { ORIGIN_ICON } from "./constants";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
  onToggle,
  onDelete,
}: {
  skill: Skill;
  active?: boolean;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
  /** Shows a trash button; the caller confirms and deletes. */
  onDelete?: () => void;
}) {
  const t = useTranslations("skills");
  const origin = skillOrigin(skill.source);
  const OriginIcon = Icon[ORIGIN_ICON[origin]];
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={active ? "true" : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter") onClick?.();
      }}
      style={s.card(!!active, skill.enabled)}
    >
      <div style={s.headerRow}>
        <div style={s.iconBox(SKILL_TYPE_COLOR[skill.type])}>
          <Icon.Sparkles size={14} />
        </div>
        <span className="mono" style={s.name}>
          {skill.name}
        </span>
        {onToggle && (
          <div onClick={(e) => e.stopPropagation()} title={t("card.toggleLabel", { name: skill.name })}>
            <Toggle on={skill.enabled} onChange={onToggle} size={14} />
          </div>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title={t("card.delete", { name: skill.name })}
            aria-label={t("card.delete", { name: skill.name })}
            style={s.trash}
          >
            <Icon.Trash size={14} />
          </button>
        )}
      </div>
      <div style={s.description}>{skill.description || t("card.noDescription")}</div>
      <div style={s.metaRow}>
        <SkillTypeBadge type={skill.type} />
        <span style={s.origin}>
          <OriginIcon size={12} />
          {t(`origin.${origin}`)}
        </span>
        {needsVetting(skill) && (
          <span title={t("card.vettingTitle")}>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
              {t("card.needsVetting")}
            </Badge>
          </span>
        )}
      </div>
      <div style={s.footer}>{t("card.agents", { count: skill.agent_count ?? 0 })}</div>
    </div>
  );
}
