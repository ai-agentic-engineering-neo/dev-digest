/* AgentPicker — "PICK AGENTS TO RUN" popover on the PR page. Checks the agents
   to run, starts ONE multi-agent review for exactly those and opens its results. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useAgentEstimates, useStartMultiAgentReview } from "@/lib/hooks/multi-agent";
import { STORAGE_KEY } from "./constants";
import { estimateSeconds, initialSelection, parseStored } from "./helpers";
import { s } from "./styles";

function readStored(): string[] | null {
  try {
    return parseStored(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function AgentPicker({ prId, warnMerged = false }: { prId: string; warnMerged?: boolean }) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const { data: agents } = useAgents();
  const { data: estimateData } = useAgentEstimates();
  const start = useStartMultiAgentReview();
  const rootRef = React.useRef<HTMLDivElement>(null);

  const [open, setOpen] = React.useState(false);
  // The selection stored when the popover opened, and the user's edits since.
  const [stored, setStored] = React.useState<string[] | null>(null);
  const [edited, setEdited] = React.useState<string[] | null>(null);

  const enabled = (agents ?? []).filter((a) => a.enabled);
  const enabledIds = enabled.map((a) => a.id);
  const checked = edited ?? initialSelection(enabledIds, stored);
  const checkedSet = new Set(checked);
  const estimates = new Map((estimateData?.estimates ?? []).map((e) => [e.agent_id, e]));

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      setStored(readStored());
      setEdited(null);
    }
    setOpen((o) => !o);
  };

  const toggleAgent = (id: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(id);
    else next.delete(id);
    setEdited(enabledIds.filter((x) => next.has(x)));
  };

  const run = async () => {
    // Selection order follows the agent list, not the click order.
    const agentIds = enabledIds.filter((id) => checkedSet.has(id));
    const res = await start.mutateAsync({ prId, agentIds });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(agentIds));
    } catch {
      /* storage unavailable: the next picker simply starts with all agents checked */
    }
    if (res.multi_agent_run_id) router.push(`/multi-agent/runs/${res.multi_agent_run_id}`);
    setOpen(false);
  };

  return (
    <div ref={rootRef} style={s.root}>
      <span
        title={warnMerged ? t("runReview.mergedTooltip") : undefined}
        style={warnMerged ? { opacity: 0.6 } : undefined}
      >
        <Button
          kind="primary"
          size="sm"
          icon="Sparkles"
          iconRight="ChevronDown"
          aria-expanded={open}
          aria-haspopup="true"
          onClick={toggleOpen}
        >
          {t("runReview.runReview")}
        </Button>
      </span>

      {open && (
        <div style={s.popover} role="dialog" aria-label={t("runReview.picker.title")}>
          <div style={s.head}>
            <span style={s.title}>{t("runReview.picker.title")}</span>
            {enabled.length > 0 && (
              <div style={s.headActions}>
                <Button kind="ghost" size="sm" onClick={() => setEdited([...enabledIds])}>
                  {t("runReview.picker.selectAll")}
                </Button>
                <Button kind="ghost" size="sm" onClick={() => setEdited([])}>
                  {t("runReview.picker.clear")}
                </Button>
              </div>
            )}
          </div>

          {warnMerged && (
            <div style={s.warn}>
              <Icon.AlertTriangle size={13} style={{ color: "var(--warn)", flexShrink: 0 }} />
              <span>{t("runReview.mergedWarning")}</span>
            </div>
          )}

          {enabled.length === 0 ? (
            <button type="button" style={s.link} onClick={() => router.push("/agents")}>
              {t("runReview.noEnabledAgents")}
            </button>
          ) : (
            <div style={s.list}>
              {enabled.map((a) => {
                const seconds = estimateSeconds(estimates.get(a.id)?.duration_ms);
                return (
                  <div key={a.id} style={s.row}>
                    <Checkbox
                      checked={checkedSet.has(a.id)}
                      onChange={(v) => toggleAgent(a.id, v)}
                      label={<span style={s.agentName}>{a.name}</span>}
                    />
                    <span style={s.estimate}>
                      {seconds === null
                        ? t("runReview.picker.noEstimate")
                        : t("runReview.picker.estimate", { seconds })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div style={s.footer}>
            {enabled.length > 0 && (
              <>
                <Button
                  kind="primary"
                  size="md"
                  icon="Play"
                  full
                  loading={start.isPending}
                  disabled={checked.length === 0 || start.isPending}
                  onClick={run}
                >
                  {start.isPending
                    ? t("runReview.picker.starting")
                    : t("runReview.picker.run", { count: checked.length })}
                </Button>
                {checked.length === 0 && <span style={s.hint}>{t("runReview.picker.needAgent")}</span>}
              </>
            )}
            <button type="button" style={s.link} onClick={() => router.push("/agents")}>
              {t("runReview.configureAgents")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
