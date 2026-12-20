import { CiRunStatus, type CiRunsQuery } from "@devdigest/shared";
import { DEFAULT_PERIOD, PERIODS, type Period } from "./constants";

/** Filters as they live in the URL (`?period=&agent=&repo=&status=`). */
export interface CiRunFilters {
  period: Period;
  agent: string;
  repo: string;
  status: string;
}

type ParamReader = { get(name: string): string | null };

/** Read the filters from the URL; an unknown period or status falls back to the default / none. */
export function parseFilters(params: ParamReader): CiRunFilters {
  const period = Number(params.get("period"));
  const status = params.get("status") ?? "";
  return {
    period: PERIODS.find((p) => p === period) ?? DEFAULT_PERIOD,
    agent: params.get("agent") ?? "",
    repo: params.get("repo") ?? "",
    status: CiRunStatus.safeParse(status).success ? status : "",
  };
}

/** The URL query string for `filters` (no leading `?`); defaults are left out. */
export function toQuery(filters: CiRunFilters): string {
  const sp = new URLSearchParams();
  if (filters.period !== DEFAULT_PERIOD) sp.set("period", String(filters.period));
  if (filters.agent) sp.set("agent", filters.agent);
  if (filters.repo) sp.set("repo", filters.repo);
  if (filters.status) sp.set("status", filters.status);
  return sp.toString();
}

/** True when a filter other than the default period narrows the list. */
export function hasActiveFilters(filters: CiRunFilters): boolean {
  return !!(filters.agent || filters.repo || filters.status);
}

/** The `GET /ci/runs` query for `filters`. */
export function toRunsQuery(filters: CiRunFilters): Partial<CiRunsQuery> {
  return {
    period_days: filters.period,
    agent_id: filters.agent || undefined,
    repo: filters.repo || undefined,
    status: filters.status ? (filters.status as CiRunsQuery["status"]) : undefined,
  };
}
