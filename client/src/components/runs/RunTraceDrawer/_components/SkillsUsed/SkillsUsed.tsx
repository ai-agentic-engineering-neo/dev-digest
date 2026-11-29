/* SkillsUsed — the skills that went into the system message, in prompt order, with the
   version and the tokens each one added. Shown under the Skills prompt block. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SkillUsed } from "@devdigest/shared";
import { s } from "./styles";

export function SkillsUsed({ skills }: { skills: SkillUsed[] }) {
  const t = useTranslations("runs");
  return (
    <div style={s.wrap} data-testid="trace-skills-used">
      <div style={s.title}>{t("trace.prompt.skillsUsed")}</div>
      <ol style={s.list}>
        {skills.map((sk) => (
          <li key={sk.id} style={s.row}>
            <span className="mono" style={s.name}>
              {sk.name}
            </span>
            <span className="mono" style={s.muted}>
              {t("trace.prompt.skillVersion", { version: sk.version })}
            </span>
            <span className="tnum" style={s.tokens}>
              {t("trace.prompt.skillsTokens", { count: sk.tokens })}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
