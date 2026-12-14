"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "../../styles";

/** "also found by: <agent names>" — names come from the run's own records. */
export function AlsoFoundByChip({ names }: { names: string[] | undefined }) {
  const t = useTranslations("runs");
  if (!names || names.length === 0) return null;
  return <span style={s.chip}>{t("results.alsoFoundBy", { names: names.join(", ") })}</span>;
}
