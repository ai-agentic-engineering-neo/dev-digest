"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { useSkills, useToggleSkill } from "@/lib/hooks/skills";
import { OpenImportContext } from "@/app/skills/_components/open-import";
import { ImportModal } from "../ImportModal";
import { SkillsList } from "../SkillsList";
import { s } from "./styles";

/** Master-detail shell of the skills routes: the list on the left, the route's pane on the right. */
export function SkillsLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const { id } = useParams<{ id?: string }>();
  const tab = useSearchParams().get("tab");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const toggle = useToggleSkill();
  const [importing, setImporting] = React.useState(false);
  const openImport = React.useCallback(() => setImporting(true), []);

  const active = skills?.find((sk) => sk.id === id);
  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    ...(id ? [{ label: active?.name ?? t("detail.crumbSkill"), mono: !!active }] : []),
  ];

  return (
    <AppShell crumb={crumb}>
      {importing && <ImportModal onClose={() => setImporting(false)} />}
      <div style={s.split}>
        <div style={s.left}>
          <SkillsList
            skills={skills ?? []}
            isLoading={isLoading}
            isError={isError && !skills}
            activeId={id}
            onRetry={() => void refetch()}
            onSelect={(skillId) => router.push(`/skills/${skillId}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`)}
            onToggle={(skillId, enabled) => void toggle(skillId, enabled)}
            onCreate={() => router.push("/skills?new=1")}
            onImport={openImport}
          />
        </div>
        <div style={s.right}>
          <OpenImportContext.Provider value={openImport}>{children}</OpenImportContext.Provider>
        </div>
      </div>
    </AppShell>
  );
}
