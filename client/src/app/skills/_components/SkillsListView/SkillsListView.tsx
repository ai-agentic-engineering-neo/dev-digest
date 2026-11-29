/* SkillsListView — /skills: header, search, "Add skill" (create / import),
   grid of SkillCards and the preview drawer (open skill lives in ?skill=). */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { useSkills, useUpdateSkill } from "@/lib/hooks/skills";
import { SkillCard } from "../SkillCard";
import { SkillPreviewDrawer } from "../SkillPreviewDrawer";
import { ImportSkillModal } from "../ImportSkillModal";
import { SKELETON_COUNT, SKILL_PARAM } from "./constants";
import { filterSkills } from "@/lib/skills";
import { skillsHref } from "./helpers";

export function SkillsListView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const params = useSearchParams();
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const [query, setQuery] = React.useState("");
  const [importing, setImporting] = React.useState(false);

  const selectedId = params.get(SKILL_PARAM);
  const selected = skills?.find((s) => s.id === selectedId);
  const list = filterSkills(skills ?? [], query);
  const openSkill = (id: string | null) => router.replace(skillsHref(params.toString(), SKILL_PARAM, id));
  const toggle = (id: string, enabled: boolean) => update.mutate({ id, patch: { enabled } });
  const create = () => router.push("/skills/new");

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {importing && <ImportSkillModal onClose={() => setImporting(false)} />}
      {selected && <SkillPreviewDrawer skill={selected} onClose={() => openSkill(null)} />}

      <div className="mx-auto max-w-[1180px] px-7 pb-10 pt-6">
        <div className="mb-5 flex items-end gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-bold tracking-tight text-text-primary">{t("page.heading")}</h1>
            <p className="mt-1 max-w-[640px] text-[13px] text-text-secondary">{t("page.subtitle")}</p>
          </div>
          <label className="flex w-[240px] items-center gap-2 rounded-md border border-border bg-bg-surface px-2.5 py-1.5 text-text-muted">
            <Icon.Search size={13} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              className="w-full bg-transparent text-[12.5px] text-text-primary outline-none placeholder:text-text-muted"
            />
          </label>
          <Dropdown
            width={230}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.create"), icon: "Edit", onClick: create },
              { label: t("page.menu.import"), icon: "Upload", onClick: () => setImporting(true) },
            ]}
          />
        </div>

        {isLoading && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {Array.from({ length: SKELETON_COUNT }, (_, i) => (
              <Skeleton key={i} height={120} />
            ))}
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {!isLoading && !isError && (skills ?? []).length === 0 && (
          <EmptyState icon="Sparkles" title={t("page.empty.title")} body={t("page.empty.body")} cta={t("page.empty.cta")} onCta={create} />
        )}
        {!isLoading && !isError && (skills ?? []).length > 0 && list.length === 0 && (
          <p className="py-10 text-center text-[13px] text-text-muted">{t("page.noMatch", { query })}</p>
        )}
        {list.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {list.map((s) => (
              <SkillCard key={s.id} skill={s} active={s.id === selectedId} onOpen={openSkill} onToggle={toggle} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
