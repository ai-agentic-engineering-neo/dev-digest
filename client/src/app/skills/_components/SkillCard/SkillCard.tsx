"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Toggle } from "@devdigest/ui";
import type { SkillListItem } from "@devdigest/shared";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { formatPercent } from "@/lib/format";
import { SkillTypeIcon } from "../SkillTypeIcon";
import { SOURCE_ICONS } from "./constants";
import { acceptTone } from "./helpers";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
  onToggle,
}: {
  skill: SkillListItem;
  active?: boolean;
  onClick: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const SourceIcon = Icon[SOURCE_ICONS[skill.source]];
  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        <SkillTypeIcon type={skill.type} />
        {/* The button makes the card reachable by keyboard; its click bubbles to the card. */}
        <button type="button" className="mono" aria-current={active ? "true" : undefined} style={s.name}>
          {skill.name}
        </button>
        <div onClick={(e) => e.stopPropagation()}>
          <Toggle
            on={skill.enabled}
            onChange={onToggle}
            size={14}
            label={t("listItem.enabledToggle", { name: skill.name })}
          />
        </div>
      </div>
      <div style={s.description}>{skill.description || t("listItem.noDescription")}</div>
      <div style={s.meta}>
        <SkillTypeBadge type={skill.type} />
        <span style={s.source}>
          <SourceIcon size={11} aria-hidden="true" />
          {t(`listItem.source.${skill.source}`)}
        </span>
      </div>
      {skill.used_by_count > 0 && (
        <div className="tnum" style={s.footer}>
          <span>{t("listItem.usedBy", { count: skill.used_by_count })}</span>
          <span>{t("listItem.pull", { value: formatPercent(skill.pull_rate) })}</span>
          <span style={s.accept(acceptTone(skill.accept_rate))}>
            {t("listItem.accept", { value: formatPercent(skill.accept_rate) })}
          </span>
        </div>
      )}
    </div>
  );
}
