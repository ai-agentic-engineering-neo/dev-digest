/* Route: /ci-runs — CI runs of every agent, with filters and auto-refresh. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { CiRunsView } from "./_components/CiRunsView";

export default function CiRunsPage() {
  const t = useTranslations("ci");
  const crumb = [{ label: t("page.crumbGlobal") }, { label: t("page.crumb") }];
  return (
    <AppShell crumb={crumb}>
      <CiRunsView />
    </AppShell>
  );
}
