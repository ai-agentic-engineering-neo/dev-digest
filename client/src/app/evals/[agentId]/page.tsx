/* Route: /evals/:agentId — one agent's eval history: metric cards with trend,
   regression alert, runs table with compare. The range lives in ?days=. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { AgentEvalView } from "./_components/AgentEvalView";

export default function AgentEvalPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const t = useTranslations("eval");
  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbEvalDashboard"), href: "/evals" },
    { label: t("page.crumbAgent") },
  ];
  return (
    <AppShell crumb={crumb}>
      <AgentEvalView agentId={agentId} />
    </AppShell>
  );
}
