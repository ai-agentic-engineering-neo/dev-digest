/* EvalDashboardView — /eval: one card per agent plus the 20 most recent runs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { useEvalDashboard, useRunAllEvals } from "@/lib/hooks/eval";
import { notify } from "@/lib/toast";
import { AgentEvalCard } from "./_components/AgentEvalCard";
import { RecentRunsList } from "./_components/RecentRunsList";
import { runAllSummary } from "./helpers";

export function EvalDashboardView() {
  const t = useTranslations("eval");
  const dash = useEvalDashboard();
  const runAll = useRunAllEvals();
  const crumb = [{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }];

  const onRunAll = () =>
    runAll.mutate(
      {},
      {
        onSuccess: (res) => {
          const names = new Map((dash.data?.agents ?? []).map((a) => [a.agent_id, a.name]));
          const sum = runAllSummary(res, (id) => names.get(id) ?? id);
          const skipped = sum.skipped.map((s) => `${s.name} (${t(`dashboard.skipReason.${s.reason}`)})`).join(", ");
          notify.info(
            skipped
              ? t("dashboard.runAllResultSkipped", { started: sum.started, skipped })
              : t("dashboard.runAllResult", { started: sum.started }),
          );
        },
        onError: (e) => notify.error(e instanceof Error ? e.message : String(e)),
      },
    );

  return (
    <AppShell crumb={crumb}>
      <PageContainer
        title={t("dashboard.title")}
        subtitle={t("dashboard.subtitle")}
        actions={
          <Button kind="primary" icon="Play" loading={runAll.isPending} onClick={onRunAll}>
            {t("dashboard.runAll")}
          </Button>
        }
      >
        {dash.isLoading ? (
          <div role="status" aria-label={t("dashboard.loading")}>
            <Skeleton height={160} />
          </div>
        ) : dash.isError || !dash.data ? (
          <ErrorState title={t("dashboard.loadError")} onRetry={() => dash.refetch()} />
        ) : (
          <div style={{ display: "grid", gap: 28 }}>
            <section>
              <h2 style={{ fontSize: 12, letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                {t("dashboard.agents")}
              </h2>
              {dash.data.agents.length === 0 ? (
                <EmptyState icon="Cpu" title={t("dashboard.noAgents")} body="" />
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {dash.data.agents.map((a) => (
                    <AgentEvalCard key={a.agent_id} agent={a} />
                  ))}
                </div>
              )}
            </section>
            <section>
              <h2 style={{ fontSize: 12, letterSpacing: "0.05em", color: "var(--text-muted)" }}>
                {t("dashboard.recentRuns")}
              </h2>
              {dash.data.recent_runs.length === 0 ? (
                <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("dashboard.noRuns")}</div>
              ) : (
                <RecentRunsList runs={dash.data.recent_runs} />
              )}
            </section>
          </div>
        )}
      </PageContainer>
    </AppShell>
  );
}
