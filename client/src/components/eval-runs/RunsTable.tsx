/* RunsTable — an agent's eval runs, newest first, with a checkbox per run.
   Exactly two finished runs checked enables Compare, which opens the compare modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox } from "@devdigest/ui";
import type { EvalRunSummary } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";
import { formatPass, formatRunTime, METRIC_COLOR, NO_VALUE, RUN_STATUS_COLOR, scopeTagKey } from "@/lib/eval-metrics";
import { CompareModal } from "./CompareModal";
import { MetricBar } from "./MetricBar";
import { SectionTitle } from "./SectionTitle";
import { RUNS_TABLE_COLUMNS as COLUMNS } from "./constants";
import { canCompare, newestFirst, selectedRuns } from "./helpers";
import { s } from "./styles";

export function RunsTable({
  agentId,
  currentVersion,
  runs,
  title,
}: {
  /** When set, the toolbar is a section title with the selection count and Compare on the right. */
  title?: string;
  agentId: string;
  currentVersion: number;
  runs: EvalRunSummary[];
}) {
  const t = useTranslations("eval");
  const [selected, setSelected] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState(false);
  const compareWrap = React.useRef<HTMLSpanElement>(null);
  const wasOpen = React.useRef(false);
  const ordered = React.useMemo(() => newestFirst(runs), [runs]);
  const toggle = (id: string) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  // Button does not forward refs: after the modal closes, put focus back on Compare through its wrapper.
  React.useEffect(() => {
    if (wasOpen.current && !open) compareWrap.current?.querySelector("button")?.focus();
    wasOpen.current = open;
  }, [open]);

  const compareButton = (
    <span ref={compareWrap}>
      <Button kind="secondary" size="sm" disabled={!canCompare(selected, runs)} onClick={() => setOpen(true)}>
        {t("runsTable.compare")}
      </Button>
    </span>
  );

  if (runs.length === 0) return <p style={s.muted}>{t("runsTable.empty")}</p>;

  return (
    <div style={s.wrap}>
      {title ? (
        <SectionTitle
          icon="History"
          right={
            <>
              {selected.length > 0 && <span style={s.muted}>{t("runsTable.selected", { count: selected.length })}</span>}
              {compareButton}
            </>
          }
        >
          {title}
        </SectionTitle>
      ) : (
        <div style={s.toolbar}>
          {compareButton}
          <span style={s.muted}>{t("runsTable.compareHint")}</span>
        </div>
      )}
      <div style={s.scroll}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th} />
              {COLUMNS.map((c) => (
                <th key={c} style={s.th}>
                  {t(`runsTable.columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordered.map((r) => {
              const tag = scopeTagKey(r.scope);
              const when = formatRunTime(r.started_at);
              return (
                <tr key={r.id}>
                  <td style={s.td}>
                    <Checkbox
                      checked={selected.includes(r.id)}
                      onChange={() => toggle(r.id)}
                      label={<span style={s.srOnly}>{t("runsTable.select", { version: r.agent_version, date: when })}</span>}
                    />
                  </td>
                  <td className="mono" style={s.td}>
                    {when}
                  </td>
                  <td style={s.td}>
                    <span style={s.version}>{t("runsTable.versionValue", { version: r.agent_version })}</span>
                    {r.status !== "done" && (
                      <>
                        {" "}
                        <Badge color={RUN_STATUS_COLOR[r.status]}>{t(`runsTable.status.${r.status}`)}</Badge>
                      </>
                    )}
                    {tag && (
                      <>
                        {" "}
                        <Badge>{t(`runsTable.scope.${tag}`)}</Badge>
                      </>
                    )}
                  </td>
                  <td style={s.tdMuted}>{r.model}</td>
                  <td className="mono" style={s.tdMuted}>
                    {r.dataset_version}
                  </td>
                  <td style={s.td}>
                    <MetricBar value={r.metrics?.recall} color={METRIC_COLOR.recall} />
                  </td>
                  <td style={s.td}>
                    <MetricBar value={r.metrics?.precision} color={METRIC_COLOR.precision} />
                  </td>
                  <td style={s.td}>
                    <MetricBar value={r.metrics?.grounding_pass_rate} color={METRIC_COLOR.grounding_pass_rate} />
                  </td>
                  <td style={s.tdMuted}>{r.metrics ? r.metrics.invalid_citations : NO_VALUE}</td>
                  <td style={s.tdStrong}>{r.metrics ? formatPass(r.metrics.cases_passed, r.metrics.cases_scored) : NO_VALUE}</td>
                  <td className="mono" style={s.td}>
                    {formatCost(r.cost_usd)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <CompareModal
          agentId={agentId}
          currentVersion={currentVersion}
          runs={selectedRuns(runs, selected)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
