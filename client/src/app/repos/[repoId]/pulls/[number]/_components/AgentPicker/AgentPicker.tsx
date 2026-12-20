/* AgentPicker — PR page multi-select of agents; one launch starts a multi-run
   (POST /pulls/:id/multi-agent-runs). A local popover: `Dropdown` cannot
   multi-select. The panel is a DOM child of the trigger wrapper, so focus stays
   inside it; Escape closes it and returns focus to the trigger. */
"use client";
import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useAgentEstimates, useLatestMultiAgentRun, useLaunchMultiAgentRun } from "@/lib/hooks/multi-agent";
import { checkedInListOrder, estimateParts, initialChecked, toggleId } from "@/lib/multi-agent-run";
import { pickerRunState } from "./helpers";
import { s } from "./styles";

export function AgentPicker({
  prId,
  repoId,
  warnMerged = false,
  onRunStart,
  onRunSettled,
}: {
  prId: string;
  repoId: string;
  /** PR is already merged/closed — dim the trigger and warn, but still allow. */
  warnMerged?: boolean;
  /** Fired the moment a run is kicked off (before it completes). */
  onRunStart?: () => void;
  /** Fired when the launch request settles (success or error). */
  onRunSettled?: () => void;
}) {
  const t = useTranslations("prReview");
  const { data: agents, isLoading: agentsLoading, isError: agentsError } = useAgents();
  const all = agents ?? [];
  const { data: estimates } = useAgentEstimates(prId, all.map((a) => a.id));
  const { data: latest } = useLatestMultiAgentRun(prId);
  const launch = useLaunchMultiAgentRun();
  const [open, setOpen] = React.useState(false);
  // null = untouched since opening: the enabled agents, even if they load after the popover opens.
  const [picked, setPicked] = React.useState<string[] | null>(null);
  const checked = picked ?? initialChecked(all);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const run = pickerRunState(checked.length);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    // The trigger is the wrapper's first button (`Button` takes no ref).
    if (returnFocus) wrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  };
  const toggleOpen = () => {
    if (!open) setPicked(null);
    setOpen(!open);
  };

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const start = () => {
    onRunStart?.();
    launch.mutate(
      { prId, agentIds: checkedInListOrder(all, checked) },
      { onSuccess: () => close(false), onSettled: () => onRunSettled?.() },
    );
  };

  const estimateOf = (agentId: string) => estimates?.find((e) => e.agent_id === agentId);

  return (
    <div
      ref={wrapRef}
      style={s.wrap}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close(true);
        }
      }}
    >
      {latest && (
        <Link href={`/repos/${repoId}/multi-agent/${latest.id}`} style={s.link}>
          {t("agentPicker.openLatest")}
        </Link>
      )}
      <span title={warnMerged ? t("runReview.mergedTooltip") : undefined} style={warnMerged ? s.merged : undefined}>
        <Button
          kind="primary"
          size="sm"
          icon="Sparkles"
          iconRight="ChevronDown"
          loading={launch.isPending}
          aria-expanded={open}
          onClick={toggleOpen}
        >
          {launch.isPending ? t("runReview.running") : t("agentPicker.trigger")}
        </Button>
      </span>
      {open && (
        <div style={s.panel}>
          {warnMerged && <div style={s.warn}>{t("runReview.mergedWarning")}</div>}
          {all.length === 0 ? (
            <div style={s.note}>
              {agentsLoading ? (
                t("runReview.agentsLoading")
              ) : agentsError ? (
                t("runReview.agentsError")
              ) : (
                <Link href="/agents">{t("runReview.noAgents")}</Link>
              )}
            </div>
          ) : (
            all.map((a) => {
              const parts = estimateParts(estimateOf(a.id));
              return (
                <Checkbox
                  key={a.id}
                  checked={checked.includes(a.id)}
                  onChange={() => setPicked(toggleId(checked, a.id))}
                  label={
                    <span style={s.row}>
                      <span style={s.rowText}>
                        <span>{a.name}</span>
                        <span style={s.model}>
                          {a.enabled ? a.model : `${a.model} · ${t("agentPicker.disabledHint")}`}
                        </span>
                      </span>
                      <span style={s.estimate}>
                        {parts ? t("agentPicker.estimate", parts) : t("agentPicker.noHistory")}
                      </span>
                    </span>
                  }
                />
              );
            })
          )}
          <div style={s.footer}>
            <span style={s.warn}>{run.overLimit ? t("agentPicker.overLimit") : null}</span>
            <Button kind="primary" size="sm" disabled={run.disabled || launch.isPending} onClick={start}>
              {t("agentPicker.run", { count: run.count })}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
