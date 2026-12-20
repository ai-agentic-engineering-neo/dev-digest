/* SkillTypeBadge — the colored type label of a skill (rubric, convention,
   security, custom). Used on the Skills pages and in the agent's Skills tab. */
"use client";

import { useTranslations } from "next-intl";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE_COLORS, SKILL_TYPE_LABEL_KEYS } from "@/domains/skills/constants";

interface ISkillTypeBadgeProps {
  type: SkillType;
}

export function SkillTypeBadge({ type }: ISkillTypeBadgeProps) {
  const t = useTranslations("skills");
  const color = SKILL_TYPE_COLORS[type];

  return (
    <span
      className="inline-flex shrink-0 items-center rounded px-[7px] py-px text-[10.5px] font-semibold"
      style={{ color, backgroundColor: `${color}1a` }}
    >
      {t(SKILL_TYPE_LABEL_KEYS[type])}
    </span>
  );
}
