/* RunsTable — CI runs, newest first. The job link opens GitHub in a new tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { CiRunRow } from "@devdigest/shared";
import { STATUS_COLOR, UNKNOWN, asStatus, formatCost, formatDuration, safeJobUrl } from "../../helpers";

const COLS = ["repo", "pr", "agent", "status", "findings", "cost", "duration", "job"] as const;
const cell: React.CSSProperties = { padding: "10px 12px", textAlign: "left", fontSize: 13, whiteSpace: "nowrap" };

export function RunsTable({ rows }: { rows: CiRunRow[] }) {
  const t = useTranslations("ci.runs");
  const ts = useTranslations("ci.status");
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}>
          {COLS.map((c) => (
            <th key={c} style={{ ...cell, fontWeight: 600, fontSize: 12 }}>
              {t(`table.${c}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const status = asStatus(r.status);
          const job = safeJobUrl(r.github_url);
          return (
            <tr key={r.id} style={{ borderBottom: "1px solid var(--border)" }}>
              <td style={cell} className="mono">{r.repo ?? UNKNOWN}</td>
              <td style={cell}>{r.pr_number != null ? `#${r.pr_number}` : UNKNOWN}</td>
              <td style={cell}>{r.agent ?? UNKNOWN}</td>
              <td style={cell}>
                {status ? <Badge color={STATUS_COLOR[status]}>{ts(status)}</Badge> : UNKNOWN}
              </td>
              <td style={cell}>{r.findings_count ?? UNKNOWN}</td>
              <td style={cell}>{formatCost(r.cost_usd)}</td>
              <td style={cell}>{formatDuration(r.duration_s)}</td>
              <td style={cell}>
                {job ? (
                  <a href={job} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>
                    {t("viewJob")}
                  </a>
                ) : (
                  UNKNOWN
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
