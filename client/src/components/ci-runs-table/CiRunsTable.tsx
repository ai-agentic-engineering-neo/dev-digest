/* CiRunsTable — CI runs, newest first: when, which PR, where, verdict and
   status as separate cells, findings by severity, cost, duration and a link to
   the Actions job. Shared by /ci-runs and the agent's CI tab (`hideAgent`). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiRun } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";
import { NO_VALUE, REASON_LABEL_KEY, VERDICT_LABEL_KEY } from "./constants";
import {
  durationParts,
  formatTimestamp,
  isActionsUrl,
  isFailed,
  prHref,
  prLabel,
  runDurationMs,
  severityCounts,
  sortNewestFirst,
  statusLabelKey,
  visibleColumns,
} from "./helpers";
import { s } from "./styles";

function Clipped({ text }: { text: string | null | undefined }) {
  if (!text) return <>{NO_VALUE}</>;
  return (
    <span style={s.clip} title={text}>
      {text}
    </span>
  );
}

export function CiRunsTable({ runs, hideAgent = false }: { runs: readonly CiRun[]; hideAgent?: boolean }) {
  const t = useTranslations("ci.runs");
  const columns = visibleColumns(hideAgent);
  const ordered = React.useMemo(() => sortNewestFirst(runs), [runs]);

  if (runs.length === 0) return <p style={s.empty}>{t("table.empty")}</p>;

  return (
    <div style={s.scroll}>
      <table style={s.table}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} style={s.th}>
                {t(`table.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordered.map((run) => {
            const failed = isFailed(run);
            const href = prHref(run);
            const counts = failed ? null : severityCounts(run);
            const status = statusLabelKey(run.status);
            const duration = failed ? null : durationParts(runDurationMs(run));
            const verdict = !failed && run.verdict ? run.verdict : null;
            const reason = failed && run.reason ? run.reason : null;
            return (
              <tr key={run.id}>
                <td style={s.td}>{formatTimestamp(run.ran_at)}</td>
                <td style={s.td}>
                  {href ? (
                    <Link href={href} style={s.link} title={run.pr_title ?? undefined}>
                      {prLabel(run)}
                      {run.pr_title ? <> <span style={s.clip}>{run.pr_title}</span></> : null}
                    </Link>
                  ) : (
                    prLabel(run)
                  )}
                </td>
                <td style={s.td}>
                  <Clipped text={run.repo} />
                </td>
                {!hideAgent && (
                  <td style={s.td}>
                    <Clipped text={run.agent} />
                  </td>
                )}
                <td style={s.td}>{verdict ? t(`verdict.${VERDICT_LABEL_KEY[verdict]}`) : NO_VALUE}</td>
                <td style={s.td}>{counts ? t("table.findingsValue", counts) : NO_VALUE}</td>
                <td style={s.td}>{failed ? NO_VALUE : formatCost(run.cost_usd)}</td>
                <td style={s.td}>{duration ? t(`duration.${duration.key}`, duration.values) : NO_VALUE}</td>
                <td style={s.td}>
                  {status ? <Badge>{t(`status.${status}`)}</Badge> : NO_VALUE}
                  {reason && <span style={s.reason}>{t(`reason.${REASON_LABEL_KEY[reason]}`)}</span>}
                </td>
                <td style={s.td}>
                  {isActionsUrl(run.github_url) ? (
                    <a href={run.github_url} target="_blank" rel="noopener noreferrer" style={s.link}>
                      {t("table.actionsLink")}
                    </a>
                  ) : (
                    NO_VALUE
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
