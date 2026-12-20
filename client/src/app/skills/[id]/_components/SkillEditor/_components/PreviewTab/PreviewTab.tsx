/* PreviewTab — the skill body rendered as Markdown, as the reviewing agent
   receives it. Read-only. */
"use client";

import { useTranslations } from "next-intl";
import { Card, Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";

interface IPreviewTabProps {
  skill: Skill;
}

export function PreviewTab({ skill }: IPreviewTabProps) {
  const t = useTranslations("skills");

  return (
    <div className="max-w-[720px]">
      <h2 className="mb-1 text-base font-bold">{t("previewTab.title")}</h2>
      <p className="mb-3.5 text-[13px] text-text-muted">{t("previewTab.subtitle")}</p>
      <Card>
        <Markdown variant="document">{skill.body}</Markdown>
      </Card>
    </div>
  );
}
