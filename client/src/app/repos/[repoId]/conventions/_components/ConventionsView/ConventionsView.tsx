/* /repos/:repoId/conventions — Conventions Extractor (M3). Runs an extraction, lists the
   evidence-backed candidates for review (accept / reject / edit), and turns the accepted ones
   into a `convention` skill. */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useConventions, useExtractConventions, useUpdateConvention } from "@/lib/hooks/conventions";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ConventionCard } from "./_components/ConventionCard";
import { CreateConventionSkillModal } from "./_components/CreateConventionSkillModal";
import { NOW_UPDATE_INTERVAL_MS, SKELETON_CARDS } from "./constants";
import { countAccepted, isNeverScanned } from "./helpers";
import { s } from "./styles";

export function ConventionsView() {
  const t = useTranslations("conventions");
  const format = useFormatter();
  const now = useNow({ updateInterval: NOW_UPDATE_INTERVAL_MS });
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const { data: list, isLoading, isError, error: loadError, refetch } = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const update = useUpdateConvention(repoId);
  const [creating, setCreating] = React.useState(false);

  const repoName = activeRepo?.full_name ?? t("page.repoFallback");
  const crumb = [{ label: t("page.crumbLab") }, { label: repoName, mono: true }, { label: t("page.crumbConventions") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const items = list?.items ?? [];
  const neverScanned = !!list && isNeverScanned(list);
  const accepted = countAccepted(items);
  const scanning = extract.isPending;
  const runExtraction = () => extract.mutate();

  return (
    <AppShell crumb={crumb}>
      {creating && <CreateConventionSkillModal repoId={repoId} onClose={() => setCreating(false)} />}

      <div style={s.page}>
        <div style={s.header}>
          <div style={s.headerText}>
            <h1 style={s.h1}>
              {t("page.headingPrefix")}
              <span className="mono" style={s.repoName}>
                {repoName}
              </span>
            </h1>
            <p style={s.subtitle}>
              {list?.scanned_at
                ? t("page.summary", {
                    count: items.length,
                    when: format.relativeTime(new Date(list.scanned_at), now),
                  })
                : t("page.subtitle")}
            </p>
          </div>
          {list && !neverScanned && (
            <div style={s.actions}>
              <span style={s.acceptedCount} data-testid="conventions-accepted-count">
                {t("page.acceptedCount", { accepted, total: items.length })}
              </span>
              <Button kind="secondary" icon="RefreshCw" onClick={runExtraction} loading={scanning}>
                {scanning ? t("page.scanning") : t("page.rescan")}
              </Button>
              <Button
                kind="primary"
                icon="Sparkles"
                onClick={() => setCreating(true)}
                disabled={accepted === 0}
                title={accepted === 0 ? t("page.createSkillHint") : undefined}
              >
                {t("page.createSkill")}
              </Button>
            </div>
          )}
        </div>

        {extract.error && (
          <div role="alert" style={s.error}>
            <div style={s.errorTitle}>{t("page.extractionFailed")}</div>
            <div>{extract.error.message}</div>
          </div>
        )}

        {isLoading && (
          <div style={s.list}>
            {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
              <Skeleton key={i} height={160} />
            ))}
          </div>
        )}
        {isError && <ErrorState body={loadError?.message ?? t("page.loadError")} onRetry={() => refetch()} />}

        {neverScanned && (
          <EmptyState
            icon="ListChecks"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={scanning ? t("page.scanning") : t("page.empty.cta")}
            onCta={runExtraction}
            ctaLoading={scanning}
          />
        )}
        {list && !neverScanned && items.length === 0 && (
          <EmptyState icon="ListChecks" title={t("page.noCandidates.title")} body={t("page.noCandidates.body")} />
        )}
        {items.length > 0 && (
          <div style={s.list} data-testid="conventions-list">
            {items.map((c) => (
              <ConventionCard
                key={c.id}
                convention={c}
                onSetStatus={(status) => update.mutate({ id: c.id, patch: { status } })}
                onSaveRule={(rule) => update.mutateAsync({ id: c.id, patch: { rule } })}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
