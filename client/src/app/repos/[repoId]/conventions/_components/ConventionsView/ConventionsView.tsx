"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { relativeTime } from "@/lib/format";
import { useConventions, useExtractConventions, useUpdateConvention } from "@/lib/hooks/conventions";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { acceptedCount, errorKey } from "../../helpers";
import { ConventionCard } from "../ConventionCard";
import { CreateSkillModal } from "../CreateSkillModal";
import { SKELETON_CARDS } from "./constants";
import { s } from "./styles";

export function ConventionsView({ repoId }: { repoId: string }) {
  const t = useTranslations("conventions");
  const { repos } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const { data, isLoading, refetch } = useConventions(repoId);
  const { extract, isScanning, error } = useExtractConventions(repoId);
  const { mutate: update, isPending: isSaving } = useUpdateConvention(repoId);
  const [creating, setCreating] = React.useState(false);

  const repo = repos.find((r) => r.id === repoId);
  const items = data?.items ?? [];
  const scan = data?.scan;
  const accepted = acceptedCount(items);
  const crumb = [{ label: t("page.crumbLab") }, { label: t("page.crumbConventions") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  let summary = t("page.subtitle");
  if (items.length > 0 && scan) {
    const age = relativeTime(scan.scanned_at);
    const count = scan.sample_count;
    summary =
      age === "now" ? t("page.scanSummaryNow", { count }) : t("page.scanSummary", { count, age });
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.container}>
        <div style={s.header}>
          <div style={s.titles}>
            <h1 style={s.h1}>
              {t("page.headingPrefix")}
              <span className="mono">{repo?.full_name ?? t("page.repoFallback")}</span>
            </h1>
            <p style={s.subtitle}>{summary}</p>
          </div>
          {items.length > 0 && (
            <div style={s.actions}>
              <span style={s.count}>
                {t("page.acceptedCount", { accepted, total: items.length })}
              </span>
              <Button kind="secondary" icon="RefreshCw" loading={isScanning} onClick={extract}>
                {isScanning ? t("page.scanning") : t("page.rescan")}
              </Button>
              {/* Waits for pending decisions: the server builds the draft from what it has saved. */}
              <Button
                kind="primary"
                icon="Sparkles"
                disabled={accepted === 0 || isSaving}
                onClick={() => setCreating(true)}
              >
                {t("page.createSkill")}
              </Button>
            </div>
          )}
        </div>

        {error && !isScanning && (
          <div role="alert" style={s.alert}>
            <strong>{t("page.extractionFailed")}</strong>
            <span>{t(`errors.${errorKey(error)}`, { message: error.message })}</span>
          </div>
        )}

        {isLoading ? (
          <div style={s.list}>
            {Array.from({ length: SKELETON_CARDS }, (_, i) => (
              <Skeleton key={i} height={180} />
            ))}
          </div>
        ) : !data ? (
          // A failed background refetch keeps the list on screen: only a first load can end here.
          <ErrorState body={t("page.loadError")} onRetry={() => void refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon="ListChecks"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={isScanning ? t("page.scanning") : t("page.empty.cta")}
            onCta={extract}
            ctaLoading={isScanning}
          />
        ) : (
          <div style={s.list}>
            {items.map((c) => (
              <ConventionCard
                key={c.id}
                convention={c}
                repo={repo}
                onUpdate={(patch) => update({ id: c.id, patch })}
              />
            ))}
          </div>
        )}
      </div>
      {creating && (
        <CreateSkillModal
          repoId={repoId}
          repoName={repo?.full_name ?? t("page.repoFallback")}
          onClose={() => setCreating(false)}
        />
      )}
    </AppShell>
  );
}
