/* CategoryCard — "Findings by category": finding counts per category in the
   window (top 5 + other) as a donut with a legend. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, Donut, SectionLabel } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import { card } from "../../styles";
import { categorySegments, formatCount } from "./helpers";

export function CategoryCard({ items }: { items: AgentStats["findings_by_category"] }) {
  const t = useTranslations("agents");
  const segments = categorySegments(items, t("stats.category.other"));
  return (
    <Card style={card.root}>
      <div data-testid="stats-categories">
        <SectionLabel icon="Tag">{t("stats.category.title")}</SectionLabel>
        {segments.length === 0 ? (
          <p style={card.empty}>{t("stats.category.empty")}</p>
        ) : (
          <Donut segments={segments} formatValue={formatCount} />
        )}
      </div>
    </Card>
  );
}
