"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";

const TYPE_COLOR: Record<SkillType, { fg: string; bg: string }> = {
  rubric: { fg: "var(--accent-text)", bg: "var(--accent-bg)" },
  convention: { fg: "var(--ok)", bg: "var(--ok-bg)" },
  security: { fg: "var(--crit)", bg: "var(--crit-bg)" },
  custom: { fg: "var(--text-secondary)", bg: "var(--bg-hover)" },
};

/** Coloured skill-type badge (always with its label — never colour alone). */
export function SkillTypeBadge({ type }: { type: SkillType }) {
  const t = useTranslations("skills");
  return (
    <Badge color={TYPE_COLOR[type].fg} bg={TYPE_COLOR[type].bg}>
      {t(`listItem.type.${type}`)}
    </Badge>
  );
}

/** Decorative type-tinted skill icon; the type itself is conveyed by SkillTypeBadge. */
export function SkillTypeIcon({ type, size = 24 }: { type: SkillType; size?: number }) {
  return (
    <span
      aria-hidden
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: 6,
        background: TYPE_COLOR[type].bg,
        color: TYPE_COLOR[type].fg,
      }}
    >
      <Icon.Sparkles size={Math.round(size * 0.55)} />
    </span>
  );
}
