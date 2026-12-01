"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton, Tabs } from "@devdigest/ui";
import { SkillTypeBadge } from "@/components/skill-type-badge";
import { ApiError } from "@/lib/api";
import { useSkill } from "@/lib/hooks/skills";
// The form is shared with the creation pane of the parent route.
import { ConfigTab } from "@/app/skills/_components/ConfigTab";
import { SkillTypeIcon } from "@/app/skills/_components/SkillTypeIcon";
import { EvalsTab } from "./_components/EvalsTab";
import { PreviewTab } from "./_components/PreviewTab";
import { StatsTab } from "./_components/StatsTab";
import { VersionsTab } from "./_components/VersionsTab";
import { SKILL_TABS, type SkillTab } from "./constants";
import { s } from "./styles";

export function SkillDetail({
  id,
  tab,
  onTab,
}: {
  id: string;
  tab: SkillTab;
  onTab: (tab: string) => void;
}) {
  const t = useTranslations("skills");
  const { data: skill, isLoading, error, refetch } = useSkill(id);

  if (!skill) {
    if (isLoading) {
      return (
        <div style={s.loading}>
          <Skeleton height={24} width={240} />
          <Skeleton height={200} />
        </div>
      );
    }
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <ErrorState
        fullScreen
        title={missing ? t("detail.notFound.title") : t("detail.loadError")}
        body={missing ? t("detail.notFound.body") : error?.message}
        onRetry={missing ? undefined : () => void refetch()}
      />
    );
  }

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <SkillTypeIcon type={skill.type} size={15} />
        <h1 className="mono" style={s.h1}>
          {skill.name}
        </h1>
        <SkillTypeBadge type={skill.type} size="md" />
        <Badge icon="GitCommit">{t("preview.version", { version: skill.version })}</Badge>
        {/* The title sits on the wrapper: a disabled button gets no hover events everywhere. */}
        <span style={s.run} title={t("detail.evalsSoon")}>
          <Button kind="secondary" size="sm" icon="Play" disabled>
            {t("detail.runOnEvals")}
          </Button>
        </span>
      </div>
      <div style={s.tabs}>
        <Tabs
          tabs={SKILL_TABS.map((key) => ({ key, label: t(`detail.tabs.${key}`) }))}
          value={tab}
          onChange={onTab}
        />
      </div>
      <div style={s.body}>
        {tab === "config" && <ConfigTab skill={skill} />}
        {tab === "preview" && <PreviewTab skill={skill} />}
        {tab === "evals" && <EvalsTab />}
        {tab === "stats" && <StatsTab skillId={skill.id} />}
        {tab === "versions" && <VersionsTab skill={skill} />}
      </div>
    </div>
  );
}
