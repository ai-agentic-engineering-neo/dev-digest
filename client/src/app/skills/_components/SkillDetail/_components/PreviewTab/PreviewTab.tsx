/* PreviewTab — the skill exactly as the reviewing model receives it: the
   rendered `### Skill:` block (same format as reviewer-core). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { renderSkillBlock } from "../../../../../../lib/skills";
import { s } from "./styles";

export function PreviewTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  return (
    <div style={s.wrap}>
      <h2 style={s.h2}>{t("preview.title")}</h2>
      <p style={s.subtitle}>{t("preview.subtitle")}</p>
      {!skill.enabled && <div style={s.note}>{t("preview.disabledNote")}</div>}
      <div style={s.card}>
        <Markdown>{renderSkillBlock(skill)}</Markdown>
      </div>
    </div>
  );
}
