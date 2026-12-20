/* ConfigureRun — pick a PR and agents, see the estimate, launch one multi-run.
   Checked agents are derived (preselection or the enabled agents until the user
   touches a box), not copied into state. */
"use client";
import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, SelectInput } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { usePulls } from "@/lib/hooks/core";
import { useAgentEstimates, useLaunchMultiAgentRun } from "@/lib/hooks/multi-agent";
import { checkedInListOrder, initialChecked, toggleId, totalEstimate } from "@/lib/multi-agent-run";
import { paletteByAgent } from "../../helpers";
import { s as shared } from "../../styles";
import { AgentPickCard } from "../AgentPickCard";
import { openPulls, parsePreselection, runButtonState, toggleAll } from "./helpers";
import { s } from "./styles";

export function ConfigureRun({ repoId }: { repoId: string }) {
  const t = useTranslations("runs");
  const router = useRouter();
  const params = useSearchParams();
  const [pre] = React.useState(() => parsePreselection(params));
  const [prId, setPrId] = React.useState<string | null>(pre.prId);
  const [picked, setPicked] = React.useState<string[] | null>(pre.agentIds);

  const { data: pulls } = usePulls(repoId);
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const all = React.useMemo(() => agents ?? [], [agents]);
  const allIds = all.map((a) => a.id);
  const { data: estimates } = useAgentEstimates(prId, allIds);
  const launching = React.useRef(false);
  const launch = useLaunchMultiAgentRun({ errorUi: "inline" });

  const checked = checkedInListOrder(all, picked ?? initialChecked(all));
  const colors = paletteByAgent(checked);
  const state = runButtonState(checked.length);
  const bulk = toggleAll(allIds, checked);
  const estimateOf = (id: string) => estimates?.find((e) => e.agent_id === id);
  const total = estimates ? totalEstimate(checked.map(estimateOf)) : null;

  const start = () => {
    // The ref closes the gap before React re-renders `isPending`: two quick presses make one request.
    if (!prId || state.disabled || launching.current) return;
    launching.current = true;
    launch.mutate(
      { prId, agentIds: checked },
      {
        onSuccess: (res) => router.push(`/repos/${repoId}/multi-agent/${res.multi_agent_run_id}`),
        onSettled: () => {
          launching.current = false;
        },
      },
    );
  };

  if (!agentsLoading && all.length === 0) {
    return (
      <EmptyState
        icon="Cpu"
        title={t("page.noAgents.title")}
        body={t("page.noAgents.body")}
        cta={t("page.noAgents.cta")}
        onCta={() => router.push("/agents")}
      />
    );
  }

  return (
    <div style={shared.page}>
      <h1 style={shared.h1}>{t("page.title")}</h1>
      <section style={s.section}>
        <span style={s.label}>{t("page.selectPr")}</span>
        <div style={s.prSelect}>
          <SelectInput
            aria-label={t("page.selectPr")}
            mono={false}
            value={prId ?? ""}
            onChange={(v) => setPrId(v || null)}
            options={[
              { value: "", label: t("page.selectPr") },
              ...openPulls(pulls ?? []).map((p) => ({
                value: p.id,
                label: t("page.prItem", { number: p.number, title: p.title }),
              })),
            ]}
          />
        </div>
      </section>

      <section style={s.section}>
        <div style={s.toolbar}>
          <span style={s.label}>{t("page.stepAgents")}</span>
          {prId && (
            <Button kind="ghost" size="sm" onClick={() => setPicked(bulk.next)}>
              {t(`page.${bulk.label}`)}
            </Button>
          )}
        </div>
        {!prId ? (
          <div style={s.warn}>{t("page.pickPrFirst")}</div>
        ) : (
          <div style={s.grid}>
            {all.map((a) => {
              const position = colors.get(a.id);
              return (
                <AgentPickCard
                  key={a.id}
                  agent={a}
                  checked={position !== undefined}
                  position={position ?? null}
                  estimate={estimateOf(a.id)}
                  onToggle={() => setPicked(toggleId(checked, a.id))}
                />
              );
            })}
          </div>
        )}
      </section>

      <div style={s.footer}>
        <Button kind="primary" icon="Play" disabled={!prId || state.disabled || launch.isPending} loading={launch.isPending} onClick={start}>
          {t(`page.${prId ? state.key : "selectAgents"}`, { count: state.count })}
        </Button>
        {state.overLimit && <span style={s.warn}>{t("page.overLimit")}</span>}
        {prId && total && (
          <span style={s.total}>
            {total.missing === 0
              ? t("page.estimateTotal", { longest: total.longest, cost: total.cost })
              : t("page.estimatePartial", { longest: total.longest, cost: total.cost, missing: total.missing })}
          </span>
        )}
        {launch.isError && (
          <span role="alert" style={s.error}>
            {t("page.launchError", { message: launch.error.message })}
          </span>
        )}
      </div>
    </div>
  );
}
