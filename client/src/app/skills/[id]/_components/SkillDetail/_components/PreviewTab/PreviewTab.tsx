"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillDraft } from "@/app/skills/_components/skill-draft";
import { s } from "./styles";

/** The saved body, which is what a reviewing agent receives. */
export function PreviewTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const draft = useSkillDraft(skill.id);
  return (
    <div style={s.wrap}>
      <h2 style={s.h2}>{t("previewTab.title")}</h2>
      <p style={s.caption}>{t("previewTab.caption")}</p>
      {draft.body !== undefined && draft.body !== skill.body && (
        <p style={s.unsaved}>{t("previewTab.unsaved")}</p>
      )}
      <Card>
        {/* `dd-md-doc`: the document type scale of a skill body (vendor/ui/styles.css). */}
        <div className="dd-md-doc" style={s.body}>
          <Markdown>{skill.body}</Markdown>
        </div>
      </Card>
    </div>
  );
}
