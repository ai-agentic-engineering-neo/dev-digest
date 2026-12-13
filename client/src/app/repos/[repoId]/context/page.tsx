/* Project Context — /repos/:repoId/context. Browse the repository's project
   documents, preview one and see which agents use it. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ProjectContextView } from "./_components/ProjectContextView";

export default function ProjectContextPage() {
  const t = useTranslations("context");
  const { repoId } = useParams<{ repoId: string }>();
  const { repos, reposLoaded } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repo = repos.find((r) => r.id === repoId) ?? null;
  const crumb = [{ label: repo?.full_name ?? repoId, mono: true }, { label: t("page.crumbContext") }];

  return (
    <AppShell crumb={crumb}>
      {repoNotFound ? (
        <RepoNotFound />
      ) : (
        <ProjectContextView key={repoId} repoId={repoId} repo={repo} reposLoaded={reposLoaded} />
      )}
    </AppShell>
  );
}
