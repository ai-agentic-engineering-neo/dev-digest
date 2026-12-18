/* PR Detail — /repos/:repoId/pulls/:number. F2 shell extended by A2 with:
   - Findings panel (VerdictBanner + FindingCards)
   - RunReviewDropdown (run all / a specific agent) + live SSE RunStatus
   - Basic file-by-file diff viewer in the Files tab
   Tab state lives in query (?tab). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Skeleton, ErrorState, EmptyState } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { PrDetailHeader } from "../PrDetailHeader";
import { OverviewTab } from "../OverviewTab";
import { FindingsTab } from "../FindingsTab";
import { DiffTab } from "../DiffTab";
import RunTraceDrawer from "../RunTraceDrawer";
import { usePullDetail, usePulls } from "@/lib/hooks/core";
import {
  usePrReviews,
  useCancelRun,
  usePrActiveRuns,
  usePrRuns,
  useDeleteRun,
  useInvalidatePrRuns,
} from "@/lib/hooks/reviews";
import { useInvalidatePrIntent } from "@/lib/hooks/intent";
import { useReindexRepoIntel } from "@/lib/hooks/repo-intel";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ApiError } from "@/lib/api";
import { githubPrUrl } from "@/lib/github-urls";
import type { FindingRecord } from "@devdigest/shared";
import { parseTraceRunId } from "./helpers";

export function PrDetailView() {
  const t = useTranslations("prReview");
  const params = useParams<{ repoId: string; number: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { repoId, number } = params;
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  // Blast radius reads the index, so refresh it IN PARALLEL with a review run (best-effort).
  const { start: refreshIndex } = useReindexRepoIntel(repoId);
  // The route is keyed by PR number, but every PR API is keyed by the row's
  // uuid — resolve number → uuid via the (cached) pulls list before fetching.
  const {
    data: pulls,
    isLoading: pullsLoading,
    isError: pullsError,
    error: pullsErrorValue,
    refetch: refetchPulls,
  } = usePulls(repoId);
  const prId = pulls?.find((p) => p.number === Number(number))?.id ?? null;
  const { data: pr, isLoading: detailLoading, isError, error, refetch } = usePullDetail(prId);

  const isLoading = pullsLoading || (prId != null && detailLoading);
  const { data: reviews, refetch: refetchReviews } = usePrReviews(prId);

  // Live run tracking is SERVER-SOURCED (agent_runs status='running'): survives
  // navigation AND reload, and self-clears via polling when runs finish.
  const { data: activeRuns } = usePrActiveRuns(prId);
  const { data: prRuns } = usePrRuns(prId);
  const deleteRun = useDeleteRun(prId);
  const liveRunIds = (activeRuns ?? []).map((r) => r.run_id);
  const reviewRunning = liveRunIds.length > 0;
  const cancel = useCancelRun();
  // When a run settles (done OR failed) refresh the run history too, so a
  // just-failed run shows up in "Run history" immediately — no page reload.
  const { invalidateActiveRuns, invalidateRunHistory } = useInvalidatePrRuns(prId);
  // A run derives/refreshes the PR intent first; refetch the Overview card when it settles.
  const invalidateIntent = useInvalidatePrIntent(prId);

  // AD8: the ONE place that refreshes after a run settles, on ANY tab (RunStatus only
  // mounts on Findings), so Files / Overview update without a reload and nothing is
  // fetched twice. FindingsTab's onRunDone only speeds up the running → idle flip.
  const wasRunning = React.useRef(false);
  React.useEffect(() => {
    if (wasRunning.current && !reviewRunning) {
      invalidateRunHistory();
      invalidateIntent();
      refetchReviews();
    }
    wasRunning.current = reviewRunning;
  }, [reviewRunning, invalidateRunHistory, invalidateIntent, refetchReviews]);

  const tab = search.get("tab") ?? "overview";
  // ?trace= comes from a (possibly shared) URL and lands in an API path: uuid only.
  const traceRunId = parseTraceRunId(search.get("trace"));
  const setParam = (key: string, val: string | null) => {
    const sp = new URLSearchParams(search.toString());
    if (val == null) sp.delete(key);
    else sp.set(key, val);
    router.replace(`/repos/${repoId}/pulls/${number}${sp.toString() ? `?${sp.toString()}` : ""}`);
  };
  const setTab = (nextTab: string) => setParam("tab", nextTab);

  // Reviews come newest-first; each is its own run (grouped into accordions).
  const runs = reviews ?? [];
  // Cheap and only read below — no memo needed (frontend-architecture §11).
  const allFindings: FindingRecord[] = runs.flatMap((r) => r.findings);
  const lethalTrifecta = allFindings.filter((f) => f.kind === "lethal_trifecta");
  const findingsCount = allFindings.length;

  const repoName = activeRepo?.full_name ?? repoId;
  // The real "owner/repo" (null until the repo is loaded) — used to build
  // github.com deep-links for the header and finding file references.
  const repoFullName = activeRepo?.full_name ?? null;
  const crumb = [
    { label: repoName, mono: true, href: `/repos/${repoId}/pulls` },
    { label: t("list.breadcrumb"), href: `/repos/${repoId}/pulls` },
    { label: `#${number}`, mono: true },
  ];

  // Stale/unknown :repoId → friendly empty state instead of a 404 error.
  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  if (isLoading) {
    return (
      <AppShell crumb={crumb}>
        <div style={{ padding: "28px 32px", display: "flex", flexDirection: "column", gap: 16, maxWidth: 1080, margin: "0 auto" }}>
          <Skeleton height={28} width={420} />
          <Skeleton height={16} width={300} />
          <Skeleton height={200} />
        </div>
      </AppShell>
    );
  }

  // The PR list itself failed: retry the list (prId can't be resolved without it).
  if (pullsError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("detail.loadErrorTitle")}
          body={pullsErrorValue instanceof ApiError ? pullsErrorValue.message : t("detail.loadErrorBody", { number })}
          onRetry={() => refetchPulls()}
        />
      </AppShell>
    );
  }

  // The list loaded but has no PR with this number: a not-found state, not an
  // error — retrying would only request /pulls/null.
  if (prId == null) {
    return (
      <AppShell crumb={crumb}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <EmptyState icon="Search" title={t("detail.notFoundTitle")} body={t("detail.notFoundBody", { number })} />
          <Link href={`/repos/${repoId}/pulls`} style={{ color: "var(--accent-text)", fontSize: 14 }}>
            {t("detail.backToPulls")}
          </Link>
        </div>
      </AppShell>
    );
  }

  if (isError || !pr) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("detail.loadErrorTitle")}
          body={error instanceof ApiError ? error.message : t("detail.loadErrorBody", { number })}
          onRetry={() => refetch()}
        />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <PrDetailHeader
        pr={pr}
        prId={prId}
        tab={tab}
        findingsCount={findingsCount}
        githubUrl={repoFullName ? githubPrUrl(repoFullName, pr.number) : null}
        onSetTab={setTab}
        onRunStart={() => {
          setTab("findings");
          void refreshIndex();
        }}
        onRunsStarted={() => invalidateActiveRuns()}
      />

      <div style={{ padding: "24px 32px 44px", display: "flex", flexDirection: "column", gap: 24, maxWidth: 1080, margin: "0 auto" }}>
        {tab === "overview" && <OverviewTab prId={prId} prBody={pr.body} repoId={repoId} number={Number(number)} repoFullName={repoFullName} prHeadSha={pr.head_sha} />}

        {tab === "findings" && (
          <FindingsTab
            prId={prId}
            liveRunIds={liveRunIds}
            reviewRunning={reviewRunning}
            lethalTrifecta={lethalTrifecta}
            runs={runs}
            prRuns={prRuns}
            prCommits={pr.commits}
            repoFullName={repoFullName}
            headSha={pr.head_sha}
            cancelMutation={cancel}
            onOpenTrace={(id) => setParam("trace", id)}
            onDelete={(id) => {
              if (window.confirm(t("detail.deleteRunConfirm")))
                deleteRun.mutate(id);
            }}
            onRunDone={invalidateActiveRuns}
          />
        )}

        {tab === "diff" && (
          <DiffTab
            prId={prId}
            filesCount={pr.files_count}
            files={pr.files}
            canComment={pr.status === "open"}
            runs={runs}
            headSha={pr.head_sha}
            repoFullName={repoFullName}
          />
        )}
      </div>

      {prId && traceRunId && (
        <RunTraceDrawer
          runId={traceRunId}
          prNumber={pr.number}
          findings={runs.find((r) => r.run_id === traceRunId)?.findings ?? []}
          agentName={runs.find((r) => r.run_id === traceRunId)?.agent_name ?? null}
          onClose={() => setParam("trace", null)}
        />
      )}
    </AppShell>
  );
}
