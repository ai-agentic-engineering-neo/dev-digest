/* SkillDetail — right pane of /skills/:id: header (name, type, version) and
   the Config · Preview · Versions tabs. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Tabs } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillTypeBadge } from "../../../../components/skill-type-badge";
import { SKILL_TYPE_COLOR } from "../../../../lib/skills";
import { SkillConfigForm } from "../SkillConfigForm";
import { PreviewTab } from "./_components/PreviewTab";
import { VersionsTab } from "./_components/VersionsTab";
import { SKILL_TABS } from "./constants";
import { s } from "./styles";

export function SkillDetail({
  skill,
  tab,
  onTab,
}: {
  skill: Skill;
  tab: string;
  onTab: (t: string) => void;
}) {
  const t = useTranslations("skills");
  const tabs = SKILL_TABS.map((tb) => ({ key: tb.key, label: t(`detail.tabs.${tb.key}`), icon: tb.icon }));
  return (
    <>
      <div style={s.header}>
        <div style={s.iconBox(SKILL_TYPE_COLOR[skill.type])}>
          <Icon.Sparkles size={15} />
        </div>
        <h1 className="mono" style={s.h1}>
          {skill.name}
        </h1>
        <SkillTypeBadge type={skill.type} />
        <Badge mono icon="GitCommit">
          v{skill.version}
        </Badge>
      </div>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "preview" && <PreviewTab skill={skill} />}
        {tab === "versions" && <VersionsTab skill={skill} />}
        {tab !== "preview" && tab !== "versions" && <SkillConfigForm skill={skill} />}
      </div>
    </>
  );
}
