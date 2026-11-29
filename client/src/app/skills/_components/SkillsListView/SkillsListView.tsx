/* /skills — Skills Lab list (M3): a card grid with search, global enabled switches,
   a side preview, and "Add Skill" → Create skill / Import from file. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { useSkills, useUpdateSkill } from "@/lib/hooks/skills";
import { ImportSkillModal } from "./_components/ImportSkillModal";
import { SkillCard } from "./_components/SkillCard";
import { SkillEditorModal } from "./_components/SkillEditorModal";
import { SkillPreviewDrawer } from "./_components/SkillPreviewDrawer";
import { filterSkills } from "./helpers";
import { s } from "./styles";

type Editor = { mode: "create" } | { mode: "edit"; skill: Skill } | null;

export function SkillsListView() {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const [search, setSearch] = React.useState("");
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [editor, setEditor] = React.useState<Editor>(null);
  const [importing, setImporting] = React.useState(false);

  const all = skills ?? [];
  const list = filterSkills(all, search);
  // Read the previewed skill from the list so edits and toggles show at once.
  const previewed = previewId ? all.find((sk) => sk.id === previewId) : undefined;

  const openCreate = () => setEditor({ mode: "create" });

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {editor && (
        <SkillEditorModal
          skill={editor.mode === "edit" ? editor.skill : undefined}
          onClose={() => setEditor(null)}
          onSaved={(sk) => setPreviewId(sk.id)}
        />
      )}
      {importing && <ImportSkillModal onClose={() => setImporting(false)} onSaved={(sk) => setPreviewId(sk.id)} />}
      {previewed && !editor && (
        <SkillPreviewDrawer
          skill={previewed}
          onClose={() => setPreviewId(null)}
          onEdit={() => setEditor({ mode: "edit", skill: previewed })}
        />
      )}

      <div style={s.page}>
        <div style={s.header}>
          <div style={s.headerText}>
            <h1 style={s.h1}>{t("page.heading")}</h1>
            <p style={s.subtitle}>{t("page.subtitle")}</p>
          </div>
          <div style={s.search}>
            <Icon.Search size={13} style={s.searchIcon} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              style={s.searchInput}
            />
          </div>
          <Dropdown
            width={220}
            align="right"
            trigger={
              <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                {t("page.addSkill")}
              </Button>
            }
            items={[
              { label: t("page.menu.create"), icon: "Edit", onClick: openCreate },
              { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => setImporting(true) },
            ]}
          />
        </div>

        {isLoading && (
          <div style={s.grid}>
            <Skeleton height={120} />
            <Skeleton height={120} />
            <Skeleton height={120} />
          </div>
        )}
        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {!isLoading && !isError && all.length === 0 && (
          <EmptyState
            icon="Sparkles"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.empty.cta")}
            onCta={openCreate}
          />
        )}
        {all.length > 0 && list.length === 0 && (
          <EmptyState icon="Search" title={t("page.noMatch.title")} body={t("page.noMatch.body")} />
        )}
        {list.length > 0 && (
          <div style={s.grid} data-testid="skills-grid">
            {list.map((sk) => (
              <SkillCard
                key={sk.id}
                skill={sk}
                active={sk.id === previewId}
                onOpen={() => setPreviewId(sk.id)}
                onToggle={(enabled) => update.mutate({ id: sk.id, patch: { enabled } })}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
