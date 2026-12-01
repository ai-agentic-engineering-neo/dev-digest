/* /skills — master-detail: searchable skill list on the left, the selected skill's
   Config / Preview / Versions on the right. "Add Skill" → create or import. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Icon, Skeleton, TextInput } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { useSkills, useUpdateSkill } from "@/lib/hooks/skills";
import { SkillCard } from "../SkillCard/SkillCard";
import { SkillDetail } from "../SkillDetail/SkillDetail";
import { SkillEditorModal } from "../SkillEditorModal";
import { ImportSkillModal } from "../ImportSkillModal";
import { s } from "./styles";

type ModalState = "create" | "import" | null;

export function SkillsListView() {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const [modal, setModal] = React.useState<ModalState>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");

  // Nothing picked yet (or the pick was deleted) → show the first skill.
  const selected = skills?.find((sk) => sk.id === selectedId) ?? skills?.[0];
  const q = query.trim().toLowerCase();
  const visible = skills?.filter(
    (sk) => [sk.name, sk.description, sk.type].some((f) => f.toLowerCase().includes(q)),
  );
  const onSaved = (skill: Skill) => {
    setSelectedId(skill.id);
    setModal(null);
  };

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {modal === "create" && <SkillEditorModal onClose={() => setModal(null)} onSaved={onSaved} />}
      {modal === "import" && <ImportSkillModal onClose={() => setModal(null)} onSaved={onSaved} />}
      <div style={s.layout}>
        <aside style={s.list}>
          <div style={s.listHead}>
            <div style={s.titleRow}>
              <h1 style={s.h1}>{t("page.heading")}</h1>
              <Dropdown
                width={220}
                align="right"
                trigger={
                  <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
                    {t("page.addSkill")}
                  </Button>
                }
                items={[
                  { label: t("page.menu.create"), icon: "Edit", onClick: () => setModal("create") },
                  { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => setModal("import") },
                ]}
              />
            </div>
            <TextInput
              value={query}
              onChange={setQuery}
              placeholder={t("page.searchPlaceholder")}
              aria-label={t("page.searchPlaceholder")}
              suffix={<Icon.Search size={14} style={{ color: "var(--text-muted)" }} />}
            />
          </div>
          <div style={s.cards}>
            {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} height={96} />)}
            {visible?.map((sk) => (
              <SkillCard
                key={sk.id}
                skill={sk}
                active={sk.id === selected?.id}
                onClick={() => setSelectedId(sk.id)}
                onToggle={(enabled) => update.mutate({ id: sk.id, patch: { enabled } })}
              />
            ))}
            {q && visible?.length === 0 && <p style={s.noMatch}>{t("community.noMatch.title")}</p>}
          </div>
        </aside>

        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}
        {skills?.length === 0 && (
          <div style={s.empty}>
            <EmptyState
              icon="Sparkles"
              title={t("page.empty.title")}
              body={t("page.empty.body")}
              cta={t("page.empty.cta")}
              onCta={() => setModal("create")}
            />
          </div>
        )}
        {selected && <SkillDetail skill={selected} onDeleted={() => setSelectedId(null)} />}
      </div>
    </AppShell>
  );
}
