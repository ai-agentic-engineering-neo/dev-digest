/* Conventions — /repos/:repoId/conventions (Skills Lab). Extract the repo's
   house rules, review them, and turn the accepted ones into a skill. */
"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ConventionsView } from "./_components/ConventionsView";

export default function ConventionsPage() {
  const t = useTranslations("conventions.page");
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repo = activeRepo?.id === repoId ? activeRepo : undefined;
  const crumb = [{ label: t("crumbLab") }, { label: t("crumbConventions") }];

  return (
    <AppShell crumb={crumb}>
      {repoNotFound ? (
        <RepoNotFound />
      ) : (
        <ConventionsView
          repoId={repoId}
          repoName={repo?.name ?? ""}
          repoFullName={repo?.full_name}
          defaultBranch={repo?.default_branch}
        />
      )}
    </AppShell>
  );
}
