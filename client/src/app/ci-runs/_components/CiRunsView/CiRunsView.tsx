/* CiRunsView — /ci-runs: refreshes once on mount, then lists ingested CI runs (50 per page, filterable). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { PageContainer } from "@/components/page-shell";
import { useAgents } from "@/lib/hooks/agents";
import { useCiRefresh, useCiRuns } from "@/lib/hooks/ci";
import { RunsFilters, type RunsFiltersValue } from "./_components/RunsFilters";
import { RunsTable } from "./_components/RunsTable";

export function CiRunsView() {
  const t = useTranslations("ci.runs");
  const tp = useTranslations("ci.page");
  const [filters, setFilters] = React.useState<RunsFiltersValue>({ repo: "", agent_id: "", status: "" });
  const [page, setPage] = React.useState(1);
  const runs = useCiRuns({
    repo: filters.repo || undefined,
    agent_id: filters.agent_id || undefined,
    status: filters.status || undefined,
    page,
  });
  const refresh = useCiRefresh();
  const { data: agents = [] } = useAgents();
  const refreshOnce = React.useRef(false);
  const { mutate: refreshMutate } = refresh;

  // refresh from GitHub once when the page opens (REQ-45)
  React.useEffect(() => {
    if (refreshOnce.current) return;
    refreshOnce.current = true;
    refreshMutate();
  }, [refreshMutate]);

  // repo options: every repo seen in the list plus the active filter
  const repoOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of runs.data?.items ?? []) if (r.repo) set.add(r.repo);
    if (filters.repo) set.add(filters.repo);
    return [...set].sort();
  }, [runs.data, filters.repo]);

  const crumb = [{ label: tp("crumb") }];
  const total = runs.data?.total ?? 0;
  const pages = runs.data ? Math.max(1, Math.ceil(total / runs.data.page_size)) : 1;
  const filtered = !!(filters.repo || filters.agent_id || filters.status);
  const refreshErrors = refresh.data?.errors ?? [];

  return (
    <AppShell crumb={crumb}>
      <PageContainer
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button
            kind="secondary"
            icon="RefreshCw"
            loading={refresh.isPending}
            disabled={refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            {refresh.isPending ? t("refreshing") : t("refresh")}
          </Button>
        }
      >
        <div style={{ display: "grid", gap: 16 }}>
          <RunsFilters
            value={filters}
            repos={repoOptions}
            agents={agents.map((a) => ({ id: a.id, name: a.name }))}
            onChange={(next) => {
              setFilters(next);
              setPage(1);
            }}
          />
          {refreshErrors.length > 0 && (
            <div role="alert" style={{ fontSize: 13, color: "var(--danger, #e5484d)" }}>
              <div style={{ fontWeight: 600 }}>{t("refreshErrors")}</div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {refreshErrors.map((e) => (
                  <li key={e.repo}>
                    <span className="mono">{e.repo}</span>: {e.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {runs.isLoading ? (
            <div role="status" aria-label={t("loading")}>
              <Skeleton height={160} />
            </div>
          ) : runs.isError || !runs.data ? (
            <ErrorState title={t("loadError")} onRetry={() => runs.refetch()} />
          ) : runs.data.items.length === 0 && !filtered ? (
            <div>
              <EmptyState icon="Activity" title={t("emptyTitle")} body={t("emptyBody")} />
              <div style={{ textAlign: "center" }}>
                <Link href="/agents" style={{ color: "var(--accent)", fontSize: 13 }}>
                  {t("emptyCta")}
                </Link>
              </div>
            </div>
          ) : (
            <>
              <RunsTable rows={runs.data.items} />
              {pages > 1 && (
                <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "flex-end" }}>
                  <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    {t("prev")}
                  </Button>
                  <span style={{ fontSize: 13 }}>{t("pageOf", { page, pages })}</span>
                  <Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                    {t("next")}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </PageContainer>
    </AppShell>
  );
}
