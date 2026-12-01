"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Markdown, Tabs } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "@/lib/hooks/skills";
import { SkillTypeBadge, SkillTypeIcon } from "@/components/skill-type-badge/SkillTypeBadge";
import { ConfigTab } from "./_components/ConfigTab/ConfigTab";
import { VersionsTab } from "./_components/VersionsTab/VersionsTab";
import { s } from "./styles";

const TABS = ["config", "preview", "versions"] as const;
type Tab = (typeof TABS)[number];

/** Right-hand pane: the selected skill's header, then Config / Preview / Versions. */
export function SkillDetail({ skill, onDeleted }: { skill: Skill; onDeleted: () => void }) {
  const t = useTranslations("skills");
  const del = useDeleteSkill();
  const [tab, setTab] = React.useState<Tab>("config");

  return (
    <section style={s.pane}>
      <header style={s.header}>
        <SkillTypeIcon type={skill.type} size={28} />
        <h1 className="mono" style={s.name}>
          {skill.name}
        </h1>
        <SkillTypeBadge type={skill.type} />
        <Badge icon="GitCommit" mono>
          {t("preview.version", { version: skill.version })}
        </Badge>
        <div style={s.actions}>
          <Button
            kind="ghost"
            size="sm"
            icon="Trash"
            loading={del.isPending}
            onClick={() => {
              if (window.confirm(t("preview.confirmDelete", { name: skill.name }))) {
                del.mutate(skill.id, { onSuccess: onDeleted });
              }
            }}
          >
            {t("preview.delete")}
          </Button>
        </div>
      </header>
      <Tabs
        tabs={TABS.map((key) => ({ key, label: t(`tabs.${key}`) }))}
        value={tab}
        onChange={(k) => setTab(k as Tab)}
        pad="0 24px"
      />
      <div style={s.body}>
        {/* Config stays mounted while hidden, so unsaved edits survive a tab switch;
            a new id or version (save, restore) starts a fresh draft. */}
        <div hidden={tab !== "config"}>
          <ConfigTab key={`${skill.id}:${skill.version}`} skill={skill} />
        </div>
        {tab === "preview" && (
          <>
            <h2 style={s.h2}>{t("previewTab.title")}</h2>
            <p style={s.sub}>{t("previewTab.subtitle")}</p>
            <div style={s.markdown}>
              <Markdown>{skill.body}</Markdown>
            </div>
          </>
        )}
        {tab === "versions" && <VersionsTab skill={skill} />}
      </div>
    </section>
  );
}
