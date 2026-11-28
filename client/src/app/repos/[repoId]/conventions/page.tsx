/* Conventions — /repos/:repoId/conventions. Thin route page, following the
   pattern of repos/[repoId]/pulls/page.tsx. Content is delegated to
   _components/ConventionsView (Task 6); this task only wires the route,
   breadcrumb and RepoNotFound branch. */
"use client";

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";

export default function ConventionsPage() {
  const t = useTranslations("conventions");
  const params = useParams<{ repoId: string }>();
  const repoId = params.repoId;
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const repoName = activeRepo?.full_name ?? t("page.repoFallback");

  const crumb = [
    { label: repoName, mono: true },
    { label: t("page.crumbLab") },
    { label: t("page.crumbConventions") },
  ];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      {/* TODO(Task 6): replace with <ConventionsView repoId={repoId} /> */}
      <div>Conventions</div>
    </AppShell>
  );
}
