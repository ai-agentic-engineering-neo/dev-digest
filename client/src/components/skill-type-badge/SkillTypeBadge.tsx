/* SkillTypeBadge — the coloured skill-type pill (rubric / convention /
   security / custom). Shared by the Skills page and the agent editor's
   Skills tab so both read the same colours. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE_COLOR } from "../../lib/skills";

export function SkillTypeBadge({ type }: { type: SkillType }) {
  const t = useTranslations("skills");
  const color = SKILL_TYPE_COLOR[type];
  return (
    <Badge color={color} bg={`color-mix(in srgb, ${color} 14%, transparent)`}>
      {t(`type.${type}`)}
    </Badge>
  );
}
