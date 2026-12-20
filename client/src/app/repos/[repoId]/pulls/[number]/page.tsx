/* PR Detail — /repos/:repoId/pulls/:number. F2 shell extended by A2 with:
   - Findings panel (VerdictBanner + FindingCards)
   - AgentPicker (pick agents → one multi-run) + live SSE RunStatus
   - Basic file-by-file diff viewer in the Files tab
   Tab state lives in query (?tab). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Skeleton, ErrorState } from "@devdigest/ui";
import { AppShell } from "../../../../../components/app-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RepoNotFound } from "@/components/repo-not-found";
import { PrDetailHeader } from "./_components/PrDetailHeader";
import { OverviewTab } from "./_components/OverviewTab";
import { FindingsTab } from "./_components/FindingsTab";
import { DiffTab } from "./_components/DiffTab";
import { diffDeepLinkQuery, readDiffFocus } from "./helpers";
import { useRefreshOnRunsSettle } from "./useRefreshOnRunsSettle";
import RunTraceDrawer from "@/components/run-trace-drawer";
import { usePullDetail, usePulls } from "../../../../../lib/hooks";
import { useQueryClient } from "@tanstack/react-query";
import {
  usePrReviews,
  useCancelRun,
  usePrActiveRuns,
  usePrRuns,
  useDeleteRun,
  useRefreshPrRuns,
} from "../../../../../lib/hooks/reviews";
import { queryKeys } from "@/lib/hooks/query-keys";
import { useActiveRepo, useRepoNotFound } from "../../../../../lib/repo-context";
import { ApiError } from "../../../../../lib/api";
import { githubPrUrl } from "../../../../../lib/github-urls";
import type { FindingRecord } from "@devdigest/shared";

export default function PRDetailPage() {
  const params = useParams<{ repoId: string; number: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const t = useTranslations("prReview");
  const [deleteRunId, setDeleteRunId] = React.useState<string | null>(null);
  const { repoId, number } = params;
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  // The route is keyed by PR number, but every PR API is keyed by the row's
  // uuid — resolve number → uuid via the (cached) pulls list before fetching.
  const { data: pulls, isLoading: pullsLoading, refetch: refetchPulls } = usePulls(repoId);
  const prId = pulls?.find((p) => p.number === Number(number))?.id ?? null;
  const { data: pr, isLoading: detailLoading, isError, error, refetch } = usePullDetail(prId);

  const isLoading = pullsLoading || (prId != null && detailLoading);
  const {
    data: reviews,
    isLoading: reviewsLoading,
    isError: reviewsError,
    refetch: refetchReviews,
  } = usePrReviews(prId);

  // Live run tracking is SERVER-SOURCED (agent_runs status='running'): survives
  // navigation AND reload, and self-clears via polling when runs finish.
  const qc = useQueryClient();
  const { data: activeRuns } = usePrActiveRuns(prId);
  const { data: prRuns } = usePrRuns(prId);
  const deleteRun = useDeleteRun(prId);
  const liveRunIds = (activeRuns ?? []).map((r) => r.run_id);
  const reviewRunning = liveRunIds.length > 0;
  const cancel = useCancelRun(prId);
  // When a run settles (done OR failed) refresh the live list, the run history
  // and the reviews, so a just-failed run shows up immediately — no reload.
  const refreshRuns = useRefreshPrRuns(prId);
  // The Files changed tab reads the same reviews; refresh them when the runs end.
  useRefreshOnRunsSettle(reviewRunning, refreshRuns);

  const tab = search.get("tab") ?? "overview";
  const traceRunId = search.get("trace");
  const setParam = (key: string, val: string | null) => {
    const sp = new URLSearchParams(search.toString());
    if (val == null) sp.delete(key);
    else sp.set(key, val);
    router.replace(`/repos/${repoId}/pulls/${number}${sp.toString() ? `?${sp.toString()}` : ""}`);
  };
  const setTab = (name: string) => setParam("tab", name);
  const openFile = (file: string, line: number | null) =>
    router.replace(`/repos/${repoId}/pulls/${number}?${diffDeepLinkQuery(search.toString(), file, line)}`);

  // The drawer streams live while its run is active; when the run ends, refetch
  // the persisted trace (a trace cached mid-run would otherwise stay stale).
  const traceRunning = traceRunId != null && liveRunIds.includes(traceRunId);
  const wasTraceRunning = React.useRef(false);
  React.useEffect(() => {
    if (wasTraceRunning.current && !traceRunning && traceRunId) {
      qc.invalidateQueries({ queryKey: queryKeys.runTrace(traceRunId) });
    }
    wasTraceRunning.current = traceRunning;
  }, [traceRunning, traceRunId, qc]);

  // Reviews come newest-first; each is its own run (grouped into accordions).
  const runs = React.useMemo(() => reviews ?? [], [reviews]);
  const allFindings: FindingRecord[] = React.useMemo(
    () => runs.flatMap((r) => r.findings),
    [runs],
  );
  const lethalTrifecta = allFindings.filter((f) => f.kind === "lethal_trifecta");
  const findingsCount = allFindings.length;

  const repoName = activeRepo?.full_name ?? repoId;
  // The real "owner/repo" (null until the repo is loaded) — used to build
  // github.com deep-links for the header and finding file references.
  const repoFullName = activeRepo?.full_name ?? null;
  const crumb = [
    { label: repoName, mono: true, href: `/repos/${repoId}/pulls` },
    { label: "Pull Requests", href: `/repos/${repoId}/pulls` },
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

  if (isError || !pr) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title="Couldn't load this pull request"
          body={error instanceof ApiError ? error.message : `PR #${number} could not be loaded.`}
          // Until the pulls list resolves the PR's id the detail query is
          // disabled, so Retry refetches the list instead.
          onRetry={() => (prId ? refetch() : refetchPulls())}
        />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <PrDetailHeader
        pr={pr}
        prId={prId}
        repoId={repoId}
        tab={tab}
        findingsCount={findingsCount}
        githubUrl={repoFullName ? githubPrUrl(repoFullName, pr.number) : null}
        onSetTab={setTab}
        onRunStart={() => setTab("findings")}
      />

      <div style={{ padding: "24px 32px 44px", display: "flex", flexDirection: "column", gap: 24, maxWidth: 1080, margin: "0 auto" }}>
        {tab === "overview" && <OverviewTab prId={prId} prBody={pr.body} repoId={repoId} repoFullName={repoFullName} headSha={pr.head_sha} onOpenFile={openFile} diffFiles={pr.files.map((f) => f.path)} />}

        {tab === "findings" && (
          <FindingsTab
            prId={prId}
            liveRunIds={liveRunIds}
            reviewRunning={reviewRunning}
            lethalTrifecta={lethalTrifecta}
            runs={runs}
            runsLoading={reviewsLoading}
            runsError={reviewsError && !reviews}
            onRetryRuns={() => refetchReviews()}
            prRuns={prRuns}
            prCommits={pr.commits}
            repoFullName={repoFullName}
            headSha={pr.head_sha}
            cancelMutation={cancel}
            onOpenTrace={(id) => setParam("trace", id)}
            onDelete={setDeleteRunId}
            onRunDone={refreshRuns}
          />
        )}

        {tab === "diff" && (
          <DiffTab
            prId={prId}
            filesCount={pr.files_count}
            files={pr.files}
            canComment={pr.status === "open"}
            repoFullName={repoFullName}
            headSha={pr.head_sha}
            focus={readDiffFocus(search)}
          />
        )}
      </div>

      {deleteRunId && (
        <ConfirmDialog
          title={t("deleteRun.title")}
          message={t("deleteRun.confirm")}
          confirmLabel={t("deleteRun.confirmLabel")}
          onConfirm={() => {
            deleteRun.mutate(deleteRunId);
            setDeleteRunId(null);
          }}
          onCancel={() => setDeleteRunId(null)}
        />
      )}

      {prId && traceRunId && (
        <RunTraceDrawer
          key={traceRunId}
          runId={traceRunId}
          running={traceRunning}
          prNumber={pr.number}
          findings={runs.find((r) => r.run_id === traceRunId)?.findings ?? []}
          agentName={runs.find((r) => r.run_id === traceRunId)?.agent_name ?? null}
          onClose={() => setParam("trace", null)}
        />
      )}
    </AppShell>
  );
}
