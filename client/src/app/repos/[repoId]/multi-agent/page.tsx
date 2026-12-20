/* Multi-Agent Review — /repos/:repoId/multi-agent. Configure run: pick a PR
   and agents, launch them as one multi-run. */
"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ConfigureRun } from "./_components/ConfigureRun";

export default function MultiAgentConfigurePage() {
  const t = useTranslations("runs");
  const { repoId } = useParams<{ repoId: string }>();
  const { repos } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repo = repos.find((r) => r.id === repoId) ?? null;
  const crumb = [{ label: repo?.full_name ?? repoId, mono: true }, { label: t("page.crumb") }];

  return (
    <AppShell crumb={crumb}>
      {repoNotFound ? (
        <RepoNotFound />
      ) : (
        <Suspense>
          <ConfigureRun repoId={repoId} />
        </Suspense>
      )}
    </AppShell>
  );
}
