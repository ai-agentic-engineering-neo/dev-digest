/* SkillTypeBadge — coloured skill-type chip. Shared by the Skills page, the
   skill editor and the agent editor's Skills tab. Reads the `skills` namespace. */
"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE_COLOR } from "./constants";

export function SkillTypeBadge({ type }: { type: SkillType }) {
  const t = useTranslations("skills");
  const color = SKILL_TYPE_COLOR[type];
  return (
    <Badge color={color} bg={`color-mix(in srgb, ${color} 12%, transparent)`}>
      {t(`type.${type}`)}
    </Badge>
  );
}
