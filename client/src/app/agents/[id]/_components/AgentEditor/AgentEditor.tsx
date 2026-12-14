/* AgentEditor — agent editor: Config (model + system prompt), Skills, Context, Evals and CI tabs.
   Tab state still lives in ?tab= for forward-compatibility. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { CiTab } from "./_components/CiTab";
import { ConfigTab } from "./_components/ConfigTab";
import { ContextTab } from "./_components/ContextTab";
import { EvalsTab } from "./_components/EvalsTab";
import { SkillsTab } from "./_components/SkillsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({
  agent,
  tab,
  onTab,
  onAddToCi,
  addToCiBlockedReason,
}: {
  agent: Agent;
  tab: string;
  onTab: (t: string) => void;
  onAddToCi?: () => void;
  addToCiBlockedReason?: string | null;
}) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "skills" ? (
          <SkillsTab agent={agent} />
        ) : tab === "context" ? (
          <ContextTab agent={agent} />
        ) : tab === "evals" ? (
          <EvalsTab agent={agent} />
        ) : tab === "ci" ? (
          <CiTab agent={agent} onAddToCi={onAddToCi} addBlockedReason={addToCiBlockedReason} />
        ) : (
          <ConfigTab agent={agent} />
        )}
      </div>
    </div>
  );
}
