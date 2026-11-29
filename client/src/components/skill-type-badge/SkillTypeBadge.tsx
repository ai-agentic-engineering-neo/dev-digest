"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE_COLORS } from "./constants";
import { s } from "./styles";

/** `sm` sits in lists and cards, `md` next to a title. */
export function SkillTypeBadge({ type, size = "sm" }: { type: SkillType; size?: "sm" | "md" }) {
  const t = useTranslations("skills");
  const { color, bg } = SKILL_TYPE_COLORS[type];
  return (
    <Badge color={color} bg={bg} style={s[size]}>
      {t(`listItem.type.${type}`)}
    </Badge>
  );
}
