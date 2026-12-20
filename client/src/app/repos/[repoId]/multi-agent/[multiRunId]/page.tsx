/* Multi-Agent Review results — /repos/:repoId/multi-agent/:multiRunId. */
"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { MultiRunResults } from "./_components/MultiRunResults";

export default function MultiAgentResultsPage() {
  const t = useTranslations("runs");
  const { repoId, multiRunId } = useParams<{ repoId: string; multiRunId: string }>();
  const { repos } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repo = repos.find((r) => r.id === repoId) ?? null;
  const crumb = [
    { label: repo?.full_name ?? repoId, mono: true },
    { label: t("page.crumb"), href: `/repos/${repoId}/multi-agent` },
  ];

  return (
    <AppShell crumb={crumb}>
      {repoNotFound ? (
        <RepoNotFound />
      ) : (
        <Suspense>
          <MultiRunResults repoId={repoId} multiRunId={multiRunId} />
        </Suspense>
      )}
    </AppShell>
  );
}
