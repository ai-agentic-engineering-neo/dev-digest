/* /skills — all workspace skills as a card grid: search, "Add Skill"
   (Create / Import…), per-card enable toggle and delete. Clicking a card opens
   its detail page (/skills/:id) with the Config · Preview · Versions tabs. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "../../../../components/app-shell";
import { useDeleteSkill, useSkills, useUpdateSkill } from "../../../../lib/hooks/skills";
import { useToast } from "../../../../lib/toast";
import { SkillCard } from "../SkillCard";
import { ImportSkillDrawer } from "../ImportSkillDrawer";
import { filterSkills } from "../SkillsList/helpers";
import { s } from "./styles";

export function SkillsIndexView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const del = useDeleteSkill();
  const [query, setQuery] = React.useState("");
  const [importing, setImporting] = React.useState(false);

  const list = filterSkills(skills ?? [], query);

  const remove = (id: string, name: string) => {
    if (!window.confirm(t("card.deleteConfirm", { name }))) return;
    del.mutate(id, { onSuccess: () => toast.success(t("config.danger.deletedToast")) });
  };

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {importing && <ImportSkillDrawer onClose={() => setImporting(false)} />}
      <div style={s.page}>
        <div style={s.header}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <div style={s.search}>
            <Icon.Search size={13} style={s.searchIcon} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              style={s.searchInput}
            />
          </div>
          <Dropdown
            width={200}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.create"), icon: "Edit", onClick: () => router.push("/skills/new") },
              { label: t("page.menu.import"), icon: "Upload", onClick: () => setImporting(true) },
            ]}
          />
        </div>

        {isLoading && (
          <div style={s.grid}>
            <Skeleton height={110} />
            <Skeleton height={110} />
            <Skeleton height={110} />
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {!isLoading && !isError && (skills ?? []).length === 0 && (
          <EmptyState
            icon="Sparkles"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.empty.cta")}
            onCta={() => router.push("/skills/new")}
          />
        )}
        {(skills ?? []).length > 0 && list.length === 0 && (
          <div style={s.noMatch}>{t("page.noMatch", { query })}</div>
        )}
        {list.length > 0 && (
          <div style={s.grid}>
            {list.map((sk) => (
              <SkillCard
                key={sk.id}
                skill={sk}
                onClick={() => router.push(`/skills/${sk.id}`)}
                onToggle={(enabled) => update.mutate({ id: sk.id, patch: { enabled } })}
                onDelete={() => remove(sk.id, sk.name)}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
