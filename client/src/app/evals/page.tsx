/* Route: /evals — Eval Dashboard: every agent with eval cases, its latest run,
   the newest runs across agents, and "Run all agents". */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { EvalDashboard } from "./_components/EvalDashboard";

export default function EvalsPage() {
  const t = useTranslations("eval");
  const crumb = [{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }];
  return (
    <AppShell crumb={crumb}>
      <EvalDashboard />
    </AppShell>
  );
}
