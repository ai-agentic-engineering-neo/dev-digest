"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState } from "@devdigest/ui";
import { useSkills } from "@/lib/hooks/skills";
import { useOpenImport } from "@/app/skills/_components/open-import";
import { ConfigTab } from "../ConfigTab";
import { s } from "./styles";

/** Right pane of /skills: the creation form, the empty state, or a prompt to pick a skill. */
export function SkillsHome() {
  const t = useTranslations("skills");
  const router = useRouter();
  const creating = useSearchParams().get("new") != null;
  const { data: skills } = useSkills();
  const openImport = useOpenImport();

  if (creating) {
    return (
      <div style={s.scroll}>
        <ConfigTab />
      </div>
    );
  }

  // The list reports loading and errors itself.
  if (!skills) return null;

  if (skills.length > 0) {
    return <EmptyState icon="Sparkles" title={t("page.selectPrompt.title")} body={t("page.selectPrompt.body")} />;
  }

  return (
    <div style={s.scroll}>
      <EmptyState icon="Sparkles" title={t("page.empty.title")} body={t("page.empty.body")} />
      <div style={s.actions}>
        <Button kind="primary" icon="Plus" onClick={() => router.push("/skills?new=1")}>
          {t("page.empty.cta")}
        </Button>
        <Button kind="secondary" icon="Upload" onClick={openImport}>
          {t("page.empty.import")}
        </Button>
      </div>
    </div>
  );
}
