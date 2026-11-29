/* SkillsSidebar — left column of the skill editor (mirrors the agent editor):
   "Add skill" (create / import), search, and the skill list with toggle +
   delete. Selecting a skill keeps the current editor tab. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { useDeleteSkill, useSkills, useUpdateSkill } from "@/lib/hooks/skills";
import { filterSkills } from "@/lib/skills";
import { ImportSkillModal } from "../ImportSkillModal";
import { SkillListItem } from "./_components/SkillListItem";

export function SkillsSidebar({ activeId, tab }: { activeId: string | null; tab: string }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const [query, setQuery] = React.useState("");
  const [importing, setImporting] = React.useState(false);

  const list = filterSkills(skills ?? [], query);

  const remove = (id: string, name: string) => {
    if (!window.confirm(t("preview.deleteConfirm", { name }))) return;
    del.mutate(id, {
      onSuccess: () => {
        if (id === activeId) router.push("/skills");
      },
    });
  };

  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-r border-border bg-bg-surface">
      {importing && <ImportSkillModal onClose={() => setImporting(false)} />}
      <div className="px-4 pb-3 pt-4">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="flex-1 text-lg font-bold text-text-primary">{t("page.heading")}</h2>
          <Dropdown
            width={220}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.create"), icon: "Edit", onClick: () => router.push("/skills/new") },
              { label: t("page.menu.import"), icon: "Upload", onClick: () => setImporting(true) },
            ]}
          />
        </div>
        <label className="flex items-center gap-2 rounded-md border border-border bg-bg-primary px-2.5 py-1.5 text-text-muted">
          <Icon.Search size={13} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("page.searchPlaceholder")}
            aria-label={t("page.searchPlaceholder")}
            className="w-full bg-transparent text-[12.5px] text-text-primary outline-none placeholder:text-text-muted"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2.5 pb-3">
        {isLoading && (
          <div className="flex flex-col gap-2 px-1">
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {!isLoading && !isError && list.length === 0 && query && (
          <p className="px-2 py-4 text-[12px] text-text-muted">{t("page.noMatch", { query })}</p>
        )}
        {list.map((s) => (
          <SkillListItem
            key={s.id}
            skill={s}
            active={s.id === activeId}
            onOpen={() => router.push(`/skills/${s.id}?tab=${tab}`)}
            onToggle={(enabled) => update.mutate({ id: s.id, patch: { enabled } })}
            onDelete={() => remove(s.id, s.name)}
          />
        ))}
      </div>
    </aside>
  );
}
