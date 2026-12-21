/* SkillEditor — /skills/:id. Left: the skill list (search, cards) and "Add
   skill". Right: the skill header and the Config / Preview tabs, kept in ?tab=.
   Mirrors the agent editor. */
"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, Skeleton, Tabs, type IconName } from "@devdigest/ui";
import { SkillTypeBadge } from "@/app/_components/SkillTypeBadge";
import { AppShell } from "@/components/app-shell";
import { SKILL_EDITOR_TABS, SKILL_TYPE_COLORS, type SkillEditorTabType } from "@/domains/skills/constants";
import { useSkillEditorTab } from "@/domains/skills/hooks/useSkillEditorTab";
import { useSkill, useSkills } from "@/domains/skills/queries";
import { filterSkills } from "@/domains/skills/utils";
import { ApiError } from "@/lib/api";
import { AddSkillMenu } from "../../../_components/AddSkillMenu";
import { SkillCard } from "../../../_components/SkillCard";
import { ConfigTab } from "./_components/ConfigTab";
import { PreviewTab } from "./_components/PreviewTab";

const TAB_ICONS: Record<SkillEditorTabType, IconName> = {
  config: "Settings",
  preview: "Eye",
};

interface ISkillEditorProps {
  skillId: string;
}

export function SkillEditor({ skillId }: ISkillEditorProps) {
  const t = useTranslations("skills");
  const router = useRouter();
  const { tab, setTab } = useSkillEditorTab();
  const {
    data: skills,
    isLoading: isSkillListLoading,
    isError: hasSkillListError,
    refetch: refetchSkillList,
  } = useSkills();
  const { data: skill, isLoading, isError, error, refetch } = useSkill(skillId);
  const [searchText, setSearchText] = useState("");

  const listedSkills = filterSkills(skills ?? [], searchText);
  const hasNoMatches = (skills ?? []).length > 0 && listedSkills.length === 0;

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? t("detail.crumbSkill") },
  ];

  const tabs = SKILL_EDITOR_TABS.map((tabKey) => {
    return { key: tabKey, label: t(`detail.tabs.${tabKey}`), icon: TAB_ICONS[tabKey] };
  });

  const handleRetry = () => {
    void refetch();
  };

  const handleRetrySkillList = () => {
    void refetchSkillList();
  };

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSearchText(event.target.value);
  };

  if (isError || (!isLoading && !skill)) {
    const isNotFound = error instanceof ApiError && error.status === 404;

    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={isNotFound ? t("detail.notFound.title") : t("detail.loadError")}
          body={isNotFound ? t("detail.notFound.body") : error?.message}
          onRetry={isNotFound ? undefined : handleRetry}
        />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div className="flex h-[calc(100vh-52px)]">
        <div className="flex w-[290px] shrink-0 flex-col border-r border-border bg-bg-surface">
          <div className="px-3.5 pb-2.5 pt-3.5">
            <div className="mb-3 flex items-center gap-2">
              <h1 className="flex-1 text-base font-bold">{t("detail.listTitle")}</h1>
              <AddSkillMenu />
            </div>
            <div className="flex items-center gap-2 rounded-[7px] border border-border bg-bg-primary px-2.5 py-1.5">
              <Icon.Search size={13} className="text-text-muted" />
              <input
                value={searchText}
                onChange={handleSearchChange}
                placeholder={t("page.searchPlaceholder")}
                aria-label={t("page.searchPlaceholder")}
                className="min-w-0 flex-1 border-none bg-transparent text-xs leading-normal text-text-primary outline-none"
              />
            </div>
          </div>
          <div className="flex-1 overflow-auto px-2.5 pb-2.5">
            {isSkillListLoading && (
              <div className="flex flex-col gap-2">
                <Skeleton height={96} />
                <Skeleton height={96} />
                <Skeleton height={96} />
              </div>
            )}
            {hasSkillListError && (
              <div role="alert" className="flex flex-col items-start gap-2 px-1 py-3">
                <p className="text-xs text-text-muted">{t("detail.listLoadError")}</p>
                <Button kind="secondary" size="sm" icon="RefreshCw" onClick={handleRetrySkillList}>
                  {t("detail.listRetry")}
                </Button>
              </div>
            )}
            {hasNoMatches && <p className="px-1 py-3 text-xs text-text-muted">{t("page.noMatch.title")}</p>}
            {listedSkills.map((listedSkill) => {
              const handleOpen = () => {
                router.push(`/skills/${listedSkill.id}?tab=${tab}`);
              };

              return (
                <SkillCard
                  key={listedSkill.id}
                  skill={listedSkill}
                  isActive={listedSkill.id === skillId}
                  isCompact
                  onOpen={handleOpen}
                />
              );
            })}
          </div>
        </div>

        {isLoading || !skill ? (
          <div className="flex flex-1 flex-col gap-4 p-7">
            <Skeleton height={24} width={240} />
            <Skeleton height={200} />
          </div>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2.5 px-6 pt-3.5">
              <div
                className="grid size-[26px] place-items-center rounded-[7px]"
                style={{ color: SKILL_TYPE_COLORS[skill.type], backgroundColor: `${SKILL_TYPE_COLORS[skill.type]}1f` }}
              >
                <Icon.Sparkles size={15} />
              </div>
              <h1 className="mono text-base font-bold">{skill.name}</h1>
              <SkillTypeBadge type={skill.type} />
              <Badge color="var(--text-secondary)" icon="GitCommit">
                {t("detail.version", { version: skill.version })}
              </Badge>
              {!skill.enabled && <Badge color="var(--text-muted)">{t("detail.disabled")}</Badge>}
            </div>
            <div className="mt-3">
              <Tabs tabs={tabs} value={tab} onChange={setTab} pad="0 24px" />
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-6">
              {tab === "config" && <ConfigTab key={skill.id} skill={skill} />}
              {tab === "preview" && <PreviewTab skill={skill} />}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
