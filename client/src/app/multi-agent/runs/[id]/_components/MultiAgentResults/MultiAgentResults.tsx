/* MultiAgentResults — /multi-agent/runs/:id. One column (or tab) per agent, live
   status from each run's event stream, grouped duplicates and disagreements. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import RunTraceDrawer from "@/components/run-trace-drawer";
import { useCancelRun } from "@/lib/hooks/reviews";
import { useMultiAgentRun, usePrMultiAgentRuns, useRunStreams } from "@/lib/hooks/multi-agent";
import { VIEW_MODE_KEY, type ViewMode } from "./constants";
import { alsoFoundByNames, isLiveStatus, parseViewMode } from "./helpers";
import { s } from "./styles";
import { useNow } from "./useNow";
import { ResultsHeader } from "./_components/ResultsHeader";
import { ColumnsView } from "./_components/ColumnsView";
import { TabsView } from "./_components/TabsView";
import { Disagreements } from "./_components/Disagreements";

function readViewMode(): ViewMode {
  try {
    return parseViewMode(localStorage.getItem(VIEW_MODE_KEY));
  } catch {
    return "columns";
  }
}

export function MultiAgentResults({ id }: { id: string }) {
  const t = useTranslations("runs");
  const router = useRouter();
  const { data: run, isLoading, isError, refetch } = useMultiAgentRun(id);
  const { data: earlier } = usePrMultiAgentRuns(run?.pr_id);
  const cancel = useCancelRun();

  const [view, setView] = React.useState<ViewMode>(readViewMode);
  const [traceRunId, setTraceRunId] = React.useState<string | null>(null);

  const liveRunIds = (run?.columns ?? []).filter((c) => isLiveStatus(c.status)).map((c) => c.run_id);
  // A closed stream (run over, or connection lost) re-reads the status from the API.
  const streams = useRunStreams(liveRunIds, () => void refetch());
  const nowMs = useNow(liveRunIds.length > 0);

  const crumb = [{ label: t("page.crumb"), href: "/multi-agent" }, { label: run?.pr_title ?? "…" }];

  const changeView = (mode: ViewMode) => {
    setView(mode);
    try {
      localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      /* storage unavailable: the choice just is not remembered */
    }
  };

  if (isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("results.loadError.title")}
          body={t("results.loadError.body")}
          onRetry={() => void refetch()}
        />
      </AppShell>
    );
  }

  if (isLoading || !run) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.page}>
          <div role="status" aria-label={t("page.title")} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Skeleton height={28} width={420} />
            <Skeleton height={220} />
          </div>
        </div>
      </AppShell>
    );
  }

  const alsoFound = alsoFoundByNames(run.groups);
  const traceColumn = run.columns.find((c) => c.run_id === traceRunId);
  const common = {
    columns: run.columns,
    streams,
    nowMs,
    alsoFound,
    onViewTrace: setTraceRunId,
    onCancel: (runId: string) => cancel.mutate(runId, { onSettled: () => void refetch() }),
  };

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <ResultsHeader
          run={run}
          earlier={earlier?.runs ?? []}
          view={view}
          onView={changeView}
          onSelectRun={(runId) => router.push(`/multi-agent/runs/${runId}`)}
        />

        {/* Polite live region: status changes are announced without moving focus. */}
        <div aria-live="polite" role="status" style={s.srOnly}>
          {run.columns
            .map((c) => t("results.statusAnnouncement", { agent: c.agent_name, status: t(`results.status.${c.status}`) }))
            .join(". ")}
        </div>

        {view === "columns" ? <ColumnsView {...common} /> : <TabsView prId={run.pr_id} {...common} />}

        <Disagreements conflicts={run.conflicts} agentCount={run.agent_count} />
      </div>

      {traceColumn && (
        <RunTraceDrawer
          runId={traceColumn.run_id}
          agentName={traceColumn.agent_name}
          prNumber={run.pr_number}
          findings={traceColumn.findings}
          running={isLiveStatus(traceColumn.status)}
          onClose={() => setTraceRunId(null)}
        />
      )}
    </AppShell>
  );
}
