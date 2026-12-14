/* ConfigureRun — /multi-agent: pick a PR and the agents, then start one
   multi-agent review and open its results page. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { useAgents } from "@/lib/hooks/agents";
import { usePulls } from "@/lib/hooks/core";
import { useAgentEstimates, useStartMultiAgentReview } from "@/lib/hooks/multi-agent";
import { useActiveRepo } from "@/lib/repo-context";
import { preselectAgents, summaryEstimate } from "./helpers";
import { s } from "./styles";
import { PrSelect } from "./_components/PrSelect";
import { AgentCard } from "./_components/AgentCard";
import { RunBar } from "./_components/RunBar";

export function ConfigureRun() {
  const t = useTranslations("runs");
  const router = useRouter();
  const search = useSearchParams();
  const { repoId } = useActiveRepo();
  const pulls = usePulls(repoId);
  const agents = useAgents();
  const estimates = useAgentEstimates();
  const start = useStartMultiAgentReview();

  // The PR and the agents the user changed; until then they come from the URL.
  const [prEdited, setPrEdited] = React.useState<string | null>(null);
  const [agentsEdited, setAgentsEdited] = React.useState<string[] | null>(null);
  const prId = prEdited ?? search.get("pr") ?? "";

  const enabled = (agents.data ?? []).filter((a) => a.enabled);
  const enabledIds = enabled.map((a) => a.id);
  const checked = agentsEdited ?? preselectAgents(enabledIds, search.get("agents"));
  const checkedSet = new Set(checked);
  const estimateById = new Map((estimates.data?.estimates ?? []).map((e) => [e.agent_id, e]));

  const crumb = [{ label: t("page.crumb") }];
  const failed = pulls.isError || agents.isError || estimates.isError;
  const loading = pulls.isLoading || agents.isLoading || estimates.isLoading;

  if (failed) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("page.loadError.title")}
          body={t("page.loadError.body")}
          onRetry={() => {
            if (pulls.isError) void pulls.refetch();
            if (agents.isError) void agents.refetch();
            if (estimates.isError) void estimates.refetch();
          }}
        />
      </AppShell>
    );
  }

  if (loading) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.page}>
          <div role="status" aria-label={t("page.title")} style={s.skeletons}>
            <Skeleton height={28} width={320} />
            <Skeleton height={120} />
          </div>
        </div>
      </AppShell>
    );
  }

  if (enabled.length === 0) {
    return (
      <AppShell crumb={crumb}>
        <EmptyState
          icon="Cpu"
          title={t("configure.noAgents.title")}
          body={t("configure.noAgents.body")}
          cta={t("configure.noAgents.cta")}
          onCta={() => router.push("/agents")}
        />
      </AppShell>
    );
  }

  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(id);
    else next.delete(id);
    setAgentsEdited(enabledIds.filter((x) => next.has(x)));
  };

  const run = async () => {
    const agentIds = enabledIds.filter((id) => checkedSet.has(id));
    const res = await start.mutateAsync({ prId, agentIds });
    if (res.multi_agent_run_id) router.push(`/multi-agent/runs/${res.multi_agent_run_id}`);
  };

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div>
          <h1 style={s.h1}>{t("page.title")}</h1>
          <p style={s.subtitle}>{t("configure.subtitle")}</p>
        </div>

        <PrSelect pulls={pulls.data ?? []} value={prId} onChange={setPrEdited} />

        <div style={s.agentsHead}>
          <span style={s.label}>{t("configure.agents")}</span>
          <Button kind="ghost" size="sm" onClick={() => setAgentsEdited([...enabledIds])}>
            {t("configure.selectAll")}
          </Button>
        </div>
        <div style={s.grid}>
          {enabled.map((a) => (
            <AgentCard
              key={a.id}
              agent={a}
              estimate={estimateById.get(a.id)}
              checked={checkedSet.has(a.id)}
              onChange={(on) => toggle(a.id, on)}
            />
          ))}
        </div>

        <RunBar
          count={checked.length}
          summary={summaryEstimate(checked, estimateById)}
          hasPr={prId !== ""}
          starting={start.isPending}
          onRun={run}
        />
      </div>
    </AppShell>
  );
}
