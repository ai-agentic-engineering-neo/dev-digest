"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";

/** "Learn" is not available yet: shown disabled, with the reason. */
export function LearnAction() {
  const t = useTranslations("runs");
  const reasonId = React.useId();
  return (
    <>
      <Button kind="ghost" size="sm" icon="Lightbulb" disabled aria-describedby={reasonId} title={t("results.learnDisabled")}>
        {t("results.learn")}
      </Button>
      <span id={reasonId} style={{ fontSize: 12, color: "var(--text-muted)" }}>
        {t("results.learnDisabled")}
      </span>
    </>
  );
}
