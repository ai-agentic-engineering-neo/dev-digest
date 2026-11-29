import React from "react";
import { Icon } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPE_COLORS } from "@/components/skill-type-badge";
import { s } from "./styles";

/** The type-coloured box that stands for a skill. Decorative. */
export function SkillTypeIcon({ type, size = 14 }: { type: SkillType; size?: number }) {
  const { color, bg } = SKILL_TYPE_COLORS[type];
  return (
    <div aria-hidden="true" style={{ ...s.box, color, background: bg }}>
      <Icon.Sparkles size={size} />
    </div>
  );
}
