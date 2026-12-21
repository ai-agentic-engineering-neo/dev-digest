/* AgentEditor — agent editor tabs: Config (model + system prompt) and Skills
   (assigned skills, in prompt order). Later milestones add Evals/Stats/CI.
   Tab state still lives in ?tab= for forward-compatibility. Both tabs stay
   mounted and the inactive one is hidden, so unsaved edits survive a tab
   switch; the Skills tab is keyed by agent, so its draft never moves to
   another agent. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ConfigTab } from "./_components/ConfigTab";
import { SkillsTab } from "./_components/SkillsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        <div hidden={tab === "skills"}>
          <ConfigTab agent={agent} />
        </div>
        <div hidden={tab !== "skills"}>
          <SkillsTab key={agent.id} agent={agent} />
        </div>
      </div>
    </div>
  );
}
