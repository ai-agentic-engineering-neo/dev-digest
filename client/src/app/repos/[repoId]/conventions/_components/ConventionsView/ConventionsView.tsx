/* ConventionsView — the /repos/:repoId/conventions screen: run/re-run
   extraction, review each candidate (accept/reject/edit), and create one
   skill from the accepted set. Spec: client/specs/2026-11-28-conventions-ui.md. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { useActiveRepo } from "@/lib/repo-context";
import {
  useBulkUpdateConventions,
  useConventions,
  useExtractConventions,
} from "@/lib/hooks/conventions";
import { ApiError } from "@/lib/api";
import { ConventionCard } from "../ConventionCard";
import { CreateSkillFromConventionsModal } from "./_components/CreateSkillFromConventionsModal";
import { acceptedCount, relativeTime, sortConventions, totalCount } from "./helpers";
import { s } from "./styles";

export function ConventionsView({ repoId }: { repoId: string }) {
  const t = useTranslations("conventions");
  const { activeRepo } = useActiveRepo();
  const repoName = activeRepo?.full_name ?? t("page.repoFallback");

  const { data, isLoading, isError, refetch } = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const bulk = useBulkUpdateConventions(repoId);
  const [modalOpen, setModalOpen] = React.useState(false);

  const candidates = data?.candidates ?? [];
  const sorted = sortConventions(candidates);
  const accepted = acceptedCount(candidates);
  const total = totalCount(candidates);
  const acceptedCandidates = candidates.filter((c) => c.status === "accepted");

  const deselectAll = () => {
    const ids = acceptedCandidates.map((c) => c.id);
    if (ids.length === 0) return;
    bulk.mutate({ ids, status: "pending" });
  };

  const subtitle = data?.scan
    ? t("page.scanMeta", { count: data.scan.sample_file_count, relative: relativeTime(data.scan.created_at) })
    : t("page.subtitle");

  return (
    <div>
      <div style={s.pageHeader}>
        <div>
          <h1 style={s.pageTitle}>
            {t("page.headingPrefix")}
            <span className="mono">{repoName}</span>
          </h1>
          <p style={s.pageSubtitle}>{subtitle}</p>
        </div>
        <Button
          kind="secondary"
          icon="RefreshCw"
          loading={extract.isPending}
          onClick={() => extract.mutate()}
        >
          {total > 0 ? t("page.rescan") : t("page.runExtraction")}
        </Button>
      </div>

      {extract.isError && (
        <div role="alert" style={{ fontSize: 13, color: "var(--crit)", marginBottom: 12 }}>
          {t("page.extractionFailed")}
          {extract.error instanceof ApiError ? `: ${extract.error.message}` : ""}
        </div>
      )}

      {isLoading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Skeleton height={80} />
          <Skeleton height={80} />
          <Skeleton height={80} />
        </div>
      ) : isError ? (
        <ErrorState
          title={t("page.loadError")}
          onRetry={() => refetch()}
        />
      ) : total === 0 ? (
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={() => extract.mutate()}
          ctaLoading={extract.isPending}
        />
      ) : (
        <>
          <div style={s.toolbar}>
            <Button kind="ghost" size="sm" onClick={deselectAll} disabled={accepted === 0 || bulk.isPending}>
              {t("page.deselectAll")}
            </Button>
            <span style={s.acceptedCount}>{t("page.acceptedCount", { accepted, total })}</span>
            <span style={s.spacer} />
            <Button kind="primary" icon="Sparkles" disabled={accepted === 0} onClick={() => setModalOpen(true)}>
              {t("page.createSkill")}
            </Button>
          </div>

          <div style={s.list}>
            {sorted.map((candidate) => (
              <ConventionCard key={candidate.id} repoId={repoId} candidate={candidate} />
            ))}
          </div>
        </>
      )}

      {modalOpen && (
        <CreateSkillFromConventionsModal
          repoName={repoName}
          accepted={acceptedCandidates}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
