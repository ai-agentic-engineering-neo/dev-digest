/* SkillsUsageCard — "Most-used skills": the share of the window's traced runs
   (runs whose trace lists `skills_used`) that used each skill. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { BarRow, Card, SectionLabel } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import { formatPct } from "../../helpers";
import { card } from "../../styles";

export function SkillsUsageCard({ skills }: { skills: AgentStats["skills"] }) {
  const t = useTranslations("agents");
  return (
    <Card style={card.root}>
      <div data-testid="stats-skills">
        <SectionLabel icon="Sparkles">{t("stats.skills.title")}</SectionLabel>
        {skills.traced_runs === 0 ? (
          <p style={card.empty}>{t("stats.skills.empty")}</p>
        ) : (
          <>
            {skills.items.length === 0 ? (
              <p style={card.empty}>{t("stats.skills.none")}</p>
            ) : (
              skills.items.map((sk) => (
                <BarRow key={sk.skill_id} label={sk.name} value={sk.share} max={1} suffix={formatPct(sk.share)} />
              ))
            )}
            <p style={card.footnote}>{t("stats.skills.basedOn", { count: skills.traced_runs })}</p>
          </>
        )}
      </div>
    </Card>
  );
}
