import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { LIST_PREVIEW } from './constants';

/**
 * A tool failure the model can act on: `message` says what went wrong,
 * `next` names the next step. Rendered as `<message> Next: <next>`.
 */
export class ToolError extends Error {
  constructor(
    message: string,
    readonly next: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

/** The MCP error result for a ToolError. */
export function toolErrorResult(err: ToolError): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: `${err.message} Next: ${err.next}` }] };
}

/** Any thrown value → an MCP error result; never leaks a stack trace. */
export function toToolResult(err: unknown): CallToolResult {
  if (err instanceof ToolError) return toolErrorResult(err);
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: `Unexpected error in devdigest-mcp: ${message}. Next: check the devdigest-mcp stderr log.`,
      },
    ],
  };
}

/** `a, b, c` with at most LIST_PREVIEW items, then "… and N more". */
export function previewList(items: readonly string[]): string {
  if (items.length === 0) return '(none)';
  const shown = items.slice(0, LIST_PREVIEW).join(', ');
  const rest = items.length - LIST_PREVIEW;
  return rest > 0 ? `${shown} … and ${rest} more` : shown;
}

/** Caps a string at `max` characters with a trailing ellipsis. */
export function cap(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const DEV_SH = 'Start it with ./scripts/dev.sh from the repo root.';

export function apiUnreachable(url: string): ToolError {
  return new ToolError(`DevDigest API is not reachable at ${url}.`, DEV_SH);
}

export function apiTimeout(url: string, seconds: number): ToolError {
  return new ToolError(`DevDigest API at ${url} did not answer within ${seconds} s.`, DEV_SH);
}

export function unknownRepo(input: string, imported: readonly string[]): ToolError {
  return new ToolError(
    `Repo '${input}' is not imported in DevDigest. Imported: ${previewList(imported)}.`,
    'Import it in the DevDigest web app, or use one of the imported repos.',
  );
}

/**
 * Lists PR numbers only: titles are author-controlled and would sit in the
 * same text as the server's `Next:` instruction.
 */
export function unknownPr(n: number, repo: string, known: readonly { number: number }[]): ToolError {
  const list = previewList(known.map((p) => `#${p.number}`));
  return new ToolError(
    `PR #${n} not found in ${repo}. PRs known to DevDigest: ${list}.`,
    'Refresh the PR list in the DevDigest web app, or use a listed PR number.',
  );
}

export function prNotStored(n: number, repo: string): ToolError {
  return new ToolError(
    `PR #${n} in ${repo} is listed but not stored in DevDigest yet.`,
    'Open the PR in the DevDigest web app once, then retry.',
  );
}

export function unknownAgent(input: string, names: readonly string[]): ToolError {
  return new ToolError(
    `No agent named '${input}'. Available: ${previewList(names)}.`,
    'Call devdigest_list_agents and pass an exact name or id.',
  );
}

export function ambiguousAgent(input: string, ids: readonly string[]): ToolError {
  return new ToolError(
    `More than one agent is named '${input}': ${previewList(ids)}.`,
    'Pass the agent id instead of the name.',
  );
}

export function disabledAgent(name: string): ToolError {
  return new ToolError(
    `Agent '${name}' is disabled.`,
    'Enable it on the Agents page in DevDigest, or pick an enabled agent from devdigest_list_agents.',
  );
}

export function apiError(status: number, code: string, message: string): ToolError {
  return new ToolError(
    `DevDigest API returned ${status} ${code}: ${message}`,
    'Fix the arguments as the message says, or check the API log.',
  );
}

export function rateLimited(): ToolError {
  return new ToolError('DevDigest API rate limit hit.', 'Wait a minute and retry.');
}

export function badResponse(route: string): ToolError {
  return new ToolError(
    `Unexpected API response from ${route}, is the API at the same version?`,
    'Update devdigest-mcp and the DevDigest API to the same commit, then restart both.',
  );
}

const CHECK_SETTINGS = "Check the agent's model and API key in DevDigest Settings, then run again.";

export function runFailed(runId: string, status: string, error: string | null, fallback: string): ToolError {
  const detail = (error ?? fallback).trim().replace(/\.+$/, '');
  return new ToolError(`DevDigest run ${runId} ${status}: ${detail}.`, CHECK_SETTINGS);
}

export function unknownRun(runId: string, recent: readonly string[]): ToolError {
  return new ToolError(
    `No run ${runId} on this PR. Recent runs: ${previewList(recent)}.`,
    'Pass one of these run_id values, or omit run_id for the latest reviews.',
  );
}

export function reviewGone(runId: string): ToolError {
  return new ToolError(
    `Run ${runId} finished but its review is no longer stored in DevDigest.`,
    'Call devdigest_run_agent_on_pr to run the review again.',
  );
}
