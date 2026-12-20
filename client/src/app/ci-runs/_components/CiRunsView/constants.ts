/** The automatic refresh period of the CI Runs page. */
export const AUTO_REFRESH_MS = 60_000;

/** Selectable periods in days, and the one used when `?period=` is missing or unknown. */
export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = 7;

/** Period → message key under `ci.runs.filters`. */
export const PERIOD_LABEL_KEY: Record<Period, string> = { 7: "period7", 30: "period30", 90: "period90" };

/** The page's route, and where "Set up CI for an agent" leads. */
export const PAGE_PATH = "/ci-runs";
export const AGENTS_PATH = "/agents";
