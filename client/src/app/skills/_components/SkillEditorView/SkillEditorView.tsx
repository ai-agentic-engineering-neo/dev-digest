/* SkillEditorView — /skills/:id. Agent-editor layout: the skills list on the
   left, the selected skill on the right with Config · Preview · Versions ·
   Stats tabs (tab lives in ?tab=). `new` opens a blank Config form. */
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, EmptyState, ErrorState, Icon, Skeleton, Tabs } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { useSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { SkillsSidebar } from "../SkillsSidebar";
import { SkillForm } from "./_components/SkillForm";
import { PreviewTab } from "./_components/PreviewTab";
import { VersionsTab } from "./_components/VersionsTab";
import { StatsTab } from "./_components/StatsTab";
import { NEW_SKILL_ID, SKILL_TABS } from "./constants";
import { resolveSkillTab } from "./helpers";

export function SkillEditorView({ id }: { id: string }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const search = useSearchParams();
  const isNew = id === NEW_SKILL_ID;
  const tab = resolveSkillTab(search.get("tab"));
  const { data: skill, isLoading, isError, error, refetch } = useSkill(isNew ? null : id);
  const notFound = isError && error instanceof ApiError && error.status === 404;

  const setTab = (next: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: isNew ? t("editor.crumbNew") : (skill?.name ?? "…") },
  ];
  const tabs = SKILL_TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));

  let pane: React.ReactNode;
  if (isNew) {
    pane = (
      <div className="flex-1 overflow-auto px-7 py-5">
        <SkillForm />
      </div>
    );
  } else if (notFound) {
    pane = <EmptyState icon="Sparkles" title={t("editor.notFoundTitle")} body={t("editor.notFoundBody")} />;
  } else if (isError) {
    pane = <ErrorState body={t("editor.loadError")} onRetry={() => refetch()} />;
  } else if (isLoading || !skill) {
    pane = (
      <div className="flex flex-col gap-4 p-7" data-testid="skill-editor-loading">
        <Skeleton height={28} width={260} />
        <Skeleton height={64} />
        <Skeleton height={320} />
      </div>
    );
  } else {
    pane = (
      <>
        <div className="flex shrink-0 items-center gap-3 px-7 pt-4">
          <Icon.Sparkles size={18} className="text-accent" />
          <h1 className="font-mono text-lg font-bold text-text-primary">{skill.name}</h1>
          <SkillTypeBadge type={skill.type} />
          <Badge color="var(--text-secondary)" mono>
            {t("editor.version", { version: skill.version })}
          </Badge>
          {!skill.enabled && <Badge color="var(--text-muted)">{t("card.disabled")}</Badge>}
        </div>
        <div className="mt-3 shrink-0">
          <Tabs tabs={tabs} value={tab} onChange={setTab} pad="0 20px" />
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-7 py-5">
          {tab === "config" && <SkillForm key={`${skill.id}:${skill.version}`} skill={skill} />}
          {tab === "preview" && <PreviewTab skill={skill} />}
          {tab === "versions" && <VersionsTab skill={skill} />}
          {tab === "stats" && <StatsTab skill={skill} />}
        </div>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div className="flex h-[calc(100vh-52px)]">
        <SkillsSidebar activeId={isNew ? null : id} tab={tab} />
        <div className="flex min-w-0 flex-1 flex-col">{pane}</div>
      </div>
    </AppShell>
  );
}
