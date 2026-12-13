/** MCP server name announced in `initialize` (`serverInfo.name`). */
export const SERVER_NAME = 'devdigest';

/** Server version announced in `initialize`. Keep equal to `package.json` `version`. */
export const SERVER_VERSION = '0.1.0';

/** `instructions` returned at `initialize`: tells the client what this server is for. */
export const SERVER_INSTRUCTIONS =
  "DevDigest is the local AI pull-request reviewer. Use its tools to list the configured reviewer agents, run a DevDigest review on a GitHub PR and read its findings, or get a repository's accepted coding conventions.";

/** Base URL of the local DevDigest API when `DEVDIGEST_API_URL` is not set. */
export const DEFAULT_API_URL = 'http://127.0.0.1:3001';

/** How long `devdigest_run_agent_on_pr` waits for a run, in seconds, when `DEVDIGEST_RUN_TIMEOUT_S` is not set. */
export const DEFAULT_RUN_TIMEOUT_S = 120;

/** Interval between `GET /pulls/:id/runs` polls while a run is in progress (30 req/min, under the API limit). */
export const POLL_INTERVAL_MS = 2000;

/** Timeout for one HTTP request to the API (`GET /repos/:id/pulls` can sync from GitHub and be slow). */
export const REQUEST_TIMEOUT_MS = 30_000;

/** Cap for long free-text fields returned to the client (rationale, suggestion, description). */
export const MAX_TEXT_CHARS = 800;

/** Cap for titles returned to the client. */
export const MAX_TITLE_CHARS = 200;

/** How many valid values an error message lists before "… and N more". */
export const LIST_PREVIEW = 10;

/** Hostnames `DEVDIGEST_API_URL` may point at: the MCP talks to the local API only. */
export const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', 'localhost', '[::1]', '::1'];

/** Consecutive failed polls tolerated while waiting for a run (API restart, 429, 5xx) before giving up. */
export const MAX_POLL_FAILURES = 2;

/**
 * Consecutive successful polls that do not list the run before giving up. The
 * API creates the run row before `POST /pulls/:id/review` returns, so a missing
 * run was deleted (e.g. `DELETE /runs/:id`), not "not yet visible".
 */
export const MAX_MISSING_POLLS = 3;
