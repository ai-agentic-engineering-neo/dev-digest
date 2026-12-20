import type { CiFailOn, CiInstallationState } from "@devdigest/shared";

/** "Fail CI on" choices; `any` is set on the Config tab and has no button here. Labels: `ci.ciTab.failOn.<value>`. */
export const FAIL_ON_OPTIONS: readonly { value: Exclude<CiFailOn, "any"> }[] = [
  { value: "critical" },
  { value: "warning" },
  { value: "never" },
];

/** Installation state → message key under `ci.ciTab.state`. */
export const STATE_KEY: Record<CiInstallationState, string> = {
  pr_open: "pr_open",
  active: "active",
  pr_closed: "pr_closed",
};

/** The agent's runs shown under the installations: the widest period the API offers. */
export const RUNS_PERIOD_DAYS = 90;
