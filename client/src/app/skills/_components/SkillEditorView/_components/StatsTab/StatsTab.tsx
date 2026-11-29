/* StatsTab — what the skill costs and where it is used: prompt tokens, linking
   agents (with prompt position), and the review runs whose prompt included it. */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillStats } from "@/lib/hooks/skills";
import { formatTokenCount } from "@/lib/format";
import { agentSkillsHref, enabledAgentCount, runTraceHref } from "./helpers";

function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex-1 rounded-lg border border-border bg-bg-elevated p-4">
      <div className="text-[11px] font-semibold tracking-wide text-text-muted">{label}</div>
      <div className="mt-2 text-2xl font-bold tabular-nums text-text-primary">{value}</div>
      <div className="mt-0.5 text-[11.5px] text-text-muted">{sub}</div>
    </div>
  );
}

export function StatsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const { data: stats, isLoading, isError, refetch } = useSkillStats(skill.id);

  if (isLoading) return <Skeleton height={280} />;
  if (isError || !stats) return <ErrorState body={t("statsTab.loadError")} onRetry={() => refetch()} />;

  const cols = ["ranAt", "agent", "pr", "status", "findings", "tokens"] as const;

  return (
    <div className="mx-auto flex max-w-[1000px] flex-col gap-6">
      <div className="flex gap-3">
        <Metric label={t("statsTab.tokens")} value={formatTokenCount(stats.tokens)} sub={t("statsTab.tokensSub")} />
        <Metric
          label={t("statsTab.agents")}
          value={String(stats.agents.length)}
          sub={t("statsTab.agentsSub", { enabled: enabledAgentCount(stats.agents) })}
        />
        <Metric label={t("statsTab.runs")} value={String(stats.runs_total)} sub={t("statsTab.runsSub")} />
        <Metric
          label={t("statsTab.lastUsed")}
          value={stats.last_used_at ? new Date(stats.last_used_at).toLocaleDateString() : t("statsTab.never")}
          sub={stats.last_used_at ? new Date(stats.last_used_at).toLocaleTimeString() : ""}
        />
      </div>

      <section>
        <SectionLabel icon="Cpu">{t("statsTab.usedBy")}</SectionLabel>
        {stats.agents.length === 0 ? (
          <p className="text-[12.5px] text-text-muted">{t("statsTab.usedByEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {stats.agents.map((a) => (
              <li key={a.agent_id}>
                <Link
                  href={agentSkillsHref(a.agent_id)}
                  className="flex items-center gap-3 rounded-md border border-border bg-bg-elevated px-3 py-2 text-[13px] hover:border-border-strong"
                >
                  <span className="font-semibold text-text-primary">{a.agent_name}</span>
                  {!a.agent_enabled && <Badge color="var(--text-muted)">{t("statsTab.agentDisabled")}</Badge>}
                  <span className="ml-auto font-mono text-[11.5px] text-text-muted">
                    {t("statsTab.position", { position: a.order + 1 })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionLabel icon="History">{t("statsTab.recentRuns")}</SectionLabel>
        {stats.recent_runs.length === 0 ? (
          <p className="text-[12.5px] text-text-muted">{t("statsTab.recentRunsEmpty")}</p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-bg-elevated">
            <table className="w-full text-[12.5px]">
              <thead className="bg-bg-surface text-left text-[10.5px] uppercase tracking-wide text-text-muted">
                <tr>
                  {cols.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">
                      {t(`statsTab.col.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.recent_runs.map((r) => {
                  const href = runTraceHref(r);
                  return (
                    <tr key={r.run_id} className="border-t border-border">
                      <td className="px-3 py-2 font-mono text-[11.5px] text-text-secondary">
                        {new Date(r.ran_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-text-primary">{r.agent_name ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">
                        {href ? (
                          <Link href={href} className="text-accent-text hover:underline">
                            #{r.pr_number}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2 text-text-secondary">{r.status ?? "—"}</td>
                      <td className="px-3 py-2 tabular-nums">{r.findings ?? "—"}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {r.skills_tokens != null ? formatTokenCount(r.skills_tokens) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
