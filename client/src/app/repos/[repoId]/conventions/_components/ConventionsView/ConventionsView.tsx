/* ConventionsView — the Conventions page body for one repo: run / re-run the
   extraction, review the verified candidates (accept, reject, edit) and turn
   the accepted ones into a skill through the CreateSkillModal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import {
  useConventions,
  useDeleteConvention,
  useExtractConventions,
  useSetConventionsAccepted,
  useUpdateConvention,
} from "@/lib/hooks/conventions";
import { useToast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { githubBlobUrl } from "@/lib/github-urls";
import { ConventionCard } from "./_components/ConventionCard";
import { CreateSkillModal } from "./_components/CreateSkillModal";
import { SKELETON_CARDS } from "./constants";
import { s } from "./styles";

export function ConventionsView({
  repoId,
  repoName,
  repoFullName,
  defaultBranch,
}: {
  repoId: string;
  repoName: string;
  /** owner/name and branch of the repo: evidence paths link to GitHub when both are known. */
  repoFullName?: string;
  defaultBranch?: string;
}) {
  const t = useTranslations("conventions.page");
  const toast = useToast();
  const { data: candidates, isLoading, isError, refetch } = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const update = useUpdateConvention(repoId);
  const setAll = useSetConventionsAccepted(repoId);
  const remove = useDeleteConvention(repoId);
  const showError = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));
  const [creating, setCreating] = React.useState(false);

  const list = candidates ?? [];
  const accepted = list.filter((c) => c.accepted);
  const allAccepted = list.length > 0 && accepted.length === list.length;
  const sampled = extract.data?.sampled_files;
  const evidenceHref = (path: string) =>
    repoFullName && defaultBranch ? githubBlobUrl(repoFullName, defaultBranch, path) : undefined;

  const runExtraction = () =>
    extract.mutate(undefined, {
      onError: (e) =>
        toast.error(`${t("extractionFailed")}: ${e instanceof ApiError || e instanceof Error ? e.message : String(e)}`),
    });

  const rescanLabel = extract.isPending ? t("scanning") : t("rescan");

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div>
          <h1 style={s.title}>
            {t("headingPrefix")}
            <span className="mono" style={s.repo}>
              {repoName || t("repoFallback")}
            </span>
          </h1>
          <p style={s.subtitle}>
            {list.length > 0
              ? sampled !== undefined
                ? `${t("sampledFiles", { count: sampled })} · ${t("candidateCount", { count: list.length })}`
                : t("candidateCount", { count: list.length })
              : t("subtitle")}
          </p>
        </div>
        {list.length > 0 && (
          <Button icon="RefreshCw" onClick={runExtraction} loading={extract.isPending}>
            {rescanLabel}
          </Button>
        )}
      </div>

      {isLoading ? (
        <div style={s.list}>
          {Array.from({ length: SKELETON_CARDS }).map((_, i) => (
            <Skeleton key={i} height={150} />
          ))}
        </div>
      ) : isError ? (
        <ErrorState title={t("loadError")} onRetry={() => refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          icon="ListChecks"
          title={t("empty.title")}
          body={t("empty.body")}
          cta={extract.isPending ? t("scanning") : t("empty.cta")}
          onCta={runExtraction}
          ctaLoading={extract.isPending}
        />
      ) : (
        <>
          <div style={s.toolbar}>
            <Button
              icon={allAccepted ? "X" : "Check"}
              onClick={() => setAll.mutate(!allAccepted)}
              disabled={setAll.isPending}
            >
              {allAccepted ? t("deselectAll") : t("acceptAll")}
            </Button>
            <span style={s.count}>
              {t("acceptedCount", { accepted: accepted.length, total: list.length })}
            </span>
            <span style={s.spacer} />
            <Button kind="primary" icon="Sparkles" onClick={() => setCreating(true)} disabled={accepted.length === 0}>
              {t("createSkill")}
            </Button>
          </div>
          <div style={s.list}>
            {list.map((c) => (
              <ConventionCard
                key={c.id}
                candidate={c}
                evidenceHref={evidenceHref(c.evidence_path)}
                onChange={(patch) => update.mutate({ id: c.id, patch }, { onError: showError })}
                onReject={() => remove.mutate(c.id, { onError: showError })}
              />
            ))}
          </div>
        </>
      )}

      {creating && (
        <CreateSkillModal repoName={repoName} accepted={accepted} onClose={() => setCreating(false)} />
      )}
    </div>
  );
}
