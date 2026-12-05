/* SkillEditor — right pane of /skills. Header (name + type + version + Run on
   evals + Delete) + Tabs (Config / Preview / Evals / Stats / Versions) + body.
   Tab state lives in the URL (?tab=) so a shared link opens the right view. */
"use client";

import React from "react";
import { Badge, Button, Icon, Tabs } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "../../../../lib/hooks/skills";
import { TYPE_BADGE } from "../SkillsView/styles";
import { TABS } from "./constants";
import { ConfigTab } from "./_components/ConfigTab";
import { PreviewTab } from "./_components/PreviewTab";
import { StatsTab } from "./_components/StatsTab";
import { EvalsTab } from "./_components/EvalsTab";
import { VersionsTab } from "./_components/VersionsTab";
import { s } from "./styles";

export function SkillEditor({
  skill,
  tab,
  onTab,
  onDeleted,
}: {
  skill: Skill;
  tab: string;
  onTab: (t: string) => void;
  onDeleted?: () => void;
}) {
  const del = useDeleteSkill();
  const badge = TYPE_BADGE[skill.type] ?? TYPE_BADGE.custom!;

  const onDelete = () => {
    if (!window.confirm(`Delete skill "${skill.name}"? This cannot be undone.`)) return;
    del.mutate(skill.id, { onSuccess: onDeleted });
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <div style={s.headerIconBox}>
          <Icon.Sparkles size={16} />
        </div>
        <span style={s.headerName}>{skill.name}</span>
        <Badge color={badge.color} bg={badge.bg}>
          {skill.type}
        </Badge>
        <Badge color="var(--text-secondary)" icon="GitBranch">
          v{skill.version}
        </Badge>
        <div style={s.headerRight}>
          <Button kind="ghost" icon="Trash" onClick={onDelete} disabled={del.isPending}>
            {del.isPending ? "Deleting…" : "Delete"}
          </Button>
          <Button kind="ghost" icon="Play" disabled title="Eval runs are coming in a later milestone">
            Run on evals
          </Button>
        </div>
      </div>
      <div style={s.tabsBar}>
        <Tabs
          tabs={TABS.map((t) => ({ key: t.key, label: t.label, icon: t.icon }))}
          value={tab}
          onChange={onTab}
          pad="0 24px"
        />
      </div>
      <div style={s.body}>
        {/* key={skill.id} re-mounts the ConfigTab so its form state resets
            from fresh props on selection change — avoids silently dropping
            the user's uncommitted edits via a prop→state useEffect. */}
        {tab === "config" && <ConfigTab key={skill.id} skill={skill} />}
        {tab === "preview" && <PreviewTab skill={skill} />}
        {tab === "evals" && <EvalsTab skill={skill} />}
        {tab === "stats" && <StatsTab skill={skill} />}
        {tab === "versions" && <VersionsTab skill={skill} />}
      </div>
    </div>
  );
}
