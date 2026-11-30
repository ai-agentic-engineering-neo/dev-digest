"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";

const TYPE_COLOR: Record<SkillType, string> = {
  rubric: "var(--accent-text)",
  convention: "var(--ok)",
  security: "var(--crit)",
  custom: "var(--text-secondary)",
};

/** Coloured skill-type badge (always with its label — never colour alone). */
export function SkillTypeBadge({ type }: { type: SkillType }) {
  const t = useTranslations("skills");
  return <Badge color={TYPE_COLOR[type]}>{t(`listItem.type.${type}`)}</Badge>;
}
