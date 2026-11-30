/* /skills — skill cards + create / import. Clicking a card opens the preview panel. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { AppShell } from "../../../../components/app-shell";
import { useSkills, useUpdateSkill } from "../../../../lib/hooks/skills";
import { SkillCard } from "../SkillCard";
import { SkillPreview } from "../SkillPreview";
import { SkillEditorModal } from "../SkillEditorModal";
import { ImportSkillModal } from "../ImportSkillModal";
import { s } from "./styles";

type ModalState = { kind: "create" } | { kind: "edit"; skill: Skill } | { kind: "import" } | null;

export function SkillsListView() {
  const t = useTranslations("skills");
  const { data: skills, isLoading, isError, refetch } = useSkills();
  const update = useUpdateSkill();
  const [modal, setModal] = React.useState<ModalState>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const selected = skills?.find((sk) => sk.id === selectedId);
  const close = () => setModal(null);
  const onSaved = (skill: Skill) => {
    setSelectedId(skill.id);
    close();
  };

  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {(modal?.kind === "create" || modal?.kind === "edit") && (
        <SkillEditorModal
          // The editor holds a draft: a different skill must get a fresh instance.
          key={modal.kind === "edit" ? modal.skill.id : "create"}
          skill={modal.kind === "edit" ? modal.skill : undefined}
          onClose={close}
          onSaved={onSaved}
        />
      )}
      {modal?.kind === "import" && <ImportSkillModal onClose={close} onSaved={onSaved} />}
      <div style={s.layout}>
        <div style={s.main}>
          <div style={s.header}>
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
                { label: t("page.menu.create"), icon: "Edit", onClick: () => setModal({ kind: "create" }) },
                { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => setModal({ kind: "import" }) },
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
          {skills?.length === 0 && (
            <EmptyState
              icon="Sparkles"
              title={t("page.empty.title")}
              body={t("page.empty.body")}
              cta={t("page.empty.cta")}
              onCta={() => setModal({ kind: "create" })}
            />
          )}
          <div style={s.grid}>
            {skills?.map((sk) => (
              <SkillCard
                key={sk.id}
                skill={sk}
                active={sk.id === selectedId}
                onClick={() => setSelectedId(sk.id)}
                onToggle={(enabled) => update.mutate({ id: sk.id, patch: { enabled } })}
              />
            ))}
          </div>
        </div>
        {selected && (
          <SkillPreview
            skill={selected}
            onEdit={() => setModal({ kind: "edit", skill: selected })}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </AppShell>
  );
}
