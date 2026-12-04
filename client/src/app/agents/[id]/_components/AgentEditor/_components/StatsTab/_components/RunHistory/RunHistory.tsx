/* RunHistory — the agent's latest runs: time, PR, tokens, cost, findings,
   source, and a link that opens the run's trace on its PR page. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentStats } from "@devdigest/shared";
import { formatCostUsd } from "../../../../../../../../../lib/format-cost";
import { compactTokens, formatTimestamp, traceHref } from "../../helpers";
import { s } from "./styles";

type Run = AgentStats["recent_runs"][number];

export function RunHistory({ runs }: { runs: Run[] }) {
  const t = useTranslations("agents");
  if (runs.length === 0) return <div style={s.empty}>{t("stats.history.empty")}</div>;
  return (
    <div style={s.frame}>
      <table style={s.table}>
        <thead>
          <tr>
            {(["timestamp", "pr", "tokens", "cost", "findings", "source"] as const).map((k) => (
              <th key={k} style={s.th}>
                {t(`stats.history.${k}`)}
              </th>
            ))}
            <th style={s.th} aria-label={t("stats.history.viewTrace")} />
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const href = traceHref(r);
            const prHref = r.repo_id && r.pr_number != null ? `/repos/${r.repo_id}/pulls/${r.pr_number}` : null;
            return (
              <tr key={r.run_id} style={s.tr}>
                <td className="mono" style={s.td}>
                  {formatTimestamp(r.ran_at)}
                </td>
                <td className="mono" style={s.td}>
                  {prHref ? (
                    <Link href={prHref} style={s.prLink}>
                      #{r.pr_number}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="mono" style={s.td}>
                  {compactTokens(r.tokens)}
                </td>
                <td className="mono" style={s.td}>
                  {formatCostUsd(r.cost_usd)}
                </td>
                <td className="mono" style={s.td}>
                  {r.status === "failed" ? <span style={s.failed}>{t("stats.history.failed")}</span> : (r.findings ?? "—")}
                </td>
                <td style={s.td}>
                  <span className="mono" style={s.source(r.source === "ci")}>
                    {r.source === "ci" ? "CI" : "local"}
                  </span>
                </td>
                <td style={s.td}>
                  {href && (
                    <Link href={href} className="mono" style={s.traceLink}>
                      {t("stats.history.viewTrace")}
                    </Link>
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
