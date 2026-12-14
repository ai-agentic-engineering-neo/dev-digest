/* AgentEvalDetail — /eval/agents/:id: run trigger, regression banner, KPI tiles, trend chart,
   runs table and the compare modal. `range` and `cursor` live in the URL. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { EvalPromoteResult } from "@devdigest/shared";
import { Badge, Button, ErrorState, SelectInput, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { MetricTiles, RunConfirmModal } from "@/components/eval-metrics";
import { useAgents } from "@/lib/hooks/agents";
import {
  useCancelEvalRun,
  useEvalCases,
  useEvalRun,
  useEvalRuns,
  useRefreshWhenRunEnds,
  useStartEvalRun,
} from "@/lib/hooks/eval";
import { finishedRuns, metricSeries, regressionDrops } from "@/lib/eval-metrics";
import { notify } from "@/lib/toast";
import { CompareModal } from "./_components/CompareModal";
import { RegressionBanner } from "./_components/RegressionBanner";
import { RunsTable } from "./_components/RunsTable";
import { TrendChart } from "./_components/TrendChart";
import { RANGES, canCompare, orderForCompare, parseRange, sinceFor, toggleSelection } from "./helpers";

export function AgentEvalDetail({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const range = parseRange(search.get("range"));
  const cursor = search.get("cursor") ?? undefined;
  const since = React.useMemo(() => sinceFor(range, new Date()), [range]);

  const agents = useAgents();
  const runs = useEvalRuns(agentId, since, cursor);
  const cases = useEvalCases({ kind: "agent", id: agentId });
  const start = useStartEvalRun(agentId);
  const cancel = useCancelEvalRun();

  const [selected, setSelected] = React.useState<string[]>([]);
  const [comparing, setComparing] = React.useState(false);
  const [confirmRun, setConfirmRun] = React.useState(false);

  const page = runs.data;
  const runList = page?.runs ?? [];
  const running = runList.find((r) => r.status === "running") ?? null;
  const live = useEvalRun(running?.id);
  useRefreshWhenRunEnds(!!running);
  const progress = live.data?.progress ?? running?.progress;

  const agent = agents.data?.find((a) => a.id === agentId);
  const finished = finishedRuns(runList);
  const drops = regressionDrops(finished[0], finished[1]);
  const selectedRuns = runList.filter((r) => selected.includes(r.id));
  const pair = canCompare(selectedRuns) ? orderForCompare(selectedRuns[0]!, selectedRuns[1]!) : null;

  const setParam = (patch: Record<string, string | null>) => {
    const sp = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) (v == null ? sp.delete(k) : sp.set(k, v));
    router.replace(`${pathname}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbSkillsLab") },
    { label: t("page.crumbEvalDashboard"), href: "/eval" },
    { label: agent?.name ?? runList[0]?.agent_name ?? t("agentDetail.agent") },
  ];

  const startRun = (trials: number) =>
    start.mutate(
      { trials },
      {
        onSuccess: () => setConfirmRun(false),
        onError: (e) => {
          setConfirmRun(false);
          notify.error(e instanceof Error ? e.message : String(e));
        },
      },
    );

  const onPromoted = (result: EvalPromoteResult, prompt: string) => {
    setComparing(false);
    setSelected([]);
    notify.success(
      t("compare.promote.toast", {
        name: agent?.name ?? t("agentDetail.agent"),
        after: result.agent_version_after,
        from: result.restored_from_version,
      }),
      {
        detail: t("compare.promote.docsNote"),
        actions: [
          // start errors toast through the global mutation onError (providers.tsx)
          { label: t("compare.promote.runEval"), onClick: () => start.mutate({ trials: 1 }) },
          {
            label: t("compare.promote.copyPrompt"),
            onClick: () => {
              const copy = navigator.clipboard?.writeText(prompt);
              if (!copy) return notify.error(t("compare.promote.copyFailed"));
              copy.then(
                () => notify.info(t("compare.promote.copied")),
                () => notify.error(t("compare.promote.copyFailed")),
              );
            },
          },
        ],
      },
    );
  };

  return (
    <AppShell crumb={crumb}>
      <PageContainer
        title={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            {agent?.name ?? t("agentDetail.agent")}
            {agent && <Badge mono>{agent.model}</Badge>}
          </span>
        }
        subtitle={<Link href="/eval">{t("agentDetail.allAgents")}</Link>}
        actions={
          <>
            <div style={{ minWidth: 180 }}>
              <SelectInput
                mono={false}
                value={agentId}
                options={(agents.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
                onChange={(id) => router.push(`/eval/agents/${id}?range=${range}`)}
              />
            </div>
            <div style={{ minWidth: 120 }}>
              <SelectInput
                mono={false}
                value={String(range)}
                options={RANGES.map((r) => ({ value: String(r), label: t("agentDetail.days", { days: r }) }))}
                onChange={(v) => setParam({ range: v, cursor: null })}
              />
            </div>
            {running ? (
              <>
                <Button kind="secondary" disabled>
                  {t("evalsTab.progress", { done: progress?.completed ?? 0, total: progress?.total ?? 0 })}
                </Button>
                <Button kind="ghost" onClick={() => cancel.mutate(running.id)}>
                  {t("evalsTab.cancelRun")}
                </Button>
              </>
            ) : (
              <Button kind="primary" icon="Play" disabled={(cases.data?.length ?? 0) === 0} onClick={() => setConfirmRun(true)}>
                {t("agentDetail.runEval")}
              </Button>
            )}
          </>
        }
      >
        {live.connectionLost && (
          <div role="status" style={{ marginBottom: 12, fontSize: 13, color: "var(--crit)" }}>
            {t("agentDetail.connectionLost")}
          </div>
        )}
        {runs.isLoading ? (
          <div role="status" aria-label={t("dashboard.loading")}>
            <Skeleton height={200} />
          </div>
        ) : runs.isError || !page ? (
          <ErrorState title={t("agentDetail.loadError")} onRetry={() => runs.refetch()} />
        ) : (
          <div style={{ display: "grid", gap: 24 }}>
            <RegressionBanner drops={drops} version={finished[0]?.agent_version ?? 0} />
            <MetricTiles
              metrics={finished[0]?.metrics ?? null}
              previous={finished[1]?.metrics ?? null}
              trends={{
                recall: metricSeries(runList, "recall"),
                precision: metricSeries(runList, "precision"),
                grounding_pass_rate: metricSeries(runList, "grounding_pass_rate"),
              }}
            />
            <section>
              <h2 style={{ fontSize: 12, letterSpacing: "0.05em", color: "var(--text-muted)" }}>{t("agentDetail.trend")}</h2>
              <TrendChart points={page.trend} />
            </section>
            <section>
              <h2 style={{ fontSize: 12, letterSpacing: "0.05em", color: "var(--text-muted)" }}>{t("dashboard.recentRuns")}</h2>
              {runList.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("dashboard.noRuns")}</div>
              ) : (
                <RunsTable
                  runs={runList}
                  selected={selected}
                  onToggle={(id) => setSelected((s) => toggleSelection(s, id))}
                  canCompare={pair != null}
                  onCompare={() => setComparing(true)}
                  nextCursor={page.next_cursor}
                  onNext={(c) => setParam({ cursor: c })}
                  onFirstPage={() => setParam({ cursor: null })}
                  hasCursor={!!cursor}
                />
              )}
            </section>
          </div>
        )}
      </PageContainer>
      {comparing && pair && (
        <CompareModal
          a={pair[0].id}
          b={pair[1].id}
          agentId={agentId}
          running={!!running}
          onClose={() => setComparing(false)}
          onPromoted={onPromoted}
        />
      )}
      {confirmRun && (
        <RunConfirmModal
          caseCount={cases.data?.length ?? 0}
          pending={start.isPending}
          onConfirm={startRun}
          onClose={() => setConfirmRun(false)}
        />
      )}
    </AppShell>
  );
}
