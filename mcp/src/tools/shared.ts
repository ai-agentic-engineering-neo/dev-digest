// Shared plumbing for tool handlers: dependencies, flat input fields, result building and error wording.
import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { ApiError, type DevDigestApi } from '../api/client.js';
import { REPO_FULL_NAME_RE } from '../api/schemas.js';
import type { McpConfig } from '../config.js';
import { ToolError, toToolResult } from '../errors.js';
import { truncateText } from '../format.js';
import { log } from '../log.js';
import { mapApiError, prNotImportedError, type Resolver } from '../resolve.js';

/** Time source for polling; injected in tests so nothing really waits. `sleep` must reject when `signal` aborts. */
export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export interface ToolDeps {
  api: DevDigestApi;
  config: McpConfig;
  clock: Clock;
  resolver: Resolver;
}

/** A failed run's error, cut for the model (≤300 chars, no trailing period). */
const FAILED_ERROR_MAX = 300;
export function failedRunReason(error: string | null): string {
  return truncateText((error ?? 'unknown error').trim().replace(/\.+$/, ''), FAILED_ERROR_MAX);
}

/** Default and maximum findings per review. */
export const FINDINGS_LIMIT = { default: 20, max: 50 } as const;

// Flat input fields (design principle 2). Descriptions differ per tool, so these are factories.
// RegExp.source escapes '/' as '\/'; `.meta` sets the advertised pattern to the spec's unescaped form (same meaning).
const REPO_PATTERN = '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$';
export const repoInput = (description: string) =>
  z.string().regex(REPO_FULL_NAME_RE).meta({ pattern: REPO_PATTERN }).describe(description);
export const prInput = (description: string) => z.number().int().min(1).describe(description);
export const agentInput = (description: string) => z.string().min(1).max(200).describe(description);

/** A success result: structuredContent plus one text block with the same compact JSON. */
export function toolResult<T extends object>(structured: T): CallToolResult {
  return {
    structuredContent: structured as Record<string, unknown>,
    content: [{ type: 'text', text: JSON.stringify(structured) }],
  };
}

/**
 * Runs a tool body and turns every failure into an `isError` result that names the next action: ToolErrors as they
 * are, API errors through `mapApiError` (E1, E429, E5xx), anything else as a generic internal error (logged).
 */
export async function runTool(name: string, body: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await body();
  } catch (err) {
    const mapped = mapApiError(err);
    if (mapped instanceof ToolError) return toToolResult(mapped);
    log.error(`${name}: unexpected failure`, err);
    return toToolResult(
      new ToolError(
        `devdigest-mcp hit an internal error in ${name}.`,
        'Retry once; if it repeats, check the devdigest-mcp log (stderr).',
      ),
    );
  }
}

/** Words a failure of a PR-scoped endpoint: a 404 means the cached PR id is gone, so forget it and answer E4. */
export function prScopedError(deps: ToolDeps, pr: PrScope, err: unknown): unknown {
  if (err instanceof ApiError && err.status === 404) {
    deps.resolver.forgetPr(pr.repoId, pr.number);
    return prNotImportedError(pr.number, pr.repoFullName);
  }
  return mapApiError(err);
}

export interface PrScope {
  repoId: string;
  repoFullName: string;
  number: number;
}

/** Calls a PR-scoped endpoint and words its failure with `prScopedError`. */
export async function prScoped<T>(deps: ToolDeps, pr: PrScope, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (err) {
    throw prScopedError(deps, pr, err);
  }
}
