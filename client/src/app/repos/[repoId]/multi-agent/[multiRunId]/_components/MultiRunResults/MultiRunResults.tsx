/* MultiRunResults — the multi-run read as columns (or tabs): header, view
   switch, live polling. The view state (`view`, `agent`, `finding`) lives in the
   URL, so a reload keeps it. */
"use client";
import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import RunTraceDrawer from "@/components/run-trace-drawer";
import { ApiError } from "@/lib/api";
import { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useFindingAction } from "@/lib/hooks/reviews";
import { useActiveRepo } from "@/lib/repo-context";
import { s as shared } from "../../../styles";
import { anyRunning, configureHref, parseView, statsParts, viewQuery } from "../../helpers";
import { s as local } from "../../styles";
import { ColumnsView } from "../ColumnsView";
import { TabsView } from "../TabsView";
import { WhereAgentsDisagree } from "../WhereAgentsDisagree";
import { s } from "./styles";

export function MultiRunResults({ repoId, multiRunId }: { repoId: string; multiRunId: string }) {
  const t = useTranslations("runs");
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, isLoading, refetch } = useMultiAgentRun(multiRunId);
  const finding = useFindingAction();
  const { repos } = useActiveRepo();
  const { view, agentId, findingId } = parseView(new URLSearchParams(params.toString()));
  const repoFullName = repos.find((r) => r.id === repoId)?.full_name ?? null;
  const base = `/repos/${repoId}/multi-agent/${multiRunId}`;

  const setView = (next: "columns" | "tabs", agentId: string | null = null, findingId: string | null = null) => {
    const q = viewQuery(next, agentId, findingId);
    router.replace(q ? `${base}?${q}` : base);
  };
  // Held by run id, so a poll that updates the column neither closes nor remounts the drawer.
  const [traceRunId, setTraceRunId] = React.useState<string | null>(null);
  const onViewTrace = (column: AgentColumn) => setTraceRunId(column.run_id);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        icon="Layers"
        title={t("page.notFound.title")}
        body={t("page.notFound.body")}
        cta={t("page.notFound.cta")}
        onCta={() => router.push(`/repos/${repoId}/multi-agent`)}
      />
    );
  }
  if (error && !data) {
    return (
      <div style={s.state}>
        <ErrorState title={t("page.loadError")} body={error.message} onRetry={() => void refetch()} />
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div style={s.state} role="status">
        {t("page.loading")}
      </div>
    );
  }

  const traceColumn = data.columns.find((c) => c.run_id === traceRunId);
  const totals = statsParts(data.total_duration_ms, data.total_cost_usd);
  const meta = [
    t("page.meta", { count: data.agent_count }),
    data.total_duration_ms != null ? t("page.metaDuration", { duration: totals?.seconds ?? "" }) : null,
    data.total_cost_usd != null ? totals?.cost : null,
  ].filter(Boolean);

  return (
    <div style={shared.page}>
      <div style={local.header}>
        <div style={local.titleRow}>
          <h1 style={shared.h1}>
            <span className="mono" style={local.prNumber}>
              #{data.pr_number}
            </span>
            {data.pr_title}
          </h1>
          <div style={local.controls}>
            <Link href={configureHref(repoId, data.pr_id, data.columns)} style={local.link}>
              {t("page.configureRun")}
            </Link>
            <Button kind={view === "columns" ? "primary" : "ghost"} size="sm" aria-pressed={view === "columns"} onClick={() => setView("columns")}>
              {t("page.view.columns")}
            </Button>
            <Button kind={view === "tabs" ? "primary" : "ghost"} size="sm" aria-pressed={view === "tabs"} onClick={() => setView("tabs")}>
              {t("page.view.tabs")}
            </Button>
          </div>
        </div>
        <span style={shared.muted}>{t("page.selectedAgents", { count: data.agent_count })}</span>
        <span style={shared.muted}>{meta.join(" · ")}</span>
      </div>

      {view === "tabs" && (
        <TabsView
          columns={data.columns}
          selectedAgentId={agentId}
          expandedFindingId={findingId}
          pending={finding.isPending}
          repoFullName={repoFullName}
          onSelect={(id) => setView("tabs", id)}
          onViewTrace={onViewTrace}
          onAction={(findingId, action) => finding.mutate({ findingId, action, prId: data.pr_id })}
        />
      )}
      {view === "columns" && (
        <ColumnsView
          columns={data.columns}
          onViewTrace={onViewTrace}
          onShowMore={(c) => setView("tabs", c.agent_id)}
        />
      )}
      {data.columns.length > 1 && (
        <WhereAgentsDisagree
          groups={data.groups}
          anyRunning={anyRunning(data.columns)}
          onOpenFinding={(agentId, findingId) => setView("tabs", agentId, findingId)}
        />
      )}
      {traceColumn && (
        <RunTraceDrawer
          runId={traceColumn.run_id}
          agentName={traceColumn.agent_name}
          prNumber={data.pr_number}
          findings={traceColumn.findings}
          running={traceColumn.status === "running"}
          onClose={() => setTraceRunId(null)}
        />
      )}
    </div>
  );
}
