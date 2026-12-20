/* AgentEditor — agent config editor (model + system prompt) and the Skills tab
   (M2: linked skills, their per-link flag and prompt order) and the Context tab
   (M5: project documents), the Evals tab (M6: regression set) and the CI tab
   (M6: Export to CI). Stats arrives later. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { ContextDocsPanel } from "@/components/context-docs";
import { CiTab } from "./_components/CiTab";
import { ConfigTab } from "./_components/ConfigTab";
import { EvalsTab } from "./_components/EvalsTab";
import { SkillsTab } from "./_components/SkillsTab";
import { TABS, type AgentTab } from "../../constants";
import { parseAgentTab } from "../../helpers";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: AgentTab; onTab: (t: AgentTab) => void }) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={(k) => onTab(parseAgentTab(k))} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "config" && <ConfigTab key={agent.id} agent={agent} />}
        {tab === "skills" && <SkillsTab key={agent.id} agentId={agent.id} />}
        {tab === "context" && <ContextDocsPanel key={agent.id} owner={{ kind: "agent", id: agent.id }} />}
        {tab === "evals" && <EvalsTab key={agent.id} agent={agent} />}
        {tab === "ci" && <CiTab key={agent.id} agent={agent} />}
      </div>
    </div>
  );
}
