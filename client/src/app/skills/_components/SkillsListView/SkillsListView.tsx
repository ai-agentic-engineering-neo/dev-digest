/* /skills — the Skills list: search, "Add skill" (create or import) and a grid
   of SkillCards. Clicking a card opens the skill editor at /skills/:id. */
"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { useSkills } from "@/domains/skills/queries";
import { filterSkills } from "@/domains/skills/utils";
import { AppShell } from "@/components/app-shell";
import { AddSkillMenu } from "../AddSkillMenu";
import { CreateSkillModal } from "../CreateSkillModal";
import { SkillCard } from "../SkillCard";

const GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3.5";

export function SkillsListView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const [searchText, setSearchText] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const allSkills = skills ?? [];
  const visibleSkills = filterSkills(allSkills, searchText);
  const hasNoSkills = !isLoading && !isError && allSkills.length === 0;
  const hasNoMatches = !isLoading && !isError && allSkills.length > 0 && visibleSkills.length === 0;

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSearchText(event.target.value);
  };

  const handleRetry = () => {
    void refetch();
  };

  const handleOpenCreate = () => {
    setIsCreateOpen(true);
  };

  const handleCloseCreate = () => {
    setIsCreateOpen(false);
  };

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {isCreateOpen && <CreateSkillModal onClose={handleCloseCreate} />}
      <div className="mx-auto max-w-[1100px] px-8 pb-11 pt-6">
        <div className="mb-5 flex items-center gap-3.5">
          <div className="flex-1">
            <h1 className="text-2xl font-bold tracking-tight">{t("page.heading")}</h1>
            <p className="mt-1 text-sm text-text-secondary">{t("page.subtitle")}</p>
          </div>
          {/* Same box as Button size="sm" (5px padding, 12.5px text, line-height 1.2), so both are 27px tall. */}
          <div className="flex w-[200px] items-center gap-2.5 rounded-[7px] border border-border bg-bg-surface px-3 py-[5px]">
            <Icon.Search size={13} className="text-text-muted" />
            <input
              value={searchText}
              onChange={handleSearchChange}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              className="flex-1 border-none bg-transparent text-[12.5px] leading-[1.2] text-text-primary outline-none"
            />
          </div>
          <AddSkillMenu />
        </div>

        {isLoading && (
          <div className={GRID_CLASS}>
            <Skeleton height={140} />
            <Skeleton height={140} />
            <Skeleton height={140} />
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={handleRetry} />}
        {hasNoSkills && (
          <EmptyState
            icon="Sparkles"
            title={t("page.empty.title")}
            body={t("page.emptyCreate.body")}
            cta={t("page.emptyCreate.cta")}
            onCta={handleOpenCreate}
          />
        )}
        {hasNoMatches && <EmptyState icon="Search" title={t("page.noMatch.title")} body={t("page.noMatch.body")} />}
        {visibleSkills.length > 0 && (
          <div className={GRID_CLASS}>
            {visibleSkills.map((skill) => {
              const handleOpen = () => {
                router.push(`/skills/${skill.id}?tab=config`);
              };

              return <SkillCard key={skill.id} skill={skill} onOpen={handleOpen} />;
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
