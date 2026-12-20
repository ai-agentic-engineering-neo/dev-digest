/* CiRunsView — the /ci-runs page body: period / agent / repository / status
   filters kept in the URL, a refresh every 60 s while the tab is visible, a
   manual Refresh with per-repository errors, and the shared runs table. */
"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, SelectInput, Skeleton } from "@devdigest/ui";
import { CiRunStatus } from "@devdigest/shared";
import { CiRunsTable } from "@/components/ci-runs-table";
import { useAgents, useCiRefresh, useCiRuns, useRepos } from "@/lib/hooks";
import { AGENTS_PATH, AUTO_REFRESH_MS, PAGE_PATH, PERIOD_LABEL_KEY, PERIODS } from "./constants";
import { hasActiveFilters, parseFilters, toQuery, toRunsQuery, type CiRunFilters } from "./helpers";
import { s } from "./styles";
import { useAutoRefresh } from "./useAutoRefresh";

export function CiRunsView() {
  const t = useTranslations("ci.runs");
  const router = useRouter();
  const pathname = usePathname() ?? PAGE_PATH;
  const search = useSearchParams();
  const filters = parseFilters(search ?? new URLSearchParams());
  const runs = useCiRuns(toRunsQuery(filters));
  const agents = useAgents();
  const repos = useRepos();
  const refresh = useCiRefresh();

  useAutoRefresh(() => refresh.mutate({ manual: false }), AUTO_REFRESH_MS);

  const setFilters = (next: CiRunFilters) => {
    const qs = toQuery(next);
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };
  const change = (patch: Partial<CiRunFilters>) => setFilters({ ...filters, ...patch });
  const clear = () => setFilters({ ...filters, agent: "", repo: "", status: "" });

  const list = runs.data?.runs ?? [];
  const errors = refresh.data?.errors ?? [];
  const refreshing = refresh.isPending && refresh.variables?.manual === true;

  let body: React.ReactNode;
  if (runs.isError) {
    body = <ErrorState title={t("loadError")} body={runs.error.message} onRetry={() => runs.refetch()} />;
  } else if (runs.isLoading) {
    body = <Skeleton />;
  } else if (list.length === 0 && hasActiveFilters(filters)) {
    body = <EmptyState icon="Activity" title={t("filteredTitle")} cta={t("clearFilters")} onCta={clear} />;
  } else if (list.length === 0) {
    body = (
      <>
        <EmptyState icon="Activity" title={t("emptyTitle")} body={t("emptyBody")} />
        <div style={{ textAlign: "center" }}>
          <Link href={AGENTS_PATH} style={s.link}>
            {t("emptyCta")}
          </Link>
        </div>
      </>
    );
  } else {
    body = <CiRunsTable runs={list} />;
  }

  return (
    <div style={s.wrap}>
      <div style={s.head}>
        <div>
          <h1 style={s.h1}>{t("title")}</h1>
          <p style={s.subtitle}>{t("subtitle")}</p>
        </div>
        <div style={s.spacer}>
          <span style={s.auto}>{t("autoRefresh")}</span>
          <Button kind="secondary" icon="RefreshCw" loading={refreshing} onClick={() => refresh.mutate({ manual: true })}>
            {refreshing ? t("refreshing") : t("refresh")}
          </Button>
        </div>
      </div>

      <div style={s.filters}>
        <div style={s.filter}>
          <SelectInput
            mono={false}
            aria-label={t("filters.period")}
            value={String(filters.period)}
            onChange={(v) => change({ period: PERIODS.find((p) => String(p) === v) ?? filters.period })}
            options={PERIODS.map((p) => ({ value: String(p), label: t(`filters.${PERIOD_LABEL_KEY[p]}`) }))}
          />
        </div>
        <div style={s.filter}>
          <SelectInput
            mono={false}
            aria-label={t("filters.agent")}
            value={filters.agent}
            onChange={(v) => change({ agent: v })}
            options={[
              { value: "", label: t("filters.allAgents") },
              ...(agents.data ?? []).map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        </div>
        <div style={s.filter}>
          <SelectInput
            mono={false}
            aria-label={t("filters.repo")}
            value={filters.repo}
            onChange={(v) => change({ repo: v })}
            options={[
              { value: "", label: t("filters.allRepos") },
              ...(repos.data ?? []).map((r) => ({ value: r.full_name, label: r.full_name })),
            ]}
          />
        </div>
        <div style={s.filter}>
          <SelectInput
            mono={false}
            aria-label={t("filters.status")}
            value={filters.status}
            onChange={(v) => change({ status: v })}
            options={[
              { value: "", label: t("filters.allStatuses") },
              ...CiRunStatus.options.map((st) => ({ value: st, label: t(`status.${st}`) })),
            ]}
          />
        </div>
      </div>

      {errors.length > 0 && (
        <ul role="alert" aria-label={t("refreshErrorsTitle")} style={s.errors}>
          {errors.map((e) => (
            <li key={e.installation_id}>{t("refreshError", { repo: e.repo, message: e.message })}</li>
          ))}
        </ul>
      )}
      {refresh.isError && <p role="alert" style={s.errors}>{refresh.error.message}</p>}
      {runs.data?.truncated && <p style={s.note}>{t("truncated")}</p>}
      {body}
    </div>
  );
}
