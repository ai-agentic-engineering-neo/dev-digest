"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SkillsLayout } from "../SkillsLayout";
import { SkillConfigForm } from "../SkillConfigForm";
import { s } from "./styles";

/** /skills/new: create a skill by hand (name, directive description, type, body). */
export function NewSkillView() {
  const t = useTranslations("skills");
  return (
    <SkillsLayout
      crumb={[
        { label: t("page.crumbLab") },
        { label: t("page.crumbSkills"), href: "/skills" },
        { label: t("page.crumbNew") },
      ]}
    >
      <div style={s.body}>
        <SkillConfigForm />
      </div>
    </SkillsLayout>
  );
}
