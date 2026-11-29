/* SkillSourceLabel — icon + translated source ("Manual", "Imported", …). */
"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { SkillSource } from "@devdigest/shared";
import { SOURCE_ICON } from "./constants";

export function SkillSourceLabel({ source }: { source: SkillSource }) {
  const t = useTranslations("skills");
  const I = Icon[SOURCE_ICON[source]];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
      <I size={11} />
      {t(`source.${source}`)}
    </span>
  );
}
